import { draftText } from './sessions.js'

// Ink 0.22 owns the microphone stream for SpeechRecognition. Call start()
// synchronously from a key or wake event. Only a completed run yields text.
export function dictate(onState, onFinish) {
  let recognition, timer, expires, final = '', active = true, finishing = false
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
      ? 'Microphone access denied' : code === 'no-speech' ? 'No speech detected' : 'Dictation unavailable')
  }
  function deadline(ms) {
    if (timer != null) clearTimeout(timer)
    expires = performance.now() + ms
    timer = setTimeout(() => finish('Dictation timed out'), ms)
  }
  const controls = {
    cancel: cleanup,
    stop() {
      if (!active || finishing) return
      if (performance.now() >= expires) return finish('Dictation timed out')
      finishing = true
      onState('Finishing dictation', 'ending')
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
    recognition.onstart = () => { if (active && !finishing) onState('Listening', 'listening') }
    recognition.onresult = event => {
      if (!active) return
      // Ink exposes cumulative results. Never append the same hypothesis twice.
      const results = event.results
      final = ''
      if (!Number.isSafeInteger(results?.length) || results.length > 64) return finish('Invalid transcript')
      for (let i = 0; i < results.length; i++) {
        const row = results[i]
        const part = row?.[0]?.transcript
        if (row?.isFinal !== true || typeof part !== 'string') {
          final = ''
          return
        }
        final += part
        if (final.length > 2048) return finish('Try a shorter message')
      }
    }
    recognition.onend = () => {
      if (!active) return
      // A delayed timer may still be queued behind the host's final event.
      if (performance.now() >= expires) return finish('Dictation timed out')
      const text = draftText(final)
      if (text) finish(null, text)
      else finish('No transcript available')
    }
    recognition.onerror = failed
    recognition.onnomatch = () => finish('No speech detected')
    deadline(30000)
    recognition.start()
  } catch (e) { failed(e) }
  return controls
}
