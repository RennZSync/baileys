import { Buffer } from 'node:buffer';
import { openRelay, RELAY_CHANNEL_LABEL, RELAY_CHANNEL_OPTIONS } from './connection.js';
import { buildRelayAnswerSdp } from './sdp.js';
/**
 * Backlog past which every packet is dropped. The engine already drops whole video frames once
 * the backlog passes its own, much smaller, limit (it reads `bufferedAmount`); this one only
 * keeps a stalled link from queueing seconds of audio.
 */
const SHED_ALL_BYTES = 120_000;
export function createNodeDatachannelDialer(options = {}) {
    return (endpoint, events) => {
        let peer;
        return openRelay(events, options, async (connection) => {
            let native;
            try {
                const packageName = 'node-datachannel';
                native = await import(packageName);
            }
            catch {
                connection.fail('Could not load node-datachannel. Install it to use the Node relay dialer.');
                return;
            }
            if (connection.closed)
                return;
            const pc = new native.PeerConnection('baileys-voip-relay', { iceServers: [], disableAutoNegotiation: true });
            peer = pc;
            // 'disconnected' is often transient (NAT rebinding, brief packet loss): give ICE
            // a grace window to recover instead of either killing the call at once or, as
            // before, ignoring it and leaving media stalled until the engine gave up.
            let disconnectedTimer;
            let lastSendAt = 0;
            let disconnectedRearms = 0;
            const armDisconnected = () => {
                if (disconnectedTimer)
                    return;
                // Grace 25 detik: di komunitas ramai ICE bisa disconnected
                // sesaat di tengah lagu, 8 detik terlalu cepat membunuh media.
                // Channel yang masih terbuka dan masih ngirim paket (lagu
                // jalan, peserta lain mute jadi tidak ada paket masuk yang
                // membatalkan timer) jangan dibunuh timer ini: perpanjang
                // terbatas, state 'failed' tetap mengakhiri relay apa adanya.
                disconnectedTimer = setTimeout(() => {
                    disconnectedTimer = undefined;
                    if (!connection.closed && disconnectedRearms < 4
                        && Date.now() - lastSendAt < 15_000) {
                        disconnectedRearms++;
                        armDisconnected();
                        return;
                    }
                    connection.fail('Relay connection disconnected');
                }, 25_000);
                disconnectedTimer.unref?.();
            };
            const clearDisconnected = () => {
                clearTimeout(disconnectedTimer);
                disconnectedTimer = undefined;
            };
            pc.onStateChange(state => {
                if (state === 'connected' || state === 'completed')
                    clearDisconnected();
                if (state === 'disconnected')
                    armDisconnected();
                if (state === 'failed')
                    connection.fail('Relay peer connection failed');
                if (state === 'closed')
                    connection.close();
            });
            pc.onIceStateChange(state => {
                if (state === 'connected' || state === 'completed')
                    clearDisconnected();
                if (state === 'disconnected')
                    armDisconnected();
                if (state === 'failed')
                    connection.fail('Relay ICE connection failed');
            });
            const channel = pc.createDataChannel(RELAY_CHANNEL_LABEL, { ...RELAY_CHANNEL_OPTIONS, unordered: true });
            const stats = { sentPackets: 0, sentBytes: 0, shedAll: 0, maxBacklog: 0 };
            let report;
            channel.onOpen(() => {
                if (options.onSendStats) {
                    const onSendStats = options.onSendStats;
                    report = setInterval(() => {
                        onSendStats({ ...stats });
                        Object.assign(stats, { sentPackets: 0, sentBytes: 0, shedAll: 0, maxBacklog: 0 });
                    }, 5000);
                    report.unref?.();
                }
                connection.open(packet => {
                    if (!channel.isOpen())
                        return;
                    // The channel neither retransmits nor pushes back, so a send rate above the link's
                    // queues here and every packet, audio included, arrives later than the last.
                    const backlog = channel.bufferedAmount();
                    if (backlog > stats.maxBacklog)
                        stats.maxBacklog = backlog;
                    if (backlog > SHED_ALL_BYTES)
                        return void stats.shedAll++;
                    stats.sentPackets++;
                    stats.sentBytes += packet.byteLength;
                    lastSendAt = Date.now();
                    try {
                        channel.sendMessageBinary(Buffer.from(packet.buffer, packet.byteOffset, packet.byteLength));
                    }
                    catch (error) {
                        if (channel.isOpen())
                            throw error;
                    }
                }, () => channel.bufferedAmount());
            });
            channel.onClosed(() => {
                clearInterval(report);
                connection.close();
            });
            channel.onError(() => connection.fail('Relay data channel failed'));
            channel.onMessage(message => {
                if (typeof message !== 'string') {
                    // Paket masuk = relay hidup, batalkan timer disconnected.
                    clearDisconnected();
                    connection.packet(message instanceof ArrayBuffer ? new Uint8Array(message) : message);
                }
            });
            let remoteSet = false;
            pc.onLocalDescription(sdp => {
                // node-datachannel can report the local description more than once; a second
                // setRemoteDescription throws and used to fail an otherwise healthy relay.
                if (connection.closed || remoteSet)
                    return;
                remoteSet = true;
                try {
                    pc.setRemoteDescription(buildRelayAnswerSdp(sdp, endpoint), 'answer');
                }
                catch {
                    connection.fail('Could not negotiate the relay connection');
                }
            });
            pc.setLocalDescription('offer');
        }, () => peer?.close());
    };
}
