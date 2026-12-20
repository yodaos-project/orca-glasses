// Test-only entry. SpeechRecognition in speech.js is replaced at build time.
// Capture is disabled in this page. No real invitation or credentials exist.
import { createPage } from '../src/page.js'
import { secureBytes } from '../src/protocol.js'
import { encodeBase64Bytes } from '../vendor/orca/base64-byte-codec'

const hud = createPage()
const trace = code => console.log('OGHUD-' + RUN + '-' + code)
async function capabilities() {
  trace(typeof globalThis.SpeechRecognition === 'function' ? 'speech-api' : 'speech-absent')
  try {
    const caps = await globalThis.SpeechRecognitionSession.getCapabilities()
    trace(caps.audioFormats?.length ? 'formats-advertised' : 'no-formats')
  } catch { trace('probe-unavailable') }
}

export default {
  ...hud,
  scan() {},
  onReady() {
    capabilities()
    const deviceToken = Array.from(secureBytes(24), b => b.toString(16).padStart(2, '0')).join('')
    const value = { scope: 'mobile', v: 2, endpoint: ENDPOINT, publicKeyB64: PUBLIC, deviceToken }
    const code = encodeBase64Bytes(new TextEncoder().encode(JSON.stringify(value)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    this.begin('orca://pair?code=' + code)
  },
  renderRows() {
    hud.renderRows.call(this)
    trace('online')
  },
  onKeyUp(event) {
    try {
      hud.onKeyUp.call(this, event)
      trace('key-' + event.code)
    } catch (e) {
      trace('caught-' + (e instanceof TypeError ? 'type' : 'other'))
    }
  },
  onHide() { trace('hidden'); hud.onHide.call(this) },
  error(reason) { trace('error-' + reason); hud.error.call(this, reason) }
}
