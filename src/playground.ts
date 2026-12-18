import { imageRect, pageTerrain } from './terrain'
import { detachBackground } from './background'
import {
  advance,
  cellContact,
  fracture,
  percent,
  pixel,
  remainder,
  splinters,
  type Cell,
  type Debris,
} from './fracture'
import type { CharacterRuntime } from './runtime'
import type { Point, Impact } from './controller'
type Hit = {
  x: number
  y: number
  from?: Point
  radius: number
  dx: number
  dy: number
  impact: (kind: Impact, count?: number) => void
  contact: (rect: DOMRect) => Point | null
  bounce: (point: Point) => void
}

// Opt-in adapter for static article content. Keep navigation, editable regions and
// controls intact. No innerHTML replacement, so links and listeners survive repair.
export function playground(game: CharacterRuntime, root: HTMLElement) {
  const cleanups: (() => void)[] = []
  const broken = new Set<HTMLElement>()
  const inFlight = new Set<HTMLElement>()
  const lines: HTMLElement[] = []
  const words: HTMLElement[] = []
  const original = new Map<Text, Node[]>()
  const exclude =
    'script,style,noscript,template,iframe,form,input,textarea,button,select,svg,canvas,dialog,[role=textbox],[contenteditable],[data-silk-protect],hornet-character'
  const inline = [...root.querySelectorAll('img')].filter((img) => !img.closest(exclude))
  const images: HTMLElement[] = [...inline]
  const imageState = new Map<
    HTMLElement,
    {
      visibility: string
      platform: string | null
      clip: string
      cells: Cell[]
      batch: number
      background?: ReturnType<typeof detachBackground>
    }
  >()
  const blocks = 'h1,h2,h3,section,article,aside,figure,nav,div,p,header,footer,main'
  const sections: HTMLElement[] = []
  for (const el of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
    if (!(el instanceof HTMLElement) || el.closest(exclude) || el instanceof HTMLImageElement)
      continue
    const css = getComputedStyle(el)
    if (css.backgroundImage.includes('url(')) images.push(el)
    else if (el === root || el.matches(blocks)) sections.push(el)
    if (el !== root && !el.matches(blocks)) continue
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
  // In a document playground the footer is often a sibling of main. Only
  // measure it, leaving outside text and navigation untouched.
  if (root.matches('main,[role=main],article')) {
    for (const el of document.querySelectorAll<HTMLElement>(
      'footer,footer section,footer div,[role=contentinfo],[role=contentinfo] div',
    )) {
      if (!root.contains(el) && !el.closest(exclude)) sections.push(el)
    }
  }
  const layout = pageTerrain(inline, sections, (img) => imageState.get(img)?.cells)
  game.pageLayouts.add(layout)
  const loaded = () => game.refresh()
  root.addEventListener('load', loaded, true)
  // A CMS can animate an entire article into place without resizing its image.
  let pending = 0
  const settled = (e: Event) => {
    const node = e.target
    if (pending || !(node instanceof Element) || !inline.some((img) => node.contains(img))) return
    pending = requestAnimationFrame(() => {
      pending = 0
      game.refresh()
    })
  }
  root.addEventListener('transitionend', settled)
  root.addEventListener('animationend', settled)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.textContent?.trim() && !n.parentElement?.closest(exclude)) nodes.push(n as Text)
  }
  // Wrap words once. Measure individual glyphs only when the needle reaches a word.
  for (const node of nodes) {
    const children = node.data
      .split(/(\s+)/u)
      .filter(Boolean)
      .map((value) => {
        if (!value.trim()) return document.createTextNode(value)
        const word = document.createElement('span')
        word.textContent = value
        words.push(word)
        return word
      })
    original.set(node, children)
    node.replaceWith(...children)
  }
  function overlaps(r: DOMRect, hit: Hit) {
    if (hit.dy === 1) return !!r.width && !!hit.contact(r)
    const dx = Math.max(0, r.left - hit.x, hit.x - r.right)
    const dy = Math.max(0, r.top - hit.y, hit.y - r.bottom)
    return !!r.width && dx * dx + dy * dy <= hit.radius ** 2
  }
  function knock(el: HTMLElement, rect: DOMRect, hit: Hit) {
    const css = getComputedStyle(el)
    const fly = document.createElement('span')
    fly.textContent = el.textContent
    fly.setAttribute('aria-hidden', 'true')
    fly.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483639;white-space:pre;'
    Object.assign(fly.style, {
      left: rect.left + 'px',
      top: rect.top + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
      font: css.font,
      lineHeight: rect.height + 'px',
      color: css.color,
      background: css.backgroundColor,
    })
    launch(fly, rect.x, hit)
    el.style.visibility = 'hidden'
    broken.add(el)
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
  const struck = new Set<HTMLElement>()
  const debris = new Map<HTMLElement, Debris & { life: number }>()
  let frame = 0,
    last = 0
  function tumble(now: number) {
    const dt = game.paused ? 0 : Math.min(0.05, (now - last) / 1000)
    last = now
    for (const [piece, d] of debris) {
      advance(d, game.world, dt)
      const progress = d.age / d.life
      if (progress >= 1) {
        piece.remove()
        debris.delete(piece)
        continue
      }
      const scale = 1 - 0.82 * progress ** 2
      piece.style.transform = `translate(${d.x * game.scale - scrollX}px,${d.y * game.scale - scrollY}px) rotate(${d.angle}deg) scale(${scale})`
      piece.style.opacity = String(Math.min(1, (1 - progress) * 4))
      // A brief glint on the separating edges, with no flash on the intact image.
      if (d.age < 0.09) piece.style.filter = `brightness(${1 + 1.6 * (1 - d.age / 0.09) ** 2})`
      else if (piece.style.filter) piece.style.filter = ''
    }
    frame = debris.size ? requestAnimationFrame(tumble) : 0
  }
  function shatter(img: HTMLElement, rect: DOMRect, hit: Hit, contact: Point) {
    struck.add(img)
    const state = imageState.get(img)!
    if (!(img instanceof HTMLImageElement)) state.background ??= detachBackground(img)
    const layer = state.background?.layer ?? img
    const css = getComputedStyle(img)
    const distance = (cell: Cell) => {
      const p = pixel(cell.center, rect)
      // Cut slightly farther along the swing than across it.
      const dx = p.x - contact.x,
        dy = p.y - contact.y
      return Math.hypot(dx, dy, (dx * hit.dy - dy * hit.dx) * 1.25)
    }
    state.cells.sort((a, b) => distance(a) - distance(b))
    const scale = game.scale
    // The first cut is narrow. Later blows loosen more of a large image.
    const removed = state.cells.splice(0, state.batch)
    if (state.cells.length > 64) state.batch = Math.min(16, state.batch + 1)
    const fragments = removed.flatMap((cell) => splinters(cell, rect))
    const finishing = !state.cells.length
    for (const cell of fragments) {
      const piece = state.background ? document.createElement('span') : new Image()
      if (piece instanceof HTMLImageElement && img instanceof HTMLImageElement)
        piece.src = img.currentSrc || img.src
      piece.setAttribute('aria-hidden', 'true')
      const p = pixel(cell.center, rect)
      const x = (p.x + scrollX) / scale,
        y = (p.y + scrollY) / scale
      piece.style.cssText =
        'position:fixed;pointer-events:none;z-index:2147483639;max-width:none;margin:0;'
      Object.assign(piece.style, state.background?.paint, {
        left: rect.left - p.x + 'px',
        top: rect.top - p.y + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
        objectFit: css.objectFit,
        maskImage: css.maskImage,
        maskComposite: css.maskComposite,
        mixBlendMode: css.mixBlendMode,
        objectPosition: css.objectPosition,
        clipPath: 'polygon(' + cell.vertices.map(percent).join(',') + ')',
        transformOrigin: percent(cell.center),
        transform: 'translate(' + p.x + 'px,' + p.y + 'px)',
      })
      document.body.append(piece)
      // Fast slivers follow the slash. Heavier chips tumble out of the cut,
      // stay visible through the first bounce and settle at different times.
      const angle = Math.atan2(p.y - contact.y, p.x - contact.x) + (Math.random() - 0.5) * 0.6
      const bottom = Math.max(...cell.vertices.map((v) => v.y - cell.center.y)) * rect.height
      const weight = cell.radius / 14
      const impulse = (150 + Math.random() * 130) * (finishing ? 1.45 : 1)
      const thrust = 90 + 340 * (1 - weight) ** 2
      debris.set(piece, {
        x,
        y,
        vx: hit.dx * thrust + Math.cos(angle) * impulse,
        vy: hit.dy * thrust - 180 - Math.random() * 145 + Math.sin(angle) * impulse,
        bottom: bottom / scale,
        spin: (Math.random() - 0.5) * (2050 - weight * 1300),
        life: 0.33 + weight * 0.52 + Math.random() * 0.12,
        angle: 0,
        age: 0,
      })
    }
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tumble)
    }
    if (state.cells.length) layer.style.clipPath = remainder(state.cells)
    else {
      layer.style.visibility = 'hidden'
      if (!state.background) {
        img.removeAttribute('data-silk-platform')
        broken.add(img)
      }
    }
  }
  let candidates: HTMLElement[] | undefined
  const invalidate = (e?: Event) => {
    if (!e || (e as CustomEvent).detail.action === 'attack') struck.clear()
    candidates = undefined
  }
  const strike = (e: Event) => {
    const hit = (e as CustomEvent<Hit>).detail
    candidates ??= words.filter((word) => {
      const r = word.getBoundingClientRect()
      return r.bottom >= 0 && r.top <= innerHeight
    })
    const hits = new Map<HTMLElement, DOMRect>()
    const origin = hit.from ?? hit
    const distance = (p: Point) => Math.hypot(p.x - origin.x, p.y - origin.y)
    for (const tile of lines) {
      if (broken.has(tile)) continue
      const rect = tile.getBoundingClientRect()
      if (overlaps(rect, hit)) hits.set(tile, rect)
    }
    const targets = new Map<HTMLElement, { rect: DOMRect; point: Point }>()
    for (const img of images) {
      if (broken.has(img) || struck.has(img) || imageState.get(img)?.cells.length === 0) continue
      if (img instanceof HTMLImageElement && !img.naturalWidth) continue
      const rect = img.getBoundingClientRect()
      if (!rect.height || !overlaps(rect, hit) || getComputedStyle(img).visibility !== 'visible')
        continue
      // A decorative fade may extend beyond an image's playable area.
      const hitbox = img.closest('[data-silk-hitbox]')
      if (hitbox && !overlaps(hitbox.getBoundingClientRect(), hit)) continue
      const visible = img instanceof HTMLImageElement ? imageRect(img, rect) : rect
      if (!visible.height || !overlaps(visible, hit)) continue
      const entry = hit.from && hit.contact(visible)
      const sweep = entry ? { ...hit, from: entry } : hit
      if (!imageState.has(img)) {
        const cells = fracture(rect.width, rect.height)
        imageState.set(img, {
          visibility: img.style.visibility,
          platform: img.getAttribute('data-silk-platform'),
          clip: img.style.clipPath,
          cells,
          batch: Math.max(4, Math.min(10, Math.ceil(cells.length / 16))),
        })
      }
      let point: Point | null = null
      for (const cell of imageState.get(img)!.cells) {
        const p = cellContact(cell, rect, sweep)
        if (p && (!point || distance(p) < distance(point))) point = p
      }
      if (point) targets.set(img, { rect, point })
    }
    const tiles = new Set(hits.keys())
    const near = candidates.filter((word) => overlaps(word.getBoundingClientRect(), hit))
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
      let target: HTMLElement | undefined
      for (const [el, rect] of hits) {
        const point = hit.contact(rect)
        if (point && (!contact || distance(point) < distance(contact))) {
          target = el
          contact = point
        }
      }
      for (const [img, { point }] of targets) {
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
      el.removeAttribute('data-silk-platform')
      knock(el, rect, hit)
    }
    for (const [img, { rect, point }] of targets) shatter(img, rect, hit, point)
    if (letters) hit.impact('letter', letters)
    if (hits.size > letters || targets.size) {
      hit.impact('break')
      game.refresh()
    }
    if (contact) hit.bounce(contact)
  }
  function restore() {
    for (const el of inFlight) el.remove()
    inFlight.clear()
    cancelAnimationFrame(frame)
    frame = 0
    for (const piece of debris.keys()) piece.remove()
    debris.clear()
    for (const el of broken) el.style.visibility = ''
    for (const [img, state] of imageState) {
      if (state.background) {
        state.background.restore()
        continue
      }
      img.style.clipPath = state.clip
      img.style.visibility = state.visibility
      if (state.platform !== null) img.setAttribute('data-silk-platform', state.platform)
    }
    imageState.clear()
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
      game.pageLayouts.delete(layout)
      root.removeEventListener('load', loaded, true)
      root.removeEventListener('transitionend', settled)
      root.removeEventListener('animationend', settled)
      cancelAnimationFrame(pending)
      game.element.removeEventListener('silk-strike', strike)
      game.element.removeEventListener('silk-action', invalidate)
      restore()
      for (const [node, children] of original) {
        children[0].parentNode?.insertBefore(node, children[0])
        for (const child of children) child.parentNode?.removeChild(child)
      }
      for (const line of lines) line.remove()
      for (const cleanup of cleanups) cleanup()
      game.refresh()
    },
  }
}
