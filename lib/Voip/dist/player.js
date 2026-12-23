import { EventEmitter } from 'node:events';
import { FRAME_MS } from './audio.js';
export var AudioPlayerStatus;
(function (AudioPlayerStatus) {
    /** Nothing to play. */
    AudioPlayerStatus["Idle"] = "idle";
    /** Waiting for the resource's first frames. */
    AudioPlayerStatus["Buffering"] = "buffering";
    AudioPlayerStatus["Playing"] = "playing";
    /** Paused by `pause()`. */
    AudioPlayerStatus["Paused"] = "paused";
    /** Paused because no call is subscribed (see `behaviors.noSubscriber`). */
    AudioPlayerStatus["AutoPaused"] = "autopaused";
})(AudioPlayerStatus || (AudioPlayerStatus = {}));
const PREBUFFER_FRAMES = 12;
/** Silence keepalive saat underrun: 500 frame = 30 detik, biar media tidak dianggap mati. */
const MAX_SILENCE_FRAMES = 500;
/**
 * Plays AudioResources into every call subscribed to it, one 60 ms frame at a time.
 *
 * Events: `stateChange(oldState, newState)`, one event per status name (`idle`, `playing`, ...)
 * with the same arguments, and `error(error)`.
 */
export class AudioPlayer extends EventEmitter {
    current = { status: AudioPlayerStatus.Idle };
    sinks = new Set();
    noSubscriber;
    timer;
    /** A tick is running; a listener it notifies must not start another one inside it. */
    /** The frame read just before a Playing listener paused, delivered first on unpause. */
    held;
    ticking = false;
    nextTick = 0;
    startedResource;
    silenceRun = 0;
    stats = { framesSent: 0, underruns: 0, lateTicks: 0, maxLagMs: 0 };
    constructor(options = {}) {
        super();
        this.noSubscriber = options.behaviors?.noSubscriber ?? 'pause';
    }
    get state() {
        return this.current;
    }
    /** Calls subscribed to this player that are connected and receiving audio. */
    get playable() {
        return [...this.sinks].filter(sink => sink.ready()).length;
    }
    /** Starts `resource`, replacing whatever was playing. */
    play(resource) {
        if (resource.ended)
            throw new Error('Cannot play a resource that has already ended');
        if (this.current.status !== AudioPlayerStatus.Idle && this.current.resource !== resource) {
            this.current.resource.destroy();
        }
        this.setState({
            status: resource.bufferedFrames >= PREBUFFER_FRAMES || resource.inputEnded ? AudioPlayerStatus.Playing : AudioPlayerStatus.Buffering,
            resource: resource
        });
        this.start();
    }
    pause() {
        if (this.current.status !== AudioPlayerStatus.Playing && this.current.status !== AudioPlayerStatus.Buffering) {
            return false;
        }
        this.setState({ status: AudioPlayerStatus.Paused, resource: this.current.resource });
        return true;
    }
    unpause() {
        if (this.current.status !== AudioPlayerStatus.Paused && this.current.status !== AudioPlayerStatus.AutoPaused) {
            return false;
        }
        this.setState({ status: AudioPlayerStatus.Playing, resource: this.current.resource });
        this.start();
        return true;
    }
    /** Stops and goes idle. Returns false when already idle. */
    stop() {
        if (this.current.status === AudioPlayerStatus.Idle)
            return false;
        this.current.resource.destroy();
        this.setState({ status: AudioPlayerStatus.Idle });
        return true;
    }
    /** @internal */
    subscribe(sink) {
        this.sinks.add(sink);
        if (this.current.status === AudioPlayerStatus.AutoPaused && sink.ready())
            this.unpause();
    }
    /** @internal */
    unsubscribe(sink) {
        this.sinks.delete(sink);
    }
    setState(next) {
        const previous = this.current;
        this.current = next;
        // A held frame belongs to its resource: stopping or replacing it drops the frame.
        if (this.held && (next.status === AudioPlayerStatus.Idle || next.resource !== this.held.resource)) {
            this.held = undefined;
        }
        if (next.status === AudioPlayerStatus.Idle)
            this.halt();
        if (previous.status !== next.status ||
            ('resource' in previous && 'resource' in next && previous.resource !== next.resource)) {
            this.emit('stateChange', previous, next);
            // A stateChange listener may have moved on to another state already.
            if (this.current === next)
                this.emit(next.status, previous, next);
        }
    }
    /** Whether `resource` still plays, after listeners notified of a transition had their say. */
    isPlaying(resource) {
        return this.current.status === AudioPlayerStatus.Playing && this.current.resource === resource;
    }
    start() {
        if (this.timer || this.ticking)
            return;
        this.nextTick = performance.now();
        this.tick();
    }
    halt() {
        clearTimeout(this.timer);
        this.timer = undefined;
    }
    tick = () => {
        this.timer = undefined;
        this.ticking = true;
        try {
            this.step();
        }
        catch (error) {
            this.stop();
            if (this.listenerCount('error'))
                this.emit('error', error);
        }
        finally {
            this.ticking = false;
        }
        // A listener may have called play() and started a new clock.
        if (this.timer || this.current.status === AudioPlayerStatus.Idle)
            return;
        // Pacing realtime: jangan pernah kirim frame lebih cepat dari 60 ms.
        // Tick telat (event loop sibuk, roster komunitas ramai) dulu dikejar
        // dengan timer minimum 30 ms, jadi frame burst 2x realtime, backlog
        // relay menumpuk, audio tut-tut lalu disconnect di tengah lagu.
        // Sekarang lag dibuang: jadwal resync satu frame dari sekarang.
        const now = performance.now();
        const lag = now - this.nextTick;
        if (lag > FRAME_MS) {
            this.stats.lateTicks++;
            if (lag > this.stats.maxLagMs)
                this.stats.maxLagMs = Math.round(lag);
        }
        this.nextTick += FRAME_MS;
        if (this.nextTick <= now)
            this.nextTick = now + FRAME_MS;
        this.timer = setTimeout(this.tick, Math.min(FRAME_MS, Math.max(1, this.nextTick - now)));
    };
    step() {
        const state = this.current;
        if (state.status === AudioPlayerStatus.Idle)
            return;
        const { resource } = state;
        const ready = [...this.sinks].filter(sink => sink.ready());
        if (state.status === AudioPlayerStatus.AutoPaused && ready.length) {
            this.setState({ status: AudioPlayerStatus.Playing, resource });
            return;
        }
        if (!ready.length && (state.status === AudioPlayerStatus.Playing || state.status === AudioPlayerStatus.Buffering)) {
            if (this.noSubscriber === 'stop') {
                this.stop();
                return;
            }
            if (this.noSubscriber === 'pause') {
                this.setState({ status: AudioPlayerStatus.AutoPaused, resource });
                return;
            }
        }
        if (state.status === AudioPlayerStatus.Paused || state.status === AudioPlayerStatus.AutoPaused)
            return;
        if (state.status === AudioPlayerStatus.Buffering && this.startedResource !== resource
            && resource.bufferedFrames < PREBUFFER_FRAMES && !resource.inputEnded)
            return;
        let frame = this.held?.resource === resource ? this.held.frame : undefined;
        this.held = undefined;
        if (!frame) {
            if (resource.ended) {
                this.setState({ status: AudioPlayerStatus.Idle });
                return;
            }
            frame = resource.read();
            if (!frame) {
                if (this.startedResource === resource && this.silenceRun < MAX_SILENCE_FRAMES) {
                    this.silenceRun++;
                    this.stats.underruns++;
                    frame = new Int16Array(960);
                }
                else {
                    if (state.status !== AudioPlayerStatus.Buffering)
                        this.setState({ status: AudioPlayerStatus.Buffering, resource });
                    return;
                }
            }
            else
                this.silenceRun = 0;
        }
        if (state.status === AudioPlayerStatus.Buffering) {
            this.setState({ status: AudioPlayerStatus.Playing, resource });
            // A Playing listener may have paused, stopped or replaced it. Paused, the frame waits for
            // unpause(); setState drops it on stop or replacement.
            if (!this.isPlaying(resource)) {
                if (this.current.status !== AudioPlayerStatus.Idle && this.current.resource === resource) {
                    this.held = { resource, frame };
                }
                return;
            }
        }
        // A listener may also have moved a call to another player.
        this.startedResource = resource;
        this.stats.framesSent++;
        globalThis.__baileysVoipAudioStats = { ...this.stats, bufferedFrames: resource.bufferedFrames };
        for (const sink of ready)
            if (this.sinks.has(sink))
                sink.writeFrame(frame);
    }
}
export function createAudioPlayer(options) {
    return new AudioPlayer(options);
}
