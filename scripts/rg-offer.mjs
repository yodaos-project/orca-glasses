// One-shot QR replacement for unattended hardware tests, never a pairing client or RPC proxy.
// Host-side socket is private (Unix, no TCP listener). Run only via the guarded RG harness.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import nacl from 'tweetnacl'
import { WebSocketServer } from 'ws'

const [run, sock, port, direct, transport] = process.argv.slice(2)
if (!run || !sock || !port || !direct || !transport) throw Error('RG harness required')
const cli = process.env.ORCA_CLI_COMMAND || 'orca'
const stdio = ['ignore', 'pipe', 'ignore']
function orca(...args) {
  const bytes = execFileSync(cli, [...args, '--json', '--environment', 'local'], { stdio, timeout: 5000 })
  try { return JSON.parse(bytes.toString()).result } finally { bytes.fill(0) }
}
const devices = () => orca('pair', 'devices').devices
const valid = ok => { if (!ok) throw Error('guard') }
function checkPeer() {
  const sockets = execFileSync('adb', ['-t', transport, 'shell', 'ss -tnpe'], {stdio}).toString().split('\n')
  const peers = sockets.filter(line => line.startsWith('ESTAB') && line.includes(':' + port + ' '))
  valid(peers.length === 2 && peers.some(line => new RegExp('127\\.0\\.0\\.1:\\d+\\s+127\\.0\\.0\\.1:' + port + '\\s+uid:1000 ').test(line)))
  valid(peers.some(line => line.includes('uid:2000 ')))
}
const source = readFileSync('dist/orca-glasses.ink', 'utf8')
const bundle = await build({
  entryPoints: ['test/device-entry.js'], bundle: true, write: false,
  target: 'es2020', minify: true, charset: 'utf8', format: 'iife', globalName: 'RG',
  define: { RUN: JSON.stringify(run), DELIVERY: JSON.stringify('ws://127.0.0.1:' + port) }
})
const start = source.indexOf('/*!')
const end = source.indexOf('*/', start)
valid(start > 0 && end > start)
const qrNotice = '/*! QR Code Generator for JavaScript, Copyright (c) 2009 Kazuhiko Arase\n' +
  readFileSync('vendor/orca/LICENSE', 'utf8').slice(readFileSync('vendor/orca/LICENSE', 'utf8').indexOf('Permission is')) + '*/'
writeFileSync('.local/check.ink', '<script setup>\n' + source.slice(start, end+2) + '\n' + qrNotice + '\n' +
  bundle.outputFiles[0].text + '\nexport default RG.default\n' + source.slice(source.lastIndexOf('</script>')))

const server = createServer()
const wss = new WebSocketServer({ server, maxPayload: 128, perMessageDeflate: false })
const b64 = x => Buffer.from(x).toString('base64')
let currentId
let done = false
function finish() {
  if (done) return
  done = true
  try {
    if (currentId) {
      const device = devices().find(d => d.deviceId === currentId && d.scope === 'mobile')
      console.log(device?.lastSeenAt ? 'New mobile record seen' : 'New mobile record not seen')
      if (device) {
        // Only this run's previously absent device. Never rotate or revoke existing links.
        orca('pair', 'revoke', currentId)
        valid(!devices().some(d => d.deviceId === currentId))
        console.log('New test record revoked and absence confirmed')
      }
    }
  } catch { console.log('Test revocation not confirmed'); process.exitCode = 2 }
  for (const ws of wss.clients) ws.terminate()
  server.close()
  clearTimeout(timeout)
}
process.on('SIGTERM', finish)
process.on('SIGINT', finish)
process.stdin.on('end', finish).resume()
const timeout = setTimeout(finish, 52000)
let accepted = false
wss.on('connection', ws => {
  ws.on('error', () => ws.terminate())
  if (accepted) return ws.terminate()
  accepted = true
  ws.once('message', bytes => {
    try {
      const peer = Buffer.from(bytes.toString(), 'base64')
      valid(peer.length === 32)
      checkPeer()
      const sender = nacl.box.keyPair()
      const nonce = nacl.randomBytes(24)
      valid(!nacl.verify(nacl.scalarMult(sender.secretKey, peer), new Uint8Array(32)))
      const before = devices()
      valid(!before.some(d => d.scope === 'mobile' && !d.lastSeenAt))
      const listener = execFileSync('lsof', ['-nP', '-iTCP:6768', '-sTCP:LISTEN'], {stdio}).toString()
      valid(/^Orca\s+.*TCP \*:6768 \(LISTEN\)/m.test(listener))
      const runtime = orca('status').runtime
      valid(runtime.reachable && runtime.appVersion === '1.4.313')
      console.log('Guards passed, local host 1.4.313')
      const address = '127.0.0.1:' + direct
      const result = orca('pair', '--mobile', '--address', address)
      valid(result.available && result.scope === 'mobile' && result.deviceId &&
        !before.some(d => d.deviceId === result.deviceId))
      currentId = result.deviceId
      valid(result.connectionMode === 'local-only' && result.endpoint === 'ws://' + address)
      checkPeer()
      const payload = Buffer.from(result.pairingUrl)
      const box = nacl.box(payload, nonce, peer, sender.secretKey)
      payload.fill(0)
      sender.secretKey.fill(0)
      ws.send(JSON.stringify({ key: b64(sender.publicKey), nonce: b64(nonce), box: b64(box) }))
      console.log('Encrypted direct offer sent to RG')
    } catch { console.log('Delivery refused'); ws.terminate() }
  })
})
server.listen(sock, () => console.log('ready'))
