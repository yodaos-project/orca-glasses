import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import { DesktopMobileE2EEV2Session } from '../vendor/orca/mobile-e2ee-v2-desktop-session'

// Execute exactly the built setup module, not the test page. Mock only the OS,
// image result and WebSocket, keeping real desktop and production crypto.
const setup = readFileSync('dist/orca-glasses.ink', 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1]
const { default: page } = await import('data:text/javascript;base64,' + Buffer.from(setup).toString('base64'))
const keys = nacl.box.keyPair()
const token = Buffer.from(nacl.randomBytes(24)).toString('hex')
const invitation = 'orca://pair?code=' + Buffer.from(JSON.stringify({
  scope: 'mobile', v: 2, publicKeyB64: Buffer.from(keys.publicKey).toString('base64'),
  deviceToken: token, endpoint: 'ws://127.0.0.1:6768'
})).toString('base64url')

let stopped = false, released = false, socket
const track = { stop() { stopped = true } }
Object.defineProperty(navigator, 'mediaDevices', {
  value: { getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }) }
})
globalThis.ImageCapture = class {
  async grabFrame() { return { close() { released = true } } }
}
globalThis.BarcodeDetector = class {
  async detect() { return [{ rawValue: invitation }] }
}
const sent = []
globalThis.WebSocket = class {
  constructor() { socket = this }
  send(frame) { sent.push(frame) }
  close() { this.closed = true }
}

page.setData = patch => { Object.assign(page.data, patch) }
page.onLoad()
page.onShow()
await page.scan()
assert.ok(socket && released && stopped)
socket.onopen()
const desktop = DesktopMobileE2EEV2Session.create({
  hello: JSON.parse(sent.shift()), serverSecretKey: keys.secretKey,
  expectedContext: { transport: 'direct' }
})
socket.onmessage({ data: JSON.stringify(desktop.ready) })
const receive = () => JSON.parse(desktop.openText(sent.shift()))
const emit = message => socket.onmessage({ data: desktop.sealText(JSON.stringify(message)) })
const auth = receive()
assert.ok(auth.type === 'e2ee_auth' && auth.v === 2 &&
  auth.transcriptHashB64 === desktop.transcriptHashB64 && auth.deviceToken === token)
emit({ type: 'e2ee_authenticated', v: 2, transcriptHashB64: desktop.transcriptHashB64 })
for (const [method, result] of [
  ['runtime.clientCapabilities.update', {}],
  ['status.get', { appVersion: '1.4.313', protocolVersion: 3, capabilities: ['bots.mobile.v1'] }],
  ['bots.list', { botsEnabled: true, bots: [{ id: 'test', name: '示例', paused: false }], needsYou: { test: 1 } }]
]) {
  const req = receive()
  assert.ok(req.method === method && req.deviceToken === token)
  emit({ id: req.id, ok: true, result })
}
assert.equal(page.data.rows[0].name, '示例')
assert.equal(page.data.rows[0].tag, '+1')
assert.ok(!JSON.stringify(page.data).includes(token))
page.onHide()
assert.ok(socket.closed && sent.length === 0 && page.data.rows.length === 0)
console.log('Packed setup passed offline scan, desktop authentication, RPC order, HUD data and hide cleanup.')
