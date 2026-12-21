import assert from 'node:assert/strict';
import test from 'node:test';
import { proto } from '../WAProto/index.js';
import { AssociationType, PairedMediaType, makeAlbumMessageContent, sendAlbum, sendMotionPhoto, sendLivePhoto } from '../lib/Utils/album-motion.js';
import { generateWAMessageContent } from '../lib/Utils/messages.js';

const logger = { info() {}, warn() {}, error() {}, debug() {}, trace() {}, child() { return this; } };
const upload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/fake', directPath: '/v/fake' });
const img = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);
const vid = Buffer.from('....ftypmp42' + 'x'.repeat(200));

const mockSock = () => {
    const relayed = [];
    return {
        relayed,
        user: { id: '62812:1@s.whatsapp.net' },
        waUploadToServer: upload,
        relayMessage: async (jid, message, opts) => { relayed.push({ jid, message, opts }); }
    };
};

test('enum association/paired terkonfirmasi proto', () => {
    assert.equal(AssociationType.MEDIA_ALBUM, 1);
    assert.equal(AssociationType.MOTION_PHOTO, 12);
    assert.equal(PairedMediaType.MOTION_PHOTO_PARENT, 5);
    assert.equal(PairedMediaType.MOTION_PHOTO_CHILD, 6);
});

test('album array tidak lagi albumMessage kosong (bug rz19)', async () => {
    const content = await generateWAMessageContent({
        album: [{ image: { url: 'https://x/a.jpg' } }, { video: { url: 'https://x/b.mp4' } }, { image: { url: 'https://x/c.jpg' } }],
        caption: 'Album ImgVid'
    }, { logger, upload });
    assert.equal(content.albumMessage.caption, 'Album ImgVid');
    assert.equal(content.albumMessage.expectedImageCount, 2);
    assert.equal(content.albumMessage.expectedVideoCount, 1);
    assert.deepEqual(makeAlbumMessageContent({ items: [{ image: img }, { video: vid }], caption: 'x' }).album,
        { caption: 'x', expectedImageCount: 1, expectedVideoCount: 1 });
});

test('sendAlbum relay parent + 3 child MEDIA_ALBUM urut', async () => {
    const sock = mockSock();
    const parent = await sendAlbum(sock, '120@g.us', {
        caption: 'Album ImgVid\nFoto yang bisa diputar',
        items: [
            { image: img, caption: 'satu' },
            { video: vid },
            { image: img, viewOnce: true }
        ]
    }, { logger });
    assert.equal(sock.relayed.length, 4);
    assert.equal(sock.relayed[0].message.albumMessage.caption, 'Album ImgVid\nFoto yang bisa diputar');
    assert.equal(sock.relayed[0].message.albumMessage.expectedImageCount, 2);
    assert.equal(sock.relayed[0].message.albumMessage.expectedVideoCount, 1);
    assert.equal(sock.relayed[0].opts.messageId, parent.key.id);
    const kinds = sock.relayed.slice(1).map(r => Object.keys(r.message).find(k => k.endsWith('Message')));
    assert.deepEqual(kinds, ['imageMessage', 'videoMessage', 'viewOnceMessage']);
    for (const child of sock.relayed.slice(1)) {
        const assoc = child.message.messageContextInfo.messageAssociation;
        assert.equal(assoc.associationType, AssociationType.MEDIA_ALBUM);
        assert.equal(assoc.parentMessageKey.id, parent.key.id);
        assert.equal(assoc.parentMessageKey.remoteJid, '120@g.us');
    }
    assert.equal(parent.albumItems.length, 3);
    const back = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(sock.relayed[0].message)).finish());
    assert.equal(back.albumMessage.expectedImageCount, 2);
});

test('sendAlbum validasi item', async () => {
    const sock = mockSock();
    await assert.rejects(() => sendAlbum(sock, '120@g.us', { items: [{ image: img }] }, { logger }), /minimal 2/);
    await assert.rejects(() => sendAlbum(sock, '120@g.us', { items: [{ image: img, video: vid }, { image: img }] }, { logger }), /tepat satu/);
    assert.equal(sock.relayed.length, 0);
});

test('sendMotionPhoto/livePhoto paired 5/6 + association 12 + offset', async () => {
    const sock = mockSock();
    const parent = await sendLivePhoto(sock, '62812@s.whatsapp.net', {
        image: img, video: vid, caption: 'live', seconds: 3, motionPhotoPresentationOffsetMs: 1200
    }, { logger });
    assert.equal(sock.relayed.length, 2);
    assert.equal(sock.relayed[0].message.imageMessage.contextInfo.pairedMediaType, 5);
    assert.equal(sock.relayed[0].message.imageMessage.caption, 'live');
    const child = sock.relayed[1].message;
    assert.equal(child.videoMessage.contextInfo.pairedMediaType, 6);
    assert.equal(child.videoMessage.seconds, 3);
    assert.equal(Number(child.videoMessage.motionPhotoPresentationOffsetMs), 1200);
    assert.equal(child.messageContextInfo.messageAssociation.associationType, 12);
    assert.equal(child.messageContextInfo.messageAssociation.parentMessageKey.id, parent.key.id);
    assert.equal(sendLivePhoto, sendMotionPhoto);
    const back = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(child)).finish());
    assert.equal(Number(back.videoMessage.motionPhotoPresentationOffsetMs), 1200);
});

test('lib/index export AssociationType tidak undefined', async () => {
    const m = await import('../lib/index.js');
    assert.equal(m.AssociationType.MEDIA_ALBUM, 1);
    assert.equal(m.AssociationType.MOTION_PHOTO, 12);
    assert.equal(typeof m.sendAlbum, 'function');
    assert.equal(typeof m.sendLivePhoto, 'function');
});
