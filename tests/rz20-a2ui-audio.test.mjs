import test from 'node:test';
import assert from 'node:assert/strict';
import { makeA2UIAudio, sendA2UIWithAudio } from '../lib/Utils/a2ui.js';
import { proto } from '../WAProto/index.js';

const URL = 'https://example.com/lagu.mp3';

test('makeA2UIAudio: AudioPlayer component di surface', () => {
    const built = makeA2UIAudio({ url: URL, title: 'Lagu', description: 'Tes' });
    const comps = built.a2ui.components();
    const player = comps.find(c => c.component === 'AudioPlayer');
    assert.equal(player.url, URL);
    assert.equal(player.description, 'Tes');
    assert.throws(() => makeA2UIAudio({ url: 'bukan-url' }), /http/);
});

test('sendA2UIWithAudio player: satu interactiveMessage bloksWidget, proto roundtrip', async () => {
    const calls = [];
    const sock = { user: { id: '6281@s.whatsapp.net' }, relayMessage: async (jid, message, options) => calls.push({ jid, message, options }) };
    const res = await sendA2UIWithAudio(sock, '6282@s.whatsapp.net', { url: URL, title: 'Lagu' });
    assert.equal(res.mode, 'player');
    assert.equal(calls.length, 1);
    const im = calls[0].message.interactiveMessage;
    assert.ok(im.bloksWidget.data.includes('AudioPlayer'));
    assert.equal(im.header, undefined);
    const decoded = proto.Message.decode(proto.Message.encode(calls[0].message).finish());
    assert.ok(decoded.interactiveMessage.bloksWidget.data.includes(URL));
});

test('sendA2UIWithAudio pair: audioMessage native dulu lalu widget', async () => {
    const order = [];
    const sock = {
        user: { id: '6281@s.whatsapp.net' },
        relayMessage: async () => order.push('widget'),
        sendMessage: async (jid, content) => { order.push('audio'); assert.equal(content.audio.url, URL); return { key: { id: 'A1' } }; }
    };
    const res = await sendA2UIWithAudio(sock, '6282@s.whatsapp.net', { url: URL, mode: 'pair', ptt: true });
    assert.deepEqual(order, ['audio', 'widget']);
    assert.equal(res.audio.key.id, 'A1');
    await assert.rejects(() => sendA2UIWithAudio(sock, '6282@s.whatsapp.net', { url: URL, mode: 'aneh' }), /mode/);
});
