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

test('only root text reaches the reader, skipping attachments and attachment-only messages', () => {
  const result = history([item, { ...item, agentId: 'child' }, journal('hidden', 'reasoning', 11),
    journal('tool', 'tool', 12), { sequence: 13, body: { kind: 'command' } },
    { sequence: 14, shortened: true, body: { kind: 'message', role: 'assistant',
      blocks: [{ type: 'image-ref', path: 'hidden' }, { type: 'text', text: '早安' }] } },
    { sequence: 15, shortened: true, body: { kind: 'message', role: 'user',
      blocks: [{ type: 'image-ref', path: 'hidden' }, { type: 'attachment-ref', name: 'hidden' }] } }])
  const page = readHistory(result, current)
  assert.equal(page.messages.length, 2)
  assert.equal(page.messages[1].text, '早安\n[Shortened. Open on desktop for the full message.]')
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
  if (options.querySelector) page.querySelector = options.querySelector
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
        messages: cursor ? [{ role: 'assistant', text: '更早' }] : options.messages ?? [{ role: 'assistant', text: '已加载' }],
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
  const view = () => page.data.notice || page.data.markdown || page.data.lines.map(row => row.text).join('')
  function wake(keyword = '乐奇', defaultPrevented = false) {
    let handled = false
    page.onVoiceWakeup({ keyword, defaultPrevented, preventDefault() { handled = true } })
    return handled
  }
  return { page, press, wake, record, view, writes, reads, recognizers }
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

test('a spoken wake starts one Mandarin turn and sends only on a clean final end', t => {
  const { page, wake, writes, recognizers, view } = fixture(t)
  assert.ok(page.data.wakeReady)
  for (const keyword of ['clickAiAssist', '', '乐奇打开', 'other']) assert.ok(!wake(keyword))
  assert.ok(!wake('乐奇', true))
  assert.equal(recognizers.length, 0)
  assert.ok(wake())
  assert.equal(view(), 'Listening')
  assert.equal(page.data.action, 'send')
  assert.equal(page.data.subtitle, 'Sends when you finish')
  assert.equal(page.data.title, '周五演示')
  assert.equal(page.data.label, '灯塔')
  assert.ok(!page.data.wakeReady && !wake())
  assert.equal(recognizers.length, 1)
  const run = recognizers[0], end = run.onend, result = run.onresult
  assert.equal(run.lang, 'zh-CN')
  assert.equal(run.continuous, false)
  assert.equal(run.interimResults, false)
  result(transcript('还没说完', false))
  result(transcript(spoken))
  result(transcript(spoken))
  assert.equal(writes.length, 0)
  end()
  end()
  result(transcript('stale'))
  assert.equal(writes.length, 1)
  assert.equal(writes[0].text, spoken)
  assert.equal(writes[0].checkpoint.fence, 3)
  assert.ok(run.aborted && !run.onend && !wake())
  assert.equal(view(), 'Sending')
  assert.ok(!JSON.stringify(page.data).includes(spoken))
})

test('wake leaves read-only windows, lists, menus and manual drafts alone', t => {
  const { page, wake, press, writes, recognizers, record } = fixture(t)
  press(up)
  assert.ok(!page.data.wakeReady && !wake())
  press(down, enter)
  assert.ok(!wake())
  press(back)
  const run = record()
  assert.ok(!wake())
  run.onresult(transcript('留在草稿'))
  run.onend()
  assert.ok(!page.data.wakeReady && !wake())
  press(enter)
  assert.ok(!wake())
  press(back, back, back)
  assert.ok(!wake())
  press(down, enter)
  assert.ok(!wake())
  press(back, back)
  assert.ok(!wake())
  page.disconnect()
  assert.ok(!wake())
  assert.equal(recognizers.length, 1)
  assert.equal(writes.length, 0)
})

test('cancel, wake echoes and punctuation do not send, full sentences stay intact', t => {
  const { page, wake, writes, recognizers } = fixture(t)
  for (const text of ['取消。', '取消发送！', '乐奇', '。', '……', '取消 发送', '不要发送']) {
    assert.ok(wake())
    const run = recognizers.at(-1)
    run.onresult(transcript(text))
    run.onend()
    assert.ok(page.data.wakeReady)
    assert.equal(writes.length, 0)
  }
  const text = '取消今天的会议。'
  wake()
  recognizers.at(-1).onresult(transcript(text))
  recognizers.at(-1).onend()
  assert.equal(writes[0].text, text)
})

test('wake errors, empty and malformed results, ASR refusal and overdue finals cannot send', t => {
  const { page, wake, writes, recognizers, view } = fixture(t)
  let now = 0
  t.mock.method(performance, 'now', () => now)
  for (const fail of [
    r => r.onerror({ error: 'not-allowed' }),
    r => r.onnomatch(),
    r => r.onresult(transcript('')),
    r => r.onresult(transcript('private', false)),
    r => r.onresult(transcript('文'.repeat(2049))),
    r => { r.onresult(transcript('private')); r.onerror({ error: 'network' }) },
    r => { r.onresult(transcript('private')); now += 30001 }
  ]) {
    assert.ok(wake())
    const run = recognizers.at(-1), end = run.onend
    fail(run)
    end()
    assert.ok(run.aborted)
    assert.equal(page.data.subtitle, 'Not sent')
    assert.ok(!JSON.stringify(page.data).includes('private'))
    assert.equal(writes.length, 0)
  }
  assert.equal(view(), 'Dictation timed out')
})

for (const action of ['cancel', 'switch', 'onHide', 'onUnload', 'disconnect', 'error']) {
  test('a late voice result after ' + action + ' cannot auto-send', t => {
    const { page, wake, writes, recognizers, press } = fixture(t)
    wake()
    const run = recognizers[0], result = run.onresult, end = run.onend
    result(transcript('private'))
    if (action === 'cancel') press(back)
    else if (action === 'switch') press(back, back, down, enter)
    else page[action]('network')
    result(transcript('private'))
    end()
    assert.equal(writes.length, 0)
    assert.ok(run.aborted && !run.onresult)
    assert.ok(!JSON.stringify(page.data).includes('private'))
  })
}

for (const result of ['accepted', 'queued', 'refused', 'unknown', 'recorded']) {
  test('hands-free ' + result + ' receipt only refreshes after successful submission', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { page, wake, writes, reads, recognizers } = fixture(t)
    wake()
    recognizers[0].onresult(transcript('第一句'))
    recognizers[0].onend()
    page.reader.update({ state: 'delivery', result })
    assert.ok(!wake())
    t.mock.timers.tick(1300)
    const accepted = ['accepted', 'queued'].includes(result)
    assert.equal(reads.length, accepted ? 2 : 1)
    assert.equal(writes.length, 1)
    assert.equal(wake(), accepted)
    if (accepted) {
      recognizers[1].onresult(transcript('第二句'))
      recognizers[1].onend()
      assert.equal(writes.length, 2)
      assert.notEqual(writes[1].checkpoint, writes[0].checkpoint)
      assert.equal(reads[1].chat, reads[0].chat)
    }
  })
}

test('leaving a receipt or refreshing by hand cancels the pending hands-free refresh', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { page, wake, reads, press, recognizers } = fixture(t)
  for (const action of [enter, back]) {
    wake()
    recognizers.at(-1).onresult(transcript('一次就好'))
    recognizers.at(-1).onend()
    page.reader.update({ state: 'delivery', result: 'accepted' })
    press(action)
    t.mock.timers.tick(2000)
    assert.equal(reads.length, 2)
  }
  assert.ok(!wake())
})

test('history preserves Markdown indentation, hard breaks, code and table structure', () => {
  const markdown = '    first line of code\n\tsecond line\n\n**标题**  \n第二行\n\n| A | B |\n|---|---|\n| 1 | 2 |'
  const result = readHistory(history([journal(markdown, 'assistant', 1)]), current)
  assert.equal(result.messages[0].text, markdown)
})

test('Streamdown keeps a whole message and pages by real extent before moving to a different role', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const original = '## Example\n\n> **Hello** 世界\n\n```js\n' + 'const sample = 1\n'.repeat(12) + '```'
  const messages = [{ role: 'user', text: 'Earlier' }, { role: 'assistant', text: original }]
  let extent = 463
  const { page, press } = fixture(t, { messages, querySelector(id) {
    assert.equal(id, '#message-scroll')
    return { clientHeight: 182, scrollHeight: extent }
  } })
  t.mock.timers.tick(100)
  assert.equal(page.data.tip, '1/4')
  assert.equal(page.data.markdown, original)
  assert.deepEqual(page.data.lines, [])
  let top = 0
  for (let i = 2; i <= 4; i++) {
    press(down)
    assert.equal(page.data.markdown, original)
    assert.equal(page.data.tip, i + '/4')
    assert.ok(page.data.messageTop > top && page.data.messageTop - top <= 140)
    top = page.data.messageTop
  }
  assert.equal(top, 281)
  assert.equal(page.data.progress, 100)
  press(up, up, up, up)
  extent = 182
  t.mock.timers.tick(100)
  assert.equal(page.data.role, 'person')
  assert.equal(page.data.markdown, 'Earlier')
  assert.equal(page.data.messageTop, 0)
  assert.equal(page.data.tip, '')
  press(down)
  extent = 463
  t.mock.timers.tick(100)
  assert.equal(page.data.tip, '1/4')
  assert.equal(page.data.role, 'bot')
  assert.equal(page.data.markdown, original)
})

test('backward navigation opens the last rendered page and closing menus restores it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const messages = [{ role: 'system', text: '## Guide\n\n- First\n- Next' }, { role: 'user', text: 'Newest' }]
  let extent = 182
  const { page, press } = fixture(t, {
    messages, querySelector: () => ({ scrollHeight: extent, clientHeight: 182 })
  })
  t.mock.timers.tick(100)
  press(up)
  extent = 312
  t.mock.timers.tick(100)
  assert.equal(page.data.tip, '2/2')
  assert.equal(page.data.messageTop, 130)
  assert.equal(page.data.role, 'alert')
  press(enter)
  assert.equal(page.data.markdown, '')
  press(back)
  t.mock.timers.tick(100)
  assert.equal(page.data.messageTop, 130)
  press(up)
  assert.equal(page.data.messageTop, 0)
  assert.equal(page.data.tip, '1/2')
})

test('a swipe before Streamdown layout is retried without skipping the message', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let box = null
  const { page, press, reads } = fixture(t, { querySelector: () => box })
  press(down)
  t.mock.timers.tick(60)
  box = { scrollHeight: 255, clientHeight: 182 }
  t.mock.timers.tick(55)
  assert.equal(page.data.tip, '2/2')
  assert.equal(page.data.messageTop, 73)
  assert.equal(reads.length, 1)
})

test('late layout callbacks cannot repaint a draft or a hidden conversation', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let queries = 0
  const { record, page, press, view } = fixture(t, { querySelector() {
    queries++
    return { scrollHeight: 450, clientHeight: 182 }
  } })
  const mic = record()
  mic.onresult(transcript('**原样核对** `draft`'))
  mic.onend()
  t.mock.timers.tick(250)
  assert.equal(page.data.markdown, '')
  assert.equal(view(), '**原样核对** `draft`')
  assert.equal(queries, 0)
  press(back)
  assert.equal(page.data.markdown, '已加载')
  page.onHide()
  t.mock.timers.tick(250)
  assert.equal(queries, 0)
  assert.equal(page.data.messageTop, 0)
  assert.equal(page.data.markdown, '')
})
