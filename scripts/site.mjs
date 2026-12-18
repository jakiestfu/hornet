// Only publish the static demo, its fonts and the same standalone build as npm.
import { build } from 'esbuild'
import { mkdir, copyFile, cp } from 'node:fs/promises'
const site = 'dist/site'
await mkdir(site + '/demo', { recursive: true })
await mkdir(site + '/src', { recursive: true })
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
  'src/frost.css',
  'demo/home.css',
  'demo/article.css',
  'demo/mask.svg',
  'demo/silksong.png',
  'demo/luna.svg',
])
  await copyFile(file, site + '/' + file)
await cp('demo/fonts', site + '/demo/fonts', { recursive: true })
