import { Buffer } from 'node:buffer';
import { withRetry, withTimeout } from './util.js';
import { assertMeId, decodeBinaryNode, DEF_TAG_PREFIX, encodeBinaryNode, encodeSignedDeviceIdentity, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, issueTcTokenIfNeeded, jidDecode, jidEncode, jidNormalizedUser, readTcToken, transferDevice } from './baileys-shim.js';
export function createVoipHost(sock, dialRelay, options = {}) {
    // Every host call the engine waits on gets a bound: one hung USync/IQ/ack used to wedge
    // call setup (and, through the manager's stanza queue, every call after it) forever.
    const ackTimeoutMs = options.ackTimeoutMs ?? 30_000;
    const queryTimeoutMs = options.queryTimeoutMs ?? 20_000;
    const { authState, signalRepository, ws } = sock;
    const { lidMapping } = signalRepository;
    const userDevices = async (users) => {
        if (!users.length)
            return [];
        const devices = await withRetry(() => withTimeout(sock.getUSyncDevices(users.map(user => jidNormalizedUser(user)), true, false), queryTimeoutMs, 'fetching call devices (USync)'), { attempts: 2, delayMs: 750 });
        return [
            ...new Set(devices
                .map(({ jid }) => jid)
                .filter(jid => !isHostedPnUser(jid) && !isHostedLidUser(jid) && jidDecode(jid)?.device !== 99))
        ];
    };
    const encryptForDevices = async (devices, plaintext, policy = 'skipUnverifiablePrekeys') => {
        const requireAll = policy === 'requireAll';
        assertMeId(authState.creds);
        const ringDevices = [...new Set(devices)];
        if (!ringDevices.length)
            throw new Error('No devices to key');
        await withTimeout(sock.assertSessions(ringDevices), queryTimeoutMs, 'asserting Signal sessions for call keys');
        const account = authState.creds.account;
        const deviceKeys = [];
        let requiresIdentity = false;
        // The Rust caller already wraps and pads the call key before handing us the plaintext.
        for (const jid of ringDevices) {
            try {
                const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: Buffer.from(plaintext) });
                if (type === 'pkmsg') {
                    requiresIdentity = true;
                    // A pkmsg is only accepted together with our device identity.
                    if (!account)
                        throw new Error('Missing call device identity');
                }
                deviceKeys.push({ jid, type, ciphertext });
            }
            catch (err) {
                // A key rotation every connected device must get fails as a whole.
                if (requireAll)
                    throw err;
                sock.onUnexpectedError(err instanceof Error ? err : new Error(String(err)), 'encrypting a call key');
            }
        }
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
        async groupParticipants(group) {
            const { participants } = await withRetry(() => withTimeout(sock.groupMetadata(group), queryTimeoutMs, 'fetching group metadata for group call'), { attempts: 2, delayMs: 750 });
            return [...new Set(participants.map(({ id }) => jidNormalizedUser(id)))];
        },
        encryptForDevices,
        decrypt: (jid, type, ciphertext) => signalRepository.decryptMessage({ jid, type, ciphertext: Buffer.from(ciphertext) }),
        readToken: jid => readTcToken(sock, jid),
        issueToken: jid => issueTcTokenIfNeeded(sock, jid),
        async sendNode(bytes) {
            await withTimeout(sock.sendNode(await decodeBinaryNode(Buffer.from(bytes))), queryTimeoutMs, 'sending call stanza');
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
                const cleanup = () => {
                    clearTimeout(timer);
                    ws.off(event, onResponse);
                    sock.ev.off('connection.update', onConnectionUpdate);
                };
                const onResponse = (node) => {
                    if (node.tag !== 'ack' && node.tag !== 'receipt' && node.tag !== 'iq')
                        return;
                    try {
                        const encoded = encodeBinaryNode(node);
                        cleanup();
                        resolve(encoded);
                    }
                    catch (err) {
                        cleanup();
                        reject(err);
                    }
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
        dialRelay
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
                return { ack: (await onNode(encodeBinaryNode(node))) === 'handled' ? 'handled' : 'baileys' };
            }
            catch (err) {
                report(err);
                return { ack: 'baileys' };
            }
        };
        hookable.setCallStanzaHandler(handler);
        installedHandlers.set(sock, handler);
        return () => {
            if (installedHandlers.get(sock) !== handler)
                return;
            installedHandlers.delete(sock);
            hookable.setCallStanzaHandler?.(undefined);
        };
    }
    const listener = (node) => {
        try {
            const result = onNode(encodeBinaryNode(node));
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
