import type { Cast, Effect, Point, World } from './types.ts'
import {
  clamp,
  radius,
  unit,
  soarReach,
  soarDelay,
  soarReadyAt,
  soarCancelDelay,
  fixedAverage,
  soarBodyFps,
  impactDelay,
  needleSpeed,
  step,
  pullSpeed,
} from './motion.ts'
import { findCorner, clamber, ledge } from './ledge.ts'
import { clips } from '../animation/clips.ts'
import { imageSide } from './surfaces.ts'

export function aimSoar(w: World, actor: Point): Cast {
  // One-way platforms are permeable on a jump, but catch the upward needle.
  // Explicit ceiling coordinates already represent the underside.
  let ceiling = 0
  for (const surface of [...w.platforms, ...(w.ceilings ?? [])]) {
    const underside = surface.bottom ?? surface.top
    if (actor.x >= surface.left && actor.x <= surface.right && underside <= actor.y - soarReach)
      ceiling = Math.max(ceiling, underside)
  }
  const startY = actor.y - 54
  return {
    kind: 'soar',
    age: 0,
    startY,
    tip: { x: actor.x, y: startY },
    ceiling,
    throwAt: Infinity,
    cancelAt: Infinity,
    hitAt: Infinity,
    reelAt: Infinity,
    wait: 0,
    distant: actor.y - 49.5 - ceiling > 15 * unit,
  }
}

export function aimClawline(w: World, actor: Point & { face: number }): Cast {
  const barrier = imageSide(w, actor, actor.face, 9.25 * unit)
  const distance = barrier
    ? (barrier.x - actor.x) * actor.face
    : actor.face === 1
      ? w.width - actor.x
      : actor.x
  const blocked = distance <= 9 * unit
  const reach = blocked ? distance : Math.min(distance, 9.25 * unit)
  const tip = { x: actor.x + actor.face * reach, y: actor.y - 49.5 + 0.5 * unit }
  // Web corner assist. The harpoon FSM's exact target volume isn't in C#.
  const corner = findCorner(w, actor, actor.face, Math.min(distance, 9 * unit), unit, tip.y)
  return {
    kind: 'clawline',
    age: 0,
    startX: actor.x,
    tip: corner ?? tip,
    ...(corner ? { corner: true } : {}),
    blocked: blocked || !!corner,
  }
}

export function rescaleNeedle(cast: Cast | null, k: number) {
  if (!cast || k === 1) return
  cast.tip.x *= k
  cast.tip.y *= k
  if (cast.kind === 'clawline') {
    cast.startX *= k
    return
  }
  cast.ceiling *= k
  if (cast.age < cast.throwAt) cast.startY = cast.tip.y
  else if (cast.age < cast.hitAt) {
    const start = cast.age
    cast.hitAt = start + (cast.tip.y - cast.ceiling) / needleSpeed
    cast.reelAt = cast.hitAt + impactDelay
    cast.startY = cast.tip.y + needleSpeed * (start - cast.throwAt)
  }
}

function clawlineX(
  w: World,
  actor: Point & { face: number },
  cast: Extract<Cast, { kind: 'clawline' }>,
) {
  const t = cast.age
  // Anticipate, throw, travel for five 20 ms physics steps, then brake on catch.
  const dashSpeed = 70 * unit
  const dash = dashSpeed * clamp(t - 0.3, 0, 0.1)
  const braking = -Math.log(0.75) / 0.02
  const coast = (dashSpeed * (1 - Math.exp(-braking * Math.max(0, t - 0.4)))) / braking
  const distance = Math.min(Math.abs(cast.tip.x - cast.startX), dash + coast)
  const side = !cast.corner && imageSide(w, actor, actor.face, distance, cast.startX)
  const travel = side ? Math.min(distance, (side.x - cast.startX) * actor.face - radius) : distance
  return clamp(cast.startX + actor.face * travel, radius, w.width - radius)
}

// The needle and hit timing belong to the cast. The controller owns Hornet's
// velocity and decides how to resume gameplay after a cancel or catch.
function advanceNeedle(
  cast: Extract<Cast, { kind: 'soar' }>,
  prev: number,
  held: boolean,
  viewTop: number,
  events: Effect[],
): 'waiting' | 'cancelled' | 'pulling' {
  const t = cast.age
  if (cast.throwAt === Infinity) {
    const ready = t + 1e-8 >= soarReadyAt
    if (cast.cancelAt < Infinity || (!ready && !held)) {
      if (cast.cancelAt === Infinity) {
        cast.cancelAt = t
        events.push('soarCancel')
      }
      // Start Delay exits immediately. Ground Charge plays two cancel frames.
      if (cast.cancelAt <= soarDelay || t - cast.cancelAt + 1e-8 >= 2 / soarBodyFps) {
        return 'cancelled'
      }
      return 'waiting'
    }
    if (prev < soarDelay && t >= soarDelay) events.push('soarCharge')
    if (!ready) return 'waiting'
    events.push('soarReady')
    cast.throwAt = t
    cast.hitAt = t + (cast.startY - cast.ceiling) / needleSpeed
    cast.reelAt = cast.hitAt + impactDelay
    events.push('soarThrow')
  }
  cast.tip.y = Math.max(cast.ceiling, cast.startY - needleSpeed * (t - cast.throwAt))
  if (prev < cast.hitAt && t >= cast.hitAt) {
    cast.wait = cast.ceiling < viewTop ? 0.5 : 0
    cast.reelAt = cast.hitAt + cast.wait + impactDelay
    events.push('soarHit')
  }
  if (t < cast.reelAt) return 'waiting'
  if (prev < cast.reelAt) events.push('soarLaunch')
  return 'pulling'
}

// The controller handles wall and ledge transitions after the needle moves.
type Caster = Point & {
  vx: number
  vy: number
  face: number
  events: Effect[]
  grounded: boolean
  canSoar: boolean
  soarFallAge: number
}
// Fall Needle Cancel pulls the needle back while Hornet coasts. Air Cancel
// then plays Super Jump Loop Cancel before handing off to the updraft exit.
type Soar = Extract<Cast, { kind: 'soar' }>
function recallNeedle(actor: Caster, cast: Soar, recall: NonNullable<Soar['recall']>) {
  const age = cast.age - (recall.caught ?? recall.started)
  // DecelerateV2 multiplies on state entry and each 20 ms physics step.
  const v = fixedAverage(cast.age - recall.started, (i) => 0.98 ** (i + 1))
  const stop = cast.ceiling + soarReach
  actor.vy = -pullSpeed * v * (recall.caught === undefined ? 1 : 0.98)
  actor.y = Math.max(stop, actor.y + actor.vy * step)
  if (recall.caught === undefined) {
    cast.tip.y = Math.min(actor.y - 49.5, cast.tip.y + needleSpeed * step)
    if (cast.tip.y >= actor.y - 49.5) {
      recall.caught = cast.age
      actor.events.push('soarCatch')
    }
  } else if (age + 1e-8 >= clips.soarLoopCancel.length / soarBodyFps) {
    return 'rebound'
  }
  return 'active'
}

export function advanceCast(
  w: World,
  actor: Caster,
  cast: Cast,
  held: boolean,
  jumpPressed: boolean,
): 'active' | 'end' | 'wall' | 'mantle' | 'rebound' {
  const prev = cast.age
  cast.age = Math.round((prev + step) * 120) / 120
  const t = cast.age
  if (cast.kind === 'clawline') {
    if (cast.corner && !ledge(w, actor.y, actor.face, cast.tip, unit)) {
      actor.vx = 0
      return 'end'
    }
    if (cast.blocked && prev < 0.15 && t >= 0.15) actor.events.push('needleHit')
    const next = clawlineX(w, actor, cast)
    if (cast.corner && t >= 0.3 && (cast.tip.x - next) * actor.face <= clamber.near * unit) {
      return 'mantle'
    }
    actor.vx = (next - actor.x) / step
    actor.x = next
    if (t >= 0.5) {
      actor.vx = 0
      return 'wall'
    }
    return 'active'
  }
  if (jumpPressed && !cast.recall && t - cast.reelAt + 1e-8 >= soarCancelDelay) {
    cast.recall = { started: t }
    actor.events.push('soarCancel')
  }
  if (cast.recall) return recallNeedle(actor, cast, cast.recall)
  const top = w.viewTop ?? Math.max(0, actor.y - (w.viewHeight ?? w.height))
  const phase = advanceNeedle(cast, prev, held, top, actor.events)
  if (phase === 'cancelled') {
    actor.grounded = actor.canSoar = true
    return 'end'
  }
  if (phase === 'waiting') return 'active'
  const stop = cast.ceiling + soarReach
  const next = Math.max(stop, actor.y - pullSpeed * Math.min(step, t - cast.reelAt))
  actor.vy = (next - actor.y) / step
  actor.y = next
  if (actor.y <= stop) {
    actor.vy = 0
    actor.soarFallAge = 0
    actor.events.push('soarApex')
    return 'end'
  }
  return 'active'
}
