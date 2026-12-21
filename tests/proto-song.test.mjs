import assert from 'node:assert/strict';
import test from 'node:test';
import { proto } from '../WAProto/index.js';
import { generateWAMessageContent } from '../lib/Utils/messages.js';

const logger = { info() {}, warn() {}, error() {}, debug() {}, trace() {}, child() { return this; } };

test('proto lama tetap encode/decode', () => {
    const msg = proto.Message.fromObject({ conversation: 'halo rz14' });
    const back = proto.Message.decode(proto.Message.encode(msg).finish());
    assert.equal(back.conversation, 'halo rz14');
    const audio = proto.Message.fromObject({ audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 159, ptt: true } });
    const backAudio = proto.Message.decode(proto.Message.encode(audio).finish());
    assert.equal(backAudio.audioMessage.seconds, 159);
    assert.equal(backAudio.audioMessage.ptt, true);
});

test('proto baru elaina ada dan encode/decode', () => {
    assert.ok(proto.Message.UpiQrImageMessage, 'UpiQrImageMessage');
    assert.ok(proto.BotMetadata, 'BotMetadata');
    const m = proto.Message.fromObject({ upiQrImageMessage: {} });
    const back = proto.Message.decode(proto.Message.encode(m).finish());
    assert.ok(back.upiQrImageMessage);
});

test('song tidak lagi Invalid media type', async () => {
    const content = await generateWAMessageContent({
        song: {
            audio: Buffer.from('OggS' + 'x'.repeat(200)),
            artwork: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
            title: 'Elaina Song',
            author: 'RexxHayanasi',
            mimetype: 'audio/ogg; codecs=opus',
            seconds: 159,
            ptt: true
        }
    }, {
        logger,
        upload: async () => ({ mediaUrl: 'https://mmg.whatsapp.net/fake', directPath: '/v/fake' })
    });
    assert.ok(content.audioMessage, 'audioMessage ada');
    assert.equal(content.audioMessage.ptt, true);
    assert.equal(content.audioMessage.seconds, 159);
    const ad = content.audioMessage.contextInfo.externalAdReply;
    assert.equal(ad.title, 'Elaina Song');
    assert.equal(ad.body, 'RexxHayanasi');
    assert.equal(ad.mediaType, 1);
    assert.equal(ad.renderLargerThumbnail, true);
    assert.ok(ad.thumbnail?.length, 'thumbnail artwork ada');
    const encoded = proto.Message.encode(proto.Message.fromObject(content)).finish();
    const back = proto.Message.decode(encoded);
    assert.equal(back.audioMessage.contextInfo.externalAdReply.title, 'Elaina Song');
});
