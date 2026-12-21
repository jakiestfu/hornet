import { build } from 'astro'
import { build as bundle } from 'esbuild'
import { copyFile, cp, mkdir, readFile } from 'node:fs/promises'

const production = process.argv.includes('--production')
const homepage = new URL(JSON.parse(await readFile('package.json', 'utf8')).homepage)
await build({ site: homepage.origin, base: production ? homepage.pathname : '/' })

// The standalone embed keeps its stable bookmarklet URL. The article is a
// plain HTML host so it exercises the same embed as a third-party page.
const site = 'dist/site'
await mkdir(site + '/dist', { recursive: true })
await copyFile(production ? 'dist/npm/hornet.js' : 'dist/hornet.js', site + '/dist/hornet.js')
await copyFile('LICENSE', site + '/LICENSE')
await bundle({
  entryPoints: ['site/scripts/article.ts'],
  outfile: site + '/dist/article.js',
  bundle: true,
  minify: production,
})
if (!production)
  await cp('tests/browser/fixtures', site + '/tests/browser/fixtures', { recursive: true })
