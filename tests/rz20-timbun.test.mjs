import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'crypto';
import { EventEmitter } from 'events';
import * as b from '../lib/index.js';

test('rz20 timbun exports', () => {
  assert.equal(b.WA_WEB_CLIENT_REVISION_FALLBACK, 1060075468);
  assert.equal(b.buildSharableEventRsvpInput('going').rsvp_status, 'GOING');
  assert.equal(b.buildSharableEventCreateInput({ name: 'X' }).name, 'X');
  assert.equal(b.resolveChatThemePreset('pink'), 'Pink');
  assert.equal(b.buildGroupEmailInvitesCreateInput('1@g.us', ['a@b.c']).emails[0], 'a@b.c');
  assert.equal(b.buildMembershipApprovalRequestsVariables('1@g.us').id, '1@g.us');
  assert.equal(b.parseCanonicalNoncePayload(Buffer.from(JSON.stringify({ nonce: 'n', fbid: 1 }))).fbid, '1');
  const c = b.makeBoundedTTLCache({ max: 2, ttlMs: 1000 });
  c.set('a', 1); c.set('b', 2); c.set('c', 3);
  assert.equal(c.get('a'), undefined); assert.equal(c.get('c'), 3);
  const mac = createHmac('sha256', 'k').update('data').digest();
  assert.equal(b.verifyMediaMac({ data: 'data', macKey: 'k', expectedMac: mac }), true);
  assert.equal(b.buildSpamListNode({ jids: ['1@s.whatsapp.net'] }).content.length, 1);
});

test('status ack handler acks only with id', async () => {
  const ws = new EventEmitter(); const acked = [];
  const off = b.attachStatusAckHandler(ws, n => acked.push(n.attrs.id));
  ws.emit('CB:status', { attrs: {} });
  ws.emit('CB:status', { attrs: { id: 'x1' } });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(acked, ['x1']);
  off();
});
