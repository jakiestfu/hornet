import type { Controller, Point, Surface, World, ImageWall } from '../controller'
import { body, clamp, radius } from '../physics/motion'
import { imageEdges, type ImageGeometry, type Measure } from './terrain'
import type { Outline } from './fracture'

// Keep the DOM anchors and observer lifetime with the world they describe.
export class PageLayout {
  world: World = { width: 0, height: 0, platforms: [], ceilings: [] }
  scale = 1
  dirty = true
  live = false
  private observed = new Set<Element>()
  readonly adapters = new Set<Measure>()
  private platformNodes: Element[] = []
  private images = new Map<HTMLImageElement, ImageGeometry>()
  private resizeObserver = new ResizeObserver(() => {
    this.dirty = true
  })
  listen(signal: AbortSignal) {
    window.addEventListener(
      'scroll',
      (event) => {
        // Document scrolling only changes the camera. Nested scroll regions
        // actually move their children relative to the document.
        if (event.target !== document && event.target !== window) this.dirty = true
      },
      { capture: true, passive: true, signal },
    )
    window.addEventListener(
      'resize',
      () => {
        this.dirty = true
      },
      { signal },
    )
  }
  disconnect() {
    this.resizeObserver.disconnect()
    this.observed.clear()
    this.platformNodes = []
    this.images.clear()
  }
  // A clip-path cut changes the image perimeter but leaves page layout intact.
  // Keep the platform-to-DOM correspondence for the next resize or reflow.
  updateImage(el: HTMLImageElement, shape: Outline) {
    const source = this.images.get(el)
    const { platforms, walls } = this.world
    if (this.dirty || !source || !walls) return false
    const wallStart = source.walls.length ? walls.indexOf(source.walls[0]) : -1
    if (source.walls.length && wallStart < 0) return false
    const next = imageEdges(source.box, source.visible, shape)
    const start = this.platformNodes.indexOf(el)
    if (start >= 0) {
      let end = start + 1
      while (this.platformNodes[end] === el) end++
      const spans = next.platforms.filter((r) => r.top > 0 && (!this.live || r.top >= body))
      platforms.splice(start, end - start, ...spans)
      this.platformNodes.splice(start, end - start, ...spans.map(() => el))
    }
    if (wallStart >= 0) {
      walls.splice(wallStart, source.walls.length, ...next.walls)
      source.walls = next.walls
    }
    return true
  }
  measure(element: HTMLElement, m: Controller, size: number, shake?: Point) {
    const onFloor = m.grounded && Math.abs(m.y - this.world.height) < 0.01
    // Preserve contact across page reflow, even with offscreen elements.
    const support = m.grounded
      ? this.world.platforms.findIndex(
          (r) => Math.abs(m.y - r.top) < 0.01 && m.x >= r.left && m.x <= r.right,
        )
      : -1
    const anchor = this.platformNodes[support]
    const edge = this.world.platforms[support]?.section
    const imageEdge = this.world.platforms[support]?.imageEdge
    const border = this.world.platforms[support]?.border
    const pageWall =
      m.wall && Math.abs(m.x - (m.wall < 0 ? radius : this.world.width - radius)) < 0.01
    const surfaces = [...document.querySelectorAll('[data-silk-platform]')]
    const ceilings = [...document.querySelectorAll('[data-silk-ceiling]')]
    const floor = document.querySelector('[data-silk-floor]')
    const observed = new Set<Element>([
      element,
      document.documentElement,
      document.body,
      ...surfaces,
      ...ceilings,
    ])
    if (floor) observed.add(floor)
    const w = element.clientWidth,
      h = element.clientHeight
    const oldScale = this.scale
    this.scale = clamp(Math.min(w / 800, h / 700), 0.68, 1.2) * size
    m.x *= oldScale / this.scale
    m.y *= oldScale / this.scale
    const s = this.scale
    const page = document.scrollingElement ?? document.documentElement
    const pageWidth = Math.max(w, page.scrollWidth)
    const pageHeight = Math.max(h, page.scrollHeight)
    const left = window.scrollX,
      top = window.scrollY
    const bounds = (el: Element, underside = false) => {
      const r = el.getBoundingClientRect()
      const moved = shake && el.closest('[data-silk-camera]')
      const dx = moved ? shake.x : 0,
        dy = moved ? shake.y : 0
      return {
        left: (r.left + left - dx) / s,
        right: (r.right + left - dx) / s,
        top: ((underside ? r.bottom : r.top) + top - dy) / s,
        bottom: (r.bottom + top - dy) / s,
      }
    }
    const limit = floor && bounds(floor)
    const bottom = limit && limit.right > limit.left && limit.top > 0 ? limit.top : pageHeight / s
    this.platformNodes = []
    const platforms: Surface[] = []
    const add = (el: Element, r: Surface) => {
      if (r.right <= r.left || r.top <= 0 || el === floor || (this.live && r.top < body)) return
      this.platformNodes.push(el)
      platforms.push(r)
      if (
        el === anchor &&
        r.section === edge &&
        r.imageEdge === imageEdge &&
        r.border === border &&
        r.top > body &&
        m.x >= r.left &&
        m.x <= r.right
      )
        m.y = r.top
    }
    for (const el of surfaces) add(el, bounds(el))
    const walls: ImageWall[] = []
    this.images.clear()
    for (const layout of this.adapters) layout(bounds, add, observed, s, walls, this.images)
    for (const el of this.observed) if (!observed.has(el)) this.resizeObserver.unobserve(el)
    for (const el of observed) if (!this.observed.has(el)) this.resizeObserver.observe(el)
    this.observed = observed
    this.world = {
      width: pageWidth / s,
      height: bottom,
      viewHeight: h / s,
      entryToFloor: !this.live && !limit && pageHeight > h,
      platforms,
      walls,
      ceilings: ceilings
        .map((el) => bounds(el, true))
        .filter((r) => r.right > r.left && r.top >= 0),
    }
    if (pageWall) m.x = m.wall < 0 ? radius : this.world.width - radius
    m.x = clamp(m.x, radius, this.world.width - radius)
    m.y = onFloor ? bottom : Math.min(m.y, bottom)
    m.rescaleCast(oldScale / s)
    this.dirty = false
  }
}
