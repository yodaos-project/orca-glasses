import { draftText } from './sessions.js'

// Ink 0.22 owns the microphone stream for SpeechRecognition. Call start()
// synchronously from the wearer's key event. Only a completed run yields text.
export function dictate(onState, onFinish) {
  let recognition, timer, final = '', active = true, finishing = false
  function cleanup() {
    active = false
    if (timer != null) clearTimeout(timer)
    final = ''
    if (recognition) {
      for (const handler of ['onstart', 'onresult', 'onerror', 'onnomatch', 'onend']) {
        try { recognition[handler] = null } catch {}
      }
      try { recognition.abort() } catch {}
      recognition = null
    }
  }
  function finish(error, text = '') {
    if (!active) return
    cleanup()
    onFinish(error, text)
  }
  function failed(event) {
    const code = event?.error || event?.name
    finish(['NotAllowedError', 'not-allowed', 'service-not-allowed'].includes(code)
      ? '未获麦克风授权' : code === 'no-speech' ? '未识别到语音' : '语音识别不可用')
  }
  function deadline(ms) {
    if (timer != null) clearTimeout(timer)
    timer = setTimeout(() => finish('语音识别超时'), ms)
  }
  const controls = {
    cancel: cleanup,
    stop() {
      if (!active || finishing) return
      finishing = true
      onState('正在识别', 'ending')
      deadline(8000)
      try { recognition.stop() } catch (e) { failed(e) }
    }
  }
  try {
    recognition = new SpeechRecognition()
    recognition.lang = 'zh-CN'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.maxAlternatives = 1
    recognition.onstart = () => { if (active && !finishing) onState('请说中文', 'listening') }
    recognition.onresult = event => {
      if (!active) return
      // Ink exposes cumulative results. Never append the same hypothesis twice.
      const results = event.results
      final = ''
      if (!Number.isSafeInteger(results?.length) || results.length > 64) return finish('识别结果无效')
      for (let i = 0; i < results.length; i++) {
        const row = results[i]
        const part = row?.[0]?.transcript
        if (row?.isFinal !== true || typeof part !== 'string') {
          final = ''
          return
        }
        final += part
        if (final.length > 2048) return finish('内容过长，请分段重录')
      }
    }
    recognition.onend = () => {
      if (!active) return
      const text = draftText(final)
      if (text) finish(null, text)
      else finish('没有可用的识别结果')
    }
    recognition.onerror = failed
    recognition.onnomatch = () => finish('未识别到语音')
    deadline(30000)
    recognition.start()
  } catch (e) { failed(e) }
  return controls
}
