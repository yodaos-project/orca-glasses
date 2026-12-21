import test from 'node:test'
import assert from 'node:assert/strict'
import { createPage } from '../src/page'
import { motionGate } from '../src/scanner'

function page() {
  const hud = createPage()
  hud.setData = data => Object.assign(hud.data, data)
  hud.onLoad()
  hud.onShow()
  hud.press = code => {
    let handled = false
    hud.onKeyUp({ code, preventDefault: () => { handled = true } })
    return handled
  }
  return hud
}

function camera(t, getUserMedia) {
  const before = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  t.after(() => {
    if (before) Object.defineProperty(navigator, 'mediaDevices', before)
    else delete navigator.mediaDevices
  })
}

function previewCamera(t, hud) {
  let closed = 0, stopped = 0, opened = 0
  const revoked = []
  const track = { stop() { stopped++ } }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  camera(t, async () => stream)
  t.mock.method(URL, 'createObjectURL', source => {
    assert.equal(source, stream)
    return 'blob:view-' + (++opened)
  })
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  const capture = globalThis.ImageCapture, detector = globalThis.BarcodeDetector, wx = globalThis.wx
  globalThis.ImageCapture = class {
    constructor(source) { assert.equal(source, track) }
    async grabFrame() { return { width: 1280, height: 720, close() { closed++ } } }
  }
  globalThis.BarcodeDetector = class { async detect() { return [] } }
  t.after(() => {
    hud.onUnload()
    Object.assign(globalThis, { ImageCapture: capture, BarcodeDetector: detector, wx })
  })
  return () => ({ closed, stopped, revoked })
}

function motionFixture(t) {
  let at = 0, sensor, stops = 0
  const old = globalThis.Gyroscope
  globalThis.Gyroscope = class extends EventTarget {
    constructor({ frequency }) {
      super()
      assert.equal(frequency, 20)
      sensor = this
    }
    start() {}
    stop() { stops++ }
  }
  t.after(() => { globalThis.Gyroscope = old })
  t.mock.method(performance, 'now', () => at)
  return {
    advance(ms) { at += ms },
    read(rate, ms = 50) {
      at += ms
      Object.assign(sensor, { x: 0, y: rate, z: 0, hasReading: rate != null })
      sensor.dispatchEvent(new Event('reading'))
    },
    fail() { sensor.dispatchEvent(new Event('error')) },
    stops: () => stops
  }
}

function fakeTimers(t) {
  const timers = new Map()
  let id = 0
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    timers.set(++id, { fn, ms })
    return id
  })
  t.mock.method(globalThis, 'clearTimeout', key => timers.delete(key))
  return key => {
    const { fn } = timers.get(key)
    timers.delete(key)
    return fn()
  }
}

test('gyro requires a steady window, resets on movement, tolerates sensor silence and detaches', t => {
  const m = motionFixture(t)
  const gate = motionGate()
  m.read(null)
  m.read(NaN)
  assert.ok(!gate.stable())
  for (let i = 0; i < 4; i++) m.read(0.04)
  assert.ok(!gate.stable())
  m.read(0.02)
  assert.ok(gate.stable())
  m.read(-0.5)
  assert.ok(!gate.stable())
  m.advance(700)
  assert.ok(gate.stable())
  m.read(0.45)
  assert.ok(!gate.stable())
  m.fail()
  assert.ok(gate.stable())
  gate.close()
  gate.close()
  assert.ok(!gate.stable())
  assert.equal(m.stops(), 1)
})

test('native preview takes no snapshots in motion, throttles scans and leaves IMU on hide', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const m = motionFixture(t), run = fakeTimers(t)
  await hud.scan()
  m.read(2)
  await run(hud.nextScan)
  assert.equal(resources().closed, 0)
  assert.equal(hud.data.tip, 'Hold still')
  for (let i = 0; i < 5; i++) m.read(0)
  await run(hud.nextScan)
  assert.equal(resources().closed, 1)
  m.advance(450)
  await run(hud.nextScan)
  assert.equal(resources().closed, 1)
  m.advance(250)
  await run(hud.nextScan)
  assert.equal(resources().closed, 2)
  hud.onHide()
  assert.equal(m.stops(), 1)
  assert.equal(resources().stopped, 1)
})

test('fallback draws new frames during a slow decode, limits concurrency and drops late matches', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const run = fakeTimers(t)
  let done, decodes = 0, drawn = 0
  globalThis.wx = { createCanvasContext: () => ({
    drawImage() { drawn++ }, clearRect() {}, flush() {}
  }) }
  globalThis.BarcodeDetector = class {
    detect() { decodes++; return new Promise(resolve => { done = resolve }) }
  }
  const pending = hud.scan()
  await Promise.resolve()
  await Promise.resolve()
  hud.videoEvent({ type: 'error', currentTarget: { id: hud.data.previewId } })
  for (let i = 0; i < 4; i++) await run(hud.nextScan)
  assert.equal(drawn, 4)
  assert.equal(decodes, 1)
  hud.press('Backspace')
  done([{ rawValue: 'private' }])
  await pending
  assert.equal(hud.mode, 'idle')
  assert.equal(resources().closed, 5)
  assert.equal(hud.nextScan, null)
})

test('only an explicit Wide tap releases the live track and takes one in-memory scan when steady', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const m = motionFixture(t), run = fakeTimers(t)
  let shots = 0
  const bytes = Uint8Array.of(9, 8, 7)
  globalThis.wx = { media: { createCameraContext: () => ({
    async takePhoto(options) {
      shots++
      assert.ok(!hud.stream && !hud.data.previewSrc)
      assert.equal(resources().stopped, 1)
      assert.deepEqual(options, { mode: 'wide', quality: 'high', enableSystemPreview: false })
      return { data: bytes.buffer, mimeType: 'image/jpeg' }
    }
  }) } }
  globalThis.BarcodeDetector = class {
    async detect(blob) {
      assert.equal(blob.size, 3)
      assert.equal(blob.type, 'image/jpeg')
      return [{ rawValue: 'private' }]
    }
  }
  await hud.scan()
  assert.equal(hud.data.caption, 'Wide')
  hud.press('Enter')
  hud.press('Enter')
  m.read(1)
  await run(hud.nextScan)
  assert.equal(shots, 0)
  for (let i = 0; i < 5; i++) m.read(0.01)
  await run(hud.nextScan)
  assert.equal(hud.mode, 'wide')
  hud.press('Enter')
  await run(hud.nextScan)
  assert.equal(shots, 1)
  assert.equal(m.stops(), 1)
  assert.deepEqual([...bytes], [0, 0, 0])
  assert.equal(hud.data.notice, 'Invalid pairing code')
  assert.ok(!JSON.stringify(hud.data).includes('private'))
})

test('leaving during a wide shot discards the returned bytes before detection', async t => {
  const hud = page()
  previewCamera(t, hud)
  const run = fakeTimers(t)
  let done, detected = 0
  globalThis.wx = { media: { createCameraContext: () => ({
    takePhoto() { return new Promise(resolve => { done = resolve }) }
  }) } }
  globalThis.BarcodeDetector = class { async detect() { detected++; return [] } }
  await hud.scan()
  hud.press('Enter')
  await run(hud.nextScan)
  const pending = run(hud.nextScan)
  hud.onHide()
  const bytes = Uint8Array.of(4, 2)
  done({ data: bytes.buffer, mimeType: 'image/jpeg' })
  await pending
  assert.deepEqual([...bytes], [0, 0])
  assert.equal(detected, 1) // Only the initial automatic frame.
  assert.equal(hud.mode, 'idle')
})

test('live preview shares the only camera track and a late event cannot affect a retry', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  await hud.scan()
  const currentTarget = { id: hud.data.previewId }
  assert.equal(hud.data.previewSrc, 'blob:view-1')
  hud.videoEvent({ type: 'playing', currentTarget })
  assert.equal(hud.previewAlarm, null)
  assert.ok(hud.press('Backspace'))
  assert.equal(hud.data.previewSrc, '')
  await hud.scan()
  hud.videoEvent({ type: 'error', currentTarget })
  assert.equal(hud.data.previewSrc, 'blob:view-2')
  hud.onHide()
  assert.deepEqual(resources(), { closed: 2, stopped: 2, revoked: ['blob:view-1', 'blob:view-2'] })
  assert.ok(!JSON.stringify(hud.data).includes('blob:view'))
  assert.ok(!hud.nextScan && !hud.previewAlarm && !hud.stream)
})

test('unsupported native preview falls back to capture frames and clears the canvas on hide', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const calls = []
  globalThis.wx = { createCanvasContext: id => ({
    drawImage(frame, ...rect) { calls.push([id, frame.width, ...rect]) },
    clearRect(...rect) { calls.push(rect) }, flush() { calls.push('flush') }
  }) }
  await hud.scan()
  hud.videoEvent({ type: 'error', currentTarget: { id: hud.data.previewId } })
  assert.equal(hud.data.previewSrc, '')
  assert.deepEqual(resources().revoked, ['blob:view-1'])
  const frame = { width: 800, height: 600, private: 'pixels' }
  hud.drawFrame(frame)
  assert.ok(!JSON.stringify(hud.data).includes('pixels'))
  hud.onHide()
  hud.drawFrame(frame)
  assert.deepEqual(calls, [['finder', 800, 52, 0, 312, 234], 'flush', [0, 0, 416, 234], 'flush'])
  assert.ok(!hud.canvas && !hud.stream)
  assert.equal(resources().stopped, 1)
})

test('preview startup and scan deadlines cannot leave a camera open or report a network error', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const timers = new Map()
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => { timers.set(ms, fn); return ms })
  t.mock.method(globalThis, 'clearTimeout', id => timers.delete(id))
  await hud.scan()
  timers.get(2500)()
  assert.equal(hud.data.previewSrc, '')
  assert.equal(hud.mode, 'detect')
  assert.equal(resources().stopped, 0)
  timers.get(16000)()
  assert.equal(hud.data.notice, 'No code found')
  assert.equal(timers.size, 0)
  assert.deepEqual(resources(), { stopped: 1, closed: 1, revoked: ['blob:view-1'] })
})

test('Ink video events omit currentTarget and must not force a fallback after playback starts', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const timers = new Map()
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => { timers.set(ms, fn); return ms })
  t.mock.method(globalThis, 'clearTimeout', id => timers.delete(id))
  await hud.scan()
  const watchdog = timers.get(2500)
  hud.videoEvent({ type: 'playing', detail: null })
  assert.ok(!timers.has(2500))
  watchdog()
  assert.equal(hud.data.previewSrc, 'blob:view-1')
  assert.deepEqual(resources().revoked, [])
  hud.videoEvent({ type: 'error', detail: null })
  assert.equal(hud.data.previewSrc, '')
  assert.deepEqual(resources().revoked, ['blob:view-1'])
  hud.onHide()
})

test('missing camera waits for video input and never starts capture without a second tap', async t => {
  const hud = page()
  const run = fakeTimers(t)
  let calls = 0, available = false
  camera(t, async () => {
    calls++
    throw new DOMException('private', 'NotFoundError')
  })
  navigator.mediaDevices.enumerateDevices = async () =>
    [{ kind: available ? 'videoinput' : 'audioinput', label: 'private' }]
  await hud.scan()
  assert.equal(hud.mode, 'recover')
  assert.equal(hud.data.notice, 'Waiting for camera')
  assert.ok(!hud.data.action)
  hud.press('Enter')
  await run(hud.nextScan)
  assert.equal(hud.mode, 'recover')
  available = true
  await run(hud.nextScan)
  assert.equal(hud.mode, 'idle')
  assert.equal(hud.data.label, 'Camera detected')
  assert.equal(hud.data.caption, 'Retry')
  assert.equal(calls, 1)
  assert.equal(hud.alarm, null)
  assert.ok(!JSON.stringify(hud.data).includes('private'))
  hud.press('Enter')
  await Promise.resolve()
  assert.equal(calls, 2)
  hud.onUnload()
})

test('frame loss releases the live preview and ignores a late camera check after back', async t => {
  const hud = page(), resources = previewCamera(t, hud)
  const run = fakeTimers(t)
  let resolve
  globalThis.ImageCapture = class {
    async grabFrame() { throw new DOMException('private', 'NotReadableError') }
  }
  navigator.mediaDevices.enumerateDevices = () => new Promise(done => { resolve = done })
  await hud.scan()
  assert.equal(hud.mode, 'recover')
  assert.deepEqual(resources(), { stopped: 1, closed: 0, revoked: ['blob:view-1'] })
  assert.equal(hud.data.previewSrc, '')
  const pending = run(hud.nextScan)
  hud.press('Backspace')
  resolve([{ kind: 'videoinput' }])
  await pending
  assert.equal(hud.data.label, 'Disconnected')
  assert.ok(!hud.alarm && !hud.nextScan)
})

test('camera recovery is bounded even if enumeration hangs, and never retries denied access', async t => {
  const hud = page(), run = fakeTimers(t)
  let permission = false, polls = 0
  camera(t, async () => { throw new DOMException('private', permission ? 'NotAllowedError' : 'NotReadableError') })
  navigator.mediaDevices.enumerateDevices = () => { polls++; return new Promise(() => {}) }
  await hud.scan()
  run(hud.nextScan)
  run(hud.alarm)
  assert.equal(hud.data.notice, 'Camera unavailable')
  assert.equal(hud.nextScan, null)
  permission = true
  await hud.scan()
  assert.equal(hud.data.notice, 'Camera is off')
  assert.equal(polls, 1)
  assert.ok(!hud.alarm && !hud.nextScan)
})

test('errors preserve the failed step and a retry clears the old path', () => {
  const hud = page()
  for (const [state, reason, step, hint] of [
    ['code', 'relay', 1, /Local only/], ['dial', 'network', 2, /LAN/],
    ['dial', 'timeout', 2, /Wi-Fi/], ['auth', 'auth', 3, /new code/],
    ['status', 'status', 4, /version/], ['list', 'list', 5, /reconnect/]
  ]) {
    hud.progress(state)
    hud.error(reason)
    assert.equal(hud.data.label, 'Step ' + step + ' of 5')
    assert.equal(hud.data.stages[step - 1].phase, 'failed')
    assert.ok(hud.data.stages.slice(0, step - 1).every(stage => stage.symbol === 'check'))
    assert.ok(hud.data.stages.slice(step).every(stage => stage.phase === 'pending'))
    assert.match(hud.data.subtitle, hint)
    hud.progress('capture')
    assert.deepEqual(hud.data.stages, [])
  }
  hud.snapshot = {}
  hud.progress('list')
  assert.equal(hud.data.notice, 'Refreshing bots')
  hud.error('network')
  assert.equal(hud.data.stages.length, 0)
})

test('camera permission error, retry, no capture on show or after hide', async t => {
  const hud = page()
  let calls = 0
  camera(t, async args => {
    calls++
    assert.equal(args.audio, false)
    throw new DOMException('internal data', 'NotAllowedError')
  })
  assert.equal(calls, 0)
  await hud.scan()
  assert.equal(hud.data.notice, 'Camera is off')
  assert.ok(!JSON.stringify(hud.data).includes('internal data'))
  hud.press('Enter')
  await Promise.resolve()
  assert.equal(calls, 2)
  hud.onHide()
  assert.ok(!hud.press('Enter'))
  assert.equal(calls, 2)
})

test('late camera grant after unload releases tracks without scanning', async t => {
  const hud = page()
  let resolve, stopped = false
  camera(t, () => new Promise(r => { resolve = r }))
  const pending = hud.scan()
  hud.onUnload()
  resolve({ getTracks: () => [{ stop: () => { stopped = true } }] })
  await pending
  assert.ok(stopped)
  assert.equal(hud.alarm, null)
})

test('late detection after back closes bitmap, does not connect', async () => {
  const hud = page()
  let closed = false, resolve, called = false
  hud.begin = () => { called = true }
  hud.progress('detect')
  const pending = hud.readFrame(hud.generation,
    { grabFrame: async () => ({ close: () => { closed = true } }) },
    { detect: () => new Promise(r => { resolve = r }) }, 1)
  await Promise.resolve()
  assert.ok(hud.press('Backspace'))
  resolve([{ rawValue: 'private' }])
  await pending
  assert.ok(closed && !called)
  assert.equal(hud.mode, 'idle')
})

test('zero and multiple codes release resources, never display rawValue', async () => {
  for (const matches of [[], [{ rawValue: 'private' }, { rawValue: 'private' }]]) {
    const hud = page()
    let closed = false, stopped = false
    hud.stream = { getTracks: () => [{ stop() { stopped = true } }] }
    await hud.readFrame(hud.generation, { grabFrame: async () => ({ close: () => { closed = true } }) },
      { detect: async () => matches }, 1)
    assert.ok(closed && stopped)
    assert.equal(hud.mode, 'error')
    assert.ok(!JSON.stringify(hud.data).includes('private'))
  }
})

test('four visible rows, navigation bounds, refresh and disconnect', () => {
  const hud = page()
  let refresh = 0, closed = 0
  hud.mode = 'online'
  hud.client = { refresh: () => refresh++, close: () => closed++ }
  hud.snapshot = {
    status: { version: '1.4.313' },
    listing: { rows: Array.from({ length: 8 }, (_, i) => ({ name: '助手' + i, paused: i === 0, count: i === 0 ? 3 : 0 })),
      total: 3, enabled: true }
  }
  hud.renderRows()
  assert.equal(hud.data.rows[0].count, '3')
  assert.equal(hud.data.rows[0].tag, 'Paused')
  assert.equal(hud.data.rows[0].icon, 'pause')
  assert.equal(hud.data.rows.length, 4)
  assert.equal(hud.data.badge, 'attention')
  assert.equal(hud.data.label, '3')
  for (let i = 0; i < 12; i++) hud.press('ArrowDown')
  assert.equal(hud.data.rows[3].name, '助手7')
  assert.equal(hud.data.rows[3].focus, 'selected')
  hud.press('ArrowUp')
  assert.equal(hud.index, 6)
  hud.press('Enter')
  assert.equal(refresh, 1)
  hud.snapshot.listing.rows = []
  hud.renderRows()
  assert.equal(hud.data.notice, 'No bots yet')
  assert.ok(hud.press('Backspace'))
  assert.equal(hud.snapshot, null)
  assert.equal(closed, 1)
  assert.ok(!hud.press('Backspace'))
})

test('hide invalidates pending state and clears any bot data', () => {
  const hud = page()
  let closed = 0
  hud.client = { close() { closed++ } }
  hud.setData({ rows: [{ name: 'test' }] })
  hud.onHide()
  hud.onShow()
  assert.equal(hud.data.rows.length, 0)
  hud.onUnload()
  assert.equal(closed, 1)
})

test('tap a bot to read its chats, select refresh above the first row without opening a chat', () => {
  const hud = page()
  const rows = Array.from({ length: 5 }, (_, i) => ({ name: 'Bot ' + i }))
  let refresh = 0, selected
  hud.mode = 'online'
  hud.client = {
    refresh() { refresh++ },
    chats(bot) { selected = bot; return true },
    leaveChat() {}, leaveBot() {}, close() {}
  }
  hud.snapshot = { status: { structured: true }, listing: { enabled: true, rows, total: 0 } }
  hud.renderRows()
  assert.equal(hud.data.label, '')
  hud.press('ArrowUp')
  hud.press('ArrowUp')
  assert.equal(hud.data.rows.length, 4)
  assert.equal(hud.data.rows[0].name, 'Refresh')
  assert.equal(hud.data.rows[0].focus, 'selected')
  assert.equal(refresh, 0)
  hud.press('Enter')
  assert.equal(refresh, 1)
  assert.equal(selected, undefined)
  hud.renderRows()
  assert.equal(hud.data.rows[0].name, 'Bot 0')
  hud.press('ArrowUp')
  hud.press('ArrowDown')
  hud.press('ArrowDown')
  hud.press('Enter')
  assert.equal(selected, rows[1])
  assert.equal(hud.data.notice, 'Loading chats')
  hud.reader.update({ state: 'chats', chats: [] })
  hud.press('Backspace')
  assert.equal(hud.data.rows[1].focus, 'selected')
  hud.press('Backspace')
  assert.equal(hud.data.label, 'Disconnected')
})

test('only active scanning shows the sweep and untrusted host data cannot select artwork', () => {
  const hud = page()
  assert.equal(hud.data.effect, 'ready')
  hud.progress('detect')
  assert.equal(hud.data.effect, 'sweep')
  hud.progress('auth')
  assert.equal(hud.data.effect, 'busy')
  assert.equal(hud.data.glyph, 'spinner')
  hud.error('denied')
  assert.equal(hud.data.effect, 'still')
  assert.equal(hud.data.glyph, 'alert')
  hud.onHide()
  assert.equal(hud.data.effect, 'ready')
  for (const uri of Object.values(hud.data.icons)) {
    assert.match(uri, /^data:image\/svg\+xml,/)
    assert.doesNotMatch(decodeURIComponent(uri), /<script|<foreignObject|href=|url\(/i)
  }
})

test('selection stays inside the visible four-row window and the refresh shortcut is explicit', () => {
  const hud = page()
  const rows = Array.from({ length: 6 }, (_, i) => ({ name: '示例 ' + i, icon: 'send' }))
  hud.mode = 'online'
  hud.snapshot = { status: { structured: true }, listing: { enabled: true, rows } }
  hud.renderRows()
  assert.equal(hud.data.shortcut, 'refresh')
  for (let i = 0; i < rows.length; i++) {
    const selected = hud.data.rows.findIndex(row => row.focus === 'selected')
    assert.equal(hud.data.rows[selected].icon, 'bot')
    assert.equal(hud.data.focusY, selected * 56)
    hud.press('ArrowDown')
    assert.equal(hud.data.shortcut, '')
  }
})

test('English pairing and errors keep a clear next step without exposing raw host text', () => {
  const hud = page()
  assert.equal(hud.data.notice, 'Pair with Orca')
  assert.equal(hud.data.dots.length, 9)
  for (const reason of ['uncertain', 'offer', 'camera', 'denied', 'detect', 'empty', 'multiple',
    'rng', 'pin', 'auth', 'frame', 'size', 'network', 'timeout', 'negotiate', 'status', 'unsupported', 'list', 'private']) {
    hud.error(reason)
    assert.equal(hud.data.caption, 'Retry')
    assert.doesNotMatch(hud.data.notice + hud.data.subtitle, /private|\p{Script=Han}/u)
    assert.ok(hud.data.notice && hud.data.subtitle)
  }
})

test('bot tiles use text initials and attention counts without loading remote artwork', () => {
  const hud = page()
  hud.snapshot = { status: { structured: true }, listing: { enabled: true, total: 13,
    rows: [{ name: 'atlas', count: 13 }, { name: '灯塔' }, { name: '🌊' }] } }
  hud.renderRows()
  assert.deepEqual(hud.data.rows.map(row => row.initial), ['A', '灯', '🌊'])
  assert.equal(hud.data.rows[0].name, 'atlas')
  assert.equal(hud.data.rows[0].count, '13')
  assert.equal(hud.data.label, '13')
})
