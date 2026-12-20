import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = file => readFileSync(file, 'utf8')
const licences = ['LICENSE', 'vendor/orca/LICENSE', 'node_modules/@noble/hashes/LICENSE', 'node_modules/tweetnacl/LICENSE']
const notices = licences.map(read).join('\n')
const output = await build({
  entryPoints: ['src/page.js'], write: false, bundle: true, platform: 'browser',
  target: 'es2020', format: 'iife', globalName: 'OrcaHUD', minifyIdentifiers: true, minifyWhitespace: true,
  charset: 'utf8', legalComments: 'inline'
})
const source = read('app/pages/home.ink')
  .replace("import { createPage } from '../../src/page.js'", () => '/*!\n' + notices + '\n*/\n' + output.outputFiles[0].text)
  .replace('export default createPage(', 'export default OrcaHUD.createPage(')
if (Buffer.byteLength(source) > 128 * 1024) throw Error('Single-page debug limit')
if (/OGHUD-|console\.|Math\.random|localStorage|127\.0\.0\.1|orca:\/\/pair\?code=[A-Za-z0-9_-]+/.test(source)) {
  throw Error('Release source contains debug code, unsafe APIs or a literal invitation')
}
mkdirSync('dist', { recursive: true })
const dir = mkdtempSync('dist/.stage-')
try {
  mkdirSync(dir + '/pages')
  mkdirSync(dir + '/.aix')
  for (const name of ['app.json', 'AGENTS.md', 'app.js', '.aix/agent-id']) {
    copyFileSync('app/' + name, dir + '/' + name)
  }
  writeFileSync(dir + '/pages/home.ink', source)
  execFileSync('aix', ['check', dir], { stdio: 'inherit' })
  execFileSync('aix', ['pack', dir, '--engine', '>=0.22.0-rc.20261215205547',
    '-o', 'dist/orca-glasses.aix'], { stdio: 'inherit' })
  writeFileSync('dist/orca-glasses.ink', source)
} finally {
  rmSync(dir, { recursive: true })
}
