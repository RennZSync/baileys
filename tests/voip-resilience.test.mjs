import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { CallManager, createCallManager } from '../lib/Voip/dist/manager.js'
import { Call, CallStatus } from '../lib/Voip/dist/call.js'
import { createVoipHost } from '../lib/Voip/dist/baileys-host.js'
import { openRelay } from '../lib/Voip/dist/relay/connection.js'
import { withTimeout, withRetry } from '../lib/Voip/dist/util.js'

const delay = ms => new Promise(r => setTimeout(r, ms))

function fakeSock() {
  const ev = new EventEmitter()
  const ws = new EventEmitter()
  ws.isOpen = true
  return {
    ev,
    ws,
    logger: { error() {}, warn() {}, info() {}, debug() {}, child() { return this } },
    authState: { creds: { me: { id: '6281@s.whatsapp.net', lid: '111@lid' } }, keys: { get: async () => ({}), set: async () => {} } },
    signalRepository: {
      lidMapping: {
        getLIDForPN: async () => '222@lid',
        getPNForLID: async () => '6282@s.whatsapp.net'
      },
      encryptMessage: async () => ({ type: 'msg', ciphertext: Buffer.from('x') }),
      decryptMessage: async () => Buffer.from('x'),
      migrateSession: async () => {}
    },
    getStatus: () => 'open',
    generateMessageTag: () => 'tag1',
    getUSyncDevices: async () => [{ jid: '6282:1@s.whatsapp.net' }],
    assertSessions: async () => {},
    groupMetadata: async () => ({ participants: [{ id: '6282@s.whatsapp.net' }] }),
    sendNode: async () => {},
    setCallStanzaHandler() {},
    onUnexpectedError() {}
  }
}

function fakeWasmCall(overrides = {}) {
  return {
    id: 'CALL1',
    peer: '6282@s.whatsapp.net',
    creator: '6281@s.whatsapp.net',
    phase: () => 'calling',
    mediaConnected: () => false,
    groupState: () => undefined,
    isMuted: () => false,
    videoStates: () => undefined,
    mediaStats: () => '',
    stats: () => ({}),
    pushPcm: () => true,
    pushVideo: () => true,
    requestPeerKeyframe() {},
    nextEvent: () => new Promise(() => {}),
    pullPcm: () => new Promise(() => {}),
    pullVideo: () => new Promise(() => {}),
    waitEnded: () => new Promise(() => {}),
    terminate: async () => {},
    ...overrides
  }
}

test('withTimeout rejects with clear label; withRetry backs off and recovers', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'uji'), /Timed out after 20ms: uji/)
  let n = 0
  const out = await withRetry(async () => { if (++n < 3) throw new Error('transien'); return 'ok' }, { attempts: 3, delayMs: 1 })
  assert.equal(out, 'ok')
})

test('createCallManager twice on one socket returns the same manager', async () => {
  const sock = fakeSock()
  // Inject fake engine through constructor path used by createCallManager is not exposed;
  // use two managers via createCallManager but stub engine load by destroying after.
  const a = createCallManager(sock, { engineTimeoutMs: 50 })
  const b = createCallManager(sock, { engineTimeoutMs: 50 })
  assert.equal(a, b)
  await a.destroy()
  const c = createCallManager(sock, { engineTimeoutMs: 50 })
  assert.notEqual(c, a)
  await c.destroy()
})

test('place() setup timeout terminates the late orphan call', async () => {
  const sock = fakeSock()
  let terminated = false
  const engine = {
    call: () => delay(60).then(() => fakeWasmCall({ terminate: async () => { terminated = true } })),
    ingest: async () => ({ ack: 'baileys', notices: [], controls: [] }),
    disconnect() {}
  }
  const manager = new CallManager(sock, { setupTimeoutMs: 20 }, () => engine)
  await assert.rejects(manager.place('6282@s.whatsapp.net'), /Timed out.*setting up call/)
  await delay(90)
  assert.equal(terminated, true)
  assert.equal(manager.active.size, 0)
  await manager.destroy()
})

test('engine start failure is retried on next use instead of wedging the manager', async () => {
  const sock = fakeSock()
  let attempts = 0
  const engine = {
    call: async () => fakeWasmCall(),
    ingest: async () => ({ ack: 'baileys', notices: [], controls: [] }),
    disconnect() {}
  }
  const manager = new CallManager(sock, {}, () => {
    attempts++
    if (attempts === 1) throw new Error('wasm load gagal')
    return engine
  })
  manager.on('error', () => {})
  await assert.rejects(manager.place('6282@s.whatsapp.net'), /wasm load gagal/)
  manager.engineFailedAt = 0 // lewati cooldown untuk tes
  const call = await manager.place('6282@s.whatsapp.net')
  assert.equal(call.id, 'CALL1')
  await manager.destroy()
})

test('hangup ends locally even when terminate rejects, and is idempotent', async () => {
  const call = new Call(fakeWasmCall({ terminate: async () => { throw new Error('engine gone') } }), 'outgoing')
  await call.hangup()
  assert.equal(call.status, CallStatus.Ended)
  await call.hangup()
  assert.equal(call.status, CallStatus.Ended)
})

test('pump rejection does not crash and ends the call as media error', async () => {
  const call = new Call(fakeWasmCall({
    nextEvent: async () => { throw new Error('event stream mati') }
  }), 'outgoing')
  const err = await new Promise(resolve => call.once('error', resolve))
  assert.match(err.message, /event stream mati/)
  await delay(10)
  assert.equal(call.status, CallStatus.Ended)
  assert.equal(call.state.endReason.by, 'media')
})

test('watchAck times out instead of hanging forever', async () => {
  const sock = fakeSock()
  const host = createVoipHost(sock, () => {}, { ackTimeoutMs: 30 })
  const { promise } = host.watchAck('abc')
  await assert.rejects(promise, /Timed out after 30ms waiting for call ack abc/)
})

test('openRelay survives throwing cleanup/onClose', async () => {
  let closed = false
  const promise = openRelay(
    { onPacket() {}, onClose() { closed = true; throw new Error('onClose boom') } },
    { timeoutMs: 20 },
    async () => {},
    () => { throw new Error('cleanup boom') }
  )
  await assert.rejects(promise, /Timed out opening the relay channel/)
  assert.equal(closed, true)
})

test('placeGroupCall(groupJid) rings members explicitly, not groupCallById (rz11)', async () => {
  const sock = fakeSock()
  sock.user = { id: '6281:5@s.whatsapp.net' }
  sock.groupMetadata = async () => ({
    participants: [
      { id: '6281@s.whatsapp.net' },
      { id: '6282@s.whatsapp.net' },
      { id: '6283@s.whatsapp.net' },
      { id: '6282@s.whatsapp.net' }
    ]
  })
  let groupArgs = null
  let byIdCalled = false
  const engine = {
    groupCall: async (members, group, video) => { groupArgs = { members, group, video }; return fakeWasmCall() },
    groupCallById: async () => { byIdCalled = true; throw new Error('missing group-call integer attribute') },
    ingest: async () => ({ ack: 'baileys', notices: [], controls: [] }),
    disconnect() {}
  }
  const manager = new CallManager(sock, {}, () => engine)
  const call = await manager.placeGroupCall('120363@g.us', { video: false })
  assert.ok(call)
  assert.equal(byIdCalled, false)
  assert.deepEqual(groupArgs, {
    members: ['6282@s.whatsapp.net', '6283@s.whatsapp.net'],
    group: '120363@g.us',
    video: false
  })
  await manager.destroy()
})

test('watchAck: bare ack held for richer call-service node (rz12)', async () => {
  const sock = fakeSock()
  const host = createVoipHost(sock, async () => { throw new Error('no relay') }, { bareAckGraceMs: 50 })
  const { promise } = host.watchAck('req1')
  sock.ws.emit('TAG:req1', { tag: 'ack', attrs: { id: 'req1', class: 'call' } })
  sock.ws.emit('TAG:req1', { tag: 'iq', attrs: { id: 'req1', type: 'result' }, content: [{ tag: 'group-call', attrs: { 'transaction-id': '1' } }] })
  const bytes = await promise
  assert.ok(Buffer.from(bytes).includes('group-call'))
})

test('watchAck: bare ack settles after grace when nothing richer arrives (rz12)', async () => {
  const sock = fakeSock()
  const host = createVoipHost(sock, async () => { throw new Error('no relay') }, { bareAckGraceMs: 20 })
  const { promise } = host.watchAck('req2')
  sock.ws.emit('TAG:req2', { tag: 'ack', attrs: { id: 'req2', class: 'call' } })
  const bytes = await promise
  assert.ok(bytes.length > 0)
})

test('placeGroupCall auto-falls back to call link on missing group-call attr (rz12)', async () => {
  const sock = fakeSock()
  sock.user = { id: '6281:5@s.whatsapp.net' }
  const sent = []
  sock.sendMessage = async (jid, msg) => { sent.push({ jid, msg }) }
  const engine = {
    groupCall: async () => { throw new Error('call service response failed: missing group-call integer attribute') },
    createCallLink: async () => ({ url: 'https://call.whatsapp.com/audio/TOKEN', token: 'TOKEN' }),
    callLink: async () => fakeWasmCall(),
    ingest: async () => ({ ack: 'baileys', notices: [], controls: [] }),
    disconnect() {}
  }
  const manager = new CallManager(sock, {}, () => engine)
  const call = await manager.placeGroupCall('120363@g.us', { video: false })
  assert.ok(call)
  assert.equal(call.link, 'https://call.whatsapp.com/audio/TOKEN')
  assert.equal(sent[0].jid, '120363@g.us')
  assert.match(sent[0].msg.text, /call\.whatsapp\.com/)
  await manager.destroy()
})
