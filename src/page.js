import { icons, dots } from './icons.js'
import { createReader, listRows, listView } from './reader.js'
import { connect } from './client.js'
import { motionGate, wideCode } from './scanner.js'

const messages = {
  uncertain: ['Delivery unknown', 'Check Orca on desktop. Do not resend.'],
  offer: ['Invalid pairing code', 'Scan a Mobile code from your desktop.'],
  relay: ['Relay isn’t supported', 'Choose Local only and scan a new code.'],
  unreachable: ['Can’t reach desktop', 'Check Wi-Fi and the selected LAN address.'],
  camera: ['Camera unavailable', 'Wait a moment, then tap Retry.'],
  slowCamera: ['Camera took too long', 'Close other camera apps and retry.'],
  format: ['Video mode unavailable', 'Check the camera settings on RG.'],
  denied: ['Camera is off', 'Allow camera access to scan a code.'],
  detect: ['Scanning unavailable', 'Check QR support on your glasses.'],
  empty: ['No code found', 'Enlarge the code or move closer.'],
  wide: ['Wide scan unavailable', 'Retry with the live scanner.'],
  multiple: ['More than one code', 'Show only the Orca pairing code.'],
  rng: ['Secure randomness unavailable', 'Check your Ink version.'],
  pin: ['Desktop not verified', 'Only scan a code from your own Orca.'],
  auth: ['Couldn’t pair', 'Get a new code in Settings → Mobile.'],
  frame: ['Invalid response', 'Disconnected. Check your Orca version.'],
  size: ['Response too large', 'Open Orca on your computer.'],
  network: ['Connection lost', 'Check the connection to your computer.'],
  timeout: ['Connection timed out', 'Check your desktop and scan again.'],
  negotiate: ['Incompatible desktop', 'Check your Orca version.'],
  status: ['Desktop status unavailable', 'Check your Orca version.'],
  unsupported: ['Bots unavailable', 'Check your desktop version of Orca.'],
  list: ['Couldn’t load bots', 'Scan the code to reconnect.']
}

// Each advance follows an actual protocol event. Never interpolate progress
// or delay the handshake to keep a short-lived step on screen.
const stages = {
  code: [1, 'Reading code', ''],
  dial: [2, 'Connecting to desktop', 'Code scanned'],
  hello: [3, 'Verifying desktop', 'Desktop reached'],
  auth: [3, 'Authenticating', 'Desktop key verified'],
  negotiate: [4, 'Checking compatibility', 'Authenticated'],
  status: [4, 'Reading desktop status', 'Authenticated'],
  list: [5, 'Loading bots', 'Desktop ready']
}
const milestones = ['scan', 'desktop', 'lock', 'status', 'bot']
const stageLabels = { hello: 'Verification', auth: 'Authentication', negotiate: 'Compatibility', status: 'Desktop status', list: 'Bot list' }

function pairing(stage, failed = false) {
  const [step, notice, subtitle] = stages[stage]
  return {
    title: 'Pairing', notice, subtitle, label: 'Step ' + step + ' of ' + milestones.length,
    stages: milestones.map((icon, i) => ({
      icon, symbol: i + 1 < step ? 'check' : failed && i + 1 === step ? 'alert' : icon,
      line: i > 0, phase: i + 1 < step ? 'done' : i + 1 > step ? 'pending' : failed ? 'failed' : 'current'
    }))
  }
}

const guide = {
  label: '', title: 'Orca Glasses', header: 'orca', badge: '', notice: 'Pair with Orca', glyph: 'code', effect: 'ready',
  subtitle: 'Settings → Mobile → Local only', tip: 'LAN only',
  action: 'scan', caption: 'Scan', back: 'power', shortcut: '', rows: [], lines: [], markdown: '', messageTop: 0,
  showingList: false, showingText: false, previewSrc: '', previewId: '', stages: [], connected: false, wakeReady: false
}

function stop(stream) {
  for (const track of stream.getTracks()) {
    try { track.stop() } catch {}
  }
}

export function createPage() {
  return {
    data: { ...guide, icons, dots },
    onLoad() {
      this.generation = 0
      this.index = 0
      this.mode = 'idle'
    },
    onShow() {
      if (this.visible) return
      this.visible = true
      this.setData({ ...guide })
    },
    release() {
      this.generation++
      this.reader?.close()
      this.reader = null
      if (this.alarm != null) clearTimeout(this.alarm)
      this.alarm = null
      if (this.nextScan != null) clearTimeout(this.nextScan)
      this.nextScan = null
      this.motion?.close()
      this.motion = null
      this.widePending = false
      this.decoding = false
      this.decodeAfter = 0
      this.misses = 0
      this.endPreview()
      if (this.stream) stop(this.stream)
      this.stream = null
      this.client?.close()
      this.client = this.snapshot = null
      this.index = 0
      this.mode = 'idle'
    },
    onHide() {
      this.visible = false
      this.release()
      this.setData({ ...guide })
    },
    onUnload() {
      this.onHide()
    },
    disconnect() {
      this.release()
      this.setData({ ...guide, label: 'Disconnected', badge: 'power' })
    },
    error(reason) {
      const stage = !this.snapshot && stages[this.mode] ? this.mode : null
      if (stage === 'dial' && (reason === 'network' || reason === 'timeout')) reason = 'unreachable'
      const failure = stage ? pairing(stage, true) : {}
      this.release()
      this.mode = 'error'
      const [title, subtitle] = messages[reason] || messages.network
      this.setData({ ...guide, ...failure, glyph: 'alert', effect: 'still', notice: title, subtitle,
        tip: stage && (reason === 'network' || reason === 'timeout') ? stageLabels[stage] || '' : '',
        action: 'refresh', caption: 'Retry' })
    },
    progress(state) {
      this.mode = state
      const base = { ...guide, glyph: 'spinner', effect: 'busy', subtitle: '', tip: '', action: '', caption: '', back: 'close' }
      if (state === 'detect') {
        const wide = typeof globalThis.wx?.media?.createCameraContext === 'function'
        this.setData({ ...base, title: 'Scan code', label: 'LAN', badge: 'desktop', effect: 'sweep',
          notice: '', glyph: '', tip: 'Center the code', previewSrc: this.previewUrl || '', previewId: 'live-' + this.generation,
          action: wide ? 'scan' : '', caption: wide ? 'Wide' : '' })
      } else if (state === 'wide') {
        this.setData({ ...base, notice: 'Wide scan', subtitle: 'Hold still' })
      } else if (state === 'capture' || (state === 'list' && this.snapshot)) {
        this.setData({ ...base, notice: state === 'capture' ? 'Opening camera' : 'Refreshing bots' })
      } else this.setData({ ...base, ...pairing(state) })
    },
    endPreview() {
      if (this.previewAlarm != null) clearTimeout(this.previewAlarm)
      this.previewAlarm = null
      if (this.previewUrl) {
        try { URL.revokeObjectURL(this.previewUrl) } catch {}
        this.previewUrl = null
      }
      if (this.canvas) {
        try {
          this.canvas.clearRect(0, 0, 416, 234)
          this.canvas.flush()
        } catch {}
        this.canvas = null
      }
    },
    videoEvent(event) {
      if (!this.previewUrl || this.mode !== 'detect') return
      // Ink 0.22 drops disposed video nodes before dispatch and supplies
      // { type, detail } only. Check the ID only when a host supplies one.
      const id = event.currentTarget?.id
      if (id && id !== 'live-' + this.generation) return
      if (event.type === 'playing') {
        clearTimeout(this.previewAlarm)
        this.previewAlarm = null
      } else if (event.type === 'error') this.useFrames()
    },
    useFrames() {
      this.endPreview()
      this.setData({ previewSrc: '' })
    },
    // Some hosts have ImageCapture but no live video surface. Draw only
    // frames from the user's active camera. Never serialize pixels to data.
    drawFrame(bitmap) {
      if (!this.stream || this.previewUrl) return
      try {
        if (!this.canvas) this.canvas = globalThis.wx?.createCanvasContext('finder')
        if (!this.canvas) throw Error('preview')
        const scale = Math.min(416 / bitmap.width, 234 / bitmap.height)
        const w = bitmap.width * scale, h = bitmap.height * scale
        this.canvas.drawImage(bitmap, (416 - w) / 2, (234 - h) / 2, w, h)
        this.canvas.flush()
        if (this.data.tip === 'No preview') this.setData({ tip: 'Center the code' })
      } catch {
        if (this.data.tip !== 'No preview') this.setData({ tip: 'No preview' })
      }
    },
    cameraProblem(error) {
      const name = error?.name
      const message = String(error?.message || '')
      if (name === 'NotAllowedError' || name === 'SecurityError' || /Permission denied|NotAllowedError/i.test(message)) {
        return this.error('denied')
      }
      if (name === 'OverconstrainedError') return this.error('format')
      if (typeof navigator.mediaDevices?.enumerateDevices !== 'function') return this.error('camera')
      // After Android loses its camera provider, opening a track can fail
      // repeatedly. Check availability briefly without reopening the camera.
      this.release()
      const stamp = this.generation
      this.mode = 'recover'
      this.setData({ ...guide, effect: 'busy', glyph: 'spinner', notice: 'Waiting for camera',
        subtitle: 'Scanning paused', tip: '', action: '', caption: '', back: 'close' })
      const current = () => this.visible && stamp === this.generation && this.mode === 'recover'
      this.alarm = setTimeout(() => { if (current()) this.error('camera') }, 12500)
      const check = async () => {
        if (!current()) return
        let found = false
        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          found = devices.some(device => device.kind === 'videoinput')
        } catch {}
        if (!current()) return
        if (!found) {
          this.nextScan = setTimeout(check, 1500)
          return
        }
        this.release()
        this.setData({ ...guide, label: 'Camera detected', badge: 'check', caption: 'Retry' })
      }
      this.nextScan = setTimeout(check, 1200)
    },
    async scan() {
      if (!this.visible || this.mode === 'recover') return
      this.release()
      const stamp = this.generation
      this.progress('capture')
      this.alarm = setTimeout(() => {
        if (stamp === this.generation) this.error(this.mode === 'capture' ? 'slowCamera' : 'empty')
      }, 16000)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720 }, audio: false
        })
        if (stamp !== this.generation) return stop(stream)
        this.stream = stream
        const capture = new ImageCapture(stream.getVideoTracks()[0])
        try {
          this.previewUrl = URL.createObjectURL(stream)
          this.previewAlarm = setTimeout(() => {
            if (stamp === this.generation && this.previewAlarm != null) this.useFrames()
          }, 2500)
        } catch {} // Use the capture frames on hosts without stream URLs.
        this.motion = motionGate()
        this.progress('detect')
        const detector = new BarcodeDetector({ formats: ['qr_code'] })
        await this.readFrame(stamp, capture, detector)
      } catch (error) {
        if (stamp !== this.generation) return
        if (this.mode === 'detect' || this.stream) this.error('detect')
        else this.cameraProblem(error)
      }
    },
    accept(matches) {
      if (matches.length > 1) this.error('multiple')
      else if (matches.length === 1) this.begin(matches[0].rawValue)
      else this.error('empty')
    },
    wideScan(stamp, detector) {
      this.progress('wide')
      this.motion?.close()
      this.motion = null
      this.endPreview()
      stop(this.stream)
      this.stream = null
      clearTimeout(this.alarm)
      this.alarm = setTimeout(() => {
        if (stamp === this.generation) this.error('slowCamera')
      }, 7000)
      // Give Camera2 a chance to close before opening the one-shot provider.
      this.nextScan = setTimeout(async () => {
        const current = () => this.generation === stamp && this.visible && this.mode === 'wide'
        if (!current()) return
        try {
          const matches = await wideCode(detector, current)
          if (current()) this.accept(matches)
        } catch (error) {
          if (!current()) return
          if (['NotAllowedError', 'SecurityError', 'NotReadableError', 'NotFoundError'].includes(error?.name)) {
            this.cameraProblem(error)
          } else this.error('wide')
        }
      }, 180)
    },
    async readFrame(stamp, capture, detector, once = false) {
      if (stamp !== this.generation) return
      const start = performance.now()
      const next = delay => {
        this.nextScan = setTimeout(() => this.readFrame(stamp, capture, detector), delay)
      }
      const steady = () => !this.motion || this.motion.stable()
      const eligible = () => !this.decoding && (this.widePending || performance.now() >= this.decodeAfter) && steady()
      if (!once) {
        const tip = !steady() || this.widePending ? 'Hold still'
          : this.misses >= 5 ? 'Enlarge the code' : this.misses >= 2 ? 'Move closer' : 'Center the code'
        if (tip !== this.data.tip && this.data.tip !== 'No preview') this.setData({ tip })
        if (this.widePending && eligible()) return this.wideScan(stamp, detector)
        // The native video element presents independently, even in motion.
        // Avoid copying any pixels across the bridge until a scan is due.
        if (this.previewUrl && !eligible()) return next(80)
      }
      let bitmap
      try {
        bitmap = await capture.grabFrame()
      } catch (error) {
        if (stamp === this.generation) this.cameraProblem(error)
        return
      }
      try {
        let matches
        try {
          if (stamp !== this.generation) return
          this.drawFrame(bitmap)
          // Canvas fallback presents up to eight frames/sec independently
          // of decoding. Keep one grab and at most one decoder in flight.
          if (!once) {
            next(Math.max(16, 125 - (performance.now() - start)))
            if (this.widePending || !eligible()) return
            this.decoding = true
            this.decodeAfter = performance.now() + 650
          }
          matches = await detector.detect(bitmap)
        } finally {
          bitmap.close()
        }
        if (stamp !== this.generation) return
        this.decoding = false
        if (matches.length || once) this.accept(matches)
        else this.misses++
      } catch {
        if (stamp === this.generation) this.error('detect')
      }
    },
    begin(value) {
      this.release()
      const stamp = this.generation
      this.progress('code')
      const client = connect(value, update => {
        if (stamp !== this.generation) return
        if (update.state === 'error') return this.error(update.reason)
        if (this.reader) return this.reader.update(update)
        if (update.state !== 'online') return this.progress(update.state)
        const first = !this.snapshot
        this.snapshot = update
        this.mode = 'online'
        this.renderRows()
        if (first) {
          this.setData({ connected: true })
          this.alarm = setTimeout(() => {
            if (stamp === this.generation) this.setData({ connected: false })
          }, 2000)
        }
      })
      if (stamp === this.generation) this.client = client
      else client.close()
    },
    renderRows() {
      const { listing, status } = this.snapshot
      const count = listing.rows.length
      const canRead = count > 0 && status.structured
      // Up from the first bot selects Refresh. A separate tap runs it.
      this.index = Math.max(canRead ? -1 : 0, Math.min(count - 1, this.index))
      const rows = listRows(listing.rows, this.index)
      for (const row of rows) {
        const item = listing.rows[row.number - 1]
        row.icon = item.paused ? 'pause' : 'bot'
        const initial = Array.from(item.name)[0] || ''
        row.initial = /^[a-z]$/.test(initial) ? initial.toUpperCase() : initial
        row.count = item.count ? String(item.count) : ''
        row.tag = item.paused ? 'Paused' : ''
      }
      const refresh = this.index === -1
      if (refresh) {
        rows.splice(3)
        rows.unshift({ number: 0, name: 'Refresh', icon: 'refresh', tag: '', focus: 'selected' })
      }
      const needs = listing.enabled && listing.total ? String(listing.total) : ''
      const unsupported = status.structured === false && count > 0
      this.setData({
        ...guide, ...listView(rows), header: 'orca', effect: 'still', glyph: 'bot',
        label: unsupported ? 'Chats unavailable' : needs, badge: unsupported ? 'lock' : needs ? 'attention' : '',
        title: 'Bots', subtitle: count && !refresh ? (this.index + 1) + '/' + count : '',
        notice: count ? '' : listing.enabled ? 'No bots yet' : 'Bots disabled',
        tip: '', caption: '', action: !canRead || refresh ? 'refresh' : 'enter',
        shortcut: canRead && this.index === 0 ? 'refresh' : '',
        back: 'power'
      })
    },
    onVoiceWakeup(event) {
      // AIUI also delivers touch wakeups here. Leave those to the system.
      if (!this.visible || this.mode !== 'online' || event?.keyword !== '乐奇' || event.defaultPrevented) return
      this.reader?.wake(event)
    },
    onKeyUp(event) {
      if (!this.visible) return
      if (event.repeat) return
      if (this.data.connected) this.setData({ connected: false })
      if (this.reader && ['Backspace', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.code)) {
        event.preventDefault()
        return this.reader.key(event.code)
      }
      switch (event.code) {
        case 'Enter':
          event.preventDefault()
          if (this.mode === 'idle' || this.mode === 'error') this.scan()
          else if (this.mode === 'detect' && this.stream && this.data.action === 'scan' && !this.widePending) {
            this.widePending = true
            this.setData({ action: '', caption: '', tip: 'Hold still' })
          }
          else if (this.mode === 'online') {
            if (this.index >= 0 && this.snapshot.status.structured && this.snapshot.listing.rows.length) {
              this.reader = createReader(this)
              this.reader.open()
            } else {
              this.index = 0
              this.client.refresh()
            }
          }
          break
        case 'ArrowUp':
        case 'ArrowDown':
          event.preventDefault()
          if (this.mode === 'online') {
            this.index += event.code === 'ArrowUp' ? -1 : 1
            this.renderRows()
          }
          break
        case 'Backspace':
          if (this.mode !== 'idle' && this.mode !== 'error') {
            event.preventDefault()
            this.disconnect()
          }
      }
    }
  }
}
