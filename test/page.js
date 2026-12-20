import test from 'node:test'
import assert from 'node:assert/strict'
import { createPage } from '../src/page'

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
