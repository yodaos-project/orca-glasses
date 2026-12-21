import { parseOffer, offerError, newSession, authFrame, authenticated } from './protocol.js'
import { readChats, readHistory, sendParams, outcome, titleOf } from './sessions.js'

const MAX_FRAME = 1024 * 1024
// The desktop's structured-agent-session gate checks the client declaration
// independently from the capabilities it publishes through status.get.
const structured = 'agent-session.structured.v1'
const commands = {
  negotiate: { method: 'runtime.clientCapabilities.update', params: { clientCapabilities: [structured] } },
  status: { method: 'status.get' },
  list: { method: 'bots.list' },
  tree: { method: 'bots.chatTree' },
  history: { method: 'agentSession.history' },
  send: { method: 'agentSession.send' },
  recorded: { method: 'agentSession.sendRecorded' }
}

export function readStatus(value) {
  const { protocolVersion, minCompatibleMobileVersion = 0, capabilities, appVersion } = value
  if (!Number.isSafeInteger(protocolVersion) || protocolVersion < 2 ||
      !Number.isSafeInteger(minCompatibleMobileVersion) || minCompatibleMobileVersion < 0 ||
      minCompatibleMobileVersion > 3 || !Array.isArray(capabilities) ||
      !capabilities.every(c => typeof c === 'string')) throw Error('status')
  return {
    protocolVersion,
    version: typeof appVersion === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(appVersion) ? appVersion : '',
    supportsBots: capabilities.includes('bots.mobile.v1'),
    structured: capabilities.includes(structured) && value.agentSessionsHidden !== true,
    sendRecorded: capabilities.includes('agent-session.send-recorded.v1')
  }
}

export function readListing({ botsEnabled, bots, needsYou }) {
  if (typeof botsEnabled !== 'boolean' || !Array.isArray(bots) || bots.length > 5000) throw Error('list')
  const ids = new Set()
  const hasCounts = needsYou && typeof needsYou === 'object' && !Array.isArray(needsYou) &&
    Object.values(needsYou).every(v => Number.isSafeInteger(v) && v >= 0 && v <= 1e8)
  let total = hasCounts ? 0 : null
  const rows = (botsEnabled ? bots : []).map(({ id, name, paused, sharedFrom, shareViewer }) => {
    if (!id || typeof id !== 'string' || ids.has(id) ||
        typeof name !== 'string' || typeof paused !== 'boolean') throw Error('bot')
    ids.add(id)
    const count = hasCounts && Object.prototype.hasOwnProperty.call(needsYou, id) ? needsYou[id] : 0
    if (hasCounts) total += count
    return { id, name: titleOf(name) || 'Bot', paused, count, shared: Boolean(sharedFrom || shareViewer) }
  })
  return { rows, total, enabled: botsEnabled }
}

// One request at a time. Only objects returned by this connection can select a
// destination. A confirmed send consumes the current history checkpoint once.
export function connect(input, notify) {
  let offer = parseOffer(input)
  const rejection = offer ? null : offerError(input)
  input = null
  let session, socket, timer, status, deadline
  let listing, bot, chats, chat, history, cursor, operationId, lateSend
  let state = 'dial'
  let negotiated = false
  let closed = false
  let sequence = 0
  const now = () => performance.now()

  function close() {
    if (closed) return
    closed = true
    if (timer != null) clearTimeout(timer)
    if (socket) {
      socket.onopen = socket.onclose = socket.onmessage = socket.onerror = null
      try { socket.close() } catch {}
    }
    socket = session = offer = listing = bot = chats = chat = history = cursor = operationId = null
  }

  function fail(reason) {
    if (closed) return
    close()
    notify({ state: 'error', reason: writing() ? 'uncertain' : reason })
  }

  const writing = () => state === 'send' || state === 'recorded'

  function online(update) {
    clearTimeout(timer)
    state = 'online'
    notify(update)
  }

  function delivery(result) {
    if (result === 'unknown' && status.sendRecorded && state === 'send') {
      return request('recorded', { sessionId: chat.id, clientMessageId: operationId })
    }
    operationId = null
    online({ state: 'delivery', result })
  }

  function expired() {
    // A slow reply can still arrive in the ordered encrypted stream. Consume
    // that exact frame without treating it as the answer to a later read.
    if (state === 'send' && status.sendRecorded) {
      lateSend = String(sequence)
      return delivery('unknown')
    }
    fail('timeout')
  }

  function guard(ms) {
    if (timer != null) clearTimeout(timer)
    deadline = now() + ms
    const id = setTimeout(() => {
      if (!closed && timer === id && state !== 'online') expired()
    }, ms)
    timer = id
  }

  function request(next, params) {
    state = next
    guard(next === 'recorded' ? 10000 : 15000)
    if (['negotiate', 'status', 'list'].includes(state)) notify({ state, status })
    try {
      socket.send(session.sealText(JSON.stringify({
        ...commands[state], ...(params ? { params } : {}),
        id: String(++sequence), deviceToken: offer.deviceToken
      })))
    } catch { fail('network') }
  }

  function receive(data) {
    if (closed) return
    if (now() >= deadline && state !== 'online') {
      expired()
      if (closed) return
    }
    if (state === 'hello') {
      if (typeof data !== 'string' || data.length > 4096 ||
          session.classifyReady(JSON.parse(data)) !== 'accepted') return fail('pin')
      state = 'auth'
      notify({ state })
      socket.send(authFrame(session, offer.deviceToken))
      return
    }
    // No compression or binary RPC capabilities advertised. An unsolicited
    // binary frame must authenticate with the shared counter too, then stop.
    if (typeof data !== 'string') {
      if (data instanceof ArrayBuffer && data.byteLength <= MAX_FRAME) session.openBinary(new Uint8Array(data))
      return fail('frame')
    }
    if (data.length > MAX_FRAME) return fail('size')
    const plain = session.openText(data)
    if (plain === null) return fail(state === 'auth' ? 'auth' : 'frame')
    const reply = JSON.parse(plain)
    if (state === 'auth') {
      if (!authenticated(reply, session)) return fail('auth')
      return request('negotiate')
    }
    if (lateSend && reply?.id === lateSend && reply.streaming === undefined) {
      lateSend = null
      return
    }
    if (state === 'online' || reply.id !== String(sequence) || reply.streaming !== undefined) return fail('frame')
    const success = reply.ok === true && 'result' in reply
    if (state === 'send') {
      // Only a pre-dispatch refusal proves the method did not run. Never
      // expose raw server error data or turn an ambiguous reply into a resend.
      const refused = reply.ok === false && reply.error?.data == null &&
        ['method_not_found', 'method_not_supported', 'invalid_argument', 'unauthorized'].includes(reply.error?.code)
      return delivery(success ? outcome(reply.result, operationId) : refused ? 'refused' : 'unknown')
    }
    if (state === 'recorded') {
      return delivery(success && reply.result?.recorded === true ? 'recorded' : 'unknown')
    }
    if (state === 'tree' || state === 'history') {
      if (!success) return online({ state: 'unavailable', kind: state })
      if (state === 'tree') {
        chats = readChats(reply.result, bot)
        return online({ state: 'chats', chats })
      }
      if (reply.result?.ok === false) return online({ state: 'unavailable', kind: state })
      history = readHistory(reply.result, chat, cursor)
      return online({ state: 'history', history })
    }
    if (!success) return fail(state)
    if (state === 'negotiate') {
      const accepted = reply.result?.clientCapabilities
      negotiated = Array.isArray(accepted) && accepted.includes(structured)
      return request('status')
    }
    if (state === 'status') {
      status = readStatus(reply.result)
      status.structured = negotiated && status.structured
      if (!status.supportsBots) return fail('unsupported')
      return request('list')
    }
    if (state !== 'list') return fail('frame')
    listing = readListing(reply.result)
    online({ state: 'online', status, listing })
  }

  const ready = () => !closed && state === 'online'
  const controls = {
    close,
    leaveChat() {
      if (ready()) chat = history = cursor = null
    },
    leaveBot() {
      if (ready()) bot = chats = chat = history = cursor = null
    },
    refresh() {
      if (!ready()) return
      bot = chats = chat = history = cursor = null
      request('list')
    },
    chats(row) {
      if (!ready() || !status.structured || !listing.rows.includes(row)) return false
      bot = row
      chats = chat = history = cursor = null
      request('tree', { botId: bot.id })
      return true
    },
    history(row, before = null) {
      if (!ready() || !chats?.includes(row)) return false
      if (before && (typeof before.epoch !== 'string' || !before.epoch ||
          !Number.isSafeInteger(before.sequence) || before.sequence < 0)) return false
      chat = row
      history = null
      cursor = before ? { epoch: before.epoch, sequence: before.sequence } : null
      request('history', { sessionId: chat.id, limit: 12,
        ...(cursor ? { direction: 'before', cursor } : { direction: 'tail' }) })
      return true
    },
    send(checkpoint, text) {
      if (!ready() || !chat?.writable || !history?.fence || checkpoint !== history) return false
      let params
      try { params = sendParams(chat.id, history.fence, text) } catch { return false }
      history = null
      operationId = params.envelope.clientOperationId
      request('send', params)
      return true
    }
  }
  if (!offer) fail(rejection)
  if (closed) return controls
  try { session = newSession(offer.publicKeyB64) } catch { fail('rng') }
  if (closed) return controls
  try {
    notify({ state })
    guard(12000)
    socket = new WebSocket(offer.endpoint)
    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      if (closed) return
      try {
        state = 'hello'
        guard(10000)
        notify({ state })
        socket.send(JSON.stringify(session.hello))
      } catch { fail('network') }
    }
    socket.onmessage = event => {
      try { receive(event.data) } catch { fail(state === 'hello' ? 'pin' : 'frame') }
    }
    socket.onclose = socket.onerror = () => fail(state === 'auth' ? 'auth' : 'network')
  } catch { fail('network') }
  return controls
}
