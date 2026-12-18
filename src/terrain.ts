import type { Surface } from './controller'
import type { Cell } from './fracture'

type Box = Required<Pick<Surface, 'top' | 'bottom' | 'left' | 'right'>>
export type Measure = (
  bounds: (el: Element) => Box,
  add: (el: Element, surface: Surface) => void,
  observe: Set<Element>,
  scale: number,
) => void

// Keep holes open along a chipped image's top. Merge neighboring intact cells
// so there are no false corners for Clawline at the seams.
function imageTops(box: Box, cells: Cell[] | undefined) {
  if (!cells) return [box]
  const segments: Box[] = []
  const xs = cells
    .map((c) => c.vertices.filter((v) => v.y < 1e-6).map((v) => v.x))
    .filter((edge) => edge.length > 1)
    .sort((a, b) => Math.min(...a) - Math.min(...b))
  for (const edge of xs) {
    const project = (x: number) => box.left + x * (box.right - box.left)
    const left = project(Math.min(...edge)),
      right = project(Math.max(...edge))
    const last = segments.at(-1)
    if (last && left <= last.right + 0.01) last.right = right
    else segments.push({ ...box, left, right })
  }
  return segments
}

function solidColor(css: CSSStyleDeclaration) {
  // Ignore translucent overlays, gradients and photos.
  if (css.backgroundImage !== 'none' || !css.backgroundColor.startsWith('rgb(')) return
  return css.backgroundColor.match(/\d+/g)?.map(Number)
}

function fixedLayer(el: Element) {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const position = getComputedStyle(node).position
    if (position === 'fixed' || position === 'sticky') return true
  }
  return false
}

export function pageTerrain(
  images: HTMLImageElement[],
  sections: HTMLElement[],
  shards: (el: HTMLElement) => Cell[] | undefined,
): Measure {
  return (bounds, add, observe, scale) => {
    for (const image of images) {
      if (image.hasAttribute('data-silk-platform')) continue
      observe.add(image)
      const r = bounds(image)
      const css = getComputedStyle(image)
      if (
        !image.naturalWidth ||
        r.right <= r.left ||
        r.bottom <= r.top ||
        css.visibility !== 'visible' ||
        css.opacity === '0' ||
        fixedLayer(image)
      )
        continue
      for (const segment of imageTops(r, shards(image))) add(image, segment)
    }
    // Work in page coordinates, including sections outside the viewport. A
    // nested painted layer (e.g. a CMS footer background) covers its parent.
    const bands: { el: HTMLElement; box: Box; color: number[] }[] = []
    for (const el of sections) {
      const css = getComputedStyle(el)
      const color = solidColor(css)
      if (!color || css.visibility !== 'visible' || css.opacity === '0') continue
      observe.add(el)
      const box = bounds(el)
      if (
        (box.right - box.left) * scale < innerWidth * 0.5 ||
        (box.bottom - box.top) * scale < 48 ||
        fixedLayer(el)
      )
        continue
      bands.push({ el, box, color })
    }
    const base = solidColor(getComputedStyle(document.body)) ??
      solidColor(getComputedStyle(document.documentElement)) ?? [255, 255, 255]
    function sample(x: number, y: number) {
      for (let i = bands.length - 1; i >= 0; i--) {
        const { box, color } = bands[i]
        if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return color
      }
      return base
    }
    const seen = new Set<string>()
    for (const { el, box } of bands) {
      const { left, right } = box
      for (const section of ['top', 'bottom'] as const) {
        const top = box[section]
        if (top * scale < 1 || top * scale >= document.documentElement.scrollHeight - 1) continue
        const key = [left, top, right].map(Math.round).join('/')
        if (seen.has(key)) continue
        const x = (left + right) / 2
        const before = sample(x, top - 0.5),
          after = sample(x, top + 0.5)
        if (Math.hypot(...before.map((c, i) => c - after[i])) < 80) continue
        seen.add(key)
        add(el, { left, right, top, bottom: top, section })
      }
    }
  }
}
