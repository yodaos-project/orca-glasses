// Render only fictional, offline states. The Ink renderer receives the real
// page template and display data, with no camera, speech or transport code.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { SyntheticSpeech, previous, spoken, answer } from '../test/synthetic.js'

const file = readFileSync('dist/orca-glasses.ink', 'utf8')
const setup = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
const { default: page } = await import('data:text/javascript;base64,' + Buffer.from(setup).toString('base64'))
const animated = process.argv.includes('--motion')
const screens = new Map()
function capture(name, transition = false) {
  if (!transition || animated) screens.set(name, JSON.stringify(page.data))
}
const enter = 'Enter', up = 'ArrowUp', down = 'ArrowDown', back = 'Backspace'
function press(...keys) {
  for (const code of keys) page.onKeyUp({ code, preventDefault() {} })
}

globalThis.SpeechRecognition = SyntheticSpeech
page.setData = patch => Object.assign(page.data, patch)
page.onLoad()
page.onShow()
capture('pair')
page.progress('detect')
capture('scan')
page.error('denied')
capture('permission')
page.progress('auth')
capture('authenticate')

const chats = [
  { name: '周五演示', writable: true },
  { name: '展台设计', writable: true },
  { name: '行程草案', closed: true }
]
const messages = [
  { role: 'user', text: '请回顾上次的演示计划。' },
  { role: 'assistant', text: previous }
]
const update = event => page.reader.update(event)
let writes = 0
page.client = {
  chats() { update({ state: 'chats', chats }); return true },
  history(chat) {
    update({ state: 'history', history: { messages, fence: chat.writable ? 5 : null } })
    return true
  },
  send(_, text) {
    assert.equal(text, spoken)
    writes++
    messages.push({ role: 'user', text }, { role: 'assistant', text: answer })
    return true
  },
  leaveChat() {}, leaveBot() {}, close() {}
}
page.snapshot = {
  status: { structured: true },
  listing: { enabled: true, total: 3, rows: [
    { name: '项目助手', count: 2 }, { name: '设计评审', count: 1 },
    { name: '发布日志' }, { name: '构建监控', paused: true }
  ] }
}
page.mode = 'online'
page.renderRows()
capture('bots')
press(down)
capture('focus', true)
press(up, up)
capture('refresh')
press(down, enter)
capture('chats')
press(enter)
capture('history')
press(down)
capture('continued')
press(up, up)
capture('user')
press(down, enter)
capture('options', true)
press(down)
capture('actions')
press(enter)
capture('voice')
press(enter)
capture('review')
press(down)
capture('review-end')
press(enter)
capture('safe', true)
press(down)
capture('confirm')
assert.equal(writes, 0)
press(enter)
assert.equal(writes, 1)
capture('sending')
update({ state: 'delivery', result: 'accepted' })
capture('receipt')
press(enter)
capture('reply')
press(back, back)
chats.length = 0
press(enter)
capture('empty')
press(back, back)
capture('disconnected')
page.onUnload()

mkdirSync('docs/screens', { recursive: true })
mkdirSync('.local', { recursive: true })
const dir = mkdtempSync('.local/screens-')
try {
  if (animated) {
    const { renderMotion } = await import('./motion.mjs')
    renderMotion(dir, file, setup, screens)
  } else {
    renderStills()
  }
} finally {
  rmSync(dir, { recursive: true })
}

function renderStills() {
  for (const [name, data] of screens) {
    const view = file.replace(setup, () => '\nexport default { data: ' + data + ' }\n')
      .replace(/animation:[^;]+;/g, 'animation:none;')
    writeFileSync(dir + '/screen.ink', view)
    // The first presented frame may still be decoding local vectors. Ink
    // always writes a final screencast frame when the capture period ends.
    const frames = dir + '/' + name
    execFileSync(process.env.INK_OPEN || 'ink-open', ['--headless', '--theme', 'yodaos-sprite-greenonly',
      '--window-size', '480,352', '--timeout', '1200', '--screencast-frame-interval-ms', '300',
      '--screencast=' + frames, dir + '/screen.ink'], { stdio: 'pipe', timeout: 10000 })
    const last = JSON.parse(readFileSync(frames + '/screencast.json')).frames.at(-1)
    writeFileSync('docs/screens/' + name + '.png', readFileSync(frames + '/' + last.file))
  }
  console.log('Captured ' + screens.size + ' synthetic Ink screens at 480 × 352.')
}
