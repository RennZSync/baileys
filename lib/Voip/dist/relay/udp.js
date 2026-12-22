import { createSocket } from 'node:dgram';
import { openRelay } from './connection.js';
const SHED_ALL_BYTES = 32_000;
export function createUdpDialer(options = {}) {
    return (endpoint, events) => {
        let socket;
        return openRelay(events, options, async (connection) => {
            const udp = createSocket(endpoint.ip.includes(':') ? 'udp6' : 'udp4');
            socket = udp;
            udp.on('error', error => connection.fail(`Relay socket failed: ${error.message}`));
            udp.on('close', () => connection.close());
            udp.on('message', message => connection.packet(new Uint8Array(message.buffer, message.byteOffset, message.length)));
            await new Promise((resolve, reject) => {
                udp.once('error', reject);
                udp.connect(endpoint.port, endpoint.ip, () => { udp.off('error', reject); resolve(); });
            });
            try { udp.setSendBufferSize(65_536); } catch {}
            try { udp.setRecvBufferSize(262_144); } catch {}
            try { udp.setDSCP?.(46); } catch {}
            if (connection.closed) return;
            const stats = { sentPackets: 0, sentBytes: 0, shedAll: 0, maxBacklog: 0 };
            {
                const report = setInterval(() => {
                    globalThis.__baileysVoipUdpStats = { ...stats };
                    options.onSendStats?.({ ...stats });
                    Object.assign(stats, { sentPackets: 0, sentBytes: 0, shedAll: 0, maxBacklog: 0 });
                }, 5000);
                report.unref?.();
                udp.once('close', () => clearInterval(report));
            }
            connection.open(packet => {
                const backlog = udp.getSendQueueSize();
                if (backlog > stats.maxBacklog) stats.maxBacklog = backlog;
                if (backlog > SHED_ALL_BYTES) return void stats.shedAll++;
                stats.sentPackets++;
                stats.sentBytes += packet.byteLength;
                udp.send(packet);
            }, () => udp.getSendQueueSize());
        }, () => { try { socket?.close(); } catch {} });
    };
}
export function createHybridDialer(options = {}) {
    const udp = createUdpDialer(options);
    let dc;
    return (endpoint, events) => {
        const forced = typeof options.forceUdp === 'function' ? !!options.forceUdp() : !!options.forceUdp;
        const tokenOnly = forced || !endpoint.iceUfrag || endpoint.iceUfrag.length > 256;
        const shape = { ip: endpoint.ip, port: endpoint.port, ufragLen: endpoint.iceUfrag?.length ?? 0, pwdLen: endpoint.icePwd?.length ?? 0, dialer: tokenOnly ? 'udp' : 'datachannel', forced };
        (globalThis.__baileysVoipRelayShapes ??= []).push(shape);
        const vcLog = globalThis.__baileysVoipVoiceChatLog ||= [];
        vcLog.push({ at: new Date().toISOString(), event: 'relay-dial', ...shape });
        if (vcLog.length > 100) vcLog.splice(0, vcLog.length - 100);
        if (tokenOnly) return udp(endpoint, events);
        dc ??= options.datachannelDialer;
        let opened = false;
        const guarded = { ...events, onClose: reason => { if (opened) events.onClose(reason); } };
        return dc(endpoint, guarded).then(channel => { opened = true; return channel; }).catch(error => {
            vcLog.push({ at: new Date().toISOString(), event: 'relay-fallback', from: 'datachannel', to: 'udp', reason: String(error?.message ?? error) });
            return udp(endpoint, events);
        });
    };
}
