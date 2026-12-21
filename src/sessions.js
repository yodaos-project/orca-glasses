import { secureBytes } from './protocol.js'
import {
  structuredAgentSessionPayloadFingerprint, createStructuredAgentSessionOperationId
} from '../vendor/orca/session-operation'

const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(id) &&
  !/^(term_|structworker_|bot-group-)/.test(id)
const sequence = n => Number.isSafeInteger(n) && n >= 0
const hidden = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g
const clean = text => text.replace(/\r\n?/g, '\n').replace(hidden, ' ')
export const titleOf = text => Array.from(clean(text).replace(/\s+/g, ' ').trim()).slice(0, 80).join('')

// Bot tree rows include unmade Homes, terminal runs and other people's chats.
// Never use a worker, pane, connector or mail address as a write destination.
export function readChats({ chats }, bot) {
  if (!Array.isArray(chats) || chats.length > 5000) throw Error('tree')
  const rows = []
  const ids = new Set()
  for (const chat of chats) {
    if (!chat || !validId(chat.chatId) || chat.run !== undefined ||
        typeof chat.title !== 'string' || typeof chat.closed !== 'boolean') continue
    const id = chat.liveSessionId === undefined ? chat.chatId : chat.liveSessionId
    if (!validId(id) || ids.has(id)) throw Error('session')
    ids.add(id)
    const home = chat.origin === 'home'
    const writable = !bot.shared && !chat.closed && chat.person === undefined &&
      chat.homeOf === undefined && (home || chat.origin === 'side')
    rows.push({
      id, home, writable, closed: chat.closed, name: titleOf(chat.title) || (home ? 'Home Chat' : 'Untitled chat'),
      activity: Number.isFinite(chat.lastActiveAt) ? chat.lastActiveAt : 0
    })
  }
  return rows.sort((a, b) => Number(b.home) - Number(a.home) || b.activity - a.activity)
}

function message(item) {
  const body = item.body
  if (item.agentId !== undefined || body?.kind !== 'message' ||
      !['assistant', 'user', 'system'].includes(body.role) || !Array.isArray(body.blocks)) return []
  const parts = []
  for (const block of body.blocks) {
    if (block?.type === 'text' && typeof block.text === 'string') parts.push(clean(block.text))
  }
  if (!parts.some(part => part.trim())) return []
  if (item.shortened) parts.push('[Shortened. Open on desktop for the full message.]')
  // Keep indentation, trailing spaces and empty lines for Streamdown.
  return [{ role: body.role, text: parts.join('\n') }]
}

export function readHistory(result, chat, cursor) {
  const page = result?.page
  if (result?.ok !== true || page?.sessionId !== chat.id ||
      typeof page.epoch !== 'string' || !page.epoch || page.epoch.length > 256 ||
      page.direction !== (cursor ? 'before' : 'tail') ||
      (cursor && cursor.epoch !== page.epoch) || !Array.isArray(page.items) ||
      typeof page.hasOlder !== 'boolean') throw Error('history')

  let previous = -1
  for (const item of page.items) {
    if (!sequence(item?.sequence) || item.sequence < previous ||
        (cursor && item.sequence >= cursor.sequence)) throw Error('order')
    previous = item.sequence
  }
  const first = page.items[0]?.sequence
  const oldest = page.window?.oldest
  if (page.hasOlder && (!sequence(first) || oldest?.sequence !== first ||
      oldest.epoch !== page.epoch)) throw Error('cursor')
  return {
    epoch: page.epoch, messages: page.items.flatMap(message),
    older: page.hasOlder ? { epoch: page.epoch, sequence: first } : null,
    fence: !cursor && chat.writable && Number.isSafeInteger(page.fence) && page.fence > 0
      ? page.fence : null
  }
}

// Never silently shorten or reinterpret a dictated message on its way to the wire.
export function draftText(value) {
  if (typeof value !== 'string' || value.length > 2048) return ''
  const text = value.trim()
  return text === clean(text) && !/[\t\ud800-\udfff]/u.test(text) ? text : ''
}

function uuid() {
  const bytes = secureBytes(16)
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function sendParams(sessionId, expectedRuntimeFence, text) {
  if (!validId(sessionId) || !Number.isSafeInteger(expectedRuntimeFence) ||
      expectedRuntimeFence < 1 || !text || draftText(text) !== text) throw Error('invalid')
  const fields = { body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text }] } }
  const payloadFingerprint = structuredAgentSessionPayloadFingerprint({
    method: 'agentSession.send', sessionId, fields
  })
  const clientOperationId = createStructuredAgentSessionOperationId(uuid)
  return { envelope: { sessionId, clientOperationId, expectedRuntimeFence, payloadFingerprint }, ...fields }
}

export function outcome(result, operationId) {
  if (result?.ok === false && typeof result.refusal?.code === 'string') {
    return result.refusal.code === 'agent_session_operation_unknown' ? 'unknown' : 'refused'
  }
  const value = result?.value
  if (result?.ok !== true || value?.clientMessageId !== operationId) return 'unknown'
  const { submission, queued } = value
  if (queued && !submission) {
    if (queued.state === 'withdrawn' || queued.state === 'returned') return 'refused'
    if (queued.state === 'waiting' || queued.state === 'dispatched') return 'queued'
  }
  if (!submission || queued || submission.reason === 'durable_send_submission_missing' ||
      submission.clientMessageId !== operationId ||
      submission.queuedMessageId === operationId) return 'unknown'
  if (submission.dispatchState === 'rejected') return submission.keptAsQueuedMessageId ? 'queued' : 'refused'
  if (submission.dispatchState === 'accepted') return 'accepted'
  return 'unknown'
}
