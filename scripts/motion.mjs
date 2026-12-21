// A native Ink screencast of synthetic view states. The replay contains only
// display data and timed setData calls. It cannot reach a bot or open media.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

// Give slower software renderers more frames, then restore native timing.
const scale = 4
const sequence = [
  ['pair', 1300], ['scan', 1800], ['connect', 850], ['authenticate', 850],
  ['status', 750], ['loading', 750], ['bots', 950],
  ['focus', 520], ['bots', 480], ['chats', 850], ['history', 1500],
  ['options', 450], ['actions', 650], ['voice', 2400], ['review', 1700],
  ['review-end', 1500], ['safe', 600], ['confirm', 900], ['sending', 1050],
  ['receipt', 950], ['reply', 1600]
]

export function renderMotion(dir, file, setup, screens) {
  const states = sequence.map(([name, delay]) => {
    const { icons, dots, ...display } = JSON.parse(screens.get(name))
    return { display, delay: delay * scale }
  })
  const replay = `
    const states = ${JSON.stringify(states)}
    export default {
      data: ${screens.get('pair')},
      onLoad() {
        let i = 0
        const next = () => {
          this.setData(states[++i].display)
          if (i + 1 < states.length) setTimeout(next, states[i].delay)
        }
        setTimeout(next, states[0].delay)
      }
    }
  `
  const duration = states.reduce((sum, state) => sum + state.delay, 800)
  const template = file.replace(setup, () => replay)
    .replace(/(\d+)ms\b/g, (_, ms) => (Number(ms) * scale) + 'ms')
  writeFileSync(dir + '/demo.ink', template)
  execFileSync(process.env.INK_OPEN || 'ink-open', ['--headless', '--theme', 'yodaos-sprite-greenonly',
    '--window-size', '480,352', '--timeout', String(duration), '--screencast-frame-interval-ms', '16',
    '--screencast=' + dir + '/movie', dir + '/demo.ink'], { stdio: 'pipe', timeout: duration + 15000, maxBuffer: 5000000 })

  // Keep the recorder's timestamps across quiet periods and discard startup.
  const { frames } = JSON.parse(readFileSync(dir + '/movie/screencast.json'))
  const ready = frames.filter(f => f.timestamp_ms >= 1050)
  const sizes = ready.map(f => readFileSync(dir + '/movie/' + f.file).length)
  if (ready.length < 100 || new Set(sizes).size < 40) throw Error('Incomplete Ink replay')
  const playlist = ready.map((frame, i) => {
    const next = ready[i + 1]
    const seconds = next ? (next.timestamp_ms - frame.timestamp_ms) / (1000 * scale) : 0.1
    return 'file movie/' + frame.file + '\nduration ' + seconds
  })
  writeFileSync(dir + '/frames.txt', playlist.join('\n') + '\n')
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-i', dir + '/frames.txt',
    '-filter_complex', '[0:v]fps=20,split=3[video][a][b];[a]palettegen[p];[b][p]paletteuse=dither=none[gif]',
    '-map', '[video]', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    'dist/orca-glasses.mp4', '-map', '[gif]', '-loop', '0', 'docs/screens/walkthrough.gif'])
  console.log('Captured ' + ready.length + ' Ink frames for the walkthrough.')
}
