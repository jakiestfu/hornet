import { clamp, radius, step, unit } from './motion.ts'
import type { Point, World, Surface } from './types.ts'

// CheckClamberLedge uses two downward probes, in Unity units. Here y grows down.
export const clamber = {
  near: 0.37,
  far: 0.77,
  up: 0.67,
  down: 2.26,
  clearance: 2.16,
  tolerance: 0.1,
  step: 1.5,
  maxRise: 5,
}
export const mantleTime = 0.3
const covers = (r: Surface, x: number) => r.left <= x && x <= r.right

// Model the exposed ends of one-way page platforms as short wall contacts.
// Place the contact just outside the near ray so both probes can land on top.
export function ledge(w: World, feet: number, dir: number, corner: Point, unit: number) {
  const { x, y } = corner
  const outside = x - dir * (clamber.near * unit - 0.5)
  const high = feet - 49.5 - clamber.up * unit
  if (y >= feet || y <= high || y > high + clamber.down * unit || y < 49.5 || y >= w.height) return
  const tolerance = clamber.tolerance * unit
  const low = (top: number) => top >= feet - 0.2 * unit && top - y + tolerance < clamber.step * unit
  if (low(w.height)) return
  for (const s of w.platforms) {
    if (covers(s, x - dir * 0.5) && Math.abs(s.top - y) <= tolerance) return // interior tile seam
    if (covers(s, outside) && low(s.top)) return
  }
  const end = outside + dir * clamber.far * unit
  for (const px of [outside + dir * clamber.near * unit, end]) {
    let first = Infinity
    for (const s of w.platforms) {
      if (!covers(s, px)) continue
      if (s.top >= high) first = Math.min(first, s.top)
      if (s.top < y - tolerance && s.top >= y - tolerance - clamber.clearance * unit) return
    }
    if (Math.abs(first - y) > tolerance || first > high + clamber.down * unit) return
    if (
      w.ceilings?.some(
        (s) => covers(s, px) && s.top <= y && s.top >= y - tolerance - clamber.clearance * unit,
      )
    )
      return
  }
  return { outside, end }
}

export function findCorner(
  w: World,
  pos: Point,
  dir: number,
  reach: number,
  unit: number,
  needleY?: number,
) {
  let result: Point | undefined
  for (const s of w.platforms) {
    const x = dir > 0 ? s.left : s.right
    const gap = (x - pos.x) * dir
    if (
      gap <= 0 ||
      gap > reach ||
      (needleY !== undefined && Math.abs(needleY - s.top) > 0.5 * unit)
    )
      continue
    const candidate = { x, y: s.top }
    if (ledge(w, pos.y, dir, candidate, unit)) {
      result = candidate
      reach = gap
    }
  }
  return result
}

export type Mantle = { kind: 'mantle'; age: number; start: Point; corner: Point }
export function advanceMantle(w: World, actor: Point & { face: number }, m: Mantle) {
  const support = ledge(w, m.start.y, actor.face, m.corner, unit)
  if (!support) return 'lost'
  m.age += step
  const t = m.age / mantleTime
  // HeroMotion::advanceScript lifts first, then crosses the lip.
  actor.y = m.start.y + (m.corner.y - m.start.y) * Math.min(1, t / 0.55)
  actor.x = clamp(
    m.start.x + (support.end - m.start.x) * clamp((t - 0.55) / 0.45, 0, 1),
    radius,
    w.width - radius,
  )
  if (t < 1 - 1e-8) return 'active'
  actor.y = m.corner.y
  return 'landed'
}
