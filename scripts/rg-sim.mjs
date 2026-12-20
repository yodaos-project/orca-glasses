// A one-client private fixture. The only transport endpoint is a temporary
// Unix socket. This script never invokes Orca, ADB, ASR or an agent.
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'
import { readFileSync, writeFileSync } from 'node:fs'
import { syntheticDesktop } from '../test/desktop.js'

const [run, sock, port, page] = process.argv.slice(2)
if (!run || !sock || !port || !page) throw Error('Use rg_sim.py')
const desktop = syntheticDesktop()
const source = readFileSync('dist/orca-glasses.ink', 'utf8')
const script = await build({
  entryPoints: ['test/rg-sim.js'], bundle: true, write: false, format: 'iife', globalName: 'Sim',
  target: 'es2020', charset: 'utf8', minify: true, define: {
    RUN: JSON.stringify(run), ENDPOINT: JSON.stringify('ws://127.0.0.1:' + port),
    PUBLIC: JSON.stringify(desktop.publicKeyB64)
  },
  plugins: [{ name: 'no-live-media', setup(api) {
    api.onLoad({ filter: /\/speech\.js$/ }, ({ path }) => ({
      contents: "import { SyntheticSpeech as SpeechRecognition } from '../test/synthetic.js'\n" + readFileSync(path, 'utf8')
    }))
  } }]
})
const js = script.outputFiles[0].text
if (js.includes('new SpeechRecognition(') || !js.includes('展台设备')) throw Error('Missing synthetic recognition')
const notices = source.slice(source.indexOf('/*!'), source.indexOf('*/') + 2)
// Preserve the capture guard's SIM glyphs even when a screen has no brand.
const head = '<view class="line head">'
const mark = '<text style="margin-left:24px;margin-right:20px;font-size:21px;line-height:28px;font-weight:500;color:#00ff00;">SIM</text>'
const layout = source.slice(source.lastIndexOf('</script>')).replace(head, head + mark)
if (!layout.includes(mark)) throw Error('Cannot mark the isolated view')
writeFileSync(page, '<script setup>\n' + notices + '\n' + js + '\nexport default Sim.default\n' + layout)
const server = createServer()
const wss = new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 16384 })
let connected = false
const expected = ['runtime.clientCapabilities.update', 'status.get', 'bots.list', 'bots.chatTree',
  'agentSession.history', 'agentSession.send', 'agentSession.history', 'bots.list']
wss.on('connection', socket => {
  if (connected) return socket.terminate()
  connected = true
  socket.on('error', () => socket.terminate())
  socket.on('message', data => {
    try {
      const reply = desktop.receive(data.toString())
      socket.send(reply)
      console.log('reply-' + desktop.calls.length)
    } catch {
      console.log('rejected')
      socket.terminate()
    }
  })
})
function finish() {
  clearTimeout(timer)
  for (const s of wss.clients) s.terminate()
  server.close()
  if (desktop.writes !== 1 || JSON.stringify(expected) !== JSON.stringify(desktop.calls)) {
    process.exitCode = 2
  } else console.log('Exactly one isolated write and expected reads')
}
const timer = setTimeout(finish, 65000)
process.stdin.on('end', finish).resume()
server.listen(sock, () => console.log('ready'))
