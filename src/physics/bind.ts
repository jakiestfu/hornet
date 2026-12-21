import type { Point, Effect, World } from './types.ts'
import { body, clamp, fastBind, fixed, radius, step, unit } from './motion.ts'
import { floorAt } from './surfaces.ts'

export type Bind = { kind: 'bind'; age: number; air: boolean; damping: number }
export type Vitals = { masks: number; maxMasks: number; silk: number }
type Binder = Point & {
  vx: number
  vy: number
  grounded: boolean
  entering: boolean
  wall: number
  events: Effect[]
  vitals?: Vitals
}

export function beginBind(actor: Binder, sprinting: boolean, shuttle: boolean, jumpAge: number) {
  if (sprinting) {
    actor.y -= 0.3 * unit
    actor.grounded = false
  }
  if (shuttle && jumpAge > 0.26) actor.vy = 0
  if (actor.vitals) actor.vitals.silk -= fastBind.cost
  const bind: Bind = {
    kind: 'bind',
    age: 0,
    air: !actor.grounded,
    damping: sprinting || shuttle ? 0.9 : fastBind.deceleration,
  }
  if (actor.grounded) actor.vx = actor.vy = 0
  else actor.vy = clamp(actor.vy, -fastBind.riseLimit * unit, fastBind.fallLimit * unit)
  actor.events.push('bind')
  return bind
}

// Returns whether Bind still owns movement after this tick.
export function advanceBind(w: World, actor: Binder, bind: Bind, dropTime: number) {
  const age = bind.age
  if (actor.grounded) {
    const supported =
      actor.y >= w.height ||
      w.platforms.some(
        (s) => Math.abs(s.top - actor.y) < 0.5 && actor.x > s.left - 7 && actor.x < s.right + 7,
      )
    if (!supported) {
      actor.grounded = false
      if (age < fastBind.charge) actor.events.push('bindCancel')
      return false
    }
  } else {
    // Integrate the two axes across 20 ms physics boundaries. Multiplying
    // by 0.85 every browser tick would stop the drift much too early.
    const end = age + step
    for (let t = age; t < end - 1e-8; ) {
      const index = Math.floor(t / fixed + 1e-8)
      if (Math.abs(t - index * fixed) < 1e-8) {
        actor.vx *= bind.damping
        actor.vy *= bind.damping
      }
      const next = Math.min(end, (index + 1) * fixed)
      const oldY = actor.y
      const x = actor.x + actor.vx * (next - t)
      actor.x = clamp(x, radius, w.width - radius)
      if (actor.x !== x) actor.vx = 0
      actor.y += actor.vy * (next - t)
      if (actor.y < body && actor.vy < 0) {
        actor.y = Math.min(oldY, body)
        actor.vy = 0
      }
      const floor = floorAt(w, actor, oldY, dropTime)
      if (actor.y >= floor && actor.vy >= 0) {
        actor.y = floor
        actor.vx = actor.vy = 0
        actor.grounded = true
        break
      }
      t = next
    }
  }
  bind.age += step
  if (age < fastBind.charge && bind.age >= fastBind.charge) {
    if (actor.vitals) {
      actor.vitals.masks = Math.min(actor.vitals.maxMasks, actor.vitals.masks + fastBind.heal)
    }
    actor.events.push('bindBurst')
  }
  if (bind.age + 1e-8 >= fastBind.charge + fastBind.burst) {
    if (!actor.grounded) actor.vy = fastBind.releaseSpeed * unit
    return false
  }
  return true
}
