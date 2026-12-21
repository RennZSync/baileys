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
