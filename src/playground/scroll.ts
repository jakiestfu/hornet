import type { ImageWall, Surface } from '../physics/types'

// Document content already uses page coordinates. Measure only sticky and
// fixed ancestors during camera travel, once per container, not once per link.
export function scrollTracking() {
  const ancestors = new Map<Element, Element | null>()
  type Layer = { x: number; y: number; objects: (ImageWall | Surface | DOMRect)[] }
  const layers = new Map<Element, Layer>()
  let left = 0,
    top = 0,
    scale = 1
  function reset(size: number) {
    ancestors.clear()
    layers.clear()
    scale = size
    left = scrollX
    top = scrollY
  }
  function layer(el: Element | null): Element | null {
    if (!el) return null
    if (ancestors.has(el)) return ancestors.get(el)!
    const position = getComputedStyle(el).position
    const root = el.getRootNode()
    const parent =
      el.assignedSlot ?? el.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
    const anchor = position === 'fixed' || position === 'sticky' ? el : layer(parent)
    ancestors.set(el, anchor)
    return anchor
  }
  function track(el: Element, object: Surface | ImageWall | DOMRect) {
    const anchor = layer(el)
    if (!anchor) return
    let entry = layers.get(anchor)
    if (!entry) {
      const r = anchor.getBoundingClientRect()
      entry = { x: r.x + scrollX, y: r.y + scrollY, objects: [] }
      layers.set(anchor, entry)
    }
    entry.objects.push(object)
  }
  function move(rects: Iterable<{ rect: DOMRect }>) {
    const x = scrollX,
      y = scrollY
    for (const { rect } of rects) {
      rect.x += left - x
      rect.y += top - y
    }
    left = x
    top = y
    for (const [el, entry] of layers) {
      const r = el.getBoundingClientRect()
      const dx = r.x + x - entry.x,
        dy = r.y + y - entry.y
      if (!dx && !dy) continue
      entry.x += dx
      entry.y += dy
      for (const obj of entry.objects) {
        if (obj instanceof DOMRect) {
          obj.x += dx
          obj.y += dy
          continue
        }
        if ('x' in obj) obj.x += dx / scale
        else {
          obj.left += dx / scale
          obj.right += dx / scale
        }
        obj.top += dy / scale
        if (obj.bottom !== undefined) obj.bottom += dy / scale
      }
    }
  }
  return { reset, track, move }
}
