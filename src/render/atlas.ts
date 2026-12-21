import texture from '../../assets/hornet.webp'
import frames from '../../assets/frames.json'
type Ctx = CanvasRenderingContext2D
// Decode the bundled bytes without a URL request or a page img-src exception.
export let sheet: ImageBitmap | undefined
void createImageBitmap(new Blob([texture], { type: 'image/webp' })).then((bitmap) => {
  sheet = bitmap
})
export const data: Record<number, number[]> = frames
// The exported cloak is a muted wine red (#79404b in idle0000). Give
// just the red pigment a brighter stage light. Keep neutrals and alpha intact.
// Cache by frame so an idle character does no repeated pixel readback.
const lit = new Map<number, HTMLCanvasElement | null>()
const plantedOffset = new Map<number, number>()
function litFrame(id: number, atlas: ImageBitmap) {
  if (lit.has(id)) return lit.get(id)
  const [x, y, w, h] = data[id]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(atlas, x, y, w, h, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const bytes = pixels.data
  // The feet pivot is 99 atlas pixels below the actor center. Measure once
  // from the opaque silhouette, ignoring antialiasing and transparent padding.
  for (let a = bytes.length - 1; a >= 3; a -= 4) {
    if (bytes[a] < 110) continue
    const sole = Math.floor(a / (4 * w)) + 1 - h / 2 - data[id][5]
    plantedOffset.set(id, 99 - sole)
    break
  }
  let changed = false
  for (let i = 0; i < bytes.length; i += 4) {
    const pigment = bytes[i] - Math.max(bytes[i + 1], bytes[i + 2]) - 6
    if (pigment <= 0 || !bytes[i + 3]) continue
    bytes[i] += 2.35 * pigment
    bytes[i + 1] -= 0.75 * pigment
    bytes[i + 2] -= 0.45 * pigment
    changed = true
  }
  if (changed) ctx.putImageData(pixels, 0, 0)
  const result = changed ? canvas : null
  lit.set(id, result)
  return result
}

export function sprite(c: Ctx, id: number, planted = false) {
  if (!id || !sheet) return
  const [x, y, w, h, ox, oy] = data[id]
  // Sprite pivots are relative to the actor center. Atlas Y offsets point up.
  const tinted = litFrame(id, sheet)
  const top = -oy - h / 2 + (planted ? (plantedOffset.get(id) ?? 0) : 0)
  if (tinted) c.drawImage(tinted, ox - w / 2, top)
  else c.drawImage(sheet, x, y, w, h, ox - w / 2, top, w, h)
}
