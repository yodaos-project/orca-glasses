import nacl from 'tweetnacl'
import { PairedE2EEV2ClientSession } from '../vendor/orca/paired-e2ee-v2-client-session'
import { derivePairedE2EEV2KeySchedule } from '../vendor/orca/paired-e2ee-v2-key-schedule'
import {
  decodeBase64Bytes, encodeBase64Bytes, decodeCanonicalBase64Bytes
} from '../vendor/orca/base64-byte-codec'

// The camera accepts the canonical form emitted by 1.4.313's direct mobile offers.
// Never surface URL, JSON or codec exceptions (some of them include input).
function decodeOffer(input) {
  try {
    if (typeof input !== 'string' || input.length > 8192) return null
    const match = /^orca:\/\/pair\?code=([A-Za-z0-9_-]+)$/.exec(input)
    if (!match) return null
    const b64 = match[1].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = decodeCanonicalBase64Bytes(b64 + '='.repeat((4 - b64.length % 4) % 4))
    if (!bytes) return null
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch { return null }
}

// Only inspect a rejected code to offer actionable guidance. This path
// cannot return a usable endpoint or pass credentials on to the client.
export function offerError(input) {
  const data = decodeOffer(input)
  return data?.v === 2 && data.scope === 'mobile' && 'relay' in data ? 'relay' : 'offer'
}

export function parseOffer(input) {
  try {
    const data = decodeOffer(input)
    if (!data || data.v !== 2 || data.scope !== 'mobile' || 'relay' in data) return null
    const { endpoint, publicKeyB64, deviceToken, pairedDeviceId } = data
    if (typeof deviceToken !== 'string' || !/^[0-9a-f]{48,128}$/.test(deviceToken) ||
        (pairedDeviceId !== undefined && (typeof pairedDeviceId !== 'string' ||
         !pairedDeviceId || pairedDeviceId.length > 128)) ||
        typeof publicKeyB64 !== 'string' || publicKeyB64.length !== 44 ||
        decodeCanonicalBase64Bytes(publicKeyB64)?.length !== 32) return null

    if (typeof endpoint !== 'string' || endpoint.length > 512 ||
        !/^wss?:\/\/[a-zA-Z0-9.:[\]-]+\/?$/.test(endpoint)) return null
    const url = new URL(endpoint)
    if (!url.hostname || url.hostname === '0.0.0.0' || url.hostname === '[::]' ||
        url.port === '0' || url.username || url.password) return null
    return { endpoint, publicKeyB64, deviceToken }
  } catch {
    return null
  }
}

export function secureBytes(n) {
  const bytes = new Uint8Array(n)
  const result = globalThis.crypto.getRandomValues(bytes)
  if (result !== bytes || !bytes.some(b => b !== 0)) throw Error('rng')
  return bytes
}

const primitives = {
  generateKeyPair: () => nacl.box.keyPair.fromSecretKey(secureBytes(32)),
  randomBytes: secureBytes,
  publicKeyToBase64: encodeBase64Bytes,
  publicKeyFromBase64: decodeBase64Bytes,
  encodeBase64: encodeBase64Bytes,
  decodeCanonicalBase64: decodeCanonicalBase64Bytes,
  deriveSharedKey: (secret, peer) => {
    // Reject a non-contributory peer before using the official NaCl box.before.
    const raw = nacl.scalarMult(secret, peer)
    const invalid = nacl.verify(raw, new Uint8Array(32))
    raw.fill(0)
    if (invalid) throw Error('pin')
    return nacl.box.before(peer, secret)
  },
  deriveV2KeySchedule: derivePairedE2EEV2KeySchedule
}

export function newSession(publicKeyB64) {
  return PairedE2EEV2ClientSession.create({
    primitives, desktopPublicKeyB64: publicKeyB64, transport: 'direct'
  })
}

// Token-only branch of Orca paired-e2ee-client-handshake.ts. No legacy path.
export function authFrame(session, deviceToken) {
  return session.sealText(JSON.stringify({
    type: 'e2ee_auth', v: 2, transcriptHashB64: session.transcriptHashB64, deviceToken
  }))
}

export function authenticated(reply, session) {
  return reply && Object.keys(reply).sort().join(',') === 'transcriptHashB64,type,v' &&
    reply.type === 'e2ee_authenticated' && reply.v === 2 &&
    reply.transcriptHashB64 === session.transcriptHashB64
}
