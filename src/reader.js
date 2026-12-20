import { dictate } from './speech.js'

const roles = { assistant: '助手', user: '用户', system: '系统' }
const receipts = {
  accepted: '主机已接受',
  refused: '主机已拒绝',
  queued: '主机已排队',
  recorded: '主机有记录 · 请核对',
  unknown: '结果未知 · 请勿重发'
}

// Fixed rows avoid clipping CJK and long unbroken words on the RG. Never
// split a surrogate pair. Page breaks are display-only, never sent.
export function pagesOf(text) {
  const pages = []
  let lines = []
  function line(value) {
    lines.push({ number: lines.length, text: value })
    if (lines.length === 5) {
      pages.push(lines)
      lines = []
    }
  }
  for (const paragraph of text.split('\n')) {
    const chars = Array.from(paragraph)
    if (!chars.length) line('')
    for (let i = 0; i < chars.length; i += 19) line(chars.slice(i, i + 19).join(''))
  }
  if (lines.length) pages.push(lines)
  return pages
}

const within = (n, count) => Math.max(0, Math.min(count - 1, n))
const position = (index, count) => (index + 1) + '/' + count
const numbered = (index, name) => (index + 1) + ' · ' + name

export function listRows(rows, index) {
  const first = within(index - 1, rows.length - 3)
  return rows.slice(first, first + 4).map((row, i) => ({
    name: row.name, number: String(first + i + 1).padStart(2, '0'),
    focus: first + i === index ? 'selected' : '', tag: row.tag || ''
  }))
}

// A reader belongs to a single foreground connection. It never accepts method
// names, session IDs or message text from the template or key events.
export function createReader(page) {
  const client = page.client
  const bot = page.snapshot.listing.rows[page.index]
  const botName = numbered(page.index, bot.name)
  let active = true, mode, choices, selection, chats, chatIndex = 0, chat, checkpoint
  let cursors = [], pending, message, sheets, sheet, voice, draft
  const target = () => numbered(chatIndex, chat.name)
  const current = () => active && page.visible && page.client === client

  function cancelVoice() {
    const previous = voice
    voice = draft = null
    previous?.capture?.cancel()
  }

  function close() {
    active = false
    cancelVoice()
    sheets = checkpoint = chats = chat = choices = pending = null
  }

  function backToBots() {
    close()
    client.leaveBot()
    page.reader = null
    page.renderRows()
  }

  function show(view) {
    page.setData({
      label: botName, title: chat ? target() : '对话', subtitle: '', tip: '',
      rows: [], lines: [], showingList: false, showingText: false, back: '双击返回',
      ...view
    })
  }

  function menu(title, options) {
    mode = 'menu'
    choices = options
    selection = 0
    drawMenu()
    function drawMenu() {
      show({ title, showingList: true, rows: listRows(choices, selection), action: '滑动选择   轻点确定' })
    }
    pending = drawMenu
  }

  function open() {
    menu('Bot 操作', [
      { name: '查看已有对话', run: loadChats },
      { name: '刷新 Bot 列表', run() { backToBots(); client.refresh() } },
      { name: '断开连接', run: () => page.disconnect() }
    ])
  }

  function wait(text) {
    mode = 'waiting'
    show({ title: text, action: '', back: '双击断开' })
  }

  function loadChats() {
    wait('正在读取对话')
    if (!client.chats(bot)) unavailable()
  }

  function drawChats() {
    client.leaveChat()
    cancelVoice()
    chat = checkpoint = sheets = choices = pending = null
    cursors = []
    mode = 'chats'
    if (!chats.length) {
      show({ title: '暂无可用对话', subtitle: '请先在桌面创建普通对话', action: '轻点刷新' })
      return
    }
    show({
      title: '已有对话', subtitle: position(chatIndex, chats.length),
      showingList: true, rows: listRows(chats, chatIndex), action: '滑动浏览   轻点查看'
    })
  }

  function loadHistory(path = [], edge = 'latest') {
    cancelVoice()
    choices = sheets = checkpoint = null
    pending = { path, edge }
    wait('正在读取记录')
    if (!client.history(chat, path[path.length - 1])) unavailable()
  }

  function unavailable() {
    mode = 'unavailable'
    show({ title: '无法读取' + (chat ? '记录' : '对话'), subtitle: '主机不支持或对话已变化', action: '轻点重试' })
  }

  function drawText(label, action, back = '双击返回') {
    show({
      showingText: true, subtitle: label, tip: '第 ' + position(sheet, sheets.length) + ' 页',
      lines: sheets[sheet], action, back
    })
  }

  function drawMessage() {
    choices = pending = null
    mode = 'history'
    const messages = checkpoint.messages
    const role = messages.length ? roles[messages[message].role] + '   ' + position(message, messages.length)
      : '对话记录'
    const marker = cursors.length ? ' · 较早' : message === messages.length - 1 ? ' · 最新' : ''
    drawText(role + marker, '滑动翻页   轻点操作')
  }

  function selectMessage(index, lastSheet = false) {
    message = index
    const item = checkpoint.messages[index]
    sheets = pagesOf(item?.text || (checkpoint.older ? '此段没有文字，向上翻更早记录' : '暂无文字记录'))
    sheet = lastSheet ? sheets.length - 1 : 0
    drawMessage()
  }

  function move(delta) {
    if (sheet + delta >= 0 && sheet + delta < sheets.length) {
      sheet += delta
      return drawMessage()
    }
    const next = message + delta
    if (next >= 0 && next < checkpoint.messages.length) return selectMessage(next, delta < 0)
    if (delta < 0 && checkpoint.older) return loadHistory([...cursors, checkpoint.older], 'older')
    if (delta > 0 && cursors.length) return loadHistory(cursors.slice(0, -1), 'newer')
    page.setData({ tip: delta < 0 ? '已到最早' : '已到末页' })
  }

  function actions() {
    const options = [{ name: '刷新到最新', run: () => loadHistory() }]
    if (checkpoint.fence) options.push({ name: '语音回复 · 中文', run: record })
    else options.push({ name: cursors.length && chat.writable ? '回到最新记录后可回复' : '此对话仅可阅读', run: drawMessage })
    options.push({ name: '返回对话列表', run: drawChats })
    menu(target(), options)
  }

  function record() {
    if (!current() || !checkpoint?.fence) return
    cancelVoice()
    choices = pending = sheets = null
    mode = 'voice'
    const run = { checkpoint, chat }
    voice = run
    const valid = () => current() && run === voice && chat === run.chat && checkpoint === run.checkpoint
    function state(text) {
      if (!valid()) return
      show({ showingText: true, subtitle: '语音输入', lines: pagesOf(text)[0],
        action: '轻点结束录音', back: '双击取消' })
    }
    state('正在打开麦克风')
    run.capture = dictate(state, (error, text) => {
      if (!valid()) return
      voice = null
      if (error) {
        mode = 'voiceError'
        show({ showingText: true, subtitle: '未发送', lines: pagesOf(error)[0], action: '轻点重录' })
        return
      }
      draft = { checkpoint, chat, text }
      sheets = pagesOf(text)
      sheet = 0
      review()
    })
  }

  function review() {
    mode = 'review'
    drawText('核对文字 · 未发送', sheet + 1 === sheets.length ? '轻点选择发送或重录' : '向下翻页   轻点操作', '双击取消')
  }

  function discard() {
    cancelVoice()
    selectMessage(message)
  }

  function confirm() {
    const reviewed = draft
    const options = [
      { name: '返回核对文字', run: review },
      { name: '确认发送', run() {
        if (!current() || mode !== 'menu' || !reviewed || reviewed !== draft ||
            reviewed.chat !== chat || reviewed.checkpoint !== checkpoint || sheet + 1 !== sheets.length) return
        mode = 'sending'
        draft = choices = sheets = pending = null
        show({ title: '正在发送', action: '请等待主机确认', back: '' })
        if (!client.send(checkpoint, reviewed.text)) {
          mode = 'receipt'
          show({ title: '未能发出', action: '轻点刷新到最新' })
        }
      } },
      { name: '重新录音', run: record },
      { name: '丢弃草稿', run: discard }
    ]
    if (sheet + 1 < sheets.length) options.splice(1, 1)
    menu(target(), options)
  }

  function update(event) {
    if (!current()) return
    if (event.state === 'unavailable') return unavailable()
    if (event.state === 'chats') {
      chats = event.chats.map(row => Object.assign(row, {
        tag: row.closed ? '已关闭' : !row.writable ? '只读' : row.home ? '主页' : ''
      }))
      chatIndex = within(chatIndex, chats.length)
      return drawChats()
    }
    if (event.state === 'history') {
      const { path, edge } = pending
      pending = null
      cursors = path
      checkpoint = event.history
      selectMessage(edge === 'newer' ? 0 : Math.max(0, checkpoint.messages.length - 1), edge === 'older')
    }
    if (event.state === 'delivery') {
      mode = 'receipt'
      checkpoint = null
      show({ showingText: true, subtitle: '发送结果', lines: pagesOf(receipts[event.result])[0],
        action: '轻点刷新到最新' })
    }
  }

  function back() {
    if (mode === 'waiting') return page.disconnect()
    if (mode === 'sending') return
    if (mode === 'menu' && draft) return review()
    if (mode === 'menu' && checkpoint) return drawMessage()
    if (['voice', 'review', 'voiceError'].includes(mode)) return discard()
    if (chat) return drawChats()
    backToBots()
  }

  function key(code) {
    if (!current()) return
    if (code === 'Backspace') return back()
    const delta = code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0
    if (!delta && code !== 'Enter') return
    if (mode === 'menu') {
      if (!delta) return choices[selection].run()
      selection = within(selection + delta, choices.length)
      return pending()
    }
    if (mode === 'chats') {
      if (!delta && !chats.length) return loadChats()
      chatIndex = within(chatIndex + delta, chats.length)
      if (delta) return drawChats()
      chat = chats[chatIndex]
      return loadHistory()
    }
    if (mode === 'history') return delta ? move(delta) : actions()
    if (mode === 'review') {
      if (!delta) return confirm()
      sheet = within(sheet + delta, sheets.length)
      return review()
    }
    if (delta) return
    if (mode === 'voice') return voice?.capture?.stop()
    if (mode === 'voiceError') return record()
    if (mode === 'receipt') return loadHistory()
    if (mode === 'unavailable') chat ? loadHistory() : loadChats()
  }
  return { open, key, update, close }
}
