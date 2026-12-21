import test from 'node:test'
import assert from 'node:assert/strict'
import { generateWAMessageContent } from '../lib/Utils/messages.js'
import { buildSplitPayment, buildPaymentReminder, readSplitPayment } from '../lib/Features/payments.js'
import { makePaymentInviteMessage } from '../lib/Utils/extra-messages.js'
test('proto passthrough payments/call', async () => {
  const m = await generateWAMessageContent({ splitPaymentMessage: { splitId: 's1' } }, {})
  assert.equal(m.splitPaymentMessage.splitId, 's1')
  const c = await generateWAMessageContent({ callLogMesssage: { callOutcome: 7 } }, {})
  assert.ok(c.callLogMesssage)
})
test('split/reminder terbungkus + expiry masa depan', () => {
  const s = buildSplitPayment({ splitId: 's1', participants: [{ jid: '1@s.whatsapp.net' }] })
  assert.equal(readSplitPayment(s).splitId, 's1')
  assert.ok(buildPaymentReminder({ reminderId: 'r1' }).paymentReminderMessage)
  assert.ok(Number(makePaymentInviteMessage(1).paymentInviteMessage.expiryTimestamp) > Date.now()/1000)
})

import { isUsernameKey } from '../lib/Utils/username/index.js'
test('username key 6', () => { assert.ok(isUsernameKey('1234')); assert.ok(isUsernameKey('AB3K9Z')); assert.equal(isUsernameKey('IOU123'), false) })
