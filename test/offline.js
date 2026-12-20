import test from 'node:test'
import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import { DesktopMobileE2EEV2Session } from '../vendor/orca/mobile-e2ee-v2-desktop-session'
import { createMobileE2EEV2Fixture, MOBILE_E2EE_V2_VECTOR } from '../vendor/orca/mobile-e2ee-v2-fixtures'
import { encodeMobileE2EEV2Transcript, validateMobileE2EEV2Handshake } from '../vendor/orca/mobile-e2ee-v2-contract'
import { derivePairedE2EEV2KeySchedule } from '../vendor/orca/paired-e2ee-v2-key-schedule'
import { parseOffer, newSession } from '../src/protocol'
import { connect, readListing } from '../src/client'
import './page'

const keys = nacl.box.keyPair()
const hostKey = Buffer.from(keys.publicKey).toString('base64')
const testOffer = {
  endpoint: 'ws://127.0.0.1:6768', publicKeyB64: hostKey,
  v: 2, deviceToken: Buffer.from(nacl.randomBytes(24)).toString('hex'), scope: 'mobile'
}
const code = (patch = {}) => 'orca://pair?code=' +
  Buffer.from(JSON.stringify({ ...testOffer, ...patch })).toString('base64url')
const desktop = hello => DesktopMobileE2EEV2Session.create({
  hello, serverSecretKey: keys.secretKey, expectedContext: { transport: 'direct' }
})

test('Orca 1.4.313 transcript and HKDF public fixture', () => {
  const f = createMobileE2EEV2Fixture()
  const h = validateMobileE2EEV2Handshake(f.hello, f.ready)
  const transcript = encodeMobileE2EEV2Transcript(h)
  const vector = MOBILE_E2EE_V2_VECTOR
  assert.equal(transcript.length, vector.transcriptLength)
  const result = derivePairedE2EEV2KeySchedule({ ...h, transcript, sharedSecret: f.sharedSecret })
  for (const [k, v] of Object.entries(result)) assert.equal(Buffer.from(v).toString('hex'), vector[k + 'Hex'])
})

test('only canonical explicit mobile direct offers, including UTF-8', () => {
  assert.ok(parseOffer(code({ pairedDeviceId: '测试' })))
  for (const patch of [{ v: 1 }, { scope: 'runtime' }, { scope: undefined }, { relay: {} },
    { endpoint: 'http://example.org' }, { endpoint: 'ws://u@host' }, { endpoint: 'ws://host?secret' },
    { endpoint: 'ws://0.0.0.0:10' }, { deviceToken: 'short' }, { publicKeyB64: 'xxxx' }]) {
    assert.ok(!parseOffer(code(patch)))
  }
  for (const value of ['bad', '', code() + '=', code() + '&code=', code().repeat(100)]) assert.ok(!parseOffer(value))
})

test('desktop interop, ordered mixed kinds, gap, reflection, tampering and replay', () => {
  const c = newSession(hostKey)
  const d = desktop(c.hello)
  assert.ok(c.acceptReady(d.ready))
  assert.equal(c.transcriptHashB64, d.transcriptHashB64)
  const f = c.sealText('嗨')
  assert.equal(c.openText(f), null)
  assert.equal(d.openText(f), '嗨')
  assert.equal(d.openText(f), null)
  const text = d.sealText('test')
  const binary = d.sealBinary(Uint8Array.of(1, 2))
  assert.equal(c.openBinary(binary), null)
  assert.equal(c.openBinary(Buffer.from(text, 'base64')), null)
  const bad = Buffer.from(text, 'base64')
  bad[bad.length - 1] ^= 1
  assert.equal(c.openText(bad.toString('base64')), null)
  assert.equal(c.openText(text), 'test')
  assert.deepEqual([...c.openBinary(binary)], [1, 2])
  assert.equal(c.openText(text), null)
  assert.notEqual(newSession(hostKey).hello.clientNonceB64, c.hello.clientNonceB64)
})

function fixture(t) {
  const sent = [], events = []
  let socket, closed = false
  class Socket {
    constructor() { socket = this }
    send(value) { sent.push(value) }
    close() { closed = true }
  }
  const old = globalThis.WebSocket
  globalThis.WebSocket = Socket
  const control = connect(code(), e => events.push(e))
  t.after(() => { control.close(); globalThis.WebSocket = old })
  const inject = data => socket.onmessage({ data })
  function start() {
    socket.onopen()
    const hello = JSON.parse(sent.shift())
    assert.ok(!('deviceToken' in hello))
    return desktop(hello)
  }
  function ready() {
    const d = start()
    inject(JSON.stringify(d.ready))
    const frame = sent.shift()
    assert.ok(!frame.includes(testOffer.deviceToken))
    const auth = JSON.parse(d.openText(frame))
    assert.ok(auth.type === 'e2ee_auth' && auth.v === 2 && auth.deviceToken === testOffer.deviceToken &&
      auth.transcriptHashB64 === d.transcriptHashB64)
    return d
  }
  function authorized() {
    const d = ready()
    inject(d.sealText(JSON.stringify({ type: 'e2ee_authenticated', v: 2, transcriptHashB64: d.transcriptHashB64 })))
    return (method, result, patch = {}) => {
      const req = JSON.parse(d.openText(sent.shift()))
      assert.equal(req.method, method)
      assert.ok(req.deviceToken === testOffer.deviceToken)
      assert.deepEqual(req.params, method === 'runtime.clientCapabilities.update' ? { clientCapabilities: [] } : undefined)
      inject(d.sealText(JSON.stringify({ id: req.id, ok: true, result, ...patch })))
    }
  }
  function stopped(reason) {
    assert.equal(events.at(-1).reason, reason)
    assert.equal(sent.length, 0)
    assert.ok(closed || !socket)
  }
  return { control, sent, events, start, inject, ready, authorized, stopped }
}

test('no socket without native entropy', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
  try { fixture(t).stopped('rng') } finally { Object.defineProperty(globalThis, 'crypto', original) }
})

for (const [name, patch] of Object.entries({
  downgrade: { v: 1 }, key: { desktopPublicKeyB64: btoa('x'.repeat(32)) },
  echo: { clientNonceB64: btoa('x'.repeat(32)) }, selection: { selection: { framing: 1 } },
  context: { context: { transport: 'relay' } }
})) test('ready rejects ' + name + ' before auth', t => {
  const f = fixture(t)
  f.inject(JSON.stringify({ ...f.start().ready, ...patch }))
  f.stopped('pin')
})

for (const mode of ['plaintext', 'transcript', 'extra', 'oversized', 'binary']) {
  test('no RPC after bad auth / ' + mode, t => {
    const f = fixture(t)
    const d = f.ready()
    const msg = JSON.stringify({ type: 'e2ee_authenticated', v: 2,
      transcriptHashB64: mode === 'transcript' ? 'bad' : d.transcriptHashB64,
      ...(mode === 'extra' ? { extra: true } : {}) })
    f.inject(mode === 'plaintext' ? msg : mode === 'oversized' ? 'x'.repeat(1048577) :
      mode === 'binary' ? d.sealBinary(Uint8Array.of(1)).buffer : d.sealText(msg))
    f.stopped(mode === 'oversized' ? 'size' : mode === 'binary' ? 'frame' : 'auth')
  })
}
const status = { appVersion: '1.4.313', protocolVersion: 3, capabilities: ['bots.mobile.v1'] }
const listing = { botsEnabled: true, bots: [{ id: 'a', name: '小绿', paused: false }], needsYou: { a: 2 } }
test('negotiation then status then list, refresh serialized, no other RPC or leaks', t => {
  const f = fixture(t)
  const reply = f.authorized()
  reply('runtime.clientCapabilities.update', {})
  reply('status.get', status)
  reply('bots.list', listing)
  assert.equal(f.events.at(-1).listing.total, 2)
  f.control.refresh()
  f.control.refresh()
  reply('bots.list', { ...listing, bots: [] })
  assert.equal(f.events.at(-1).listing.rows.length, 0)
  f.control.close()
  f.control.refresh()
  assert.equal(f.sent.length, 0)
  assert.ok(!JSON.stringify(f.events).includes(testOffer.deviceToken))
  assert.equal(readListing({ ...listing, needsYou: undefined }).total, null)
  assert.equal(readListing({ ...listing, botsEnabled: false }).rows.length, 0)
  assert.throws(() => readListing({ ...listing, bots: [{ name: 1 }] }))
})

test('correlation enforced', t => {
  const f = fixture(t)
  f.authorized()('runtime.clientCapabilities.update', {}, { id: 'other' })
  f.stopped('frame')
})
test('no list without bots.mobile.v1', t => {
  const f = fixture(t)
  const reply = f.authorized()
  reply('runtime.clientCapabilities.update', {})
  reply('status.get', { ...status, capabilities: [] })
  f.stopped('unsupported')
})

test('no list after protocol incompatibility or RPC refusal', t => {
  const f = fixture(t)
  const reply = f.authorized()
  reply('runtime.clientCapabilities.update', {})
  reply('status.get', { ...status, minCompatibleMobileVersion: 4 })
  f.stopped('frame')
})

test('refused capabilities cannot start a status RPC', t => {
  const f = fixture(t)
  f.authorized()('runtime.clientCapabilities.update', {}, { ok: false, error: { message: 'private' } })
  f.stopped('negotiate')
  assert.ok(!JSON.stringify(f.events).includes('private'))
})

test('a late auth reply cannot restart a timed out connection', t => {
  const original = globalThis.setTimeout
  let expire
  globalThis.setTimeout = (fn, ms) => { expire = { fn, ms }; return 1 }
  try {
    const f = fixture(t)
    f.ready()
    assert.equal(expire.ms, 10000)
    expire.fn()
    f.stopped('timeout')
  } finally { globalThis.setTimeout = original }
})
