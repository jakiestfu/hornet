import { sidebars } from './content'
import type { scrollTracking } from './scroll'
import type { Measure } from './terrain'
import type { Hit } from './hit'

type Side = 'left' | 'right' | 'top' | 'bottom'
export type Tile = {
  element: HTMLElement
  vertical: boolean
  rect: DOMRect
  color: string
  key: string
  hole: string
}

// Keep rules in their original layout (including void <hr> and scroll panels).
// Cut only the struck stretches of paint, without inserting children into a nav.
export function pageEdges(
  elements: HTMLElement[],
  live: boolean,
  scroll: ReturnType<typeof scrollTracking>,
) {
  const cuts = new Map<
    HTMLElement,
    { old: string; priority: string; empty: boolean; holes: Map<string, string> }
  >()
  const tiles: Tile[] = []
  // One broad check per border, using the same rects that scroll tracking moves.
  const strips: { first: number; end: number }[] = []
  function* nearby(hit: Hit) {
    const from = hit.from?.y ?? hit.y
    const top = Math.min(from, hit.y) - hit.radius
    const bottom = Math.max(from, hit.y) + hit.radius
    for (const { first, end } of strips) {
      if (tiles[first].rect.top > bottom || tiles[end - 1].rect.bottom < top) continue
      for (let i = first; i < end; i++) yield tiles[i]
    }
  }
  function breakTile(tile: Tile) {
    const { element: el } = tile
    let state = cuts.get(el)
    if (!state) {
      state = {
        old: el.style.getPropertyValue('mask'),
        priority: el.style.getPropertyPriority('mask'),
        empty: !el.hasAttribute('style'),
        holes: new Map(),
      }
      cuts.set(el, state)
    }
    state.holes.set(tile.key, tile.hole)
    el.style.setProperty(
      'mask',
      [...state.holes.values(), 'linear-gradient(black 0 0)'].join(','),
      'important',
    )
  }
  function restore() {
    for (const [el, state] of cuts) {
      el.style.setProperty('mask', state.old, state.priority)
      if (state.empty && !el.style.length) el.removeAttribute('style')
    }
    cuts.clear()
  }
  const measure: Measure = (bounds, add, observe, scale, walls) => {
    tiles.length = 0
    strips.length = 0
    for (const el of elements) {
      if (!el.isConnected) continue
      observe.add(el)
      const firstWall = walls.length
      const firstTile = tiles.length
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const css = getComputedStyle(el)
      if (
        css.visibility !== 'visible' ||
        css.opacity === '0' ||
        (el.checkVisibility && !el.checkVisibility({ opacityProperty: true }))
      )
        continue
      const box = bounds(el)
      const rail =
        el.matches(sidebars) &&
        r.width >= 84 &&
        r.width < innerWidth * 0.45 &&
        r.height >= Math.min(250, innerHeight * 0.4)
      const inner =
        rail && (r.right <= innerWidth * 0.5 ? 'right' : r.left >= innerWidth * 0.5 ? 'left' : null)
      const rule = el.tagName === 'HR' || (r.height <= 4 && r.width >= 60)
      const sides: Side[] = ['left', 'right']
      if (live || rule) sides.push('top', 'bottom')
      for (const side of sides) {
        const vertical = side === 'left' || side === 'right'
        const length = vertical ? r.height : r.width
        if (length < (vertical ? 75 : 24)) continue
        let width = parseFloat(css.getPropertyValue('border-' + side + '-width'))
        let color = css.getPropertyValue('border-' + side + '-color')
        if (rule && side === 'top' && !width && css.borderBottomWidth === '0px' && r.height <= 4) {
          width = r.height
          color = css.backgroundColor
        }
        if (!width || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') {
          // Some sidebars have a shaded surface without a CSS border.
          if (
            side === inner &&
            (css.backgroundColor !== 'rgba(0, 0, 0, 0)' || el.id.includes('sidebar-container'))
          )
            walls.push({
              x: box[side],
              side: side === 'left' ? 1 : -1,
              top: box.top,
              bottom: box.bottom,
              rail: true,
            })
          continue
        }
        const count = Math.ceil(length / 33)
        const size = length / count
        const sign = side === 'left' || side === 'top' ? 1 : -1
        const coord = box[side] - (sign < 0 ? width / scale : 0)
        const anchor = vertical ? box.top : box.left
        const first = tiles.length
        let start = 0
        for (let i = 0; i <= count; i++) {
          const key = side + i
          if (i === count || cuts.get(el)?.holes.has(key)) {
            if (i > start) {
              const a = anchor + (start * size) / scale,
                b = anchor + (i * size) / scale
              if (vertical) walls.push({ x: box[side], top: a, bottom: b, side: sign })
              else
                add(el, {
                  left: a,
                  right: b,
                  top: coord,
                  bottom: coord + width / scale,
                  border: side as 'top' | 'bottom',
                })
            }
            start = i + 1
            continue
          }
          const offset = i * size
          const end = sign === 1 ? '0px' : '100%'
          const position = vertical ? end + ' ' + offset + 'px' : offset + 'px ' + end
          const dimensions = vertical ? width + 'px ' + size + 'px' : size + 'px ' + width + 'px'
          tiles.push({
            element: el,
            vertical,
            color,
            key,
            hole:
              'linear-gradient(black 0 0) ' + position + ' / ' + dimensions + ' no-repeat exclude',
            rect: vertical
              ? new DOMRect(sign > 0 ? r.left : r.right - width, r.top + offset, width, size)
              : new DOMRect(r.left + offset, sign > 0 ? r.top : r.bottom - width, size, width),
          })
        }
        if (tiles.length > first) strips.push({ first, end: tiles.length })
      }
      for (let i = firstWall; i < walls.length; i++) scroll.track(el, walls[i])
      for (let i = firstTile; i < tiles.length; i++) scroll.track(el, tiles[i].rect)
    }
  }
  return { measure, tiles, nearby, breakTile, restore }
}
