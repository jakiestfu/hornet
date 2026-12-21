import type { Impact, Point } from '../physics/types'
export type Hit = {
  x: number
  y: number
  from?: Point
  radius: number
  halfWidth: number
  dx: number
  dy: number
  impact: (kind: Impact, count?: number) => void
  contact: (rect: DOMRect) => Point | null
  bounce: (point: Point) => void
}

export function overlaps(r: DOMRect, hit: Hit) {
  if (hit.dy === 1) return !!r.width && !!hit.contact(r)
  const dx = Math.max(0, r.left - hit.x, hit.x - r.right)
  const dy = Math.max(0, r.top - hit.y, hit.y - r.bottom)
  return !!r.width && dx * dx + dy * dy <= hit.radius ** 2
}
