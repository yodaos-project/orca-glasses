import { icons, dots } from './icons.js'
import { createReader, listRows, listView } from './reader.js'
import { connect } from './client.js'

const messages = {
  uncertain: ['Delivery unknown', 'Check Orca on desktop. Do not resend.'],
  offer: ['Invalid pairing code', 'Use a direct code from Settings → Mobile.'],
  camera: ['Camera unavailable', 'Check camera access and try again.'],
  denied: ['Camera is off', 'Allow camera access to scan a code.'],
  detect: ['Scanning unavailable', 'Check QR support on your glasses.'],
  empty: ['No code found', 'Move closer and avoid glare.'],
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

const steps = {
  capture: 'Opening camera', detect: 'Scan code', dial: 'Connecting',
  hello: 'Verifying desktop', auth: 'Authenticating', negotiate: 'Checking compatibility',
  status: 'Checking desktop', list: 'Loading bots'
}

const guide = {
  label: '', title: 'Orca Glasses', header: 'orca', badge: '', notice: 'Pair with Orca', glyph: 'code', effect: 'ready',
  subtitle: 'Settings → Mobile on your computer', tip: 'Trusted codes only',
  action: 'scan', caption: 'Scan', back: 'power', shortcut: '', rows: [], lines: [],
  showingList: false, showingText: false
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
      this.release()
      this.mode = 'error'
      const [title, subtitle] = messages[reason] || messages.network
      this.setData({ ...guide, glyph: 'alert', effect: 'still', notice: title, subtitle, tip: '', action: 'refresh', caption: 'Retry' })
    },
    progress(state) {
      this.mode = state
      this.setData({
        ...guide, glyph: state === 'detect' ? '' : 'spinner',
        effect: state === 'detect' ? 'sweep' : 'busy',
        notice: steps[state], subtitle: state === 'detect' ? 'Point at the code on your computer' : '', tip: '', action: '', caption: '', back: 'close'
      })
    },
    async scan() {
      this.release()
      const stamp = this.generation
      this.progress('capture')
      this.alarm = setTimeout(() => this.error('timeout'), 16000)
      try {
        // grabFrame returns an in-memory ImageBitmap. No still photo, preview or file.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720 }, audio: false
        })
        if (stamp !== this.generation) return stop(stream)
        this.stream = stream
        const capture = new ImageCapture(stream.getVideoTracks()[0])
        this.progress('detect')
        const detector = new BarcodeDetector({ formats: ['qr_code'] })
        await this.readFrame(stamp, capture, detector, 10)
      } catch (error) {
        if (stamp === this.generation) {
          const denied = error?.name === 'NotAllowedError' || String(error?.message).includes('Permission denied')
          this.error(denied ? 'denied' : this.mode === 'detect' ? 'detect' : 'camera')
        }
      }
    },
    async readFrame(stamp, capture, detector, remaining) {
      if (stamp !== this.generation) return
      try {
        const bitmap = await capture.grabFrame()
        let matches
        try {
          if (stamp !== this.generation) return
          matches = await detector.detect(bitmap)
        } finally {
          bitmap.close()
        }
        if (stamp !== this.generation) return
        if (matches.length > 1) return this.error('multiple')
        if (matches.length === 1) return this.begin(matches[0].rawValue)
        if (remaining === 1) return this.error('empty')
        this.nextScan = setTimeout(() => this.readFrame(stamp, capture, detector, remaining - 1), 500)
      } catch {
        if (stamp === this.generation) this.error('detect')
      }
    },
    begin(value) {
      this.release()
      const stamp = this.generation
      const client = connect(value, update => {
        if (stamp !== this.generation) return
        if (update.state === 'error') return this.error(update.reason)
        if (this.reader) return this.reader.update(update)
        if (update.state !== 'online') return this.progress(update.state)
        this.snapshot = update
        this.mode = 'online'
        this.renderRows()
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
    onKeyUp(event) {
      if (!this.visible) return
      if (event.repeat) return
      if (this.reader && ['Backspace', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.code)) {
        event.preventDefault()
        return this.reader.key(event.code)
      }
      switch (event.code) {
        case 'Enter':
          event.preventDefault()
          if (this.mode === 'idle' || this.mode === 'error') this.scan()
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
