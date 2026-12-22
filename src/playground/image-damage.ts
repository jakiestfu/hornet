import { imageRect } from './terrain'
import type { World, Point } from '../physics/types'
import { overlaps, type Hit } from './hit'
import { detachBackground } from './background'
import {
  advance,
  debrisFloors,
  durability,
  imageContact,
  diveContact,
  intact,
  fracture,
  percent,
  pixel,
  remainder,
  splinters,
  type Outline,
  type Debris,
} from './fracture'

// Own the shape, temporary paint layer and in-flight pieces together. Terrain
// and the needle both query the same remaining shape after each strike.
export function imageDamage(game: {
  readonly scale: number
  readonly world: World
  readonly paused: boolean
  readonly performanceMode: boolean
}) {
  const imageState = new Map<
    HTMLElement,
    {
      visibility: string
      platform: string | null
      clip: string
      shape: Outline
      health: number
      damage: number
      background?: ReturnType<typeof detachBackground>
    }
  >()
  const struck = new Set<HTMLElement>()
  const debris = new Map<HTMLElement, Debris & { life: number }>()
  let frame = 0,
    last = 0
  function clearDebris() {
    cancelAnimationFrame(frame)
    frame = 0
    for (const piece of debris.keys()) piece.remove()
    debris.clear()
  }
  function tumble(now: number) {
    if (game.performanceMode) return clearDebris()
    const dt = game.paused ? 0 : Math.min(0.05, (now - last) / 1000)
    last = now
    const floors = debrisFloors(debris.values(), game.world, dt)
    // Reading scroll offsets after changing a piece's style can force layout.
    const left = scrollX,
      top = scrollY,
      size = game.scale
    for (const [piece, d] of debris) {
      advance(d, game.world, dt, floors)
      const progress = d.age / d.life
      if (progress >= 1) {
        piece.remove()
        debris.delete(piece)
        continue
      }
      const scale = 1 - 0.82 * progress ** 2
      piece.style.transform = `translate(${d.x * size - left}px,${d.y * size - top}px) rotate(${d.angle}deg) scale(${scale})`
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
    const scale = game.scale
    const angle = Math.atan2(hit.dy, hit.dx)
    const damage = Math.min(state.health, state.damage)
    state.health -= damage
    if (state.health > 64) state.damage = Math.min(16, state.damage + 1)
    const cut =
      state.health > 0
        ? fracture(state.shape, rect, contact, angle, scale)
        : { remaining: [], removed: state.shape }
    state.shape = cut.remaining
    if (!game.performanceMode) {
      scatter(img, rect, hit, contact, cut.removed, damage, !cut.remaining.length)
    }
    if (state.shape.length) layer.style.clipPath = remainder(state.shape)
    else {
      layer.style.visibility = 'hidden'
      if (!state.background) img.removeAttribute('data-silk-platform')
    }
    return cut.remaining
  }
  function scatter(
    img: HTMLElement,
    rect: DOMRect,
    hit: Hit,
    contact: Point,
    removed: Outline,
    damage: number,
    finishing: boolean,
  ) {
    const state = imageState.get(img)!
    const css = getComputedStyle(img)
    const scale = game.scale
    const fragments = splinters(removed, rect, damage * 3)
    const group = document.createDocumentFragment()
    const left = scrollX,
      top = scrollY
    const paint = {
      ...state.background?.paint,
      width: rect.width + 'px',
      height: rect.height + 'px',
      objectFit: css.objectFit,
      maskImage: css.maskImage,
      maskComposite: css.maskComposite,
      mixBlendMode: css.mixBlendMode,
      objectPosition: css.objectPosition,
    }
    for (const cell of fragments) {
      const piece = state.background ? document.createElement('span') : new Image()
      if (piece instanceof HTMLImageElement && img instanceof HTMLImageElement)
        piece.src = img.currentSrc || img.src
      piece.dataset.silkFragment = ''
      piece.setAttribute('aria-hidden', 'true')
      const p = pixel(cell.center, rect)
      const x = (p.x + left) / scale,
        y = (p.y + top) / scale
      piece.style.cssText =
        'position:fixed;pointer-events:none;z-index:2147483639;max-width:none;margin:0;'
      Object.assign(piece.style, paint, {
        left: rect.left - p.x + 'px',
        top: rect.top - p.y + 'px',
        clipPath: 'polygon(' + cell.vertices.map(percent).join(',') + ')',
        transformOrigin: percent(cell.center),
        transform: 'translate(' + p.x + 'px,' + p.y + 'px)',
      })
      group.append(piece)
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
    document.body.append(group)
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tumble)
    }
  }

  function contacts(images: Iterable<HTMLElement>, hit: Hit) {
    const targets = new Map<HTMLElement, { rect: DOMRect; point: Point; center: Point }>()
    for (const img of images) {
      if (struck.has(img) || imageState.get(img)?.shape.length === 0) continue
      if (img instanceof HTMLImageElement && !img.naturalWidth) continue
      const rect = img.getBoundingClientRect()
      if (!rect.height || !overlaps(rect, hit) || getComputedStyle(img).visibility !== 'visible')
        continue
      // A decorative fade may extend beyond an image's playable area.
      const hitbox = img.closest('[data-silk-hitbox]')
      if (hitbox && !overlaps(hitbox.getBoundingClientRect(), hit)) continue
      const visible = img instanceof HTMLImageElement ? imageRect(img, rect) : rect
      if (!visible.height || !overlaps(visible, hit)) continue
      if (!imageState.has(img)) {
        imageState.set(img, {
          visibility: img.style.visibility,
          platform: img.getAttribute('data-silk-platform'),
          clip: img.style.clipPath,
          shape: intact,
          ...durability(rect),
        })
      }
      const shape = imageState.get(img)!.shape
      if (hit.from) {
        const contact = diveContact(shape, rect, visible, hit.from, hit, hit.halfWidth)
        if (contact) targets.set(img, { rect, ...contact })
      } else {
        const point = imageContact(shape, rect, hit)
        if (point) targets.set(img, { rect, point, center: point })
      }
    }

    return targets
  }
  function restore() {
    clearDebris()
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
    struck.clear()
  }
  return {
    contacts,
    shatter,
    restore,
    shape: (img: HTMLElement) => imageState.get(img)?.shape,
    beginSwing: () => struck.clear(),
  }
}
