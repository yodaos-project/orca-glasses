import { parseOffer, newSession, authFrame, authenticated } from './protocol.js'

const MAX_FRAME = 1024 * 1024
const commands = {
  negotiate: { method: 'runtime.clientCapabilities.update', params: { clientCapabilities: [] } },
  status: { method: 'status.get' },
  list: { method: 'bots.list' }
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
    supportsBots: capabilities.includes('bots.mobile.v1')
  }
}

export function readListing({ botsEnabled, bots, needsYou }) {
  if (typeof botsEnabled !== 'boolean' || !Array.isArray(bots) || bots.length > 5000) throw Error('list')
  const ids = new Set()
  const hasCounts = needsYou && typeof needsYou === 'object' && !Array.isArray(needsYou) &&
    Object.values(needsYou).every(v => Number.isSafeInteger(v) && v >= 0 && v <= 1e8)
  let total = hasCounts ? 0 : null
  const rows = (botsEnabled ? bots : []).map(({ id, name, paused }) => {
    if (!id || typeof id !== 'string' || ids.has(id) ||
        typeof name !== 'string' || typeof paused !== 'boolean') throw Error('bot')
    ids.add(id)
    const count = hasCounts && Object.prototype.hasOwnProperty.call(needsYou, id) ? needsYou[id] : 0
    if (hasCounts) total += count
    const title = name.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()
    return { name: Array.from(title || 'Bot').slice(0, 64).join(''), paused, count }
  })
  return { rows, total, enabled: botsEnabled }
}

// One outstanding read at a time. No application-supplied method or params.
export function connect(input, notify) {
  let offer = parseOffer(input)
  input = null
  let session, socket, timer, status, deadline
  let state = 'dial'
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
    socket = session = offer = null
  }

  function fail(reason) {
    if (closed) return
    close()
    notify({ state: 'error', reason })
  }

  function guard(ms) {
    if (timer != null) clearTimeout(timer)
    deadline = now() + ms
    timer = setTimeout(() => fail('timeout'), ms)
  }

  function request(next) {
    state = next
    guard(15000)
    notify({ state, status })
    socket.send(session.sealText(JSON.stringify({
      ...commands[state], id: String(++sequence), deviceToken: offer.deviceToken
    })))
  }

  function receive(data) {
    if (closed) return
    if (now() >= deadline && state !== 'online') return fail('timeout')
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
    if (state === 'online' || reply.id !== String(sequence) || reply.streaming !== undefined) return fail('frame')
    if (reply.ok !== true || !('result' in reply)) return fail(state)
    if (state === 'negotiate') return request('status')
    if (state === 'status') {
      status = readStatus(reply.result)
      if (!status.supportsBots) return fail('unsupported')
      return request('list')
    }
    if (state !== 'list') return fail('frame')
    const listing = readListing(reply.result)
    state = 'online'
    if (timer != null) clearTimeout(timer)
    notify({ state, status, listing })
  }

  const controls = { close, refresh() {
    if (!closed && state === 'online') {
      try { request('list') } catch { fail('network') }
    }
  } }
  if (!offer) fail('offer')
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
