import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePollContent, makeEventContent, makePinContent, validateWaUsername, parseInviteLink, isLidJid, sendPoll } from '../lib/Utils/wa-features.js';

test('poll content', () => {
  assert.deepEqual(makePollContent({ name: 'A?', values: ['x', 'y'] }).poll.values, ['x', 'y']);
  assert.throws(() => makePollContent({ name: 'A?', values: ['x'] }));
});
test('event + pin', () => {
  assert.ok(makeEventContent({ name: 'Meet', startDate: Date.now() }).event.startDate instanceof Date);
  assert.equal(makePinContent({ key: { id: '1' } }).type, 1);
});
test('username/invite/lid', () => {
  assert.equal(validateWaUsername('@rennz.sync').valid, true);
  assert.equal(validateWaUsername('a').valid, false);
  assert.deepEqual(parseInviteLink('https://chat.whatsapp.com/AbC123'), { type: 'group', code: 'AbC123' });
  assert.equal(isLidJid('123@lid'), true);
});
test('sendPoll mock sock', async () => {
  const calls = [];
  const sock = { sendMessage: async (jid, content) => { calls.push([jid, content]); return { key: { id: 'x' } }; } };
  await sendPoll(sock, '1@s.whatsapp.net', { name: 'A?', values: ['x', 'y'] });
  assert.equal(calls[0][1].poll.name, 'A?');
});
