import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import { syntheticDesktop } from './desktop.js'
import { SyntheticSpeech, answer, spoken, previous } from './synthetic.js'

// Execute exactly the built setup module, not the test page. Mock only the OS,
// image result and WebSocket, keeping real desktop and production crypto.
const setup = readFileSync('dist/orca-glasses.ink', 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1]
const { default: page } = await import('data:text/javascript;base64,' + Buffer.from(setup).toString('base64'))
for (const handsFree of [false, true]) {
  const desktop = syntheticDesktop()
  let recognition
  globalThis.SpeechRecognition = class extends SyntheticSpeech {
    start() { recognition = this; super.start() }
  }
  const token = Buffer.from(nacl.randomBytes(24)).toString('hex')
  const invitation = 'orca://pair?code=' + Buffer.from(JSON.stringify({
    scope: 'mobile', v: 2, publicKeyB64: desktop.publicKeyB64,
    deviceToken: token, endpoint: 'ws://127.0.0.1:6768'
  })).toString('base64url')

  let stopped = false, released = false, revoked = false, socket
  const track = { stop() { stopped = true } }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  URL.createObjectURL = value => {
    assert.equal(value, stream)
    return 'blob:local-viewfinder'
  }
  URL.revokeObjectURL = value => { revoked = value === 'blob:local-viewfinder' }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true, value: { getUserMedia: async () => stream }
  })
  globalThis.ImageCapture = class {
    async grabFrame() { return { close() { released = true } } }
  }
  globalThis.BarcodeDetector = class {
    async detect() {
      assert.equal(page.data.previewSrc, 'blob:local-viewfinder')
      return [{ rawValue: invitation }]
    }
  }
  const sent = []
  globalThis.WebSocket = class {
    constructor() {
      assert.ok(released && stopped && revoked)
      assert.equal(page.data.previewSrc, '')
      socket = this
    }
    send(frame) { sent.push(frame) }
    close() { this.closed = true }
  }

  const progress = []
  page.setData = patch => {
    Object.assign(page.data, patch)
    assert.ok(!JSON.stringify(page.data).includes(token))
    if (patch.stages?.length) progress.push([patch.notice, patch.stages.findIndex(s => s.phase === 'current') + 1])
  }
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
  assert.deepEqual(progress, [['Reading code', 1], ['Connecting to desktop', 2],
    ['Verifying desktop', 3], ['Authenticating', 3], ['Checking compatibility', 4],
    ['Reading desktop status', 4], ['Loading bots', 5]])
  assert.ok(page.data.connected)
  assert.equal(page.data.rows[0].name, '示例')
  assert.equal(page.data.rows[0].count, '1')
  assert.ok(!JSON.stringify(page.data).includes(token))
  const enter = 'Enter', up = 'ArrowUp', down = 'ArrowDown', back = 'Backspace'
  const text = () => page.data.notice || page.data.markdown || page.data.lines.map(line => line.text).join('')
  page.querySelector = id => {
    assert.equal(id, '#message-scroll')
    return { clientHeight: 182, scrollHeight: page.data.markdown === previous ? 266 : 182 }
  }
  press(enter)
  assert.ok(!page.data.connected)
  assert.equal(page.data.rows.length, 2)
  press(enter)
  assert.equal(page.data.markdown, previous)
  assert.deepEqual(page.data.lines, [])
  press(down)
  assert.equal(page.data.markdown, previous)
  assert.equal(page.data.messageTop, 84)
  assert.equal(page.data.tip, '2/2')
  if (handsFree) {
    assert.ok(page.data.wakeReady)
    let handled = false
    page.onVoiceWakeup({ keyword: '乐奇', preventDefault() { handled = true } })
    assert.ok(handled && recognition)
    assert.equal(text(), 'Listening')
    assert.equal(desktop.writes, 0)
    // The synthetic recognizer emits a final result and ends without a key.
    recognition.finish()
    assert.equal(text(), 'Sending')
    flush()
    assert.equal(desktop.writes, 1)
    assert.equal(text(), 'Message accepted')
    await new Promise(resolve => setTimeout(resolve, 1300))
    flush()
    assert.ok(page.data.wakeReady)
  } else {
    press(up, enter, down, enter)
    assert.equal(text(), 'Listening')
    press(enter)
    assert.equal(page.data.markdown, '')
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
  }
  assert.equal(text(), answer)
  assert.deepEqual(desktop.calls, ['runtime.clientCapabilities.update', 'status.get', 'bots.list',
    'bots.chatTree', 'agentSession.history', 'agentSession.send', 'agentSession.history'])
  press(back, back, up, enter)
  assert.equal(desktop.calls.at(-1), 'bots.list')
  assert.ok(!page.data.connected && progress.length === 7)
  page.onHide()
  assert.ok(!JSON.stringify(page.data).includes(answer))
  assert.ok(socket.closed && sent.length === 0 && page.data.rows.length === 0)
}
console.log('Packed setup passed offline scan, authentication, manual review and hands-free wake. Each isolated run sent one text, refreshed the reply and cleaned up on hide.')
