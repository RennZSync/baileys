import test from 'node:test'
import assert from 'node:assert/strict'
import { proto } from '../WAProto/index.js'

test('proto gabungan: tipe baru ada', () => {
  for (const name of ['FutureProofMessage','HatchMetadataSync','AIAgentsChatRequest','WriteWithAIRequest','VoiceSessionRequest','OfferClaim','UserDataIndexStatusResponse','Reportable']) {
    assert.ok(proto[name] || proto.Message?.[name], name)
  }
  assert.ok(proto.MiTransportAdminMessage.XmatMessengerChatFontChange)
  assert.ok(proto.Message.FutureProofMessage)
  assert.ok(proto.SessionStructure.PendingKyberPreKey)
  assert.ok(proto.Message.ProtocolMessage.SyncRequestMutationRetry)
})

test('proto gabungan: Message 124 field encode/decode', () => {
  const msg = proto.Message.create({
    conversation: 'halo sayang',
    audioStickerPackMessage: { message: { stickerMessage: { mimetype: 'image/webp' } } },
    upiQrImageMessage: {},
    newsletterFollowerInviteMessage: {},
    newsletterAdminProfileMessageV2: { message: { conversation: 'x' } }
  })
  const buf = proto.Message.encode(msg).finish()
  const dec = proto.Message.decode(buf)
  assert.equal(dec.conversation, 'halo sayang')
  assert.ok(dec.audioStickerPackMessage)
  assert.ok(dec.upiQrImageMessage)
  assert.ok(dec.newsletterFollowerInviteMessage)
  assert.ok(dec.newsletterAdminProfileMessageV2)
})

test('proto gabungan: tipe rekonstruksi encode/decode', () => {
  const buf = proto.OfferClaim.encode({ offerId: 42, incentiveTransactionId: 'abc' }).finish()
  const dec = proto.OfferClaim.decode(buf)
  assert.equal(Number(dec.offerId), 42)
  assert.equal(dec.incentiveTransactionId, 'abc')
  const buf2 = proto.UserDataIndexStatusResponse.encode({ status: 1, chatsTotal: 7 }).finish()
  assert.equal(proto.UserDataIndexStatusResponse.decode(buf2).chatsTotal, 7)
})
