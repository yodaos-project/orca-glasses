import { icons, bars } from './icons.js'
import { createReader, listRows, listView } from './reader.js'
import { connect } from './client.js'

const messages = {
  uncertain: ['发送结果未知', '请先核对桌面记录，勿重复发送'],
  offer: ['二维码不适用', '请选择 Mobile 本地直连配对码'],
  camera: ['无法拍摄', '检查相机授权或稍后再试'],
  denied: ['相机未授权', '请使用已获相机权限的应用包'],
  detect: ['无法识别图像', '请确认眼镜支持二维码检测'],
  empty: ['未找到二维码', '放大配对码，避开反光再试'],
  multiple: ['发现多个二维码', '仅保留一张 Mobile 配对码'],
  rng: ['安全随机源不可用', '已停止连接，请检查 Ink 版本'],
  pin: ['主机验证失败', '确认配对码来自你的 Orca'],
  auth: ['认证失败', '检查配对码是否已过期或撤销'],
  frame: ['响应校验失败', '已断开，请核对主机版本'],
  size: ['响应过大', '已断开，眼镜无法显示此列表'],
  network: ['连接中断', '确认眼镜和主机网络互通'],
  timeout: ['等待超时', '请检查主机或相机，重新扫码'],
  negotiate: ['能力协商失败', '请检查 Orca 版本'],
  status: ['无法读取主机状态', '请检查 Orca 版本'],
  unsupported: ['主机不支持 Bot 列表', '请在桌面端检查 Orca 版本'],
  list: ['读取 Bot 列表失败', '请重新扫码连接']
}

const steps = {
  capture: '正在打开相机', detect: '对准配对码', dial: '连接主机',
  hello: '核验主机公钥', auth: '加密认证', negotiate: '协商客户端能力',
  status: '读取主机状态', list: '读取 Bot 列表'
}

const guide = {
  label: '', title: 'Orca', header: 'fin', badge: '', notice: 'Mobile 配对', glyph: 'code', effect: 'ready',
  subtitle: '设置 › Mobile › 本地直连', tip: '仅扫描可信主机',
  action: 'scan', caption: '扫码', back: 'power', shortcut: '', rows: [], lines: [],
  showingList: false, showingText: false
}

function stop(stream) {
  for (const track of stream.getTracks()) {
    try { track.stop() } catch {}
  }
}

export function createPage() {
  return {
    data: { ...guide, icons, bars },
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
      this.setData({ ...guide, label: '已断开', badge: 'power' })
    },
    error(reason) {
      this.release()
      this.mode = 'error'
      const [title, subtitle] = messages[reason] || messages.network
      this.setData({ ...guide, glyph: 'alert', effect: 'still', notice: title, subtitle, tip: '', action: 'refresh', caption: '重试' })
    },
    progress(state) {
      this.mode = state
      this.setData({
        ...guide, glyph: state === 'detect' ? '' : state === 'capture' ? 'scan' : 'shield',
        effect: state === 'detect' ? 'sweep' : 'busy',
        notice: steps[state], subtitle: '', tip: '', action: '', caption: '', back: 'close'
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
        row.tag = item.count ? '+' + item.count : ''
      }
      const refresh = this.index === -1
      if (refresh) {
        rows.splice(3)
        rows.unshift({ number: 0, name: '刷新列表', icon: 'refresh', tag: '', focus: 'selected' })
      }
      const needs = listing.enabled && listing.total ? String(listing.total) : ''
      const unsupported = status.structured === false && count > 0
      this.setData({
        ...guide, ...listView(rows), header: 'bot', effect: 'still', glyph: 'bot',
        label: unsupported ? '会话不可用' : needs, badge: unsupported ? 'lock' : needs ? 'attention' : '',
        title: 'Bots', subtitle: count && !refresh ? (this.index + 1) + '/' + count : '',
        notice: count ? '' : listing.enabled ? '暂无 Bot' : 'Bots 已关闭',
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
