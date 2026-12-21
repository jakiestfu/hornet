// Repack just the selected sprites. Input images stay untouched.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { clips } from '../src/animation/clips.ts'
const dir = process.argv[2]
if (!dir) throw new Error('Pass the path to DefaultHornetAtlases as an argument')
const root = fileURLToPath(new URL('..', import.meta.url))
const ids = new Set(Object.values(clips).flat().filter(Boolean))
const frames = {},
  images = []
let x = 2,
  y = 2,
  row = 0
const sheets = []
for (let n = 0; n < 4; n++) {
  const input = join(dir, 'Knight', 'atlas' + n + '.png')
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.width !== 4096 || info.height !== 4096)
    throw new Error('Unexpected atlas dimensions for ' + input)
  const tsv = await readFile(join(root, 'scripts/atlas' + n + '.tsv'), 'utf8')
  for (const l of tsv.trim().split('\n')) {
    const [id, name, u, v, w, h, rot, ox, oy] = l
      .split('\t')
      .map((v, i) => (i === 1 ? v : Number(v)))
    if (!ids.has(id)) continue
    const width = rot ? h : w,
      height = rot ? w : h
    const buffer = Buffer.alloc(w * h * 4)
    let visible = 0
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const a = 4 * ((v + (rot ? h - 1 - i : j)) * 4096 + u + (rot ? w - 1 - j : i))
        const b = 4 * (j * width + i)
        if (data[a + 3]) {
          visible++
          buffer.writeUInt32LE(data.readUInt32LE(a), b)
        }
      }
    if (!visible) throw new Error('Empty sprite ' + name)
    sheets.push({ id, name, buffer, width, height, ox, oy })
  }
}
for (const { id, name, buffer, width, height, ox, oy } of sheets.sort(
  (a, b) => b.height - a.height,
)) {
  if (x + width + 2 > 3072) {
    y += row + 4
    x = 2
    row = 0
  }
  images.push({ input: buffer, raw: { width, height, channels: 4 }, left: x, top: y })
  frames[id] = [x, y, width, height, ox, oy]
  x += width + 4
  row = Math.max(row, height)
  ids.delete(id)
}
if (ids.size) throw new Error('Missing sprite IDs ' + [...ids])
const height = y + row + 2
await sharp({ create: { width: 3072, height, channels: 4, background: '#00000000' } })
  .composite(images)
  .webp({ lossless: true, effort: 4 })
  .toFile(join(root, 'assets/hornet.webp'))
await writeFile(join(root, 'assets/frames.json'), JSON.stringify(frames))
console.log('Packed', images.length, 'sprites into', 3072, 'x', height)
