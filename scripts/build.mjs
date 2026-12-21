import { build } from 'esbuild'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'
import { localSoundName } from '../src/audio/sounds.ts'

const { version, description } = JSON.parse(await readFile('package.json', 'utf8'))
const forNpm = process.argv.includes('--npm')
const packer = forNpm ? await import('./package-assets.mjs') : null
const sources = Object.create(null)
const files = await readdir('assets/audio').catch((error) => {
  if (error.code === 'ENOENT') return []
  throw error
})
const included = new Set()
for (const name of files.sort()) {
  const key = localSoundName(name)
  if (!key) continue
  const stem = key.slice(0, key.lastIndexOf('.'))
  if (included.has(stem)) throw Error('Duplicate sound source for ' + stem)
  included.add(stem)
  sources[key] = await readFile('assets/audio/' + name)
}
const count = Object.keys(sources).length
if (count) console.log('Bundling', count, 'audio files')
else
  console.warn(
    'Building without audio. Run pnpm run audio "<path to Hornet folder or ZIP>" and rebuild.',
  )
if (packer) await packer.compress(sources)
const archive = count
  ? zipSync(sources, { level: forNpm ? 9 : 0, mtime: new Date(2000, 0, 1) })
  : null
const options = {
  bundle: true,
  minify: forNpm,
  format: 'iife',
  banner: {
    js:
      '/*! hornet.ts, keyline-ui, fflate, polygon-clipping and splaytree | Code only | ' +
      (await readFile('LICENSE', 'utf8')).trim() +
      ' */',
  },
  loader: { '.webp': 'binary', '.css': 'text' },
  plugins: [
    ...(packer ? [packer.webAssets] : []),
    {
      name: 'keyline-labels',
      setup(ctx) {
        // Match the separator in Hornet's UI for Keyline's generated screen reader text.
        ctx.onLoad(
          { filter: /[\\/]keyline-ui[\\/].*[\\/](accessibility|companion)\.js$/ },
          async ({ path }) => ({
            contents: (await readFile(path, 'utf8')).replaceAll(String.fromCharCode(8212), '·'),
          }),
        )
      },
    },
    {
      name: 'local-audio',
      setup(ctx) {
        ctx.onResolve({ filter: /^local-sounds$/ }, () => ({ path: 'sounds', namespace: 'audio' }))
        ctx.onLoad({ filter: /.*/, namespace: 'audio' }, () =>
          count
            ? {
                contents: archive,
                loader: 'binary',
              }
            : { contents: 'export default null', loader: 'js' },
        )
      },
    },
  ],
}
await build({
  ...options,
  entryPoints: ['src/hornet.ts'],
  outfile: forNpm ? 'dist/npm/hornet.js' : 'dist/hornet.js',
})
if (!forNpm) {
  await build({ entryPoints: ['demo/home.ts'], bundle: true, outfile: 'dist/home.js' })
  await build({ entryPoints: ['demo/article.ts'], bundle: true, outfile: 'dist/article.js' })
  const content = await build({ ...options, entryPoints: ['extension/content.ts'], write: false })
  const shared = {
    'hornet.js': content.outputFiles[0].contents,
    'background.js': await readFile('extension/background.js'),
    'icon.png': await readFile('extension/icon.png'),
  }
  for (const browser of ['chromium', 'firefox']) {
    const firefox = browser === 'firefox'
    const manifest = {
      manifest_version: 3,
      name: 'hornet.js',
      version,
      description,
      permissions: ['activeTab', 'scripting'],
      icons: { 128: 'icon.png' },
      action: { default_title: 'Toggle Hornet', default_icon: 'icon.png' },
      background: firefox ? { scripts: ['background.js'] } : { service_worker: 'background.js' },
      ...(firefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'hornet@web-toy.local',
                data_collection_permissions: { required: ['none'] },
              },
            },
          }
        : {}),
    }
    const dir = 'dist/extension/' + browser
    const files = { ...shared, 'manifest.json': strToU8(JSON.stringify(manifest, null, 2)) }
    await mkdir(dir, { recursive: true })
    for (const [name, data] of Object.entries(files)) await writeFile(dir + '/' + name, data)
    await writeFile(
      'dist/hornet-' + browser + '.zip',
      zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) }),
    )
  }
}
