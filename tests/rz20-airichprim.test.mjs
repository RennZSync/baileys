import test from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    AI_RICH_PRIMITIVES_2_27_1_12,
    makeAiRichPrimitiveTest,
    resolveAiRichPrimitive,
    sendAiRichPrimitiveTest
} from '../lib/Utils/rich-apk.js';

const decode = (message) => JSON.parse(Buffer.from(
    (message.botForwardedMessage?.message.richResponseMessage || message.richResponseMessage)
        .unifiedResponse.data, 'base64').toString('utf-8'));

test('15 primitive 2.27.1.12 terdaftar urut', () => {
    assert.equal(AI_RICH_PRIMITIVES_2_27_1_12.length, 15);
    assert.equal(AI_RICH_PRIMITIVES_2_27_1_12[0], 'GenAIBrowserTaskPrimitive');
    assert.equal(AI_RICH_PRIMITIVES_2_27_1_12[14], 'GenAIWritingBlockPrimitive');
});

test('resolve nomor dan nama lengkap/pendek', () => {
    assert.deepEqual(resolveAiRichPrimitive(1), { index: 1, typename: 'GenAIBrowserTaskPrimitive' });
    assert.equal(resolveAiRichPrimitive('GenAIHtmlCardPrimitive').index, 3);
    assert.equal(resolveAiRichPrimitive('weatherwidget').index, 14);
    assert.throws(() => resolveAiRichPrimitive(16), RangeError);
    assert.throws(() => resolveAiRichPrimitive('ngawur'), TypeError);
});

test('semua 15 primitive jadi section + encode proto', () => {
    for (let i = 1; i <= 15; i++) {
        const t = makeAiRichPrimitiveTest(i);
        const unified = decode(t.message);
        assert.equal(unified.sections[0].view_model.primitive.__typename, t.typename);
        const encoded = proto.Message.encode(proto.Message.fromObject(t.message)).finish();
        const decoded = proto.Message.decode(encoded);
        assert.ok(decoded.botForwardedMessage.message.richResponseMessage.unifiedResponse.data.length);
    }
});

test('direct top-level tanpa wrapper', () => {
    const t = makeAiRichPrimitiveTest('GenAIListPrimitive', { direct: true });
    assert.ok(t.message.richResponseMessage);
    assert.equal(t.message.botForwardedMessage, undefined);
    assert.deepEqual(t.message.messageContextInfo.botMetadata.richResponseSourcesMetadata, { sources: [] });
    const encoded = proto.Message.encode(proto.Message.fromObject(t.message)).finish();
    assert.ok(proto.Message.decode(encoded).richResponseMessage);
});

test('send wrapper relay + bypass edit, direct relay saja', async () => {
    const calls = [];
    const sock = { relayMessage: async (jid, message, options) => calls.push({ jid, message, options }) };
    const sent = await sendAiRichPrimitiveTest(sock, '628@s.whatsapp.net', 4);
    assert.equal(sent.typename, 'GenAILabelPrimitive');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.botForwardedMessage.message.protocolMessage.type, 14);
    calls.length = 0;
    await sendAiRichPrimitiveTest(sock, '628@s.whatsapp.net', 4, { direct: true });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].message.richResponseMessage);
});

import { AI_RICH_ITEMS_2_27_1_12, makeAiRichAllPrimitivesTest, sendAiRichAllPrimitivesTest } from '../lib/Utils/rich-apk.js';

test('rz20 timbun dump elaina: semua 15 primitive + 12 item pola generic', async () => {
    assert.equal(AI_RICH_ITEMS_2_27_1_12.length, 12);
    const t = makeAiRichAllPrimitivesTest();
    assert.equal(t.sections.length, 15);
    for (const sec of t.sections) {
        const prim = sec.view_model.primitive;
        assert.equal(sec.view_model.__typename, 'GenAISingleLayoutViewModel');
        assert.equal(prim.items.length, 12);
        assert.equal(prim.rows.length, 12);
        assert.equal(prim.items[0].__typename, 'GenAIAdsReferenceItem');
    }
    const rich = t.message.botForwardedMessage.message.richResponseMessage;
    const data = JSON.parse(Buffer.from(rich.unifiedResponse.data, 'base64').toString());
    assert.equal(data.sections.length, 15);
    const relayed = [];
    const sent = await sendAiRichAllPrimitivesTest({ relayMessage: async (jid, message, opts) => relayed.push({ jid, message, opts }) }, '123@g.us');
    assert.ok(relayed.length >= 1);
    assert.equal(sent.primitives.length, 15);
});

import { XMSG_PRIMITIVES_63, resolveXmsgPrimitive, makeXmsgPrimitiveTest } from '../lib/Utils/rich-apk.js';

test('rz20 timbun XMSG 63 primitive', () => {
    assert.equal(XMSG_PRIMITIVES_63.length, 63);
    assert.equal(resolveXmsgPrimitive(1).typename, 'GenAIMarkdownTextUXPrimitive');
    assert.equal(resolveXmsgPrimitive(3).typename, 'GenATableUXPrimitive');
    assert.equal(resolveXmsgPrimitive('FOAText').typename, 'FOATextPrimitive');
    assert.equal(resolveXmsgPrimitive(63).typename, 'GenAIWritingBlockPrimitive');
    for (let i = 1; i <= 63; i++) {
        const t = makeXmsgPrimitiveTest(i);
        assert.equal(t.section.view_model.primitive.__typename, XMSG_PRIMITIVES_63[i - 1]);
    }
});


import { XMSG_TYPENAMES_7, resolveXmsgTypename, makeXmsgTypenameTest, sendXmsgTypenameTest } from '../lib/Utils/rich-apk.js';
import { APK_TYPENAME_SET, LEGACY_FORK_TYPENAMES } from '../lib/MessageBuilder/apk-typenames.js';

test('rz20 timbun XMSG typename 7 unified response', async () => {
    assert.equal(XMSG_TYPENAMES_7.length, 7);
    assert.equal(resolveXmsgTypename(1).typename, 'XMSGGenAIUnifiedResponse');
    assert.equal(resolveXmsgTypename('GenAIDashManifestResponse').index, 5);
    assert.equal(resolveXmsgTypename('videodelivery').index, 7);
    assert.throws(() => resolveXmsgTypename(8), RangeError);
    for (let i = 1; i <= 7; i++) {
        const t = makeXmsgTypenameTest(i);
        assert.ok(APK_TYPENAME_SET.has(t.typename) || LEGACY_FORK_TYPENAMES.includes(t.typename), t.typename);
        const unified = decode(t.message);
        assert.equal(unified.__typename, t.typename);
        assert.equal(unified.sections.length, 1);
        const encoded = proto.Message.encode(proto.Message.fromObject(t.message)).finish();
        assert.ok(proto.Message.decode(encoded).botForwardedMessage.message.richResponseMessage.unifiedResponse.data.length);
    }
    const direct = makeXmsgTypenameTest(3, { direct: true });
    assert.ok(direct.message.richResponseMessage);
    assert.equal(decode(direct.message).__typename, 'GenAIUnifiedResponse');
    const calls = [];
    const sent = await sendXmsgTypenameTest({ relayMessage: async (jid, message, options) => calls.push({ jid, message, options }) }, '628@s.whatsapp.net', 2);
    assert.equal(sent.typename, 'XMSGGenAIJarvisPayload');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.botForwardedMessage.message.protocolMessage.type, 14);
});


import { WA_BETA_FINDINGS_2026_12, getWaBetaFindings } from '../lib/Utils/rich-apk.js';

test('rz20 timbun temuan WA beta Des 2026', () => {
    assert.ok(WA_BETA_FINDINGS_2026_12.length >= 14);
    assert.equal(getWaBetaFindings('rich').length, 2);
    assert.ok(WA_BETA_FINDINGS_2026_12.some((item) => item.id === 'email-reminders'));
    assert.ok(WA_BETA_FINDINGS_2026_12.every((item) => item.evidence && item.baileys));
});

import { XMSG_BIZ_PRIMITIVES_18, resolveXmsgBizPrimitive, makeXmsgBizPrimitiveTest, sendXmsgBizPrimitiveTest } from '../lib/Utils/rich-apk.js';

test('rz20 timbun XMSG WA Business 18 primitive', async () => {
    assert.equal(XMSG_BIZ_PRIMITIVES_18.length, 18);
    assert.equal(resolveXmsgBizPrimitive(1).typename, 'GenAIMarkdownTextUXPrimitive');
    assert.equal(resolveXmsgBizPrimitive(3).typename, 'GenAILatexUXPrimitive');
    assert.equal(resolveXmsgBizPrimitive('TableUX').index, 4);
    assert.equal(resolveXmsgBizPrimitive(18).typename, 'FOABloksPrimitive');
    assert.throws(() => resolveXmsgBizPrimitive(19), RangeError);
    assert.throws(() => resolveXmsgBizPrimitive('GenAIWeatherWidgetPrimitive'), TypeError);
    for (let i = 1; i <= 18; i++) {
        const t = makeXmsgBizPrimitiveTest(i);
        assert.equal(t.index, i);
        assert.equal(t.section.view_model.primitive.__typename, XMSG_BIZ_PRIMITIVES_18[i - 1]);
        const encoded = proto.Message.encode(proto.Message.fromObject(t.message)).finish();
        assert.ok(proto.Message.decode(encoded).botForwardedMessage.message.richResponseMessage.unifiedResponse.data.length);
    }
    const direct = makeXmsgBizPrimitiveTest('FOAText', { direct: true });
    assert.equal(direct.index, 17);
    assert.ok(direct.message.richResponseMessage);
    const calls = [];
    const sent = await sendXmsgBizPrimitiveTest({ relayMessage: async (jid, message, options) => calls.push({ jid, message, options }) }, '628@s.whatsapp.net', 2);
    assert.equal(sent.typename, 'GenAICodeUXPrimitive');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.botForwardedMessage.message.protocolMessage.type, 14);
});
