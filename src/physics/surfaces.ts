import type { Point, World, ImageWall } from './types.ts'
import { clamp, radius, motion, unit } from './motion.ts'

type Body = Point & { vy: number; wall: number; entering: boolean }
export function floorAt(w: World, actor: Body, oldY: number, dropTime: number) {
  let floor = w.height
  if (actor.vy >= 0 && !actor.wall) {
    for (const s of w.platforms) {
      if (actor.entering && w.entryToFloor && !s.section) continue
      // A short image can end before the usual drop window expires.
      // Only catch a lower edge ahead of us, never the one just left.
      if (dropTime > 0 && (s.imageEdge !== 'bottom' || s.top <= oldY)) continue
      const margin = s.imageEdge ? 0 : 7
      if (
        actor.x >= s.left - margin &&
        actor.x <= s.right + margin &&
        oldY <= s.top + 0.5 &&
        actor.y >= s.top
      )
        floor = Math.min(floor, s.top)
    }
  }
  return floor
}

export function approachingFloor(w: World, actor: Body, dropTime: number) {
  const approaching = (top: number) =>
    actor.vy >= 0 && actor.y <= top && top - actor.y <= (motion.groundRay + 0.1) * unit
  return (
    approaching(w.height) ||
    (dropTime <= 0 &&
      [-radius, radius].every((dx) =>
        w.platforms.some(
          (r) => actor.x + dx >= r.left && actor.x + dx <= r.right && approaching(r.top),
        ),
      ))
  )
}

// Image sides catch an approach from outside. Dropping through the top
// leaves the interior open so the player can walk off the lower platform.
export function imageSide(
  w: World,
  actor: Point & { held?: ReadonlySet<string>; wall?: number },
  side: number,
  reach = 0,
  from = actor.x,
) {
  let closest: ImageWall | undefined
  for (const wall of w.walls ?? []) {
    // A shaded sidebar has no physical border to break. Hold Up to catch
    // that edge, otherwise the player can run through to reach its contents.
    if (wall.rail && !actor.held?.has('up') && actor.wall !== wall.side) continue
    if ((side && side !== wall.side) || actor.y <= wall.top || actor.y > wall.bottom) continue
    // A narrow gutter can fit Hornet's center without fitting her full width.
    if ((wall.side === 1 ? wall.x : w.width - wall.x) < radius) continue
    const gap = (clamp(wall.x - wall.side * radius, radius, w.width - radius) - from) * wall.side
    if (gap >= -0.01 && gap <= reach + 0.01) {
      closest = wall
      reach = gap
    }
  }
  return closest
}
export function wallSide(w: World, actor: Point & { wall: number; face: number }) {
  const image = imageSide(w, actor, actor.wall || actor.face)
  if (image) return image.side
  return actor.x <= radius + 0.01
    ? -1
    : actor.x >= w.width - radius - 0.01
      ? 1
      : (imageSide(w, actor, 0)?.side ?? 0)
}

export function hitsSurface(
  w: World,
  tip: Point & { radius: number },
  dir: Point,
  feet: number,
  oldY: number,
) {
  const { x, y, radius: r } = tip
  const { x: dx, y: dy } = dir
  const horizontal = dx < 0 ? x - r <= 0 : dx > 0 && x + r >= w.width
  const overhead =
    dy < 0 &&
    (y - r <= 0 ||
      w.ceilings?.some((s) => s.top <= feet && s.top >= y - r && x >= s.left && x <= s.right))
  const floorHit =
    dy > 0 &&
    (y + r >= w.height ||
      w.platforms.some((s) => oldY <= s.top && y + r >= s.top && x >= s.left && x <= s.right))
  return horizontal || overhead || floorHit
}
