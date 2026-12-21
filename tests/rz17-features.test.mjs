import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    makeChannelPollContent, makeNewsletterScheduledContent,
    makeNewsletterAdminInviteContent, makeNewsletterFollowerInviteContent,
    makeStatusContent, sendStatus, makeStatusMentionContent,
    makeStatusQuestionContent, makeStatusQuestionAnswerContent,
    makeStatusAddYoursContent, makeStatusReshareContent,
    makeZapContent, parseBotMessage, makeLocationRequestContent
} from '../lib/Utils/wa-features.js';
import { generateWAMessageContent } from '../lib/Utils/messages.js';

const roundtrip = (content) => proto.Message.decode(proto.Message.encode(proto.Message.create(content)).finish());

test('channel poll + scheduled + invite encode', () => {
    assert.equal(makeChannelPollContent({ name: 'Pilih', values: ['A', 'B'] }).poll.values.length, 2);
    const sched = roundtrip(makeNewsletterScheduledContent({ text: 'nanti' }));
    assert.equal(sched.newsletterScheduledMessage.message.extendedTextMessage.text, 'nanti');
    const inv = roundtrip(makeNewsletterAdminInviteContent({ newsletterJid: '123@newsletter', newsletterName: 'RZ' }));
    assert.equal(inv.newsletterAdminInviteMessage.newsletterName, 'RZ');
    const fol = roundtrip(makeNewsletterFollowerInviteContent({ newsletterJid: '123@newsletter' }));
    assert.equal(fol.newsletterFollowerInviteMessage.newsletterJid, '123@newsletter');
});

test('sendStatus satu pintu text/image/voice + audience', async () => {
    const calls = [];
    const sock = { sendMessage: async (jid, content, options) => { calls.push([jid, content, options]); return { key: { id: 'x' } }; } };
    await sendStatus(sock, { text: 'halo', audience: ['6281@s.whatsapp.net'] });
    assert.equal(calls[0][0], 'status@broadcast');
    assert.deepEqual(calls[0][2].statusJidList, ['6281@s.whatsapp.net']);
    assert.equal(makeStatusContent({ image: 'https://x/y.jpg', caption: 'c' }).caption, 'c');
    assert.equal(makeStatusContent({ voice: 'https://x/y.ogg' }).ptt, true);
    assert.throws(() => makeStatusContent({}), /text\/image\/video\/voice/);
});

test('status mention/question/add-yours/reshare encode', async () => {
    const q = roundtrip(makeStatusQuestionContent({ text: 'tanya?' }));
    assert.equal(q.questionMessage.message.extendedTextMessage.text, 'tanya?');
    const a = roundtrip(makeStatusQuestionAnswerContent({ key: { id: '1', remoteJid: 'status@broadcast' }, text: 'jawab' }));
    assert.equal(a.statusQuestionAnswerMessage.text, 'jawab');
    assert.ok(roundtrip(makeStatusAddYoursContent({ text: 'ikut' })).statusAddYours);
    assert.equal(roundtrip(makeStatusReshareContent({ key: { id: 'abc', remoteJid: 'status@broadcast' }, text: 're' })).statusQuotedMessage.originalStatusId.id, 'abc');
    assert.ok(makeStatusMentionContent({ key: { id: '1' } }).statusMentionMessage);
    const gen = await generateWAMessageContent(makeStatusQuestionContent({ text: 'gen?' }), {});
    assert.ok(gen.questionMessage);
});

test('zap + location request encode, zap mentah ditolak', () => {
    const zap = roundtrip(makeZapContent({ imageMessage: { directPath: '/v/x', mimetype: 'image/jpeg' }, caption: 'zap' }));
    assert.equal(zap.instantImageMessage.caption, 'zap');
    assert.throws(() => makeZapContent({ image: 'https://x/y.jpg' }), /terupload/);
    assert.ok(roundtrip(makeLocationRequestContent({})).requestLocationMessage);
});

test('parseBotMessage invoke/task/feedback', () => {
    const parsed = parseBotMessage({
        message: {
            botInvokeMessage: { message: { extendedTextMessage: { text: 'invoke' } } },
            botTaskMessage: { message: { extendedTextMessage: { text: 'task' } } }
        },
        messageContextInfo: { botMetadata: { botFeedbackMessage: { kind: 1, text: 'bagus' } } }
    });
    assert.equal(parsed.invoke.extendedTextMessage.text, 'invoke');
    assert.equal(parsed.task.extendedTextMessage.text, 'task');
    assert.equal(parsed.feedback.text, 'bagus');
});

test('newsletter socket validasi + metode baru (mock IQ)', async () => {
    const { makeNewsletterSocket } = await import('../lib/Socket/newsletter.js');
    assert.equal(typeof makeNewsletterSocket, 'function');
    const { toNewsletterServerId } = await import('../lib/Utils/newsletter-status.js');
    assert.equal(toNewsletterServerId(123), '123');
    assert.throws(() => toNewsletterServerId(5), /server id/);
});
