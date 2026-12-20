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
  assert.equal(hud.data.title, '相机未授权')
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
  assert.equal(hud.data.rows[0].tag, '暂停  +3')
  assert.equal(hud.data.rows.length, 4)
  assert.equal(hud.data.subtitle, 'Needs You   3')
  for (let i = 0; i < 12; i++) hud.press('ArrowDown')
  assert.equal(hud.data.rows[3].name, '助手7')
  assert.equal(hud.data.rows[3].focus, 'selected')
  hud.press('ArrowUp')
  assert.equal(hud.index, 6)
  hud.press('Enter')
  assert.equal(refresh, 1)
  hud.snapshot.listing.rows = []
  hud.renderRows()
  assert.equal(hud.data.title, '暂无 Bot')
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
