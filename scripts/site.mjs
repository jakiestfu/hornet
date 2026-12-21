// Only publish the static demo, its fonts and the same standalone build as npm.
import { build } from 'esbuild'
import { mkdir, copyFile, cp, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const site = fileURLToPath(new URL('../dist/site', import.meta.url))
// Discard retired page assets from previous local builds before publishing.
await rm(site, { recursive: true, force: true })
await mkdir(site + '/demo', { recursive: true })
await mkdir(site + '/src/ui', { recursive: true })
await build({
  entryPoints: ['demo/home.ts', 'demo/article.ts'],
  outdir: site + '/dist',
  bundle: true,
  minify: true,
})
await copyFile('dist/npm/hornet.js', site + '/dist/hornet.js')
for (const file of [
  'index.html',
  'article.html',
  'LICENSE',
  'src/ui/frost.css',
  'demo/home.css',
  'demo/article.css',
  'demo/mask.svg',
  'demo/silksong.png',
  'demo/luna.svg',
])
  await copyFile(file, site + '/' + file)
await cp('demo/fonts', site + '/demo/fonts', { recursive: true })
