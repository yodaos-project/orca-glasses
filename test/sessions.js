import test from 'node:test'
import assert from 'node:assert/strict'
import { readChats, readHistory, sendParams, outcome, draftText } from '../src/sessions.js'
import { pagesOf } from '../src/reader.js'
import { createPage } from '../src/page.js'
import { tree, history, journal, acceptance, fingerprint, sessionId } from './desktop.js'
import { spoken } from './synthetic.js'

const [current, archived] = readChats(tree, {})
const item = journal('第一条', 'user', 10)

test('chat tree skips unmade homes, terminals and group addresses, resolves a live successor', () => {
  const row = tree.chats[1]
  const chats = readChats({ chats: [...tree.chats,
    { ...row, chatId: 'no-home:other' }, { ...row, chatId: 'term_0000' },
    { ...row, chatId: 'bot-group-0000' }, { ...row, run: {} }] }, {})
  assert.equal(chats.length, 2)
  assert.equal(current.id, sessionId)
  assert.ok(current.writable && !archived.writable)
  assert.throws(() => readChats({ chats: [row, row] }, {}))
  for (const extra of [{ origin: 'slack' }, { person: {} }, { homeOf: 'other' }, { origin: 'automation' }]) {
    assert.equal(readChats({ chats: [{ ...row, ...extra }] }, {})[0].writable, false)
  }
  assert.equal(readChats(tree, { shared: true })[0].writable, false)
})

test('only text from root conversation roles and safe attachment markers reaches the reader', () => {
  const result = history([item, { ...item, agentId: 'child' }, journal('hidden', 'reasoning', 11),
    journal('tool', 'tool', 12), { sequence: 13, body: { kind: 'command' } },
    { sequence: 14, shortened: true, body: { kind: 'message', role: 'assistant',
      blocks: [{ type: 'image-ref', path: 'hidden' }, { type: 'text', text: '早安' }] } }])
  const page = readHistory(result, current)
  assert.equal(page.messages.length, 2)
  assert.equal(page.messages[1].text, '[Image]\n早安\n[Shortened. Open on desktop for the full message.]')
  assert.equal(readHistory(history([]), current).messages.length, 0)
})

test('history rejects mismatched session, reset, malformed boundary, epoch and non-progress', () => {
  const result = history([item], 'before', true)
  const cursor = { epoch: 'demo', sequence: 11 }
  const page = readHistory(result, current, cursor)
  assert.deepEqual(page.older, { epoch: 'demo', sequence: 10 })
  assert.equal(page.fence, null)
  assert.throws(() => readHistory({ ...result, ok: false }, current, cursor))
  assert.throws(() => readHistory(result, archived, cursor))
  assert.throws(() => readHistory(result, current, page.older))
  assert.throws(() => readHistory(result, current, { ...cursor, epoch: 'other' }))
  result.page.window.oldest.sequence = 1
  assert.throws(() => readHistory(result, current, cursor))
})

test('no write checkpoint without a positive tail fence and open local chat', () => {
  for (const fence of [null, 0, undefined, '5', -1, 1.5]) {
    const result = history([item])
    result.page.fence = fence
    assert.equal(readHistory(result, current).fence, null)
    assert.throws(() => sendParams(sessionId, fence, '测试'))
  }
  assert.equal(readHistory(history([item]), { ...current, writable: false }).fence, null)
})

test('official text-body fingerprint is stable, randomness distinguishes explicit sends', () => {
  const a = sendParams(sessionId, 8, spoken), b = sendParams(sessionId, 8, spoken)
  assert.equal(a.envelope.payloadFingerprint, fingerprint(spoken))
  assert.equal(a.envelope.payloadFingerprint, b.envelope.payloadFingerprint)
  assert.notEqual(a.envelope.clientOperationId, b.envelope.clientOperationId)
  for (const text of ['', ' ', 'abc\u202e', 'a\tb', '\ud800', '字'.repeat(2049)]) {
    assert.equal(draftText(text), '')
    assert.throws(() => sendParams(sessionId, 8, text))
  }
})

test('delivery classification binds both IDs and distinguishes refusals, queues and uncertainty', () => {
  const ok = acceptance('one')
  assert.equal(outcome(ok, 'one'), 'accepted')
  assert.equal(outcome(ok, 'two'), 'unknown')
  assert.equal(outcome(acceptance('one', 'pending'), 'one'), 'unknown')
  assert.equal(outcome(acceptance('one', 'rejected'), 'one'), 'refused')
  ok.value.submission.clientMessageId = 'two'
  assert.equal(outcome(ok, 'one'), 'unknown')
  assert.equal(outcome({ ok: true, value: { clientMessageId: 'one', queued: { state: 'waiting' } } }, 'one'), 'queued')
  assert.equal(outcome({ ok: false, refusal: { code: 'stale_fence' } }, 'one'), 'refused')
  assert.equal(outcome({ ok: false, refusal: { code: 'agent_session_operation_unknown' } }, 'one'), 'unknown')
})

test('paging preserves every Unicode character and blank lines, with at most five rows per page', () => {
  const text = '清单🌊abc'.repeat(250)
  const pages = pagesOf(text)
  assert.ok(pages.every(rows => rows.length <= 5))
  assert.equal(pages.flat().map(row => row.text).join(''), text)
  assert.ok(pagesOf('字'.repeat(100)).flat().every(row => [...row.text].length <= 19))
  assert.deepEqual(pagesOf('甲\n\n乙')[0].map(row => row.text), ['甲', '', '乙'])
})

const enter = 'Enter', up = 'ArrowUp', down = 'ArrowDown', back = 'Backspace'
function fixture(t, options = {}) {
  const recognizers = [], writes = [], reads = []
  const original = globalThis.SpeechRecognition
  globalThis.SpeechRecognition = class {
    start() {
      recognizers.push(this)
      this.onstart()
    }
    stop() { this.stopped = true }
    abort() { this.aborted = true }
  }
  const page = createPage()
  page.setData = patch => Object.assign(page.data, patch)
  page.onLoad()
  page.onShow()
  page.mode = 'online'
  page.snapshot = { listing: { enabled: true, rows: options.bots ?? [{ name: '灯塔' }], total: 0 }, status: { structured: true } }
  const reply = update => page.reader.update(update)
  page.client = {
    chats() { reply({ state: 'chats', chats: options.empty ? [] : options.chats ?? [{ ...current }, { ...archived }] }); return true },
    history(chat, cursor) {
      reads.push({ chat, cursor })
      if (options.unsupported) reply({ state: 'unavailable' })
      else reply({ state: 'history', history: {
        messages: [{ role: 'assistant', text: cursor ? '更早' : '已加载' }],
        older: cursor ? null : { epoch: 'demo', sequence: 3 }, fence: chat.writable && !cursor ? 3 : null
      } })
      return true
    },
    send(checkpoint, text) { writes.push({ checkpoint, text }); return true },
    leaveChat() {}, leaveBot() {}, close() {}
  }
  t.after(() => {
    page.onUnload()
    if (original) globalThis.SpeechRecognition = original
    else delete globalThis.SpeechRecognition
  })
  page.renderRows()
  function press(...codes) {
    for (const code of codes) page.onKeyUp({ code, preventDefault() {} })
  }
  press(enter, enter)
  const record = () => { press(enter, down, enter); return recognizers.at(-1) }
  const view = () => page.data.notice || page.data.lines.map(row => row.text).join('')
  return { page, press, record, view, writes, reads, recognizers }
}

function transcript(text, isFinal = true) {
  return { results: [Object.assign([{ transcript: text }], { isFinal })], resultIndex: 0 }
}

test('previous and next history windows, refresh and Back keep the same destination', t => {
  const { view, reads, press, page } = fixture(t)
  assert.equal(view(), '已加载')
  press(up)
  assert.equal(view(), '更早')
  press(down)
  assert.equal(view(), '已加载')
  press(enter, enter)
  assert.deepEqual(reads.map(r => r.cursor?.sequence), [undefined, 3, undefined, undefined])
  press(back, back, back)
  assert.equal(page.mode, 'idle')
})

for (const mode of ['empty', 'unsupported']) test(mode + ' chat response displays a safe empty state', t => {
  const { page, writes } = fixture(t, { [mode]: true })
  assert.equal(page.data.notice, mode === 'empty' ? 'No chats yet' : 'Messages unavailable')
  assert.equal(writes.length, 0)
})

test('long review gates confirmation, fresh key selection and single delivery only', t => {
  const { page, record, press, view, writes } = fixture(t)
  const run = record()
  assert.equal(run.lang, 'zh-CN')
  assert.equal(run.continuous, false)
  press(enter)
  assert.ok(run.stopped)
  run.onresult(transcript(spoken))
  run.onresult(transcript(spoken))
  run.onend()
  assert.ok(run.aborted && !run.onresult)
  assert.match(page.data.label, /灯塔/)
  assert.match(page.data.title, /周五演示/)
  const first = view()
  press(enter)
  assert.ok(!page.data.rows.some(row => row.name === 'Send message'))
  press(enter, down)
  assert.equal(first + view(), spoken)
  press(enter, enter, enter)
  assert.equal(writes.length, 0)
  press(down, enter, enter, enter)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].text, spoken)
  assert.ok(!JSON.stringify(page.data).includes(first))
})

test('rerecord removes the old draft, discard and late callbacks never send', t => {
  const { page, record, press, recognizers, writes } = fixture(t)
  const first = record()
  const late = first.onresult
  first.onresult(transcript('原稿'))
  first.onend()
  press(enter, down, down, enter)
  assert.equal(recognizers.length, 2)
  late(transcript('过时'))
  assert.doesNotMatch(JSON.stringify(page.data), /原稿|过时/)
  const second = recognizers[1]
  second.onresult(transcript('新稿'))
  second.onend()
  press(enter, down, down, down, enter)
  assert.doesNotMatch(JSON.stringify(page.data), /新稿/)
  assert.equal(writes.length, 0)
})

test('switching chats cancels ASR and archived chats cannot start ASR', t => {
  const { record, press, page, recognizers, writes } = fixture(t)
  const run = record(), late = run.onresult, done = run.onend
  press(back, back, down, enter)
  late(transcript('private'))
  done()
  press(enter, down, enter)
  assert.ok(run.aborted)
  assert.equal(recognizers.length, 1)
  assert.match(page.data.subtitle, /Read-only/)
  assert.match(page.data.title, /行程草案/)
  assert.doesNotMatch(JSON.stringify(page.data), /private/)
  assert.equal(writes.length, 0)
})

for (const action of ['onHide', 'onUnload', 'disconnect', 'error']) {
  test(action + ' removes listeners, private text and target even on late final', t => {
    const { page, record, writes } = fixture(t)
    const run = record(), late = run.onresult, done = run.onend
    run.onresult(transcript('private'))
    page[action]('network')
    late(transcript('private'))
    done()
    assert.equal(page.snapshot, null)
    assert.equal(page.reader, null)
    assert.doesNotMatch(JSON.stringify(page.data), /private|已加载|周五演示/)
    assert.ok(run.aborted && !run.onend)
    assert.equal(writes.length, 0)
  })
}

test('permission refusal, interim-only text and timeout cannot produce a draft', t => {
  const { page, record, press, view, writes, recognizers } = fixture(t)
  record().onerror({ error: 'not-allowed', message: 'private' })
  assert.equal(view(), 'Microphone access denied')
  assert.doesNotMatch(JSON.stringify(page.data), /private/)
  press(enter)
  recognizers[1].onresult(transcript('private', false))
  recognizers[1].onend()
  assert.equal(view(), 'No transcript available')
  const saved = globalThis.setTimeout
  let expire
  try {
    globalThis.setTimeout = cb => { expire = cb; return 1234 }
    press(enter)
    expire()
    assert.ok(recognizers[2].aborted)
    assert.equal(view(), 'Dictation timed out')
  } finally { globalThis.setTimeout = saved }
  assert.equal(writes.length, 0)
})

test('Ink numeric timer handle is never cleared before assignment', t => {
  const { record, view, press } = fixture(t)
  const saved = globalThis.clearTimeout
  try {
    globalThis.clearTimeout = handle => { assert.ok(handle != null); saved(handle) }
    const run = record()
    assert.equal(view(), 'Listening')
    press(enter)
    run.onresult(transcript('定时器回归'))
    run.onend()
    assert.equal(view(), '定时器回归')
  } finally { globalThis.clearTimeout = saved }
})

test('a short overflow is balanced across pages without losing punctuation or text', () => {
  const text = '字'.repeat(19) + '，' + '词'.repeat(75) + '。'
  const pages = pagesOf(text)
  assert.equal(pages.length, 2)
  assert.equal(pages[0].length, pages[1].length)
  assert.ok(pages.flat().every(row => !/^[，。]/.test(row.text)))
  assert.equal(pages.flat().map(row => row.text).join(''), text)
})

test('listening stops before review, and only a confirmed draft can show send in progress', t => {
  const { page, record, press, writes } = fixture(t)
  const run = record()
  assert.equal(page.data.effect, 'listen')
  assert.equal(page.data.action, 'stop')
  press(enter)
  assert.equal(page.data.effect, 'busy')
  assert.equal(page.data.action, '')
  run.onresult(transcript('示例回复'))
  run.onend()
  assert.equal(page.data.effect, 'still')
  assert.equal(page.data.role, 'pencil')
  assert.equal(page.data.subtitle, 'Draft · Not sent')
  press(enter)
  assert.equal(page.data.action, 'pencil')
  press(down)
  assert.equal(page.data.action, 'send')
  assert.equal(writes.length, 0)
  press(enter)
  assert.equal(page.data.effect, 'flight')
  assert.equal(writes.length, 1)
  page.reader.update({ state: 'delivery', result: 'unknown' })
  assert.equal(page.data.glyph, 'alert')
  assert.equal(page.data.effect, 'still')
  assert.match(page.data.notice, /Delivery unknown/)
  assert.match(page.data.subtitle, /Do not resend/)
})

test('English text wraps at word boundaries and preserves mixed scripts and long tokens', () => {
  const sentence = 'Meet me at the station before the last train leaves the platform. '.repeat(5)
  const lines = pagesOf(sentence).flat().map(row => row.text)
  assert.ok(lines.some(line => line.length > 19))
  assert.ok(lines.slice(0, -1).every(line => line.endsWith(' ')))
  for (const text of [sentence, 'See you at 五点. 🌊 ' + 'WW'.repeat(120), 'id_' + 'a'.repeat(95)]) {
    const rows = pagesOf(text).flat()
    assert.equal(rows.map(row => row.text).join(''), text)
    assert.ok(rows.every(row => row.text.length > 0))
  }
})

test('an English menu keeps the original bot and chat titles and defaults to review', t => {
  const { page, record, press, writes } = fixture(t)
  const voice = record()
  assert.equal(page.data.notice, 'Listening')
  assert.equal(page.data.subtitle, 'Mandarin')
  voice.onresult(transcript('Hello 世界'))
  voice.onend()
  press(enter)
  assert.equal(page.data.title, '周五演示')
  assert.equal(page.data.label, '灯塔')
  assert.deepEqual(page.data.rows.map(row => row.name),
    ['Review draft', 'Send message', 'Dictate again', 'Discard draft'])
  assert.equal(page.data.rows[0].focus, 'selected')
  assert.equal(writes.length, 0)
})

test('duplicate and wide destinations keep their list positions through confirmation', t => {
  const { page, record, press, writes } = fixture(t, {
    bots: [{ name: 'Atlas' }, { name: 'Atlas' }],
    chats: [{ ...current, name: 'Windows compatibility review' }]
  })
  const run = record()
  run.onresult(transcript('Keep this as a draft.'))
  run.onend()
  press(enter, down)
  assert.equal(page.data.label, '1 · Atlas')
  assert.equal(page.data.title, '1 · Windows compatibility review')
  assert.equal(page.data.action, 'send')
  assert.equal(writes.length, 0)
})
