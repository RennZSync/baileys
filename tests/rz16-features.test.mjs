import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    makeGroupStatusContent, makeGroupStatusMentionContent, makeViewOnceTextContent,
    makeSpoilerContent, makeKeepInChatContent, makeAudioStickerContent,
    validateAudioStickerContent, parseBotMetadata, parseGroupMembershipForm,
    makeGroupMembershipSubmission, parseGroupMembershipSubmission,
    makeChannelsFolderPreferenceAction, makeLabelScheduleAction, makeBloksWidgetContent
} from '../lib/Utils/wa-features.js';
import { createWaAgentsClient, WA_AGENTS_TEXT_MAX } from '../lib/Utils/wa-agents.js';
import { AIRich } from '../lib/MessageBuilder/index.js';
import { generateWAMessageContent } from '../lib/Utils/messages.js';

const roundtrip = (Type, obj) => Type.decode(Type.encode(Type.fromObject(obj)).finish());

test('group status + mention + spoiler encode/decode', () => {
    const gs = roundtrip(proto.Message, makeGroupStatusContent({ text: 'status grup', mentions: ['6281@s.whatsapp.net'] }));
    assert.equal(gs.groupStatusMessageV2.message.extendedTextMessage.text, 'status grup');
    assert.equal(gs.groupStatusMessageV2.message.extendedTextMessage.contextInfo.isGroupStatus, true);
    const gm = roundtrip(proto.Message, makeGroupStatusMentionContent({ text: 'hai' }));
    assert.equal(gm.groupStatusMentionMessage.message.extendedTextMessage.contextInfo.isGroupStatus, true);
    const sp = roundtrip(proto.Message, makeSpoilerContent({ text: 'rahasia' }));
    assert.equal(sp.spoilerMessage.message.extendedTextMessage.contextInfo.isSpoiler, true);
});

test('view once text + keep in chat encode/decode', () => {
    const vo = roundtrip(proto.Message, makeViewOnceTextContent({ text: 'sekali baca' }));
    assert.equal(vo.viewOnceMessageV2.message.extendedTextMessage.text, 'sekali baca');
    assert.equal(vo.viewOnceMessageV2.message.extendedTextMessage.viewOnce, true);
    const keep = roundtrip(proto.Message, makeKeepInChatContent({ key: { id: 'A1', remoteJid: '1@g.us' } }));
    assert.equal(keep.keepInChatMessage.keepType, 1);
    const undo = roundtrip(proto.Message, makeKeepInChatContent({ key: { id: 'A1' }, keep: false }));
    assert.equal(undo.keepInChatMessage.keepType, 2);
});

test('sound sticker content + validate', () => {
    const content = makeAudioStickerContent({ stickerMessage: { mimetype: 'image/webp', isAnimated: true, audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: false } } });
    const back = roundtrip(proto.Message, content);
    assert.equal(back.audioStickerMessage.message.stickerMessage.audioMessage.mimetype, 'audio/ogg; codecs=opus');
    assert.equal(validateAudioStickerContent(content).valid, true);
    assert.equal(validateAudioStickerContent({ audioStickerMessage: { message: { stickerMessage: {} } } }).valid, false);
});

test('parse bot metadata + membership form + sync actions', () => {
    const parsed = parseBotMetadata({ messageContextInfo: {
        threadIds: [{ threadType: 1, threadKey: { id: 'T1' } }],
        botMetadata: { streamPhase: 2, botResponseId: 'r1',
            promptTemplateMetadata: { promptKey: 'pk' },
            searchMetadata: { sessionId: 's1' },
            richResponseSourcesMetadata: { sources: [{ sourceTitle: 'Judul', sourceProviderUrl: 'https://x', citationNumber: 1 }] } }
    }});
    assert.equal(parsed.threadIds[0].threadKey.id, 'T1');
    assert.equal(parsed.streamPhase, 2);
    assert.equal(parsed.promptKey, 'pk');
    assert.equal(parsed.sources[0].title, 'Judul');
    assert.deepEqual(parseGroupMembershipForm({ questions: [{ text: 'Siapa?' }], schemaVersion: 1 }).questions, ['Siapa?']);
    const sub = makeGroupMembershipSubmission({ answers: [{ question: 'Siapa?', answer: 'Aku' }], schemaVersion: 1 });
    const backSub = roundtrip(proto.GroupMembershipFormSubmission, sub);
    assert.equal(parseGroupMembershipSubmission(backSub).answers[0].answer, 'Aku');
    const sync = roundtrip(proto.SyncActionValue, { ...makeChannelsFolderPreferenceAction({ preference: 1 }), ...makeLabelScheduleAction({ windows: [] }) });
    assert.equal(sync.channelsFolderChatPreferenceAction.preference, 1);
    assert.equal(sync.labelScheduleAction.notificationScheduleEnabled, true);
});

test('bloks widget eksperimental encode/decode', () => {
    const back = roundtrip(proto.Message, makeBloksWidgetContent({ data: { a: 1 }, body: 'halo' }));
    assert.equal(back.interactiveMessage.bloksWidget.type, 'im_a2ui');
    assert.equal(JSON.parse(back.interactiveMessage.bloksWidget.data).a, 1);
});

test('generateWAMessageContent passthrough proto rz16', async () => {
    const m = await generateWAMessageContent(makeSpoilerContent({ text: 'x' }), {});
    assert.equal(m.spoilerMessage.message.extendedTextMessage.text, 'x');
    const g = await generateWAMessageContent(makeGroupStatusContent({ text: 'y' }), {});
    assert.ok(g.groupStatusMessageV2);
});

test('rich direct mode: top-level tanpa wrapper/forwarded', async () => {
    const rich = new AIRich({ relayMessage: async () => {} });
    rich.addText('halo direct');
    const built = await rich.build('6281@s.whatsapp.net', { direct: true });
    assert.ok(built.message.richResponseMessage, 'richResponseMessage top-level');
    assert.ok(!built.message.botForwardedMessage);
    const ctx = built.message.richResponseMessage.contextInfo || {};
    assert.ok(!ctx.isForwarded);
    assert.ok(!ctx.forwardedAiBotMessageInfo);
    const bot = built.message.messageContextInfo.botMetadata;
    assert.deepEqual(bot.richResponseSourcesMetadata.sources, []);
    assert.equal(built.message.messageContextInfo.deviceListMetadataVersion, 2);
    const data = JSON.parse(Buffer.from(built.message.richResponseMessage.unifiedResponse.data, 'base64').toString());
    assert.ok(data.sections.length >= 1);
    const back = roundtrip(proto.Message, built.message);
    assert.ok(back.richResponseMessage);
});

test('rich default tetap wrapper (tidak berubah)', async () => {
    const rich = new AIRich({ relayMessage: async () => {} });
    rich.addText('halo biasa');
    const built = await rich.build('6281@s.whatsapp.net', {});
    assert.ok(built.message.botForwardedMessage.message.richResponseMessage);
});

test('wa agents client mock fetch', async () => {
    const calls = [];
    const client = createWaAgentsClient({ apiKey: 'test-key', fetchImpl: async (url, opts) => {
        calls.push({ url, opts });
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'm1' }) };
    }});
    const res = await client.sendText({ to: '6281', text: 'halo' });
    assert.equal(res.id, 'm1');
    assert.match(calls[0].url, /api\.whatsapp\.com\/agent\/v1\/messages/);
    assert.equal(calls[0].opts.headers.authorization, 'Bearer test-key');
    await client.sendMedia({ to: '6281', type: 'image', url: 'https://x/y.jpg' });
    assert.equal(JSON.parse(calls[1].opts.body).image.link, 'https://x/y.jpg');
    await assert.rejects(() => client.sendText({ to: '6281', text: 'x'.repeat(WA_AGENTS_TEXT_MAX + 1) }), /maks/);
    assert.throws(() => createWaAgentsClient({}), /apiKey/);
});
