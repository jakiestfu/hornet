import type { Point } from './types.ts'

export type Target = Pick<DOMRect, 'top' | 'left' | 'bottom' | 'right'>

// Sweep a horizontal strip by expanding the target sideways only. Return the
// center at first contact so catching an edge never snaps Hornet sideways.
export function tipContact(from: Point, to: Point, rect: Target, halfWidth = 0): Point | null {
  let enter = 0,
    leave = 1
  for (const axis of ['x', 'y'] as const) {
    const min = axis === 'x' ? rect.left - halfWidth : rect.top
    const max = axis === 'x' ? rect.right + halfWidth : rect.bottom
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
