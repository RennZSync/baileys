import { EventEmitter } from 'node:events';
import { CallReceiver } from './receiver.js';
import { VideoPlayer } from './video-player.js';
import { VideoReceiver } from './video-receiver.js';
import { withTimeout } from './util.js';
export var CallStatus;
(function (CallStatus) {
    /** Outgoing: the offer is out, no device is ringing yet. */
    CallStatus["Offering"] = "offering";
    /** Outgoing: the peer's devices are ringing. */
    CallStatus["Ringing"] = "ringing";
    /** Call link: waiting in the waiting room for an admin to admit us. */
    CallStatus["Waiting"] = "waiting";
    /** Answered; the media relay is being set up. */
    CallStatus["Connecting"] = "connecting";
    /** Media flows. */
    CallStatus["Active"] = "active";
    CallStatus["Ended"] = "ended";
})(CallStatus || (CallStatus = {}));
const userOf = (jid) => jid.replace(/:\d+@/, '@');
/**
 * A WhatsApp call: 1:1 or group, voice or video. Mirrors discord.js' VoiceConnection: a status with
 * `stateChange`, a player subscription for outgoing audio (and video) and a receiver for incoming
 * media.
 *
 * Events:
 * - `stateChange(oldState, newState)`, and one event per status name with the same arguments
 * - `error(error)`, `debug(event)` for every engine event
 * - video: `videoUpgradeRequest(jid)` when the peer asks to turn video on (answer with
 *   `acceptVideo()`), `peerVideo(state, jid)` when a peer's video state changes,
 *   `keyframeNeeded()` when the engine wants an IDR from us
 * - group: `rosterUpdate(roster)`, `participantJoin(participant)`, `participantLeave(participant)`,
 *   `handRaised(jid, raised)`, `reaction(reaction)`, `screenShare(jid, state)`,
 *   `waitingRoom(room)`
 */
export class Call extends EventEmitter {
    wasm;
    direction;
    receiver;
    /** Incoming video, per sender. Also reachable as `call.receiver.video(jid)`. */
    videoReceiver;
    current;
    player;
    videoPlayer;
    /** Identity of the current subscription of each kind, so a stale handle cannot detach a newer one. */
    audioSubscription;
    videoSubscription;
    framesDropped = 0;
    videoFramesDropped = 0;
    localHangup = false;
    hangingUp;
    peerReason;
    mediaClose;
    lostConnection = false;
    lostTimer;
    eventsDrained = false;
    sendingVideo;
    /**
     * Bumped by stopVideo(), so a start that completes after a stop leaves video off. A start that
     * fails changes nothing, so it cannot cancel an earlier start.
     */
    videoStops = 0;
    /**
     * Video starts and stops reach the engine one at a time, in call order. A start can wait on the
     * engine (a group call's lock), and a stop that overtook it would leave the engine sending.
     */
    videoQueue = Promise.resolve();
    grouped;
    /** Connected participants of the last roster, by user jid. */
    connected = new Map();
    sink = {
        ready: () => this.current.status === CallStatus.Active,
        writeFrame: frame => {
            try {
                if (!this.wasm.pushPcm(frame))
                    this.framesDropped++;
            }
            catch {
                // A throwing engine must not kill the player's tick loop.
                this.framesDropped++;
            }
        }
    };
    videoSink = {
        ready: () => this.current.status === CallStatus.Active && this.sendingVideo,
        writeVideoFrame: frame => {
            try {
                if (!this.wasm.pushVideo(frame.data, frame.timestamp >>> 0))
                    this.videoFramesDropped++;
            }
            catch {
                this.videoFramesDropped++;
            }
        }
    };
    /** @internal */
    constructor(wasm, direction, options = {}) {
        super();
        this.wasm = wasm;
        this.direction = direction;
        this.grouped = options.kind === 'group';
        this.sendingVideo = options.video ?? false;
        this.videoReceiver = new VideoReceiver({ requestKeyframe: () => this.wasm.requestPeerKeyframe(true) });
        this.receiver = new CallReceiver(() => this.peer, this.videoReceiver);
        this.current = { status: direction === 'outgoing' ? CallStatus.Offering : CallStatus.Connecting };
        // Pumps must never surface as unhandled rejections (they can crash the bot process);
        // a dead pump ends the call through the normal path instead.
        void this.pumpEvents().catch(error => this.pumpFailed(error));
        void this.pumpAudio().catch(error => this.pumpFailed(error));
        void this.pumpVideo().catch(error => this.pumpFailed(error));
        void Promise.resolve(this.wasm.waitEnded()).then(() => this.refresh(), () => this.refresh());
    }
    get id() {
        return this.wasm.id;
    }
    /**
     * The other side: the answering device (or the user, before one answered) of a 1:1 call, and
     * `<call-id>@call` for a group call.
     */
    get peer() {
        return this.wasm.peer;
    }
    /** Who started the call. */
    get creator() {
        return this.wasm.creator;
    }
    get kind() {
        if (!this.grouped && this.wasm.groupState() !== undefined)
            this.grouped = true;
        return this.grouped ? 'group' : 'direct';
    }
    get isGroup() {
        return this.kind === 'group';
    }
    get state() {
        return this.current;
    }
    get status() {
        return this.current.status;
    }
    get muted() {
        return this.wasm.isMuted();
    }
    /** True while we send video. */
    get videoEnabled() {
        return this.sendingVideo;
    }
    /** WhatsApp's video state of each direction, or undefined once the call ended. */
    get videoStates() {
        return this.wasm.videoStates();
    }
    /** @internal The media engine's counters as a debug string, for diagnostics. Not a stable format. */
    get mediaStats() {
        return this.wasm.mediaStats();
    }
    /** Roster, waiting room, raised hands and screen shares. Undefined for a 1:1 call. */
    get groupState() {
        return this.wasm.groupState();
    }
    /** Everyone connected to a group call (you included), from the latest roster. Empty for a 1:1 call. */
    get participants() {
        return (this.groupState?.snapshot?.participants ?? []).filter(participant => participant.state === 'connected');
    }
    /** The waiting room of a call-link call, when it has one. */
    get waitingRoom() {
        return this.groupState?.waitingRoom ?? undefined;
    }
    subscribe(player) {
        const subscription = {};
        if (player instanceof VideoPlayer) {
            this.videoPlayer?.unsubscribe(this.videoSink);
            this.videoPlayer = player;
            this.videoSubscription = subscription;
            player.subscribe(this.videoSink);
            return {
                player,
                unsubscribe: () => {
                    if (this.videoSubscription !== subscription)
                        return;
                    player.unsubscribe(this.videoSink);
                    this.videoPlayer = undefined;
                    this.videoSubscription = undefined;
                }
            };
        }
        this.player?.unsubscribe(this.sink);
        this.player = player;
        this.audioSubscription = subscription;
        player.subscribe(this.sink);
        return {
            player,
            unsubscribe: () => {
                if (this.audioSubscription !== subscription)
                    return;
                player.unsubscribe(this.sink);
                this.player = undefined;
                this.audioSubscription = undefined;
            }
        };
    }
    /** Mutes the microphone side and tells the other side, like the mute button in the app. */
    async setMuted(muted) {
        await this.wasm.setMuted(muted);
    }
    /**
     * Turns our video on. In a 1:1 call this asks the peer to upgrade to video; in a group call
     * whose media is video it starts sending. Frames come from the subscribed VideoPlayer.
     */
    async startVideo(options = {}) {
        const stops = this.videoStops;
        await this.queueVideo(() => this.wasm.startVideo(this.fps(options)));
        this.videoStarted(stops);
    }
    /** Accepts the peer's request to upgrade to video (`videoUpgradeRequest`), sending ours too. */
    async acceptVideo(options = {}) {
        const stops = this.videoStops;
        await this.queueVideo(() => this.wasm.acceptVideo(this.fps(options)));
        this.videoStarted(stops);
    }
    /** Turns our video back on after `stopVideo()` in a call that is already video. */
    async resumeVideo(options = {}) {
        const stops = this.videoStops;
        await this.queueVideo(() => this.wasm.resumeVideo(this.fps(options)));
        this.videoStarted(stops);
    }
    /**
     * The engine turned our video on. A call that ended meanwhile stays without video, and so does
     * one where stopVideo() was called meanwhile.
     */
    videoStarted(stops) {
        if (this.current.status === CallStatus.Ended || stops !== this.videoStops)
            return;
        this.sendingVideo = true;
        this.videoPlayer?.requestKeyframe();
    }
    /** Stops sending video. The other side's video keeps arriving. */
    async stopVideo() {
        this.videoStops++;
        this.sendingVideo = false;
        await this.queueVideo(() => this.wasm.stopVideo());
    }
    /** Runs `op` after every video start or stop called before it, whether those succeeded or not. */
    queueVideo(op) {
        const run = this.videoQueue.then(op, op);
        this.videoQueue = run.then(() => { }, () => { });
        return run;
    }
    /** Re-sends a video upgrade request the peer has not answered yet. */
    async reRequestVideoUpgrade() {
        await this.wasm.reRequestVideoUpgrade();
    }
    /** Rotation of our camera in quarter turns clockwise (0 to 3). */
    async setVideoOrientation(quarterTurns) {
        await this.wasm.setVideoOrientation(quarterTurns);
    }
    /** Asks the other side (every video sender, in a group) for a keyframe. Throttled. */
    requestKeyframe() {
        this.wasm.requestPeerKeyframe(true);
    }
    /** Forward error correction on our video in a 1:1 call. On by default. */
    setVideoFec(enabled) {
        this.wasm.setVideoFec(enabled);
    }
    /** Invites `jid` (a user not in the call yet). A 1:1 call becomes a group call. */
    async invite(jid) {
        await this.wasm.inviteParticipant(jid);
        this.grouped = true;
    }
    /** Rings `jid` again, a roster member who is not connected. */
    async ring(jid) {
        await this.wasm.ringParticipant(jid);
    }
    /** Raises (or lowers) our hand in a group call. */
    async raiseHand(raised = true) {
        await this.wasm.setHandRaised(raised);
    }
    /** Sends an emoji reaction in a group call; an empty string removes ours. */
    react(emoji) {
        this.wasm.sendReaction(emoji);
    }
    /** Marks our video as a screen share, or back as camera with `stopScreenShare()`. */
    async startScreenShare(screenShareId) {
        await this.wasm.startScreenShare(screenShareId);
    }
    async stopScreenShare() {
        await this.wasm.stopScreenShare();
    }
    /** Call links: require (or stop requiring) an admin to admit people. */
    async setApprovalRequired(required) {
        await this.wasm.setApprovalRequired(required);
    }
    /** Call links: lets `jid` in from the waiting room. */
    async admit(jid) {
        await this.wasm.admitWaitingUser(jid);
    }
    /** Call links: turns `jid` away from the waiting room. */
    async deny(jid) {
        await this.wasm.denyWaitingUser(jid);
    }
    stats() {
        return {
            codec: 'mlow',
            ...this.wasm.stats(),
            framesDropped: this.framesDropped,
            videoFramesDropped: this.videoFramesDropped
        };
    }
    /** Hangs up (leaves, in a group call). Safe to call more than once, also concurrently. */
    hangup() {
        if (this.current.status === CallStatus.Ended)
            return Promise.resolve();
        this.hangingUp ??= (async () => {
            this.localHangup = true;
            try {
                // Terminate can hang or throw when the socket/engine is already gone; the call
                // must still end locally, or it stays in manager.active forever and every
                // later hangup() replays the same rejected promise.
                await withTimeout(this.wasm.terminate(), 10_000, 'terminating call');
            }
            catch {
                // Local teardown below is the point; the peer gets a terminate on reconnect
                // or times the call out on its side.
            }
            finally {
                this.end({ by: 'local' });
            }
        })();
        return this.hangingUp;
    }
    /** Alias of `hangup()`, for discord.js muscle memory. */
    destroy() {
        return this.hangup();
    }
    /** @internal A signaling stanza for this call arrived. */
    signal(action) {
        // A `busy` or `enc` reject comes from one device; the others keep ringing. In a group call
        // a terminate from one participant only means they left.
        if (!this.isGroup) {
            if (action.type === 'terminate')
                this.peerReason = action.reason ?? 'terminate';
            if (action.type === 'reject' && !action.reason)
                this.peerReason = 'declined';
        }
        else if (action.type === 'terminate' && action.reason === 'group_call_ended') {
            this.peerReason = action.reason;
        }
        this.refresh();
    }
    /** @internal WhatsApp reported the peer's device ringing. */
    ringing() {
        if (this.direction === 'outgoing' && this.current.status === CallStatus.Offering)
            this.setStatus(CallStatus.Ringing);
    }
    /** @internal The socket closed; the engine is ending every call locally. */
    connectionLost() {
        this.lostConnection = true;
        // The engine normally ends the call after disconnect(); if it does not (engine not
        // loaded yet, wedged), force the local end so the call cannot linger as a zombie.
        if (this.current.status !== CallStatus.Ended && !this.lostTimer) {
            this.lostTimer = setTimeout(() => {
                if (this.current.status !== CallStatus.Ended)
                    this.end({ by: 'connection' });
            }, 5_000);
            this.lostTimer.unref?.();
        }
    }
    /** @internal Re-reads the engine's phase. */
    refresh() {
        if (this.current.status === CallStatus.Ended)
            return;
        let phase;
        try {
            phase = this.wasm.phase();
        }
        catch {
            return this.endedByEngine();
        }
        // The engine never moves a group or call-link call to `active`: it has no single media-ready
        // moment. It is up once someone besides us is connected in the roster, and its media (which
        // the engine holds back until the call key is installed) has to flow from then on.
        const groupUp = this.isGroup &&
            (this.groupState?.snapshot?.participants ?? []).filter(participant => participant.state === 'connected').length >
                1;
        if (groupUp && (phase === 'calling' || phase === 'ringing' || phase === 'connecting')) {
            return this.setStatus(CallStatus.Active);
        }
        switch (phase) {
            case 'calling':
                return this.setStatus(this.direction === 'outgoing' ? CallStatus.Offering : CallStatus.Connecting);
            case 'ringing':
                return this.setStatus(this.direction === 'outgoing' ? CallStatus.Ringing : CallStatus.Connecting);
            case 'waiting':
                return this.setStatus(CallStatus.Waiting);
            case 'connecting':
                return this.setStatus(CallStatus.Connecting);
            case 'active':
                // A group call has no single media-ready moment; its roster says who is in.
                return this.setStatus(this.wasm.mediaConnected() || this.isGroup ? CallStatus.Active : CallStatus.Connecting);
            case 'ended':
            case 'idle':
                return this.endedByEngine();
            default:
                // Phase transient/asing selagi churn roster + rekey di
                // voice chat aktif bukan tanda call selesai: tetap
                // Active (setStatus menahan turun ke connecting),
                // cek lagi sebentar. End hanya dari phase ended/idle,
                // terminate beneran, atau event closed yang tidak pulih.
                if (this.isGroup && this.current.status === CallStatus.Active) {
                    if (!this.phaseRecheckTimer) {
                        this.phaseRecheckTimer = setTimeout(() => {
                            this.phaseRecheckTimer = undefined;
                            this.refresh();
                        }, 2_000);
                        this.phaseRecheckTimer.unref?.();
                    }
                    return;
                }
                return this.endedByEngine();
        }
    }
    fps(options) {
        if (options.fps)
            return options.fps;
        const state = this.videoPlayer?.state;
        return state && 'resource' in state ? state.resource.fps : undefined;
    }
    /**
     * The engine says the call is over. The reason comes from what we saw: a local hangup, a peer
     * terminate, a closed socket, or a media failure (which arrives on the event stream, so wait for
     * that stream to drain before blaming the peer).
     */
    endedByEngine() {
        if (this.localHangup)
            return this.end({ by: 'local' });
        if (this.lostConnection)
            return this.end({ by: 'connection' });
        if (this.peerReason)
            return this.end({ by: 'peer', reason: this.peerReason });
        if (this.mediaClose)
            return this.end({ by: 'media', ...this.mediaClose });
        if (!this.eventsDrained) {
            // The event stream ends with the call; this is only a backstop.
            // Jangan paksa drained selagi engine masih hidup (churn
            // roster bikin event numpuk, stream belum habis bukan
            // berarti call selesai): backstop cuma berlaku kalau
            // phase engine memang ended/idle.
            if (!this.drainBackstopTimer) {
                this.drainBackstopTimer = setTimeout(() => {
                    this.drainBackstopTimer = undefined;
                    let phase;
                    try { phase = this.wasm.phase(); } catch { phase = 'ended'; }
                    if (phase === 'ended' || phase === 'idle')
                        this.eventsDrained = true;
                    this.refresh();
                }, 1_000);
                this.drainBackstopTimer.unref?.();
            }
            return;
        }
        this.end({ by: 'peer' });
    }
    setStatus(status) {
        if (this.current.status === status)
            return;
        // Sekali Active jangan turun lagi ke connecting/ringing: roster
        // komunitas yang flap sesaat membuat sink tidak ready, player
        // auto-pause, frame berhenti, lalu voice chat putus tengah lagu.
        // Turun hanya ke Ended.
        if (this.current.status === CallStatus.Active && status !== CallStatus.Ended)
            return;
        const previous = this.current;
        this.current = { status };
        this.emit('stateChange', previous, this.current);
        this.emit(status, previous, this.current);
    }
    pumpFailed(error) {
        this.eventsDrained = true;
        if (this.listenerCount('error'))
            this.emit('error', error instanceof Error ? error : new Error(String(error)));
        this.refresh();
        if (this.current.status !== CallStatus.Ended && !this.localHangup && !this.peerReason && !this.lostConnection)
            this.end({ by: 'media', reason: 'engine-error', detail: error?.message });
    }
    end(reason) {
        if (this.current.status === CallStatus.Ended)
            return;
        clearTimeout(this.lostTimer);
        this.lostTimer = undefined;
        clearTimeout(this.mediaCloseTimer);
        this.mediaCloseTimer = undefined;
        clearTimeout(this.phaseRecheckTimer);
        this.phaseRecheckTimer = undefined;
        clearTimeout(this.drainBackstopTimer);
        this.drainBackstopTimer = undefined;
        const previous = this.current;
        this.current = { status: CallStatus.Ended, endReason: reason };
        this.player?.unsubscribe(this.sink);
        this.player = undefined;
        this.audioSubscription = undefined;
        this.videoPlayer?.unsubscribe(this.videoSink);
        this.videoPlayer = undefined;
        this.videoSubscription = undefined;
        this.sendingVideo = false;
        this.receiver.close();
        this.videoReceiver.close();
        this.emit('stateChange', previous, this.current);
        this.emit(CallStatus.Ended, previous, this.current);
    }
    /** Emits join and leave events against the previous roster's connected set. */
    roster(update) {
        this.grouped = true;
        const next = new Map(update.participants
            .filter(participant => participant.state === 'connected')
            .map(participant => [participant.jid, participant]));
        const previous = this.connected;
        this.connected = next;
        if (next.size > 1 && this.mediaCloseTimer) {
            clearTimeout(this.mediaCloseTimer);
            this.mediaCloseTimer = undefined;
            this.mediaClose = undefined;
        }
        this.emit('rosterUpdate', update);
        for (const [jid, participant] of next) {
            if (!previous.has(jid))
                this.emit('participantJoin', participant);
        }
        for (const [jid, participant] of previous) {
            if (!next.has(jid))
                this.emit('participantLeave', participant);
        }
        this.refresh();
    }
    handle(event) {
        switch (event.type) {
            case 'mediaConnected':
                // Media pulih setelah churn/rekey: batalkan grace end.
                clearTimeout(this.mediaCloseTimer);
                this.mediaCloseTimer = undefined;
                this.mediaClose = undefined;
                this.refresh();
                break;
            case 'closed': {
                const { reason, detail } = event;
                if (reason !== 'local') {
                    this.mediaClose = { reason: reason ?? 'unknown', detail };
                    if (!this.localHangup && !this.peerReason && !this.lostConnection) {
                        // Voice chat grup yang sudah Active: media bisa
                        // closed sesaat pas banyak peserta keluar-masuk
                        // (rekey + relay redial). Jangan langsung keluar
                        // session; kasih grace buat engine reconnect.
                        // Kalau tidak pulih, end tetap jalan di timer.
                        if (this.isGroup && this.current.status === CallStatus.Active && !this.mediaCloseTimer) {
                            this.mediaCloseTimer = setTimeout(() => {
                                this.mediaCloseTimer = undefined;
                                if (this.current.status !== CallStatus.Ended && !this.localHangup && !this.peerReason && !this.lostConnection)
                                    this.end({ by: 'media', ...this.mediaClose });
                            }, 15_000);
                            this.mediaCloseTimer.unref?.();
                        }
                        else if (!this.mediaCloseTimer) {
                            this.end({ by: 'media', ...this.mediaClose });
                        }
                    }
                }
                break;
            }
            case 'relayAllocateFailed':
            case 'relayAllocateTimedOut':
            case 'mediaSetupFailed':
            case 'relayReconnectTimedOut': {
                // An allocation failure carries the relay's status code, a setup failure a reason.
                const { code, reason } = event;
                const detail = code ?? reason;
                // Without an 'error' listener the failure still ends the call through 'closed'.
                if (this.listenerCount('error')) {
                    const suffix = detail === undefined || detail === '' ? '' : ` (${detail})`;
                    this.emit('error', new Error(`call media failed: ${event.type}${suffix}`));
                }
                break;
            }
            case 'videoKeyframeNeeded':
                this.videoPlayer?.requestKeyframe();
                this.emit('keyframeNeeded');
                break;
            case 'peerVideoStateChanged': {
                const { source, state, upgradeRequest } = event;
                this.emit('peerVideo', state, source);
                if (upgradeRequest)
                    this.emit('videoUpgradeRequest', source);
                break;
            }
            case 'groupUpdated':
                this.roster(event.update);
                break;
            case 'waitingRoomUpdated':
                this.grouped = true;
                this.emit('waitingRoom', event.room);
                this.refresh();
                break;
            case 'handRaised': {
                const { participant, raised } = event;
                this.emit('handRaised', participant, raised);
                break;
            }
            case 'screenShareChanged': {
                const { participant, state } = event;
                this.emit('screenShare', participant, state);
                break;
            }
            case 'reaction': {
                const { participant, device, emoji, removed } = event;
                this.emit('reaction', { participant, device, emoji, removed });
                break;
            }
        }
        this.emit('debug', event);
    }
    async pumpEvents() {
        for (;;) {
            const event = (await this.wasm.nextEvent());
            if (!event)
                break;
            this.handle(event);
        }
        this.eventsDrained = true;
        this.refresh();
    }
    async pumpAudio() {
        for (;;) {
            const frame = await this.wasm.pullPcm();
            if (!frame)
                break;
            this.receiver.frame(frame);
        }
    }
    async pumpVideo() {
        for (;;) {
            const frame = (await this.wasm.pullVideo());
            if (!frame)
                break;
            // 1:1 video carries no sender; it is the peer.
            const device = frame.device ?? this.peer;
            this.videoReceiver.frame({
                data: frame.data,
                keyframe: frame.keyframe,
                orientation: (frame.orientation & 3) * 90,
                sender: frame.sender ?? userOf(device),
                device,
                timestamp: frame.timestamp
            });
        }
    }
}
