import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
const packed = process.argv.includes('--packed')
const name = packed ? 'packed' : 'offline'
await build({
  entryPoints: ['test/' + name + '.js'], outfile: '.local/' + name + '.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external'
})
const args = packed ? ['.local/packed.mjs'] : ['--test', '.local/offline.mjs']
process.exitCode = spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1
