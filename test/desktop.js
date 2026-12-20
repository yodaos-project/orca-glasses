// An in-memory endpoint for the packaged page and the opt-in RG simulator.
// No Orca client, external services, assistant, shell or dispatch mechanism.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import nacl from 'tweetnacl'
import { DesktopMobileE2EEV2Session } from '../vendor/orca/mobile-e2ee-v2-desktop-session'
import { spoken, previous, answer } from './synthetic.js'

export const sessionId = 'demo-session-live'
export const listing = { botsEnabled: true, bots: [{ id: 'test', name: '示例', paused: false }], needsYou: { test: 1 } }
export const tree = { chats: [
  { chatId: '', origin: 'home', title: '未创建', closed: false },
  { chatId: 'demo-session-old', liveSessionId: sessionId, title: '周五演示', origin: 'side', closed: false, lastActiveAt: 4 },
  { chatId: 'demo-session-archived', title: '行程草案', origin: 'side', closed: true, lastActiveAt: 2 }
], workspaceChats: {} }
export const status = { appVersion: '1.4.313', protocolVersion: 3,
  capabilities: ['bots.mobile.v1', 'agent-session.structured.v1', 'agent-session.send-recorded.v1'] }

export function journal(text, role, sequence) {
  return { itemId: 'item-' + sequence, sequence, revision: 1, observedAt: 123,
    body: { kind: 'message', role, blocks: [{ type: 'text', text }] } }
}

export function history(items, direction = 'tail', hasOlder = false) {
  const cursor = sequence => ({ epoch: 'demo', sequence })
  const oldest = items.length ? cursor(items[0].sequence) : null
  const newest = items.length ? cursor(items[items.length - 1].sequence) : null
  return { ok: true, page: { sessionId, direction, items, epoch: 'demo', fence: 5,
    hasOlder, hasNewer: direction === 'before', window: { oldest, newest, nextCursor: oldest || cursor(0) },
    removedItemIds: [], submissions: [] } }
}

// Independent oracle for a text-only request, keys already in canonical order.
export function fingerprint(text) {
  const fields = { body: { blocks: [{ text, type: 'text' }], kind: 'message', role: 'user' } }
  return createHash('sha256').update(JSON.stringify({ fields, method: 'agentSession.send', sessionId })).digest('hex')
}

export function acceptance(clientMessageId, dispatchState = 'accepted') {
  return { ok: true, replayed: false, fence: 5, cursor: { epoch: 'demo', sequence: 4 },
    value: { clientMessageId, submission: { clientMessageId, fence: 5, dispatchState, reason: null } } }
}

export function syntheticDesktop() {
  const pair = nacl.box.keyPair()
  const calls = []
  let desktop, token, writes = 0
  function result(method, params) {
    calls.push(method)
    if (method === 'runtime.clientCapabilities.update') {
      assert.deepEqual(params, { clientCapabilities: ['agent-session.structured.v1'] })
      return params
    }
    if (method === 'status.get') return status
    if (method === 'bots.list') return listing
    if (method === 'bots.chatTree') {
      assert.deepEqual(params, { botId: 'test' })
      return tree
    }
    if (method === 'agentSession.history') {
      assert.deepEqual(params, { sessionId, direction: 'tail', limit: 12 })
      const items = [journal('请回顾上次的演示计划。', 'user', 1), journal(previous, 'assistant', 2)]
      if (writes === 1) items.push(journal(spoken, 'user', 3), journal(answer, 'assistant', 4))
      return history(items)
    }
    assert.equal(method, 'agentSession.send')
    const clientOperationId = params.envelope.clientOperationId
    assert.match(clientOperationId, /^\d{13}-[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}$/)
    assert.deepEqual(params, {
      envelope: { sessionId, expectedRuntimeFence: 5, clientOperationId, payloadFingerprint: fingerprint(spoken) },
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: spoken }] }
    })
    assert.equal(++writes, 1)
    return acceptance(clientOperationId)
  }
  return {
    publicKeyB64: Buffer.from(pair.publicKey).toString('base64'), calls,
    get writes() { return writes },
    receive(data) {
      if (!desktop) {
        const hello = JSON.parse(data)
        assert.ok(!('deviceToken' in hello))
        desktop = DesktopMobileE2EEV2Session.create({
          hello, serverSecretKey: pair.secretKey, expectedContext: { transport: 'direct' }
        })
        return JSON.stringify(desktop.ready)
      }
      const req = JSON.parse(desktop.openText(data))
      const seal = content => desktop.sealText(JSON.stringify(content))
      if (!token) {
        assert.ok(req.type === 'e2ee_auth' && req.v === 2 &&
          req.transcriptHashB64 === desktop.transcriptHashB64 && /^[a-f0-9]{48}$/.test(req.deviceToken))
        token = req.deviceToken
        return seal({ type: 'e2ee_authenticated', v: 2, transcriptHashB64: desktop.transcriptHashB64 })
      }
      assert.ok(req.deviceToken === token && req.id === String(calls.length + 1))
      return seal({ id: req.id, ok: true, result: result(req.method, req.params) })
    }
  }
}
