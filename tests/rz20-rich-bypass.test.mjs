import test from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import { AIRich } from '../lib/MessageBuilder/index.js';

const decodeBase64 = (built) => JSON.parse(Buffer.from(built.message.richResponseMessage.unifiedResponse.data, 'base64').toString());

test('directShape minimal menyamakan ID dan membuang field kosong', async () => {
  const rich = new AIRich({ relayMessage: async () => {} });
  rich.addText('minimal');
  const built = await rich.build('1@g.us', { direct: true, directShape: 'minimal' });
  assert.ok(!built.message.botForwardedMessage);
  assert.deepEqual(Object.keys(built.message.messageContextInfo), ['botMetadata']);
  assert.ok(!built.message.messageContextInfo.botMetadata.richResponseSourcesMetadata);
  assert.ok(!built.message.richResponseMessage.contextInfo);
  assert.equal(decodeBase64(built).response_id, built.message.messageContextInfo.botMetadata.botResponseId);
  const back = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(built.message)).finish());
  assert.ok(back.richResponseMessage);
});

test('direct default tetap shape current', async () => {
  const rich = new AIRich({ relayMessage: async () => {} });
  rich.addText('current');
  const built = await rich.build('1@g.us', { direct: true });
  assert.equal(built.message.messageContextInfo.deviceListMetadataVersion, 2);
  assert.deepEqual(built.message.messageContextInfo.botMetadata.richResponseSourcesMetadata.sources, []);
  assert.notEqual(decodeBase64(built).response_id, built.message.messageContextInfo.botMetadata.botResponseId);
});

test('unifiedEncoding raw menghasilkan JSON mentah', async () => {
  const rich = new AIRich({ relayMessage: async () => {} });
  rich.addText('raw');
  const built = await rich.build('1@g.us', { unifiedEncoding: 'raw' });
  const data = built.message.botForwardedMessage.message.richResponseMessage.unifiedResponse.data;
  assert.equal(JSON.parse(data).sections[0].view_model.primitive.text, 'raw');
});

test('directBypassEdit opt-in mengirim edit top-level', async () => {
  const relays = [];
  const rich = new AIRich({ relayMessage: async (jid, message, options) => relays.push({ jid, message, options }) });
  rich.addText('direct edit');
  await rich.send('1@g.us', { direct: true, directShape: 'minimal', directBypassEdit: true });
  assert.equal(relays.length, 2);
  assert.ok(relays[0].message.richResponseMessage);
  assert.equal(relays[1].message.protocolMessage.type, 14);
  assert.ok(relays[1].message.protocolMessage.editedMessage.richResponseMessage);
  assert.ok(!relays[1].message.botForwardedMessage);
});

test('direct tanpa directBypassEdit tetap satu relay', async () => {
  const relays = [];
  const rich = new AIRich({ relayMessage: async (...args) => relays.push(args) });
  rich.addText('direct saja');
  await rich.send('1@g.us', { direct: true });
  assert.equal(relays.length, 1);
});

test('opsi bypass tidak valid ditolak', async () => {
  const rich = new AIRich({ relayMessage: async () => {} });
  rich.addText('x');
  await assert.rejects(() => rich.build('1@g.us', { directShape: 'minimal' }), /requires direct/);
  await assert.rejects(() => rich.build('1@g.us', { direct: true, directShape: 'aneh' }), /directShape/);
  await assert.rejects(() => rich.build('1@g.us', { unifiedEncoding: 'gzip' }), /unifiedEncoding/);
});
