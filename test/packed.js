import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import { syntheticDesktop } from './desktop.js'
import { SyntheticSpeech, answer, spoken, previous } from './synthetic.js'

// Execute exactly the built setup module, not the test page. Mock only the OS,
// image result and WebSocket, keeping real desktop and production crypto.
const setup = readFileSync('dist/orca-glasses.ink', 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1]
const { default: page } = await import('data:text/javascript;base64,' + Buffer.from(setup).toString('base64'))
const desktop = syntheticDesktop()
globalThis.SpeechRecognition = SyntheticSpeech
const token = Buffer.from(nacl.randomBytes(24)).toString('hex')
const invitation = 'orca://pair?code=' + Buffer.from(JSON.stringify({
  scope: 'mobile', v: 2, publicKeyB64: desktop.publicKeyB64,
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
function flush() {
  while (sent.length) socket.onmessage({ data: desktop.receive(sent.shift()) })
}
function press(...keys) {
  for (const code of keys) {
    page.onKeyUp({ code, preventDefault() {} })
    flush()
  }
}
flush()
assert.equal(page.data.rows[0].name, '示例')
assert.equal(page.data.rows[0].count, '1')
assert.ok(!JSON.stringify(page.data).includes(token))
const enter = 'Enter', up = 'ArrowUp', down = 'ArrowDown', back = 'Backspace'
const text = () => page.data.notice || page.data.lines.map(line => line.text).join('')
press(enter)
assert.equal(page.data.rows.length, 2)
press(enter)
const first = text()
press(down)
assert.equal(first + text(), previous)
press(up, enter, down, enter)
assert.equal(text(), 'Listening')
press(enter)
const start = text()
press(down)
assert.equal(start + text(), spoken)
press(enter)
assert.equal(page.data.rows[0].focus, 'selected')
assert.equal(desktop.writes, 0)
press(down, enter)
assert.equal(desktop.writes, 1)
assert.equal(text(), 'Message accepted')
press(enter)
assert.equal(text(), answer)
assert.deepEqual(desktop.calls, ['runtime.clientCapabilities.update', 'status.get', 'bots.list',
  'bots.chatTree', 'agentSession.history', 'agentSession.send', 'agentSession.history'])
press(back, back, up, enter)
assert.equal(desktop.calls.at(-1), 'bots.list')
page.onHide()
assert.ok(!JSON.stringify(page.data).includes(answer))
assert.ok(socket.closed && sent.length === 0 && page.data.rows.length === 0)
console.log('Packed setup passed offline scan, desktop authentication, history, synthetic ASR review, one isolated write, reply, refresh and hide cleanup.')
