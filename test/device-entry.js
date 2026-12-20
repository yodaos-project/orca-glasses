// Test build only. The release page has neither a delivery channel nor trace logging.
import nacl from 'tweetnacl'
import qrCode from 'qrcode-generator'
import { secureBytes, newSession } from '../src/protocol'
import { createPage } from '../src/page'
import { decodeBase64Bytes, encodeBase64Bytes } from '../vendor/orca/base64-byte-codec'

const hud = createPage()
const trace = stage => console.log('OGHUD-' + RUN + '-' + stage + '-' + Math.round(performance.now()))

// Mimic one camera frame in RAM. Never attach this bitmap to a view or encode to a file.
async function bitmapFor(text) {
  const qr = qrCode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const width = 4 * (n + 8)
  const image = new ImageData(width, width)
  const pixels = new Uint32Array(image.data.buffer)
  pixels.fill(0xffffffff)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue
      const off = (4 * y + 16) * width + 4 * x + 16
      for (let row = off; row < off + width * 4; row += width) pixels.fill(0xff000000, row, row + 4)
    }
  }
  return createImageBitmap(image)
}

export default {
  ...hud,
  async onReady() {
    const stamp = this.generation
    try {
      const pair = nacl.box.keyPair.fromSecretKey(secureBytes(32))
      const peer = encodeBase64Bytes(pair.publicKey)
      // Preflight native crypto, Curve25519 and codecs before requesting a real offer.
      const trial = newSession(peer)
      if (!trial.acceptReady({
        type: 'e2ee_ready', v: 2, desktopPublicKeyB64: peer,
        clientNonceB64: trial.hello.clientNonceB64, desktopNonceB64: encodeBase64Bytes(secureBytes(32)),
        selection: { framing: 2, payloadKinds: ['text', 'binary'] }, context: trial.hello.context
      })) return trace('self-test-failed')
      trial.sealText('offline')
      const detector = new BarcodeDetector({ formats: ['qr_code'] })
      const example = 'offline-test-'.repeat(30)
      const bitmap = await bitmapFor(example)
      try {
        const found = await detector.detect(bitmap)
        if (found.length !== 1 || found[0].rawValue !== example) return trace('detector-failed')
      } finally { bitmap.close() }
      if (!this.visible || stamp !== this.generation) return
      trace('offline-detector-ok')
      trace('ready')
      const ws = new WebSocket(DELIVERY)
      this.abort = () => { pair.secretKey.fill(0); ws.close() }
      this.alarm = setTimeout(() => this.release(), 12000)
      ws.onopen = () => ws.send(peer)
      ws.onerror = () => trace('delivery-error')
      ws.onmessage = event => {
        if (!this.visible || stamp !== this.generation) return
        try {
          const { key, nonce, box } = JSON.parse(event.data)
          const plain = nacl.box.open(decodeBase64Bytes(box), decodeBase64Bytes(nonce), decodeBase64Bytes(key), pair.secretKey)
          if (!plain) throw Error()
          const value = new TextDecoder().decode(plain)
          plain.fill(0)
          trace('delivered')
          this.progress('detect')
          this.readFrame(stamp, { grabFrame: () => bitmapFor(value) }, detector, 1)
        } catch { trace('open-failed'); this.release() }
      }
    } catch { trace('preflight-failed') }
  },
  progress(state) { trace(state); hud.progress.call(this, state) },
  error(reason) { trace('failure-' + reason); hud.error.call(this, reason) },
  release() {
    this.abort?.()
    this.abort = null
    trace('release')
    hud.release.call(this)
  },
  renderRows() {
    hud.renderRows.call(this)
    const { listing, status } = this.snapshot
    trace('online-' + status.version + '-v' + status.protocolVersion + '-bots' +
      listing.rows.length + '-needs' + listing.total + '-row' + (this.index + 1) + (status.structured && listing.rows.length ? (this.index < 0 ? '-refresh' : '-chats') : ''))
  }
}
