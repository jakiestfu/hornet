import { scrollTracking } from './scroll'
import { pageContent } from './content'
import { pageEdges, type Tile } from './edges'
import { imageRect, type Measure, pageTerrain } from './terrain'
import { imageDamage } from './image-damage'
import { overlaps, type Hit } from './hit'
import type { CharacterRuntime } from '../runtime'
import type { Point } from '../physics/types'

// Embedded demos opt into a region. Bookmarklets and extensions also follow
// live updates and sidebars. Never replace a link or its event listeners.
export function playground(game: CharacterRuntime, root: HTMLElement, live = false) {
  const cleanups: (() => void)[] = []
  const broken = new Set<HTMLElement>()
  const inFlight = new Set<HTMLElement>()
  const lines: HTMLElement[] = []
  const damage = imageDamage(game)
  let pending = 0
  function schedule() {
    if (pending) return
    pending = requestAnimationFrame(() => {
      pending = 0
      candidates = undefined
      game.refresh()
    })
  }
  const content = pageContent(root, live, schedule)
  const { inline, sections } = content
  const scroll = scrollTracking()
  const edges = pageEdges(content.edges, live, scroll)
  if (!live)
    for (const el of sections) {
      if (!root.contains(el)) continue
      const css = getComputedStyle(el)
      const borders = (['top', 'bottom'] as const)
        .map((side) => ({
          side,
          color: css.getPropertyValue('border-' + side + '-color'),
          width: parseFloat(css.getPropertyValue('border-' + side + '-width')),
        }))
        .filter((b) => b.width > 0 && b.color !== 'transparent' && b.color !== 'rgba(0, 0, 0, 0)')
      if (!borders.length) continue
      const saved = el.getAttribute('style')
      cleanups.push(() =>
        saved === null ? el.removeAttribute('style') : el.setAttribute('style', saved),
      )
      if (css.position === 'static') el.style.position = 'relative'
      for (const { side, color, width } of borders) {
        el.style.setProperty('border-' + side + '-color', 'transparent')
        const count = Math.max(1, Math.ceil(el.clientWidth / 33))
        for (let i = 0; i < count; i++) {
          const tile = document.createElement('span')
          tile.setAttribute('aria-hidden', 'true')
          tile.setAttribute('data-silk-platform', '')
          tile.style.cssText =
            'position:absolute;pointer-events:none;' +
            side +
            ':-' +
            width +
            'px;left:' +
            (i * 100) / count +
            '%;width:calc(' +
            100 / count +
            '% + 0.4px);height:' +
            width +
            'px;background:' +
            color
          el.append(tile)
          lines.push(tile)
        }
      }
    }
  const terrain = pageTerrain(inline, sections, damage.shape)
  const layout: Measure = (bounds, add, observe, scale, walls, geometry) => {
    terrain(bounds, add, observe, scale, walls, geometry)
    scroll.reset(scale)
    const platform: typeof add = (el, r) => {
      scroll.track(el, r)
      add(el, r)
    }
    edges.measure(bounds, platform, observe, scale, walls, geometry)
    content.ledges(platform, scale)
  }
  game.pageLayouts.add(layout)
  const loaded = (e: Event) => {
    if (e.target instanceof Element && e.target.hasAttribute('data-silk-fragment')) return
    schedule()
  }
  root.addEventListener('load', loaded, true)
  function settled(e: Event) {
    const node = e.target
    if (node instanceof Element && inline.some((img) => node.contains(img))) schedule()
  }
  root.addEventListener('transitionend', settled)
  root.addEventListener('animationend', settled)
  const scrolled = () => {
    candidates = undefined
    scroll.move(edges.tiles)
  }
  if (live || content.edges.length) window.addEventListener('scroll', scrolled, { passive: true })
  function knock(el: HTMLElement | Tile, rect: DOMRect, hit: Hit) {
    const fly = document.createElement('span')
    fly.setAttribute('aria-hidden', 'true')
    fly.dataset.silkFragment = ''
    fly.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483639;white-space:pre;'
    Object.assign(fly.style, {
      left: rect.left + 'px',
      top: rect.top + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
    })
    if (el instanceof HTMLElement) {
      const css = getComputedStyle(el)
      fly.textContent = el.textContent
      Object.assign(fly.style, {
        font: css.font,
        lineHeight: rect.height + 'px',
        color: css.color,
        background: css.backgroundColor,
      })
      el.removeAttribute('data-silk-platform')
      el.style.visibility = 'hidden'
      broken.add(el)
    } else {
      edges.breakTile(el)
      fly.style.background = el.color
    }
    launch(fly, rect.x, hit)
  }
  function launch(fly: HTMLElement, x: number, hit: Hit) {
    document.body.append(fly)
    inFlight.add(fly)
    const vx = hit.dx * 210 + (x - hit.x) * 3,
      vy = hit.dy * 150 - 155 - Math.random() * 100
    const spin = (Math.random() - 0.5) * 840
    const frames = Array.from({ length: 19 }, (_, i) => {
      const t = i / 18
      return {
        transform:
          'translate(' +
          vx * t +
          'px,' +
          (vy * t + 840 * t * t) +
          'px) rotate(' +
          spin * t +
          'deg)',
        opacity: Math.min(1, (1 - t) * 4),
      }
    })
    const anim = fly.animate(frames, { duration: 820 })
    anim.onfinish = () => {
      fly.remove()
      inFlight.delete(fly)
    }
  }
  let candidates: (Text | HTMLElement)[] | undefined
  const invalidate = (e?: Event) => {
    if (!e || (e as CustomEvent).detail.action === 'attack') damage.beginSwing()
    candidates = undefined
  }
  const strike = (e: Event) => {
    const hit = (e as CustomEvent<Hit>).detail
    candidates ??= [...content.visible()]
    const hits = new Map<HTMLElement | Tile, DOMRect>()
    // Side strips stop a run and take slash damage. A downward attack
    // rebounds on the cap, not on an artificial seam between wall tiles.
    for (const tile of edges.nearby(hit)) {
      if (tile.vertical && hit.dy === 1) continue
      if (overlaps(tile.rect, hit)) hits.set(tile, tile.rect)
    }
    const origin = hit.from ?? hit
    const distance = (p: Point) => Math.hypot(p.x - origin.x, p.y - origin.y)
    for (const tile of lines) {
      if (broken.has(tile)) continue
      const rect = tile.getBoundingClientRect()
      if (overlaps(rect, hit)) hits.set(tile, rect)
    }
    const targets = damage.contacts(content.nearbyImages(), hit)
    const tiles = new Set(hits.keys())
    const near: HTMLElement[] = []
    for (const item of candidates) {
      if (!item.isConnected || !Array.from(content.rects(item)).some((r) => overlaps(r, hit)))
        continue
      if (item instanceof Text) {
        const wrapped = content.wrap(item)
        candidates.push(...wrapped)
      } else near.push(item)
    }
    for (const word of near) {
      if (!word.children.length) {
        word.replaceChildren(
          ...Array.from(word.textContent ?? '', (ch) => {
            const span = document.createElement('span')
            span.textContent = ch
            return span
          }),
        )
      }
    }
    for (const word of near)
      for (const el of word.children) {
        const glyph = el as HTMLElement
        if (broken.has(glyph)) continue
        const rect = glyph.getBoundingClientRect()
        if (overlaps(rect, hit)) hits.set(glyph, rect)
      }
    // A dive has one contact. Consider letters as well as solid scenery,
    // and order intersections along the actual tip path, including sideways motion.
    let contact: Point | null = null
    if (hit.dy === 1) {
      let target: HTMLElement | Tile | undefined
      let offset = Infinity
      for (const [el, rect] of hits) {
        const point = hit.contact(rect)
        if (!point) continue
        // Several glyphs can share the first row. Prefer the one under the needle.
        const gap = Math.max(0, rect.left - point.x, point.x - rect.right)
        if (
          !contact ||
          distance(point) < distance(contact) ||
          (distance(point) === distance(contact) && gap < offset)
        ) {
          offset = gap
          target = el
          contact = point
        }
      }
      for (const [img, { center: point }] of targets) {
        if (!(img instanceof HTMLImageElement)) continue
        if (!contact || distance(point) < distance(contact)) {
          target = img
          contact = point
        }
      }
      for (const el of hits.keys()) if (el !== target) hits.delete(el)
      for (const img of targets.keys())
        if (img !== target && img instanceof HTMLImageElement) targets.delete(img)
    }
    let letters = 0
    for (const [el, rect] of hits) {
      if (!tiles.has(el)) letters++
      knock(el, rect, hit)
    }
    let remeasure = hits.size > letters
    for (const [img, { rect, point }] of targets) {
      const shape = damage.shatter(img, rect, hit, point)
      if (img instanceof HTMLImageElement && !remeasure) remeasure = !game.updateImage(img, shape)
      else game.debug.invalidate()
    }
    if (letters) {
      game.debug.invalidate()
      hit.impact('letter', letters)
    }
    if (hits.size > letters || targets.size) hit.impact('break')
    if (remeasure) game.refresh()
    else if (live && letters) schedule()
    if (contact) hit.bounce(contact)
  }
  function outline(path: Path2D) {
    function box(r: DOMRect) {
      if (r.width && r.height && r.bottom >= 0 && r.top <= innerHeight)
        path.rect(r.left, r.top, r.width, r.height)
    }
    for (const word of content.visible()) {
      if (word instanceof HTMLElement && word.children.length) {
        for (const glyph of word.children)
          if (!broken.has(glyph as HTMLElement)) box(glyph.getBoundingClientRect())
      } else for (const r of content.rects(word)) box(r)
    }
    for (const el of lines) if (!broken.has(el)) box(el.getBoundingClientRect())
    for (const tile of edges.tiles) box(tile.rect)
    for (const image of content.nearbyImages()) {
      if (!image.isConnected || getComputedStyle(image).visibility !== 'visible') continue
      const r = image.getBoundingClientRect()
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue
      const shape = damage.shape(image)
      if (!shape) box(image instanceof HTMLImageElement ? imageRect(image, r) : r)
      else
        for (const poly of shape)
          for (const ring of poly) {
            for (const [i, [x, y]] of ring.entries()) {
              const px = r.left + x * r.width,
                py = r.top + y * r.height
              if (i === 0) path.moveTo(px, py)
              else path.lineTo(px, py)
            }
            path.closePath()
          }
    }
  }
  game.debug.outlines.add(outline)
  function restore() {
    for (const el of inFlight) el.remove()
    inFlight.clear()
    for (const el of broken) el.style.visibility = ''
    edges.restore()
    damage.restore()
    broken.clear()
    for (const tile of lines) tile.setAttribute('data-silk-platform', '')
    invalidate()
    game.refresh()
  }
  game.element.addEventListener('silk-strike', strike)
  game.element.addEventListener('silk-action', invalidate)
  game.refresh()
  return {
    restore,
    dispose() {
      game.debug.outlines.delete(outline)
      content.dispose()
      window.removeEventListener('scroll', scrolled)
      game.pageLayouts.delete(layout)
      root.removeEventListener('load', loaded, true)
      root.removeEventListener('transitionend', settled)
      root.removeEventListener('animationend', settled)
      cancelAnimationFrame(pending)
      game.element.removeEventListener('silk-strike', strike)
      game.element.removeEventListener('silk-action', invalidate)
      restore()
      for (const line of lines) line.remove()
      for (const cleanup of cleanups) cleanup()
      game.refresh()
    },
  }
}
