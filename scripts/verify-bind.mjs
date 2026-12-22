// Compare the packed user atlas with local copies of the two combat exports.
// Reference images are read only here. They never enter the player bundle.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import sharp from 'sharp'
import { clips } from '../src/animation/clips.ts'
import { fastBind, fixed } from '../src/controller.ts'
import frames from '../assets/frames.json' with { type: 'json' }

const dir = process.argv[2]
if (!dir)
  throw Error(
    'Pass the directory containing crest_hunter_bind_ground.webp and crest_hunter_bind_air.webp',
  )
const sheet = await sharp('assets/hornet.webp')
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })
const rate = 1 / fixed
const count = Math.round(fastBind.charge * rate)
const cache = new Map()

function pixels(id) {
  if (cache.has(id)) return cache.get(id)
  const [x, y, w, h, ox, oy] = frames[id]
  const result = []
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = 4 * ((y + j) * sheet.info.width + x + i)
      const alpha = sheet.data[k + 3] / 255
      if (alpha) result.push([ox + i - w / 2, j - oy - h / 2, alpha, sheet.data[k + 1] * alpha])
    }
  cache.set(id, result)
  return result
}
// Compare premultiplied green and alpha for body and foreground silk together.
// The export rounds half-pixel pivots. Try both integer neighbours.
function error(ref, w, h, ids) {
  const layers = ids.map(pixels)
  let min = Infinity
  const a = new Float32Array(w * h),
    g = new Float32Array(w * h)
  for (let choice = 0; choice < 1 << (ids.length * 2); choice++) {
    a.fill(0)
    g.fill(0)
    for (let n = 0; n < ids.length; n++) {
      const rx = choice & (1 << (2 * n)) ? Math.floor : Math.ceil
      const ry = choice & (2 << (2 * n)) ? Math.floor : Math.ceil
      for (const [x, y, alpha, color] of layers[n]) {
        const pos = ry(h / 2 + y) * w + rx(w / 2 + x)
        a[pos] = alpha + (1 - alpha) * a[pos]
        g[pos] = color + (1 - alpha) * g[pos]
      }
    }
    let loss = 0,
      total = 0
    for (let p = 0; p < a.length; p++) {
      const alpha = ref[p * 4 + 3]
      loss += Math.abs(alpha - a[p] * 255) + Math.abs((ref[p * 4 + 1] * alpha) / 255 - g[p])
      total += alpha
    }
    min = Math.min(min, loss / total)
  }
  return min
}
for (const pose of ['Ground', 'Air']) {
  const {
    data,
    info: { width: w, pageHeight: h },
  } = await sharp(join(dir, 'crest_hunter_bind_' + pose.toLowerCase() + '.webp'), {
    animated: true,
  })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const body = clips['bind' + pose],
    burst = clips['bindBurst' + pose]
  assert.equal(body.length, count)
  assert.equal(clips.bindSilk.length, count)
  const errors = []
  for (let i = 0; i < count + Math.ceil(fastBind.burst * rate); i++) {
    const j = i < count ? i : Math.round(1.2 * rate) + i - count
    const ids =
      i < count ? [body[i], clips.bindSilk[i]] : [burst[Math.floor((i - count) * fixed * 12)]]
    const loss = error(data.subarray(j * w * h * 4, (j + 1) * w * h * 4), w, h, ids)
    errors.push(loss)
    if (loss > 0.001) console.log(pose, j, ids, loss.toFixed(4))
  }
  console.log(
    pose,
    errors.length,
    'samples, largest relative error',
    Math.max(...errors).toFixed(4),
  )
  assert.ok(errors.every((v) => v <= 0.001))
}
