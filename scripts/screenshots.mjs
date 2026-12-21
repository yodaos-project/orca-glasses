// Render only fictional, offline states. The Ink renderer receives the real
// page template and display data, with no camera, speech or transport code.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { SyntheticSpeech } from '../test/synthetic.js'

// The gallery uses an English fixture at the recognition boundary. The
// recognizer in the actual app stays on Mandarin and never translates speech.
const previous = '## Run of show\n\n**10:00** Pair the glasses. Open `Atlas` and send a hands-free reply in Mandarin.\n\n' +
  '> Keep the demo under ten minutes.\n\n- Check the battery and display.\n- Open a chat and try dictation.\n- Leave five minutes for questions.'
const spoken = 'Turn the demo plan into a checklist. Start with a rehearsal at nine and pack a spare charger. ' +
  'Include a backup plan in case the connection drops. Leave five minutes for questions at the end.'
const answer = '**Demo checklist**\n\n1. Rehearse at 9.\n2. Pack a spare charger.\n3. Keep an offline demo ready.\n4. Save five minutes for questions.'

// Illustrate the viewfinder with the static scan icon. No camera image,
// readable QR or invitation is ever used in the gallery or replay.
const file = readFileSync('dist/orca-glasses.ink', 'utf8')
  .replace(/<canvas ink:if="{{!previewSrc}}"[^>]*><\/canvas>/,
    '<image src="{{icons.code}}" style="position:absolute;left:143px;top:52px;width:130px;height:130px;opacity:0.46;"></image>')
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

let recognition
globalThis.SpeechRecognition = class extends SyntheticSpeech {
  transcript = spoken
  start() { recognition = this; super.start() }
}
page.setData = patch => Object.assign(page.data, patch)
// The Node fixture drives keys before Ink renders each display state.
// These extents are from the green 480 × 352 Ink view of the demo above.
page.querySelector = () => ({ clientHeight: 182, scrollHeight: page.data.markdown === previous ? 288 : 182 })
page.onLoad()
page.onShow()
capture('pair')
globalThis.wx = { media: { createCameraContext() { throw Error('No camera in gallery') } } }
page.progress('detect')
capture('scan')
page.progress('wide')
capture('wide')
delete globalThis.wx
page.error('denied')
capture('permission')
const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
Object.defineProperty(navigator, 'mediaDevices', {
  configurable: true, value: { enumerateDevices: async () => [{ kind: 'videoinput' }] }
})
page.cameraProblem({ name: 'NotFoundError' })
capture('recovery')
await new Promise(resolve => setTimeout(resolve, 1300))
assert.equal(page.data.label, 'Camera detected')
capture('retry')
if (media) Object.defineProperty(navigator, 'mediaDevices', media)
else delete navigator.mediaDevices
page.progress('code')
page.error('relay')
capture('relay')
page.progress('dial')
capture('connect')
page.error('network')
capture('unreachable')
page.progress('auth')
capture('authenticate')
page.progress('status')
capture('status')
page.progress('list')
capture('loading')

const chats = [
  { name: 'Friday demo', writable: true },
  { name: 'Booth design', writable: true },
  { name: 'Travel plans', closed: true }
]
const messages = [
  { role: 'assistant', text: '**Equipment check**\n\n| Item | Status |\n|:---|:---|\n| Glasses | Charged |\n| Display | Ready |' },
  { role: 'assistant', text: 'Use this **local** build for the demo.\n\n```sh\nnpm ci\nnpm run verify\n```' },
  { role: 'user', text: 'What’s on the agenda for Friday?' },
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
    { name: 'Atlas', count: 2 }, { name: 'Design review', count: 1 },
    { name: 'Release notes' }, { name: 'Build monitor', paused: true }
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
await new Promise(resolve => setTimeout(resolve, 80))
capture('history')
press(down)
capture('continued')
assert.equal(page.data.tip, '2/2')
press(up, up)
capture('user')
press(up)
capture('code')
press(up)
capture('table')
press(down, down, down, enter)
press(down)
capture('actions')
press(enter)
capture('voice')
press(enter)
capture('review')
press(down)
capture('review-end')
assert.equal(page.data.tip, '2/2')
press(enter)
press(down)
capture('confirm')
assert.equal(writes, 0)
press(back, back)
assert.ok(page.data.wakeReady)
page.onVoiceWakeup({ keyword: '乐奇', preventDefault() {} })
capture('wake')
recognition.finish()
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
