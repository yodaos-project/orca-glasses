import { dictate } from './speech.js'

const roles = { assistant: 'bot', user: 'person', system: 'alert' }
const receipts = {
  accepted: 'Message accepted',
  refused: 'Message declined',
  queued: 'Message queued',
  recorded: 'Message on record',
  unknown: 'Delivery unknown'
}

// Conservative advance estimates in em for 21 px Ink type. CJK uses one
// full cell, Latin words share the row. Never modify the original draft.
function advance(c) {
  if (!/^[\x20-\x7e]$/.test(c)) return 1
  if (/[MW@%]/.test(c)) return 1.05
  if (/[mw]/.test(c)) return 0.9
  if (/[ ilI.,:;!|\x27\x60]/.test(c)) return 0.35
  if (/[ftjr]/.test(c)) return 0.42
  return /[A-Z+#&]/.test(c) ? 0.8 : 0.59
}

export function pagesOf(text) {
  const lines = []
  for (const paragraph of text.split('\n')) {
    const chars = Array.from(paragraph)
    let start = 0
    do {
      let width = 0, end = start, pause = start
      while (end < chars.length && width + advance(chars[end]) <= 19) {
        width += advance(chars[end++])
        if (/[\s。！？；，、]/.test(chars[end - 1])) pause = end
      }
      if (end < chars.length) {
        // Break between words. A single long word may span more than one row.
        if (pause > start && (pause - start >= 8 || /^[\x21-\x7e]$/.test(chars[end]))) end = pause
        while (end > start + 1 && /[。！？；，、,.!?：:）】”]/.test(chars[end])) end--
      }
      lines.push(chars.slice(start, end).join(''))
      start = end
    } while (start < chars.length)
  }
  const pages = []
  let start = 0
  while (start < lines.length) {
    const remaining = lines.length - start
    const length = Math.ceil(remaining / Math.ceil(remaining / 5))
    pages.push(lines.slice(start, start + length).map((text, number) => ({ number, text })))
    start += length
  }
  return pages
}

const within = (n, count) => Math.max(0, Math.min(count - 1, n))
const position = (index, count) => (index + 1) + '/' + count
// Keep a stable position for ambiguous or clipped names at the send prompt.
function destination(rows, index, width) {
  const name = rows[index].name
  return Array.from(name).reduce((em, c) => em + advance(c), 0) > width || rows.some((row, i) => i !== index && row.name === name)
    ? (index + 1) + ' · ' + name : name
}

export function listRows(rows, index) {
  const first = within(index - 1, rows.length - 3)
  return rows.slice(first, first + 4).map((row, i) => ({
    name: row.name, number: first + i + 1, icon: row.icon || 'chat',
    focus: first + i === index ? 'selected' : '', tag: row.tag || ''
  }))
}

export function listView(rows) {
  const selected = rows.findIndex(row => row.focus === 'selected')
  return { rows, showingList: selected >= 0, focusY: Math.max(0, selected) * 56 }
}

// A reader belongs to a single foreground connection. It never accepts method
// names, session IDs or message text from the template or key events.
export function createReader(page) {
  const client = page.client
  const bot = page.snapshot.listing.rows[page.index]
  const botName = destination(page.snapshot.listing.rows, page.index, 8)
  let active = true, mode, choices, selection, chats, chatIndex = 0, chat, checkpoint
  let cursors = [], pending, message, sheets, sheet, voice, draft
  let handsFreeSend = false, refreshTimer = null
  let messagePage = 0, layoutTimer = null
  const target = () => destination(chats, chatIndex, 8.5)
  const current = () => active && page.visible && page.client === client

  function cancelVoice() {
    const previous = voice
    voice = draft = null
    handsFreeSend = false
    if (refreshTimer != null) clearTimeout(refreshTimer)
    refreshTimer = null
    previous?.capture?.cancel()
  }

  function close() {
    active = false
    cancelLayout()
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
    cancelLayout()
    page.setData({
      label: botName, title: chat ? target() : 'Chats', header: chat ? 'chat' : 'chats', badge: 'bot',
      glyph: 'chat', effect: 'still', subtitle: '', tip: '', notice: '', caption: '', shortcut: '',
      rows: [], lines: [], markdown: '', messageTop: 0, progress: 0,
      showingList: false, showingText: false, back: 'back', wakeReady: false,
      ...view
    })
  }

  function menu(title, options) {
    mode = 'menu'
    choices = options
    selection = 0
    drawMenu()
    function drawMenu() {
      show({ title, ...listView(listRows(choices, selection)), action: choices[selection].icon })
    }
    pending = drawMenu
  }

  function wait(text) {
    mode = 'waiting'
    show({ notice: text, effect: 'busy', glyph: 'spinner', action: '', back: 'power' })
  }

  function loadChats() {
    wait('Loading chats')
    if (!client.chats(bot)) unavailable()
  }

  function drawChats() {
    client.leaveChat()
    cancelVoice()
    chat = checkpoint = sheets = choices = pending = null
    cursors = []
    mode = 'chats'
    if (!chats.length) {
      show({ notice: 'No chats yet', subtitle: 'Start a chat in Orca on your computer.', action: 'refresh' })
      return
    }
    show({
      title: 'Chats', subtitle: position(chatIndex, chats.length),
      ...listView(listRows(chats, chatIndex)), action: 'enter'
    })
  }

  function loadHistory(path = [], edge = 'latest') {
    cancelVoice()
    choices = sheets = checkpoint = null
    pending = { path, edge }
    wait('Loading messages')
    if (!client.history(chat, path[path.length - 1])) unavailable()
  }

  function unavailable() {
    mode = 'unavailable'
    show({ notice: chat ? 'Messages unavailable' : 'Chats unavailable', subtitle: 'Check this chat on your desktop.', glyph: 'alert', action: 'refresh', caption: 'Retry' })
  }

  function cancelLayout() {
    if (layoutTimer != null) clearTimeout(layoutTimer)
    layoutTimer = null
  }

  // Keep a single native Markdown document. Cut the viewport, never the
  // source: a table, code fence or emphasis span may cross a page boundary.
  function scrollMessage(delta) {
    const box = page.querySelector?.('#message-scroll')
    const height = box?.clientHeight, extent = box?.scrollHeight
    if (!(height > 0) || !Number.isFinite(extent) || extent < height) return null
    const bottom = extent - height
    // Overlap by at least one line so a clipped line is readable on either side.
    const stride = Math.max(1, height - 42)
    const count = 1 + Math.ceil(bottom / stride)
    const here = within(messagePage, count)
    messagePage = within(here + delta, count)
    if (delta && here === messagePage) return false
    // Balance the overlap rather than adding an almost identical final page.
    const messageTop = count > 1 ? bottom * messagePage / (count - 1) : 0
    page.setData({
      messageTop,
      tip: count > 1 ? position(messagePage, count) : '',
      progress: count > 1 ? Math.round(100 * (messagePage + 1) / count) : 0
    })
    return true
  }

  function afterLayout(attempt = 0, delta = 0) {
    // The scroll extent belongs to the previous frame during setData.
    const id = setTimeout(() => {
      if (layoutTimer !== id || !current() || mode !== 'history') return
      layoutTimer = null
      if (scrollMessage(0) == null && attempt < 3) afterLayout(attempt + 1, delta)
      else if (delta) move(delta)
    }, 48)
    layoutTimer = id
  }

  function drawMessage() {
    choices = pending = null
    mode = 'history'
    const messages = checkpoint.messages
    const role = messages.length ? roles[messages[message].role] : 'chat'
    const labels = messages.length ? [{ bot: 'Assistant', person: 'You', alert: 'System' }[role]] : []
    if (cursors.length) labels.push('Earlier')
    else if (messages.length && message === messages.length - 1) labels.push('Latest')
    if (!checkpoint.fence) labels.push('Read-only')
    show({
      wakeReady: !!chat?.writable && !!checkpoint.fence,
      showingText: true, role, subtitle: labels.join(' · '), action: checkpoint.fence ? 'more' : 'refresh',
      markdown: messages[message]?.text || (checkpoint.older ? 'No text here. Swipe up for older messages.' : 'No messages yet.')
    })
    if (page.querySelector) afterLayout()
  }

  function selectMessage(index, lastSheet = false) {
    message = index
    messagePage = lastSheet ? Infinity : 0
    drawMessage()
  }

  function move(delta) {
    const scrolled = scrollMessage(delta)
    if (scrolled) return
    if (scrolled == null && layoutTimer != null) {
      cancelLayout()
      return afterLayout(0, delta)
    }
    const next = message + delta
    if (next >= 0 && next < checkpoint.messages.length) return selectMessage(next, delta < 0)
    if (delta < 0 && checkpoint.older) return loadHistory([...cursors, checkpoint.older], 'older')
    if (delta > 0 && cursors.length) return loadHistory(cursors.slice(0, -1), 'newer')
    page.setData({ tip: delta < 0 ? 'Start of chat' : 'End of chat' })
  }

  function actions() {
    if (!checkpoint.fence) return loadHistory()
    menu(target(), [
      { name: 'Refresh', icon: 'refresh', run: () => loadHistory() },
      { name: 'Dictate', icon: 'mic', run: record }
    ])
  }

  function wake(event) {
    if (!current() || !chat?.writable || !checkpoint?.fence || !['history', 'wakeError'].includes(mode)) return
    // Start inside the host interaction. No background wake-word detector,
    // deferred recording, or routing to a previously selected chat.
    event.preventDefault()
    record(true)
  }

  function record(handsFree = false) {
    if (!current() || !checkpoint?.fence) return
    cancelVoice()
    choices = pending = sheets = null
    mode = 'voice'
    const run = { checkpoint, chat }
    voice = run
    const valid = () => current() && run === voice && chat === run.chat && checkpoint === run.checkpoint
    function state(text, phase) {
      if (!valid()) return
      const ending = phase === 'ending'
      show({ notice: text, subtitle: handsFree ? 'Sends when you finish' : phase === 'listening' ? 'Mandarin' : '',
        glyph: phase === 'listening' ? 'mic' : 'spinner', effect: phase === 'listening' ? 'listen' : 'busy',
        action: ending ? '' : handsFree ? 'send' : 'stop', caption: ending ? '' : handsFree ? 'Send' : 'Stop', back: 'close' })
    }
    state('Starting dictation', 'opening')
    run.capture = dictate(state, (error, text) => {
      if (!valid()) return
      voice = null
      if (handsFree) {
        if (error) {
          mode = 'wakeError'
          show({ notice: error, glyph: 'alert', subtitle: 'Not sent', wakeReady: true, action: '' })
          return
        }
        // Match whole cancellation utterances only. Never splice words out
        // of the message or send a wake-word echo or punctuation on its own.
        const command = text.replace(/[\s\p{P}]/gu, '')
        if (!command || /^(?:乐奇|取消|取消发送|不要发送|别发了)$/.test(command)) return discard()
        return send(text, true)
      }
      if (error) {
        mode = 'voiceError'
        show({ notice: error, glyph: 'alert', subtitle: 'Not sent', action: 'mic', caption: 'Try again' })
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
    // A reviewed draft must show exactly what will be sent, including markup.
    show({
      showingText: true, role: 'pencil', subtitle: 'Draft · Not sent', back: 'close',
      tip: sheets.length > 1 ? position(sheet, sheets.length) : '',
      progress: sheets.length > 1 ? Math.round(100 * (sheet + 1) / sheets.length) : 0,
      lines: sheets[sheet], action: sheet + 1 === sheets.length ? 'next' : 'more'
    })
  }

  function discard() {
    cancelVoice()
    sheets = null
    drawMessage()
  }

  function send(text, handsFree) {
    const bound = checkpoint
    mode = 'sending'
    handsFreeSend = handsFree
    checkpoint = draft = choices = sheets = pending = null
    show({ notice: 'Sending', glyph: 'send', effect: 'flight', action: '', back: '' })
    if (!client.send(bound, text)) {
      handsFreeSend = false
      mode = 'receipt'
      show({ notice: 'Message not sent', glyph: 'alert', action: 'refresh' })
    }
  }

  function confirm() {
    const reviewed = draft
    const options = [
      { name: 'Review draft', icon: 'pencil', run: review },
      { name: 'Send message', icon: 'send', run() {
        if (!current() || mode !== 'menu' || !reviewed || reviewed !== draft ||
            reviewed.chat !== chat || reviewed.checkpoint !== checkpoint || sheet + 1 !== sheets.length) return
        send(reviewed.text, false)
      } },
      { name: 'Dictate again', icon: 'mic', run: record },
      { name: 'Discard draft', icon: 'trash', run: discard }
    ]
    if (sheet + 1 < sheets.length) options.splice(1, 1)
    menu(target(), options)
  }

  function update(event) {
    if (!current()) return
    if (event.state === 'unavailable') return unavailable()
    if (event.state === 'chats') {
      chats = event.chats.map(row => Object.assign(row, {
        tag: row.closed ? 'Closed' : !row.writable ? 'Read-only' : '',
        icon: row.closed || !row.writable ? 'lock' : row.home ? 'home' : 'chat'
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
    if (event.state === 'delivery' && mode === 'sending') {
      mode = 'receipt'
      checkpoint = null
      const accepted = event.result === 'accepted'
      const uncertain = event.result === 'unknown' || event.result === 'recorded'
      show({ notice: receipts[event.result], action: 'refresh', effect: accepted ? 'success' : 'still',
        subtitle: uncertain ? 'Check Orca on desktop. Do not resend.' : '',
        glyph: accepted ? 'check' : event.result === 'queued' ? 'wait' : 'alert' })
      // Re-arm only after a new tail read for the same conversation.
      if (handsFreeSend && (accepted || event.result === 'queued')) {
        const sentTo = chat
        const id = setTimeout(() => {
          if (refreshTimer === id && current() && chat === sentTo && mode === 'receipt') loadHistory()
        }, 1200)
        refreshTimer = id
      }
      handsFreeSend = false
    }
  }

  function back() {
    if (mode === 'waiting') return page.disconnect()
    if (mode === 'sending') return
    if (mode === 'menu' && draft) return review()
    if (mode === 'menu' && checkpoint) return drawMessage()
    if (['voice', 'review', 'voiceError', 'wakeError'].includes(mode)) return discard()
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
  return { open: loadChats, key, wake, update, close }
}
