// Loaded by prepack only. Encode to a seekable file so the MP3 header records
// encoder padding and browsers can preserve short transients and loop lengths.
import { execFileSync } from 'node:child_process'
import { mkdtempDisposable, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

export async function compress(sources) {
  const tmp = await mkdtempDisposable(join(tmpdir(), 'hornet-audio-'))
  try {
    for (const [name, bytes] of Object.entries(sources)) {
      if (!name.endsWith('.wav')) continue
      const key = name.replace(/\.wav$/, '.mp3')
      const file = join(tmp.path, key)
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          'pipe:0',
          '-vn',
          '-map_metadata',
          '-1',
          '-id3v2_version',
          '0',
          '-write_id3v1',
          '0',
          '-codec:a',
          'libmp3lame',
          '-q:a',
          '3',
          file,
        ],
        { input: bytes },
      )
      const encoded = await readFile(file)
      if (encoded.length >= bytes.length) continue
      delete sources[name]
      sources[key] = encoded
    }
  } finally {
    await tmp.remove()
  }
}

export const webAssets = {
  name: 'npm-assets',
  setup(ctx) {
    ctx.onLoad({ filter: /hornet\.webp$/ }, async ({ path }) => {
      const image = await readFile(path)
      const result = await sharp(image)
        .webp({ quality: 94, alphaQuality: 100, smartSubsample: true, effort: 6 })
        .toBuffer()
      return { contents: result.length < image.length ? result : image, loader: 'binary' }
    })
  },
}
