// Ink reports Android gyroscope rates in radians per second. Keep only the
// stability window in memory. A missing or silent sensor must not block QR.
export function motionGate(now = () => performance.now()) {
  let sensor, last = now(), quiet = null, samples = 0, closed = false
  const stale = 650
  function reading() {
    if (!sensor || !sensor.hasReading) return
    const { x, y, z } = sensor
    if (![x, y, z].every(Number.isFinite)) return
    const at = now()
    if (at - last >= stale || x * x + y * y + z * z > 0.12 ** 2) {
      quiet = null
      samples = 0
    } else {
      if (quiet == null) quiet = at
      samples++
    }
    last = at
  }
  function detach() {
    const old = sensor
    sensor = null
    if (!old) return
    try { old.removeEventListener('reading', reading) } catch {}
    try { old.removeEventListener('error', detach) } catch {}
    try { old.stop() } catch {}
  }
  try {
    sensor = new Gyroscope({ frequency: 20 })
    sensor.addEventListener('reading', reading)
    sensor.addEventListener('error', detach)
    sensor.start()
  } catch { detach() }
  return {
    stable() {
      if (closed) return false
      if (!sensor || now() - last >= stale) return true
      return samples >= 3 && last - quiet >= 200
    },
    close() { closed = true; detach() }
  }
}

// Only a tap requests the separate one-shot camera. The Android track
// implementation of ImageCapture.takePhoto forwards quality but not mode.
// The caller stops the preview track before opening this camera.
export async function wideCode(detector, current) {
  const camera = globalThis.wx?.media?.createCameraContext?.()
  if (!camera) throw Error('wide')
  const image = await camera.takePhoto({ mode: 'wide', quality: 'high', enableSystemPreview: false })
  const bytes = new Uint8Array(image.data)
  try {
    if (!current()) return []
    if (!bytes.length || !image.mimeType?.startsWith('image/')) throw Error('wide')
    return await detector.detect(new Blob([bytes], { type: image.mimeType }))
  } finally { bytes.fill(0) }
}
