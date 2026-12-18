import type { Surface, ImageWall } from './controller'
import type { Cell } from './fracture'

type Box = Required<Pick<Surface, 'top' | 'bottom' | 'left' | 'right'>>
export type Measure = (
  bounds: (el: Element) => Box,
  add: (el: Element, surface: Surface) => void,
  observe: Set<Element>,
  scale: number,
  walls: ImageWall[],
) => void

// The image may extend beyond a cropped link or sit inside a letterboxed box.
// Use the same painted rectangle for physics and for damage tests.
export function imageRect(image: HTMLImageElement, rect = image.getBoundingClientRect()) {
  const css = getComputedStyle(image)
  const sx = rect.width / (image.offsetWidth || rect.width || 1)
  const sy = rect.height / (image.offsetHeight || rect.height || 1)
  let left = rect.left + (image.clientLeft + parseFloat(css.paddingLeft)) * sx
  let top = rect.top + (image.clientTop + parseFloat(css.paddingTop)) * sy
  let right = rect.left + (image.clientLeft + image.clientWidth - parseFloat(css.paddingRight)) * sx
  let bottom =
    rect.top + (image.clientTop + image.clientHeight - parseFloat(css.paddingBottom)) * sy
  if (css.objectFit === 'contain' || css.objectFit === 'scale-down' || css.objectFit === 'none') {
    const fit = Math.min((right - left) / image.naturalWidth, (bottom - top) / image.naturalHeight)
    const factor =
      css.objectFit === 'none' ? 1 : css.objectFit === 'scale-down' ? Math.min(1, fit) : fit
    const [x, y] = css.objectPosition.split(' ')
    const offset = (value: string, space: number) =>
      value.endsWith('%') ? (space * parseFloat(value)) / 100 : parseFloat(value) || 0
    const w = image.naturalWidth * factor,
      h = image.naturalHeight * factor
    const x0 = left + offset(x, right - left - w),
      y0 = top + offset(y, bottom - top - h)
    left = Math.max(left, x0)
    top = Math.max(top, y0)
    right = Math.min(right, x0 + w)
    bottom = Math.min(bottom, y0 + h)
  }
  for (let el = image.parentElement; el && el !== document.body; el = el.parentElement) {
    const parent = getComputedStyle(el)
    if (parent.overflowX === 'visible' && parent.overflowY === 'visible') continue
    const r = el.getBoundingClientRect()
    if (parent.overflowX !== 'visible') {
      left = Math.max(left, r.left + el.clientLeft)
      right = Math.min(right, r.right - parseFloat(parent.borderRightWidth))
    }
    if (parent.overflowY !== 'visible') {
      top = Math.max(top, r.top + el.clientTop)
      bottom = Math.min(bottom, r.bottom - parseFloat(parent.borderBottomWidth))
    }
  }
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top))
}

// Cut each exposed edge against the surviving convex pieces. Internal seams
// are merged, so they can't accidentally catch Clawline or a wall jump.
export function imageEdges(box: Box, visible: Box, cells?: Cell[]) {
  const platforms: Surface[] = [],
    walls: ImageWall[] = []
  for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
    const horizontal = edge === 'top' || edge === 'bottom'
    const start = horizontal ? visible.left : visible.top
    const end = horizontal ? visible.right : visible.bottom
    const axis = horizontal ? 'y' : 'x',
      along = horizontal ? 'x' : 'y'
    const origin = horizontal ? box.left : box.top
    const size = horizontal ? box.right - box.left : box.bottom - box.top
    const level = horizontal
      ? (visible[edge] - box.top) / (box.bottom - box.top)
      : (visible[edge] - box.left) / (box.right - box.left)
    const spans: number[][] = []
    if (!cells) spans.push([start, end])
    else
      for (const cell of cells) {
        let lo = Infinity,
          hi = -Infinity
        let a = cell.vertices.at(-1)!
        for (const b of cell.vertices) {
          const da = a[axis] - level,
            db = b[axis] - level
          if (Math.abs(da) < 1e-7 || da * db < 0) {
            const t = Math.abs(da) < 1e-7 ? 0 : da / (da - db)
            const x = origin + size * (a[along] + t * (b[along] - a[along]))
            lo = Math.min(lo, x)
            hi = Math.max(hi, x)
          }
          a = b
        }
        if (hi > start && lo < end && hi > lo) spans.push([Math.max(start, lo), Math.min(end, hi)])
      }
    spans.sort((a, b) => a[0] - b[0])
    for (let i = 0; i < spans.length; i++) {
      const left = spans[i][0]
      let right = spans[i][1]
      while (i + 1 < spans.length && spans[i + 1][0] <= right + 0.01)
        right = Math.max(right, spans[++i][1])
      if (horizontal) platforms.push({ left, right, top: visible[edge], imageEdge: edge })
      else
        walls.push({ x: visible[edge], top: left, bottom: right, side: edge === 'left' ? 1 : -1 })
    }
  }
  return { platforms, walls }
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
  return (bounds, add, observe, scale, walls) => {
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
      const raw = image.getBoundingClientRect()
      const crop = imageRect(image, raw)
      if (!crop.width || !crop.height) continue
      const visible = {
        left: r.left + (crop.left - raw.left) / scale,
        right: r.right + (crop.right - raw.right) / scale,
        top: r.top + (crop.top - raw.top) / scale,
        bottom: r.bottom + (crop.bottom - raw.bottom) / scale,
      }
      const edges = imageEdges(r, visible, shards(image))
      for (const platform of edges.platforms) add(image, platform)
      walls.push(...edges.walls)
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
