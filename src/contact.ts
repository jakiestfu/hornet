import type { Point } from './controller'

export type Target = Pick<DOMRect, 'top' | 'left' | 'bottom' | 'right'>

// First intersection of the moving tip with a rectangle. Test the entire
// segment so a 1px border between two physics ticks still catches the tip.
export function tipContact(from: Point, to: Point, rect: Target): Point | null {
  let enter = 0,
    leave = 1
  for (const axis of ['x', 'y'] as const) {
    const min = axis === 'x' ? rect.left : rect.top
    const max = axis === 'x' ? rect.right : rect.bottom
    const delta = to[axis] - from[axis]
    if (!delta) {
      if (from[axis] < min || from[axis] > max) return null
      continue
    }
    const a = (min - from[axis]) / delta,
      b = (max - from[axis]) / delta
    enter = Math.max(enter, Math.min(a, b))
    leave = Math.min(leave, Math.max(a, b))
    if (enter > leave) return null
  }
  return { x: from.x + (to.x - from.x) * enter, y: from.y + (to.y - from.y) * enter }
}
