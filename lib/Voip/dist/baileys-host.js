import { Buffer } from 'node:buffer';
import { withRetry, withTimeout } from './util.js';
import { assertMeId, decodeBinaryNode, DEF_TAG_PREFIX, encodeBinaryNode, encodeSignedDeviceIdentity, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, issueTcTokenIfNeeded, jidDecode, jidEncode, jidNormalizedUser, readTcToken, transferDevice } from './baileys-shim.js';
export const VOIP_VERSION = '10.10.5-rz20';
export function applyLightweightOffer(node, lightweightGroups) {
    if (!lightweightGroups?.size || node?.tag !== 'call' || !Array.isArray(node.content))
        return node;
    const offer = node.content.find(child => child?.tag === 'offer');
    if (!offer)
        return node;
    const groupJid = offer.attrs?.['group-jid'] ?? node.attrs?.to;
    if (!lightweightGroups.has(groupJid) && !lightweightGroups.has('*'))
        return node;
    offer.attrs = { ...(offer.attrs || {}), lightweight: '1' };
    const children = (Array.isArray(offer.content) ? offer.content : [])
        .filter(child => child?.tag !== 'video' && child?.tag !== 'silence');
    const silence = { tag: 'silence', attrs: { reason: 'vc_init' } };
    const netIndex = children.findIndex(child => child?.tag === 'net');
    if (netIndex >= 0)
        children.splice(netIndex, 0, silence);
    else
        children.push(silence);
    offer.content = children;
    return node;
}
/** Redacted stanza summary for debug logs: tags + attr keys/values, never key/media bytes. */
export function summarizeNode(node, depth = 0) {
    if (!node || typeof node !== 'object') return String(node);
    const attrs = Object.entries(node.attrs || {})
        .map(([k, v]) => `${k}=${/key|token|enc/i.test(k) ? '<redacted>' : v}`).join(' ');
    const kids = Array.isArray(node.content)
        ? node.content.map(c => summarizeNode(c, depth + 1)).join(' ')
        : (node.content ? `<${Buffer.isBuffer(node.content) || node.content instanceof Uint8Array ? node.content.length + 'B' : 'text'}>` : '');
    return `<${node.tag}${attrs ? ' ' + attrs : ''}>${kids ? ' ' + kids : ''}`;
}

export function normalizeRelayTe2(node) {
    if (!node || typeof node !== 'object')
        return node;
    if (node.tag === 'te2') {
        node.attrs = { ...(node.attrs || {}) };
        if (node.attrs.auth_token_id == null)
            node.attrs.auth_token_id = '0';
        if (node.attrs.token_id == null && node.attrs.xtoken_id != null)
            node.attrs.token_id = node.attrs.xtoken_id;
    }
    if (Array.isArray(node.content))
        node.content.forEach(normalizeRelayTe2);
    return node;
}
const nodeBytes = node => {
    const content = node?.content;
    if (Buffer.isBuffer(content) || content instanceof Uint8Array) return Buffer.from(content);
    if (typeof content === 'string') return Buffer.from(content);
    return null;
};
const indexedTokens = (children, tag) => {
    const tokens = [];
    for (const child of children.filter(c => c.tag === tag)) {
        const bytes = nodeBytes(child);
        if (!bytes) continue;
        const id = Number.parseInt(child.attrs?.id, 10);
        const index = Number.isInteger(id) && id >= 0 && id < 64 ? id : tokens.length;
        while (tokens.length <= index) tokens.push(null);
        tokens[index] = bytes;
    }
    return tokens;
};
const credentialText = bytes => {
    const text = bytes.toString('utf8').trim();
    return /^[\x21-\x7e]+$/.test(text) ? text : bytes.toString('base64');
};
export function parseRelayCredentials(node, into = new Map()) {
    if (!node || typeof node !== 'object') return into;
    if (node.tag === 'relay' && Array.isArray(node.content)) {
        const children = node.content;
        const authTokens = indexedTokens(children, 'auth_token');
        const keyNode = children.find(c => c.tag === 'key');
        const keyBytes = keyNode ? nodeBytes(keyNode) : null;
        const icePwd = keyBytes ? credentialText(keyBytes) : '';
        for (const te2 of children.filter(c => c.tag === 'te2')) {
            const bytes = nodeBytes(te2);
            if (!bytes || bytes.length !== 6) continue;
            const ip = `${bytes[0]}.${bytes[1]}.${bytes[2]}.${bytes[3]}`;
            const port = (bytes[4] << 8) | bytes[5];
            const authId = Number.parseInt(te2.attrs?.auth_token_id, 10) || 0;
            const credential = authTokens[authId];
            if (!credential?.length) continue;
            into.set(`${ip}:${port}`, { ip, port, iceUfrag: credentialText(credential), ...(icePwd ? { icePwd } : {}) });
        }
    }
    if (Array.isArray(node.content)) for (const child of node.content) parseRelayCredentials(child, into);
    return into;
}
export function correctRelayEndpoint(endpoint, credentials) {
    if (!endpoint || !credentials?.size) return endpoint;
    const exact = credentials.get(`${endpoint.ip}:${endpoint.port}`);
    const byIp = [...credentials.values()].filter(c => c.ip === endpoint.ip);
    const found = exact || (byIp.length && byIp.every(c => c.iceUfrag === byIp[0].iceUfrag) ? byIp[0] : null);
    if (!found) return endpoint;
    return { ...endpoint, iceUfrag: found.iceUfrag, ...(found.icePwd ? { icePwd: found.icePwd } : {}) };
}

export function createVoipHost(sock, dialRelay, options = {}) {
    const debug = options.debug ?? (typeof process !== 'undefined' && process.env?.BAILEYS_VOIP_DEBUG === '1');
    const logDebug = (...args) => { if (debug) (sock.logger?.info?.bind(sock.logger) || console.log)('[baileys-voip]', ...args); };
    logDebug(`host created, @rennzsync/baileys ${VOIP_VERSION}`);
    // Every host call the engine waits on gets a bound: one hung USync/IQ/ack used to wedge
    // call setup (and, through the manager's stanza queue, every call after it) forever.
    const ackTimeoutMs = options.ackTimeoutMs ?? 30_000;
    const queryTimeoutMs = options.queryTimeoutMs ?? 20_000;
    const { authState, signalRepository, ws } = sock;
    const relayCredentials = new Map();
    const collectRelay = node => { try { parseRelayCredentials(node, relayCredentials); } catch {} };
    for (const tag of ['CB:call', 'CB:ack', 'CB:receipt', 'CB:iq']) ws.on(tag, collectRelay);
    const { lidMapping } = signalRepository;
    // Churn peserta voice chat ramai: tiap join/leave memicu rotasi key
    // yang memanggil groupParticipants + userDevices lagi. Tanpa cache,
    // burst belasan orang = belasan fetch metadata grup komunitas +
    // USync berurutan di dalam ingest stanza, antrean stanza numpuk,
    // rekey telat, media reconnect, tut-tut lalu keluar. Hasil fetch
    // di-cache singkat dan panggilan bersamaan digabung satu fetch.
    const hostCache = new Map();
    const cachedHost = (key, ttlMs, load) => {
        const hit = hostCache.get(key);
        if (hit && Date.now() - hit.at < ttlMs)
            return hit.promise;
        const promise = Promise.resolve().then(load);
        hostCache.set(key, { at: Date.now(), promise });
        if (hostCache.size > 64) {
            for (const [k, v] of hostCache) {
                if (Date.now() - v.at >= ttlMs)
                    hostCache.delete(k);
                if (hostCache.size <= 64)
                    break;
            }
        }
        promise.catch(() => { if (hostCache.get(key)?.promise === promise) hostCache.delete(key); });
        return promise;
    };
    const userDevices = (users) => {
        if (!users.length)
            return Promise.resolve([]);
        const normalized = [...new Set(users.map(user => jidNormalizedUser(user)))].sort();
        return cachedHost(`devices:${normalized.join(',')}`, 30_000, async () => {
            const devices = await withRetry(() => withTimeout(sock.getUSyncDevices(normalized, true, false), queryTimeoutMs, 'fetching call devices (USync)'), { attempts: 2, delayMs: 750 });
            return [
                ...new Set(devices
                    .map(({ jid }) => jid)
                    .filter(jid => !isHostedPnUser(jid) && !isHostedLidUser(jid) && jidDecode(jid)?.device !== 99))
            ];
        });
    };
    const encryptForDevices = async (devices, plaintext, policy = 'skipUnverifiablePrekeys') => {
        const requireAll = policy === 'requireAll';
        assertMeId(authState.creds);
        const ringDevices = [...new Set(devices)];
        if (!ringDevices.length)
            throw new Error('No devices to key');
        await withTimeout(sock.assertSessions(ringDevices), queryTimeoutMs, 'asserting Signal sessions for call keys');
        const account = authState.creds.account;
        let requiresIdentity = false;
        // The Rust caller already wraps and pads the call key before handing us the plaintext.
        // Encrypt per device paralel terbatas: rotasi key grup 32 peserta
        // yang encrypt berurutan bikin ingest stanza churn makin telat.
        const encrypted = new Array(ringDevices.length);
        let cursor = 0;
        let firstError;
        const workers = Array.from({ length: Math.min(8, ringDevices.length) }, async () => {
            while (cursor < ringDevices.length && !firstError) {
                const index = cursor++;
                const jid = ringDevices[index];
                try {
                    const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: Buffer.from(plaintext) });
                    if (type === 'pkmsg') {
                        requiresIdentity = true;
                        // A pkmsg is only accepted together with our device identity.
                        if (!account)
                            throw new Error('Missing call device identity');
                    }
                    encrypted[index] = { jid, type, ciphertext };
                }
                catch (err) {
                    // A key rotation every connected device must get fails as a whole.
                    if (requireAll) {
                        firstError ??= err;
                        return;
                    }
                    sock.onUnexpectedError(err instanceof Error ? err : new Error(String(err)), 'encrypting a call key');
                }
            }
        });
        await Promise.all(workers);
        if (firstError)
            throw firstError;
        const deviceKeys = encrypted.filter(Boolean);
        if (!deviceKeys.length) {
            throw new Error(requiresIdentity && !account ? 'Missing call device identity' : 'No devices could be keyed');
        }
        return {
            deviceKeys,
            ringDevices,
            ...(requiresIdentity && account ? { deviceIdentity: encodeSignedDeviceIdentity(account, true) } : {})
        };
    };
    return {
        ownLid: () => authState.creds.me?.lid,
        ownPn: () => authState.creds.me?.id,
        isConnected: () => sock.getStatus() === 'open' && ws.isOpen,
        generateRequestId: () => sock.generateMessageTag(),
        async namespaceAlias(jid) {
            if (isHostedLidUser(jid)) {
                const lid = jidDecode(jid);
                const pn = lid && (await lidMapping.getPNForLID(jidEncode(lid.user, 'lid')));
                const user = jidDecode(pn || undefined)?.user;
                return user ? transferDevice(jid, jidEncode(user, 'hosted')) : undefined;
            }
            if (isLidUser(jid)) {
                return (await lidMapping.getPNForLID(jid)) ?? undefined;
            }
            const pn = isHostedPnUser(jid) ? jid : jidNormalizedUser(jid);
            const lid = await lidMapping.getLIDForPN(pn);
            return lid ? transferDevice(jid, lid) : undefined;
        },
        async learnIdentity(lid, pn, _offline, hasUsername) {
            // Baileys exposes no username calling privacy props. Treat the PN as private on these offers.
            if (hasUsername)
                return;
            const lidAddress = jidDecode(lid);
            const pnAddress = jidDecode(pn);
            if (!lidAddress?.user ||
                !pnAddress?.user ||
                (!isLidUser(lid) && !isHostedLidUser(lid)) ||
                (!isPnUser(jidNormalizedUser(pn)) && !isHostedPnUser(pn))) {
                return;
            }
            const lidUser = jidEncode(lidAddress.user, 'lid');
            const pnUser = jidEncode(pnAddress.user, 's.whatsapp.net');
            await lidMapping.storeLIDPNMappings([{ lid: lidUser, pn: pnUser }]);
            await signalRepository.migrateSession(transferDevice(pn, isHostedPnUser(pn) ? pn : pnUser), lidUser);
        },
        async resolvePeer(jid) {
            const user = jidNormalizedUser(jid);
            if (isLidUser(user))
                return user;
            if (!isPnUser(user))
                throw new Error('Expected a PN or LID call peer');
            let lid = await lidMapping.getLIDForPN(user);
            if (!lid) {
                await withRetry(() => withTimeout(sock.getUSyncDevices([user], false, false), queryTimeoutMs, 'resolving call peer LID (USync)'), { attempts: 2, delayMs: 750 });
                lid = await lidMapping.getLIDForPN(user);
            }
            if (!lid)
                throw new Error('No known LID for the call peer');
            return jidNormalizedUser(lid);
        },
        async prepareKeys(peer, plaintext) {
            const ringDevices = await userDevices([peer]);
            if (!ringDevices.length)
                throw new Error('No callable devices for the peer');
            return encryptForDevices(ringDevices, plaintext);
        },
        userDevices,
        groupParticipants(group) {
            return cachedHost(`participants:${group}`, 10_000, async () => {
                const { participants } = await withRetry(() => withTimeout(sock.groupMetadata(group), queryTimeoutMs, 'fetching group metadata for group call'), { attempts: 2, delayMs: 750 });
                return [...new Set(participants.map(({ id }) => jidNormalizedUser(id)))];
            });
        },
        encryptForDevices,
        decrypt: (jid, type, ciphertext) => signalRepository.decryptMessage({ jid, type, ciphertext: Buffer.from(ciphertext) }),
        readToken: jid => readTcToken(sock, jid),
        issueToken: jid => issueTcTokenIfNeeded(sock, jid),
        async sendNode(bytes) {
            const node = applyLightweightOffer(await decodeBinaryNode(Buffer.from(bytes)), options.lightweightGroups);
            const offer = node?.tag === 'call' && Array.isArray(node.content) && node.content.find(c => c.tag === 'offer');
            if (offer?.attrs?.lightweight === '1' && options.lightweightGroups?.size) {
                const log = globalThis.__baileysVoipVoiceChatLog ||= [];
                log.push({ at: new Date().toISOString(), event: 'outgoing-offer', callId: offer.attrs['call-id'], groupJid: offer.attrs['group-jid'], lightweight: offer.attrs.lightweight });
                if (log.length > 100) log.splice(0, log.length - 100);
            }
            logDebug('sendNode', summarizeNode(node));
            await withTimeout(sock.sendNode(node), queryTimeoutMs, 'sending call stanza');
        },
        watchAck(id) {
            const event = DEF_TAG_PREFIX + id;
            if (ws.listenerCount(event))
                throw new Error('Duplicate call request ID');
            let fail;
            const promise = new Promise((resolve, reject) => {
                // A lost ack must fail the wait, not hang call setup forever.
                const timer = setTimeout(() => fail(new Error(`Timed out after ${ackTimeoutMs}ms waiting for call ack ${id}`)), ackTimeoutMs);
                timer.unref?.();
                let bareAckTimer;
                const cleanup = () => {
                    clearTimeout(timer);
                    if (typeof bareAckTimer !== 'undefined' && bareAckTimer) clearTimeout(bareAckTimer);
                    ws.off(event, onResponse);
                    sock.ev.off('connection.update', onConnectionUpdate);
                };
                const settle = (node) => {
                    try {
                        const encoded = encodeBinaryNode(normalizeRelayTe2(node));
                        cleanup();
                        resolve(encoded);
                    }
                    catch (err) {
                        cleanup();
                        reject(err);
                    }
                };
                const onResponse = (node) => {
                    if (node.tag !== 'ack' && node.tag !== 'receipt' && node.tag !== 'iq')
                        return;
                    collectRelay(node);
                    logDebug('watchAck', id, summarizeNode(node));
                    if (options.lightweightGroups?.size) {
                        const log = globalThis.__baileysVoipVoiceChatLog ||= [];
                        log.push({ at: new Date().toISOString(), event: 'ack', tag: node.tag, attrs: node.attrs, kids: (Array.isArray(node.content) ? node.content : []).map(k => ({ tag: k.tag, attrs: k.attrs })) });
                        if (log.length > 100) log.splice(0, log.length - 100);
                    }
                    // rz12: a bare <ack> (no children) is Baileys' generic stanza ack; the
                    // call-service response (iq/receipt carrying relay/group attrs) can
                    // arrive right after it with the same id. Feeding the bare ack to the
                    // engine makes it parse a node without the group-call attributes
                    // ("missing group-call integer attribute"). Hold a bare ack briefly
                    // for a richer node; settle with it only if nothing else arrives.
                    const hasContent = Array.isArray(node.content) ? node.content.length > 0 : !!node.content;
                    const kids = Array.isArray(node.content) ? node.content : [];
                    const hasGroupAttrs = node.attrs?.joinable || node.attrs?.['connected-limit']
                        || kids.some(k => k.tag === 'relay' || k.tag === 'group_info' || k.attrs?.joinable || k.attrs?.['connected-limit']);
                    if (node.tag === 'ack' && !node.attrs?.error && (!hasContent || !hasGroupAttrs)) {
                        if (!bareAckTimer) {
                            bareAckTimer = setTimeout(() => settle(node), options.bareAckGraceMs ?? 2_000);
                            bareAckTimer.unref?.();
                        }
                        return;
                    }
                    if (bareAckTimer) clearTimeout(bareAckTimer);
                    settle(node);
                };
                const onConnectionUpdate = ({ connection, lastDisconnect }) => {
                    if (connection === 'close')
                        fail(lastDisconnect?.error ?? new Error('Socket disconnected'));
                };
                fail = error => {
                    cleanup();
                    reject(error);
                };
                ws.on(event, onResponse);
                sock.ev.on('connection.update', onConnectionUpdate);
            });
            // The WASM caller may drop the waiter on cancellation before attaching a handler.
            void promise.catch(() => { });
            return { promise, cancel: () => fail(new Error('Call ack cancelled')) };
        },
        dialRelay: (endpoint, events) => {
            const corrected = correctRelayEndpoint(endpoint, relayCredentials);
            const shape = v => v ? `${v.length}:${/^[A-Za-z0-9+/=_-]+$/.test(v) ? 'b64ish' : 'ascii'}` : 'none';
            logDebug('relay endpoint', endpoint.ip, endpoint.port, 'ufrag', shape(endpoint.iceUfrag), 'pwd', shape(endpoint.icePwd), 'corrected', corrected !== endpoint, 'ufrag2', shape(corrected.iceUfrag), 'pwd2', shape(corrected.icePwd), 'known', [...relayCredentials.keys()].join(','));
            return dialRelay(corrected, events);
        }
    };
}
/**
 * The handler each socket last had installed by `tapCallStanzas`. Baileys has one handler slot and no
 * getter, so this is how a stale disposer knows not to clear a newer tap's handler.
 */
const installedHandlers = new WeakMap();
/**
 * Forwards every `<call>` stanza to `onNode` as encoded bytes, in arrival order.
 *
 * On Baileys with `setCallStanzaHandler`, `onNode` decides the ack: resolve with `'handled'` when
 * the engine sends its own typed ack (through `VoipHost.sendNode`), anything else to let Baileys send
 * its generic one. A throw or rejection is reported and falls back to Baileys' ack. On older Baileys
 * the stanza is tapped from `CB:call`, Baileys always acks, and the decision is ignored.
 *
 * Returns a function that stops forwarding.
 */
export function tapCallStanzas(sock, onNode) {
    const report = (err) => sock.onUnexpectedError(err instanceof Error ? err : new Error(String(err)), 'forwarding a call stanza');
    const hookable = sock;
    if (hookable.setCallStanzaHandler) {
        const handler = async (node) => {
            try {
                return { ack: (await onNode(encodeBinaryNode(normalizeRelayTe2(node)))) === 'handled' ? 'handled' : 'baileys' };
            }
            catch (err) {
                report(err);
                return { ack: 'baileys' };
            }
        };
        hookable.setCallStanzaHandler(handler);
        installedHandlers.set(sock.ws || sock, handler);
        return () => {
            if (installedHandlers.get(sock.ws || sock) !== handler)
                return;
            installedHandlers.delete(sock.ws || sock);
            hookable.setCallStanzaHandler?.(undefined);
        };
    }
    const listener = (node) => {
        try {
            const result = onNode(encodeBinaryNode(normalizeRelayTe2(node)));
            if (result instanceof Promise)
                result.catch(report);
        }
        catch (err) {
            report(err);
        }
    };
    sock.ws.on('CB:call', listener);
    return () => sock.ws.off('CB:call', listener);
}
