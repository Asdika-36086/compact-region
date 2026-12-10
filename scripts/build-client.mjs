import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)))
const client = new URL('../lib/client.js', import.meta.url)
const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ['src/client/entry.js'],
  outfile: 'lib/client.js',
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  charset: 'utf8',
  banner: { js: '/* Generated from src/client/entry.js by npm run build. Do not edit directly. */' },
})
const output = outputFiles[0].text.replace(/\r\n/g, '\n')
if (process.argv.includes('--check')) {
  const existing = await readFile(client, 'utf8')
  if (existing.replace(/\r\n/g, '\n') !== output) {
    console.error('Client bundle is out of date. Run npm run build before committing.')
    process.exitCode = 1
  }
} else {
  await writeFile(client, output)
}
