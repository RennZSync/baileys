import { EventEmitter } from 'node:events';
import { createVoipHost, tapCallStanzas, VOIP_VERSION } from './baileys-host.js';
import { Call } from './call.js';
import { createNodeDatachannelDialer } from './relay/node.js';
import { createHybridDialer } from './relay/udp.js';
import { forwardEngineLogs, loadEngine } from './wasm.js';
import { withTimeout } from './util.js';
import { decodeBinaryNode } from './baileys-shim.js';
/** A call ringing on this device. Answer it with `accept()` or decline it with `reject()`. */
export class IncomingCall {
    manager;
    wire;
    meta;
    /** @internal */
    constructor(manager, wire, meta = {}) {
        this.manager = manager;
        this.wire = wire;
        this.meta = meta;
    }
    get lightweight() { return !!this.meta.lightweight; }
    get joinable() { return !!this.meta.joinable; }
    get silenceReason() { return this.meta.silenceReason; }
    get isVoiceChat() { return !!this.meta.lightweight || this.meta.silenceReason === 'vc_init' || this.meta.silenceReason === 'vc_wave_all'; }
    get id() {
        return this.wire.action.call_id;
    }
    /** The caller's device jid (for a group invitation, the inviting device). */
    get from() {
        return this.wire.from;
    }
    /** The caller's user jid (LID or PN); for a group call, who started it. */
    get caller() {
        return this.wire.action.call_creator;
    }
    /** The caller's phone number jid, when WhatsApp shared it. */
    get callerPn() {
        return this.wire.action.caller_pn;
    }
    /** The caller's push name, when present. */
    get name() {
        return this.wire.notify;
    }
    /** True for a video call. Answer with `accept({ video: true })` to send video back. */
    get isVideo() {
        return this.wire.action.is_video ?? false;
    }
    /** True for a group call or an invitation into one. */
    get isGroup() {
        return !!(this.wire.action.is_group || this.wire.action.group_jid || this.wire.group);
    }
    /** The WhatsApp group the call belongs to, if any. */
    get groupJid() {
        return this.wire.action.group_jid ?? this.wire.group?.groupJid;
    }
    /** Who is in the group call already, from the roster the offer carried. */
    get participants() {
        return this.wire.group?.participants ?? [];
    }
    /**
     * Answers and resolves with the call, in `Connecting` and then `Active`. With `video` a video
     * call is answered with video; it fails for a voice call.
     */
    accept(options = {}) {
        return this.manager.accept(this, options);
    }
    /** Declines the call on every device. */
    reject() {
        return this.manager.reject(this.id, this.from, this.caller);
    }
}
/**
 * `https://call.whatsapp.com/<voice|video>/<token>` -> media. Also takes regional
 * `call.<region>.whatsapp.com` hosts, `web.whatsapp.com/call/...`, and the older `audio` segment,
 * matching what whatsapp-rust and WA Web parse.
 */
export const GROUP_CALL_DEFAULT_LIMIT = 32;
export const GROUP_CALL_MAX_PARTICIPANTS = 64;
export function resolveGroupCallLimit(sockOrValue) {
    const configured = Number(typeof sockOrValue === 'object' ? sockOrValue?.serverProps?.groupCallMaxParticipants : sockOrValue);
    const limit = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : GROUP_CALL_DEFAULT_LIMIT;
    return Math.min(GROUP_CALL_MAX_PARTICIPANTS, limit);
}
export function voiceChatLog(entry) {
    const log = globalThis.__baileysVoipVoiceChatLog ||= [];
    log.push({ at: new Date().toISOString(), ...entry });
    if (log.length > 100) log.splice(0, log.length - 100);
    return log;
}
function linkMedia(link) {
    const match = /^https:\/\/(?:call(?:\.[a-z0-9.-]+)?\.whatsapp\.com|web\.whatsapp\.com\/call)\/(voice|audio|video)\//i.exec(link.trim());
    if (!match)
        return undefined;
    return match[1].toLowerCase() === 'video' ? 'video' : 'audio';
}
/**
 * Calls on one Baileys socket.
 *
 * Events:
 * - `incoming(call: IncomingCall)` for each call ringing on this device, 1:1 or group
 * - `missed(callId, reason, info)` when one stopped ringing unanswered, or was offered while
 *   this device was offline (`reason` is `offline`, `remote`, or the peer's terminate reason)
 * - `endedElsewhere(callId, outcome, info)` when another of your devices answered (`accepted`)
 *   or declined (`rejected`) it
 * - `groupCallNotice(notice: GroupCallNotice)` when a group call started in one of your groups
 * - `voiceChatStarted(info)` wave voice chat (lightweight tanpa joinable); jangan accept, tunggu invite joinable
 * - `error(error)`
 */
export class CallManager extends EventEmitter {
    sock;
    engine;
    calls = new Map();
    pending = new Map();
    offerMeta = new Map();
    /** Ringing calls an `accept()` is in flight for. */
    accepting = new Set();
    /** Voice chat grup yang diketahui dari wave/invite, per group jid. */
    knownVoiceChats = new Map();
    startingVoiceChats = new Map();
    destroyed = false;
    untap;
    onConnection;
    onCallEvent;
    queue = Promise.resolve();
    ready;
    createEngineFn;
    engineTimeoutMs;
    setupTimeoutMs;
    ingestTimeoutMs;
    engineFailedAt = 0;
    /**
     * @internal Use `createCallManager`. `createEngine` replaces the WASM engine in tests.
     */
    constructor(sock, options = {}, createEngine) {
        super();
        this.sock = sock;
        this.engineTimeoutMs = options.engineTimeoutMs ?? 30_000;
        this.setupTimeoutMs = options.setupTimeoutMs ?? 45_000;
        this.ingestTimeoutMs = options.ingestTimeoutMs ?? 20_000;
        this.lightweightGroups = new Set();
        this.voiceChatUdpUntil = 0;
        // Voice chat wajib relay UDP: datachannel ke relay WA mati di
        // tengah lagu (~40 detik dari dial, ICE consent freshness
        // libwebrtc tidak dijawab relay), radiocall putus belasan detik
        // setelah play. voiceChatUdpUntil selama ini diset tapi tidak
        // pernah di-wire ke forceUdp, jadi dial tetap datachannel.
        // Jendela waktu menutup setup, flag isVoiceChat di call aktif
        // menutup re-dial relay di tengah lagu yang lebih panjang.
        const forceUdp = options.forceUdp ?? (() => Date.now() < this.voiceChatUdpUntil
            || [...this.calls.values()].some(call => call.isVoiceChat && call.status !== 'ended'));
        const host = createVoipHost(sock, createHybridDialer({ ...options, forceUdp, datachannelDialer: options.dialRelay ?? createNodeDatachannelDialer(options) }), { ...options, lightweightGroups: this.lightweightGroups });
        this.createEngineFn = createEngine
            ? () => Promise.resolve().then(() => createEngine(host))
            : () => loadEngine(this.engineTimeoutMs).then(wasm => {
                forwardEngineLogs(wasm, sock.logger);
                return new wasm.VoipEngine(host);
            });
        this.ready = this.buildEngine();
        // Stanzas are ingested one at a time and in order, like the native client does. The engine's
        // decision on who acks each stanza goes back to Baileys.
        this.untap = tapCallStanzas(sock, stanza => {
            const decision = this.queue.then(() => this.ingest(stanza), () => this.ingest(stanza));
            // A failure is reported, falls back to Baileys' ack and never blocks the stanzas after it.
            const settled = decision.catch(error => {
                this.reportError(error);
                return 'baileys';
            });
            // Ack boleh generik setelah timeout ingest, tapi stanza
            // berikutnya tidak boleh masuk engine selagi ingest lama
            // masih jalan di dalam engine: ingest konkuren bikin state
            // roster/rekey desync pas churn peserta ramai. Antrean
            // menunggu ingest lama benar-benar settle (dibatasi satu
            // jendela timeout lagi biar tidak wedge selamanya).
            this.queue = settled.then(() => Promise.race([
                Promise.resolve(this.ingestEnginePromise).catch(() => { }),
                new Promise(resolve => setTimeout(resolve, 90_000).unref?.())
            ]));
            return settled;
        });
        this.onConnection = update => {
            if (update.connection !== 'close')
                return;
            for (const call of this.calls.values())
                call.connectionLost();
            this.pending.clear();
            this.accepting.clear();
            this.knownVoiceChats.clear();
            try {
                this.engine?.disconnect();
            }
            catch {
                // Engine already gone; calls force-end locally via connectionLost().
            }
        };
        this.onCallEvent = events => {
            for (const event of events) {
                if (event.status === 'ringing')
                    this.calls.get(event.id)?.ringing();
            }
        };
        sock.ev.on('connection.update', this.onConnection);
        sock.ev.on('call', this.onCallEvent);
    }
    /** Calls currently set up or in progress, by call id. */
    get active() {
        return this.calls;
    }
    /** Calls ringing on this device, by call id. */
    get ringing() {
        return this.pending;
    }
    get(callId) {
        return this.calls.get(callId);
    }
    buildEngine() {
        const ready = withTimeout(this.createEngineFn(), this.engineTimeoutMs, 'starting the VoIP engine')
            .then(created => (this.engine = created));
        ready.catch(error => {
            this.engineFailedAt = Date.now();
            this.reportError(error);
        });
        return ready;
    }
    /**
     * The engine, rebuilding it after a failed start. Previously one failed WASM load left
     * `ready` rejected forever, so every later call on this manager failed the same way.
     */
    async ensureEngine() {
        try {
            return await this.ready;
        }
        catch (error) {
            if (this.destroyed)
                throw new Error('CallManager was destroyed');
            // Cooldown so a burst of stanzas cannot storm engine rebuilds.
            if (Date.now() - this.engineFailedAt < 5_000)
                throw error;
            this.engine = undefined;
            this.ready = this.buildEngine();
            return this.ready;
        }
    }
    /**
     * Calls `jid` (a PN or LID user jid). Resolves once the offer was sent, with the call in
     * `Offering`; wait for `Active` with `entersState(call, CallStatus.Active, 30_000)`.
     */
    async place(jid, options = {}) {
        const engine = await this.ensureEngine();
        return this.track(engine.call(jid, !!options.video, options.fps), 'outgoing', 'direct', options);
    }
    /**
     * Starts a group call. `targets` is either a list of user jids (two or more, or one with
     * `options.group`) or a group jid (`...@g.us`), which rings every member of that group.
     */
    async placeGroupCall(targets, options = {}) {
        const voiceChat = !!(options.voiceChat || options.lightweight);
        if (options.voiceChat && options.video)
            throw new Error('Voice chat cannot be started with video');
        if (Array.isArray(targets) && targets.length + 1 > GROUP_CALL_MAX_PARTICIPANTS)
            throw new Error(`Group has ${targets.length + 1} participants; calls are limited to ${GROUP_CALL_MAX_PARTICIPANTS}`);
        if (options.voiceChat && !Array.isArray(targets) && !(options.group || typeof targets === 'string'))
            throw new Error('Voice chat requires a group jid');
        if (voiceChat && !options._lwWrapped) {
            this.voiceChatUdpUntil = Date.now() + 180_000;
            return this.withLightweightOffer(options.group || (typeof targets === 'string' ? targets : '*'), () => this.placeGroupCall(targets, { ...options, lightweight: true, voiceChat: true, video: false, _lwWrapped: true }));
        }
        if (options.autoVoiceChat && typeof targets === 'string' && !options.video && !options._lwWrapped) {
            const meta = await withTimeout(this.sock.groupMetadata(targets), this.ingestTimeoutMs, 'fetching group metadata for group call');
            const count = meta?.participants?.length;
            if (typeof count === 'number' && count > GROUP_CALL_MAX_PARTICIPANTS)
                throw new Error(`Group has ${count} participants; calls are limited to ${GROUP_CALL_MAX_PARTICIPANTS}`);
            if (typeof count === 'number' && count > resolveGroupCallLimit(this.sock))
                return this.placeGroupCall(targets, { ...options, voiceChat: true, linkFallback: false, _groupMeta: meta });
            options = { ...options, _groupMeta: meta };
        }
        if (Array.isArray(targets) && options.autoVoiceChat && targets.length + 1 > resolveGroupCallLimit(this.sock) && !voiceChat)
            throw new Error(`Cannot call ${targets.length + 1} participants; group calls are limited to ${resolveGroupCallLimit(this.sock)}`);
        const engine = await this.ensureEngine();
        const video = !voiceChat && !!options.video;
        // rz11: groupCallById (offer hanya dengan group jid) ditolak server pada
        // sebagian akun: respons call service tanpa atribut integer group-call
        // ("missing group-call integer attribute"). Jalur yang stabil: offer group ditujukan ke <call-id>@call dengan daftar
        // peserta eksplisit di <group_info>. Jadi string group jid diterjemahkan
        // dulu ke peserta grup, lalu engine.groupCall(targets, group).
        let placing;
        if (typeof targets === 'string' && !options.byId) {
            const meta = options._groupMeta || await withTimeout(this.sock.groupMetadata(targets), this.ingestTimeoutMs, 'fetching group metadata for group call');
            const me = (this.sock.user?.id || '').split(':')[0];
            const meLid = (this.sock.authState?.creds?.me?.lid || '').split(':')[0];
            const seenUsers = new Set();
            const members = (meta.participants || [])
                .map(part => part.id || part.lid || part.jid)
                .filter(id => {
                    if (!id || id.startsWith(me + '@') || (meLid && id.startsWith(meLid + '@')))
                        return false;
                    // Drop hosted/device-99 and non-user jids; dedupe per account.
                    const [userPart, server] = id.split('@');
                    const [user, device] = (userPart || '').split(':');
                    if (!user || device === '99' || server === 'hosted' || server === 'hosted.lid')
                        return false;
                    if (server !== 's.whatsapp.net' && server !== 'lid')
                        return false;
                    const key = `${user}@${server}`;
                    if (seenUsers.has(key))
                        return false;
                    seenUsers.add(key);
                    return true;
                })
                // WhatsApp group calls cap at 32 participants; ringing hundreds
                // makes the server reject the offer outright.
                .slice(0, options.maxRing ?? 31);
            if (!members.length)
                throw new Error('Group call: no participant to ring');
            placing = engine.groupCall(members, targets, video, options.fps);
        }
        else {
            placing = typeof targets === 'string'
                ? engine.groupCallById(targets, video, options.fps)
                : engine.groupCall(targets, options.group, video, options.fps);
        }
        try {
            return await this.track(placing, 'outgoing', 'group', options);
        }
        catch (error) {
            // Baileys issue #3073: sebagian akun ditolak server dengan error 427;
            // rz11: pola yang sama muncul sebagai missing group-call integer attribute.
            // rz12: fallback otomatis (opt-out linkFallback:false) — server menolak
            // offer langsung pada sebagian akun; call link + bot join adalah jalan
            // yang terbukti bisa, link dikirim ke grup.
            if (options.linkFallback === false || typeof targets !== 'string' || !/rejected with error 427|missing group-call integer attribute/.test(error?.message)) {
                throw error;
            }
            const link = await this.createCallLink(video ? 'video' : 'audio');
            const call = await this.joinCallLink(link.url, options);
            call.link = link.url;
            await this.sock.sendMessage(targets, { text: link.url });
            return call;
        }
    }
    async withLightweightOffer(group, run) {
        this.lightweightGroups.add(group);
        try { return await run(); }
        finally { this.lightweightGroups.delete(group); }
    }
    async startVoiceChat(targets, options = {}) {
        const group = options.group || (typeof targets === 'string' ? targets : undefined);
        // Radiocall 2026-12-24 tut-tut: dua request lagu berurutan masuk
        // selagi lagu pertama masih disiapkan, session belum ada, dua
        // handler sama-sama startVoiceChat grup yang sama. Offer kedua
        // nabrak voice chat yang baru dibuat offer pertama (explicit
        // 412, by-id ack error 207, start-ok tapi tidak pernah active,
        // peserta dengar tut-tut). Start per grup sekarang dedupe:
        // pemanggil bersamaan menerima promise/call yang sama.
        if (!group) return this.startVoiceChatOnce(targets, options);
        const starting = this.startingVoiceChats.get(group);
        if (starting) {
            voiceChatLog({ event: 'start-dedupe', groupJid: group });
            return starting;
        }
        const promise = this.startVoiceChatOnce(targets, options);
        this.startingVoiceChats.set(group, promise);
        try { return await promise; }
        finally { if (this.startingVoiceChats.get(group) === promise) this.startingVoiceChats.delete(group); }
    }
    async startVoiceChatOnce(targets, options = {}) {
        this.voiceChatUdpUntil = Date.now() + 180_000;
        const group = options.group || (typeof targets === 'string' ? targets : undefined);
        // Voice chat grup sudah jalan (orang lain yang mulai): join yang
        // itu, jangan bikin offer baru yang bisa jadi banner kedua.
        // Invite joinable yang sudah pending langsung di-accept; wave
        // yang baru datang ditunggu invite-nya sebentar. Wave lama /
        // tidak ada invite: lanjut attempts di bawah, offer lightweight
        // ke peserta grup yang sama adalah jalur join sisanya.
        if (group && options.joinExisting !== false) {
            const known = this.knownVoiceChats.get(group);
            const waitMs = options.joinWaitMs ?? (known && Date.now() - known.at < 600_000 ? 3_000 : 0);
            try {
                const joined = await this.joinVoiceChat(group, { ...options, waitMs });
                if (joined) {
                    voiceChatLog({ event: 'join-existing-ok', groupJid: group, callId: joined.id });
                    return joined;
                }
            } catch (error) {
                voiceChatLog({ event: 'join-existing-fallback', groupJid: group, error: error?.message || String(error) });
            }
        }
        const base = { ...options, lightweight: true, voiceChat: true, video: false, linkFallback: false };
        const attempts = [];
        let size = 0;
        if (group && Array.isArray(targets)) {
            try {
                const meta = await withTimeout(this.sock.groupMetadata(group), this.ingestTimeoutMs, 'fetching group metadata for voice chat');
                size = meta.participants?.length || 0;
            } catch {}
        }
        if (group && size > 32) attempts.push(['by-id', () => this.placeGroupCall(group, { ...base, byId: true })]);
        attempts.push(['explicit', () => this.placeGroupCall(targets, base)]);
        // Grup kecil: members (daftar peserta eksplisit, jalur stabil)
        // sebelum by-id. Log 2026-12-24 size=3: explicit 412 lalu
        // by-id start-ok ack error 207 tapi tidak pernah active dan
        // members tidak pernah dicoba karena by-id dianggap sukses.
        if (group && Array.isArray(targets)) attempts.push(['members', () => this.placeGroupCall(group, { ...base, byId: false })]);
        if (group && size <= 32) attempts.push(['by-id', () => this.placeGroupCall(group, { ...base, byId: true })]);
        if (group && options.linkFallback !== false) attempts.push(['link', async () => {
            const link = await this.createCallLink(options.video ? 'video' : 'audio');
            const call = await this.joinCallLink(link.url, options);
            call.link = link.url;
            await this.sock.sendMessage(group, { text: link.url });
            return call;
        }]);
        let lastError;
        for (const [mode, run] of attempts) {
            try {
                const call = await run();
                // Start-ok belum tentu hidup: attempt bisa ended sesaat
                // setelah offer (tut-tut di peserta) dan dulu langsung
                // dikembalikan, fallback berikutnya tidak pernah jalan.
                // Tunggu grace singkat: active langsung lolos, ended di
                // grace lanjut attempt berikutnya, masih offering setelah
                // grace dikembalikan apa adanya (menunggu peserta join
                // banner itu sah, plugin yang menunggu active).
                if (await this.endedEarly(call, options.endedGraceMs ?? 8_000)) {
                    lastError = new Error(`group offer rejected with error 412: voice chat ${mode} ended early`);
                    voiceChatLog({ event: 'start-ended-early', mode, groupJid: group, size, callId: call.id, endReason: call.state?.endReason });
                    continue;
                }
                voiceChatLog({ event: 'start-ok', mode, groupJid: group, size, callId: call.id });
                return call;
            } catch (error) {
                lastError = error;
                voiceChatLog({ event: 'start-error', mode, groupJid: group, size, error: error?.message || String(error) });
                if (!/group offer rejected with error 4\d\d|rejected with error (411|412|427)|missing group-call integer attribute|calls are limited to/.test(error?.message || '')) throw error;
            }
        }
        throw lastError;
    }
    async endedEarly(call, graceMs) {
        if (!graceMs || call.status === 'active') return false;
        if (call.status === 'ended') return true;
        return new Promise(resolve => {
            const timer = setTimeout(() => { cleanup(); resolve(call.status === 'ended'); }, graceMs);
            const onState = (_old, next) => {
                if (next.status === 'ended') { cleanup(); resolve(true); }
                else if (next.status === 'active') { cleanup(); resolve(false); }
            };
            const cleanup = () => { clearTimeout(timer); call.off('stateChange', onState); };
            call.on('stateChange', onState);
        });
    }
    async joinGroupCall(callId, options = {}) {
        const incoming = this.pending.get(callId);
        if (!incoming) throw new Error('Voice chat belum bisa di-join: tunggu invite joinable (ping bot dari dalam voice chat)');
        if (incoming.isVoiceChat && !incoming.joinable) throw new Error('Wave voice chat tidak bisa di-accept (403); tunggu invite joinable');
        return incoming.accept(options);
    }
    /** Info voice chat grup yang diketahui (wave/invite terakhir), atau null. */
    getVoiceChat(groupJid) {
        const known = this.knownVoiceChats.get(groupJid);
        const pending = [...this.pending.values()].find(i => i.isVoiceChat && i.joinable && i.groupJid === groupJid);
        if (!known && !pending) return null;
        return { groupJid, callId: pending?.id || known?.callId, creator: known?.creator, joinable: !!pending, at: known?.at };
    }
    /**
     * Join voice chat grup yang sudah aktif. Urutan: call aktif grup itu
     * dikembalikan apa adanya; invite joinable pending di-accept; dengan
     * waitMs, invite joinable yang datang dalam jendela itu ditunggu.
     * Wave saja (lightweight tanpa joinable) tidak bisa di-accept (403),
     * jadi tanpa invite hasilnya null dan pemanggil yang memutuskan
     * fallback (mis. startVoiceChat offer lightweight ke peserta).
     */
    async joinVoiceChat(groupJid, options = {}) {
        const active = [...this.calls.values()].find(c => c.groupJid === groupJid && c.status !== 'ended');
        if (active) return active;
        const pending = [...this.pending.values()].find(i => i.isVoiceChat && i.joinable && i.groupJid === groupJid);
        if (pending) return pending.accept(options);
        const waitMs = options.waitMs ?? 0;
        if (!waitMs) return null;
        return new Promise(resolve => {
            const timer = setTimeout(() => { cleanup(); resolve(null); }, waitMs);
            const onIncoming = incoming => {
                if (!incoming.isVoiceChat || !incoming.joinable || incoming.groupJid !== groupJid) return;
                cleanup();
                incoming.accept(options).then(resolve, () => resolve(null));
            };
            const cleanup = () => { clearTimeout(timer); this.off('incoming', onIncoming); };
            this.on('incoming', onIncoming);
        });
    }
    /**
     * Joins a call link (`https://call.whatsapp.com/<media>/<token>` or the bare token). Resolves
     * once WhatsApp accepted the join, in `Waiting` while an admin has to admit you, then `Active`.
     */
    async joinCallLink(link, options = {}) {
        const engine = await this.ensureEngine();
        const media = linkMedia(link) ?? options.media ?? (options.video ? 'video' : 'audio');
        return this.track(engine.callLink(link, media, !!options.video, options.fps), 'outgoing', 'group', options);
    }
    /** Creates a reusable call link. */
    async createCallLink(media = 'audio') {
        const engine = await this.ensureEngine();
        return (await engine.createCallLink(media));
    }
    /** Looks a call link up without joining it: who made it and whether it has a waiting room. */
    async previewCallLink(link, media) {
        const engine = await this.ensureEngine();
        return (await engine.previewCallLink(link, linkMedia(link) ?? media ?? 'audio'));
    }
    /** @internal */
    async accept(incoming, options) {
        if (incoming.isVoiceChat && !incoming.joinable) throw new Error('Wave voice chat tidak bisa di-accept (403); tunggu invite joinable');
        if (incoming.isVoiceChat) this.voiceChatUdpUntil = Date.now() + 180_000;
        const engine = await this.ensureEngine();
        if (!this.pending.has(incoming.id) || this.accepting.has(incoming.id)) {
            throw new Error(`Call ${incoming.id} is not ringing`);
        }
        // Checked here, before the engine starts answering, so the offer stays ringing to answer as voice.
        if (options.video && !incoming.isVideo) {
            throw new Error(`Call ${incoming.id} is a voice call; answer it without video, then startVideo()`);
        }
        // Claimed while the engine answers, so a second accept() or a reject() cannot race it. Once the
        // engine has started answering, a failure can have used up the offer, so it stops ringing here.
        this.accepting.add(incoming.id);
        try {
            const call = await this.track(engine.accept(incoming.id, !!options.video, options.fps), 'incoming', incoming.isGroup ? 'group' : 'direct', { ...options, lightweight: incoming.isVoiceChat, group: incoming.groupJid });
            this.pending.delete(incoming.id);
            voiceChatLog({ event: 'accept-ok', callId: incoming.id, lightweight: incoming.lightweight, joinable: incoming.joinable });
            return call;
        }
        catch (error) {
            this.pending.delete(incoming.id);
            voiceChatLog({ event: 'accept-error', callId: incoming.id, error: error?.message || String(error) });
            throw error;
        }
        finally {
            this.accepting.delete(incoming.id);
        }
    }
    /** @internal */
    async reject(callId, from, creator) {
        const engine = await this.ensureEngine();
        if (this.accepting.has(callId))
            throw new Error(`Call ${callId} is being accepted`);
        const retained = this.pending.delete(callId);
        if (retained) {
            await withTimeout(engine.reject(callId), this.setupTimeoutMs, 'rejecting call');
        }
        else {
            await withTimeout(engine.rejectCall(callId, from, creator), this.setupTimeoutMs, 'rejecting call');
        }
    }
    /** Hangs up every call and stops listening to the socket. */
    async destroy() {
        if (this.destroyed)
            return;
        this.destroyed = true;
        if (managersBySock.get(managerKey(this.sock)) === this)
            managersBySock.delete(managerKey(this.sock));
        this.untap();
        this.sock.ev.off('connection.update', this.onConnection);
        this.sock.ev.off('call', this.onCallEvent);
        await Promise.allSettled([...this.calls.values()].map(call => call.hangup()));
        this.pending.clear();
        this.accepting.clear();
        try {
            this.engine?.disconnect();
        }
        catch {
            // Already disconnected.
        }
    }
    /** Emits `error` when someone listens, otherwise logs through the socket's logger. */
    reportError(error) {
        if (this.listenerCount('error'))
            this.emit('error', error);
        else
            this.sock.logger?.error({ err: error }, 'baileys-voip: call handling failed');
    }
    async track(creating, direction, kind, options) {
        let created;
        try {
            created = await withTimeout(creating, this.setupTimeoutMs, 'setting up call (offer/accept)');
        }
        catch (error) {
            // Radiocall 2026-12-24: setup voice chat lewat 45 detik (roster
            // komunitas + dial relay UDP lambat) tapi call-nya akhirnya
            // active juga. Dulu timeout langsung throw dan call telat itu
            // di-terminate sebagai orphan, plugin sudah lapor gagal padahal
            // voice chat jalan. Sekarang timeout dikasih grace satu kali
            // setupTimeoutMs lagi: kalau creating resolve di grace, call
            // dipakai normal; orphan cuma di-terminate setelah grace habis.
            if (!/^Timed out after \d+ms: setting up call/.test(error?.message || '')) {
                Promise.resolve(creating).then(late => late?.terminate?.()).catch(() => { });
                throw error;
            }
            voiceChatLog({ event: 'setup-timeout-grace', kind, lightweight: !!options.lightweight, graceMs: this.setupTimeoutMs });
            created = await withTimeout(creating, this.setupTimeoutMs, 'setting up call (offer/accept) grace').catch(() => null);
            if (!created) {
                Promise.resolve(creating).then(late => late?.terminate?.()).catch(() => { });
                throw error;
            }
            voiceChatLog({ event: 'setup-late-ok', kind, lightweight: !!options.lightweight, callId: created.id });
        }
        if (this.destroyed) {
            // destroy() hung up the calls it knew of; this one finished setting up after that.
            await created.terminate().catch(() => { });
            throw new Error('CallManager was destroyed');
        }
        const call = new Call(created, direction, { kind, video: !!options.video });
        call.isVoiceChat = !!options.lightweight;
        call.groupJid = options.group || options.groupJid;
        if (call.isVoiceChat) this.voiceChatUdpUntil = Date.now() + 180_000;
        this.calls.set(call.id, call);
        call.on('ended', () => {
            this.calls.delete(call.id);
            voiceChatLog({ event: 'call-ended', callId: call.id, kind, endReason: call.state?.endReason });
        });
        call.refresh();
        return call;
    }
    async ingest(stanza) {
        try {
            const node = await decodeBinaryNode(Buffer.from(stanza));
            for (const c of Array.isArray(node?.content) ? node.content : []) {
                if (c.tag === 'offer' && c.attrs?.['call-id']) {
                    const kids = Array.isArray(c.content) ? c.content : [];
                    const silenceReason = kids.find(k => k.tag === 'silence')?.attrs?.reason;
                    const meta = {
                        lightweight: c.attrs.lightweight === '1' || silenceReason === 'vc_init' || silenceReason === 'vc_wave_all',
                        joinable: c.attrs.joinable === '1',
                        wave: silenceReason === 'vc_wave_all',
                        silenceReason,
                        groupJid: c.attrs['group-jid'],
                        creator: c.attrs['call-creator']
                    };
                    this.offerMeta.delete(c.attrs['call-id']);
                    this.offerMeta.set(c.attrs['call-id'], meta);
                    while (this.offerMeta.size > 128)
                        this.offerMeta.delete(this.offerMeta.keys().next().value);
                    if (meta.lightweight) voiceChatLog({ event: 'offer-stanza', callId: c.attrs['call-id'], ...meta });
                }
            }
        } catch {}
        const engine = await this.ensureEngine();
        // One wedged stanza (hung host callback) must not stall the serial queue and every
        // offer/accept/terminate behind it. On timeout we ack generically and drop the late
        // result instead of dispatching it out of order. The queue still waits for the engine
        // ingest itself to settle (see tapCallStanzas), so stanzas never ingest concurrently.
        const engineIngest = Promise.resolve().then(() => engine.ingest(stanza));
        this.ingestEnginePromise = engineIngest;
        const ingested = await withTimeout(engineIngest, this.ingestTimeoutMs, 'processing call stanza').catch(error => {
            voiceChatLog({ event: 'ingest-timeout', error: error?.message || String(error) });
            throw error;
        });
        const ack = ingested.ack === 'engine' ? 'handled' : 'baileys';
        if (this.destroyed)
            return ack;
        // Notices first, then the stanza's own call, then controls that waited for it. The engine
        // has decided the ack by now, so a throwing listener is reported without changing it.
        const noticed = new Set();
        for (const notice of ingested.notices) {
            noticed.add(notice.call_id);
            this.announce(() => this.notice(notice));
        }
        const { call } = ingested;
        if (call)
            this.announce(() => this.dispatch(call, noticed));
        for (const control of ingested.controls)
            this.announce(() => this.dispatch(control, noticed));
        return ack;
    }
    announce(deliver) {
        try {
            deliver();
        }
        catch (error) {
            this.reportError(error);
        }
    }
    notice(notice) {
        this.pending.delete(notice.call_id);
        const info = { from: notice.from, timestamp: notice.timestamp };
        if (notice.type === 'missed')
            this.emit('missed', notice.call_id, notice.reason, info);
        else
            this.emit('endedElsewhere', notice.call_id, notice.outcome, info);
    }
    dispatch(wire, noticed) {
        const action = wire.action;
        const call = this.calls.get(action.call_id);
        if (call) {
            call.signal(action);
            return;
        }
        switch (action.type) {
            case 'offer': {
                if (wire.offline)
                    return;
                const meta = this.offerMeta.get(action.call_id) || {};
                this.offerMeta.delete(action.call_id);
                const incoming = new IncomingCall(this, wire, meta);
                if (meta.lightweight && !meta.joinable) {
                    if (incoming.groupJid) this.knownVoiceChats.set(incoming.groupJid, { callId: action.call_id, creator: action.call_creator, joinable: false, at: Date.now() });
                    voiceChatLog({ event: 'wave', callId: action.call_id, groupJid: incoming.groupJid, wave: !!meta.wave });
                    this.emit('voiceChatStarted', { callId: action.call_id, creator: action.call_creator, groupJid: incoming.groupJid, lightweight: true, joinable: false, isVoiceChat: true, wave: !!meta.wave, silenceReason: meta.silenceReason, incoming });
                    return;
                }
                this.pending.set(action.call_id, incoming);
                if (meta.lightweight && incoming.groupJid) this.knownVoiceChats.set(incoming.groupJid, { callId: action.call_id, creator: action.call_creator, joinable: true, at: Date.now() });
                if (meta.lightweight) voiceChatLog({ event: 'invite', callId: action.call_id, groupJid: incoming.groupJid, joinable: true, listeners: this.listenerCount('incoming') });
                this.emit('incoming', incoming);
                return;
            }
            case 'offer_notice':
                this.emit('groupCallNotice', {
                    callId: action.call_id,
                    creator: action.call_creator,
                    from: wire.from,
                    isVideo: !!action.is_video,
                    isGroup: !!action.is_group
                });
                return;
            case 'terminate':
            case 'reject':
                for (const [group, known] of this.knownVoiceChats) if (known.callId === action.call_id) this.knownVoiceChats.delete(group);
                // The engine reports unanswered calls as notices; this covers anything it did not.
                if (this.pending.delete(action.call_id) && !noticed.has(action.call_id)) {
                    this.emit('missed', action.call_id, action.reason ?? 'remote', { from: wire.from, timestamp: wire.timestamp });
                }
        }
    }
}
/** One live manager per socket: a second tap would silently starve the first manager. */
const managersBySock = new WeakMap();
function managerKey(sock) { return sock?.ws || sock; }
export function createCallManager(sock, options) {
    sock.logger?.info?.(`baileys-voip: @rennzsync/baileys ${VOIP_VERSION} createCallManager`);
    const key = managerKey(sock);
    const existing = managersBySock.get(key);
    if (existing && !existing.destroyed) {
        sock.logger?.warn?.('baileys-voip: createCallManager called twice for one socket; returning the existing manager');
        return existing;
    }
    const manager = new CallManager(sock, options);
    managersBySock.set(key, manager);
    return manager;
}
