import { clamber, findCorner, ledge, mantleTime } from './ledge.ts'
export type Point = { x: number; y: number }
export type Surface = {
  left: number
  right: number
  top: number
  bottom?: number
  section?: 'top' | 'bottom'
  imageEdge?: 'top' | 'bottom'
}
export type ImageWall = { x: number; top: number; bottom: number; side: 1 | -1 }
export type World = {
  walls?: ImageWall[]
  width: number
  height: number
  platforms: Surface[]
  ceilings?: Surface[]
  entryToFloor?: boolean
  viewHeight?: number
  viewTop?: number
}
export type Action =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'walk'
  | 'dash'
  | 'attack'
  | 'clawline'
  | 'bind'
  | 'taunt'
export type Impact = 'tink' | 'break' | 'letter'
export type Effect =
  | 'bind'
  | 'bindBurst'
  | 'bindCancel'
  | 'jump'
  | 'double'
  | 'land'
  | 'hardLand'
  | Impact
  | 'dash'
  | 'attack'
  | 'clawline'
  | 'soar'
  | 'taunt'
  | 'pogo'
  | 'needleHit'
  | 'soarCharge'
  | 'soarReady'
  | 'soarCancel'
  | 'soarThrow'
  | 'soarLaunch'
  | 'soarHit'
  | 'soarApex'
export const step = 1 / 120
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const approach = (v: number, to: number, delta: number) => v + clamp(to - v, -delta, delta)
export const radius = 21,
  body = 112
export const unit = 32
// Superjump FSM: Start Delay, Ground Charge, then wait for button up.
export const soarDelay = 0.15
export const soarReadyAt = soarDelay + 0.8
// The body and roof rates are estimates, see SOURCES.md.
export const soarBodyFps = 24
const needleSpeed = 150 * unit,
  pullSpeed = 33 * unit,
  impactDelay = 5 / soarBodyFps
// Hunter timings, in seconds. Unity queues inputs in 20 ms fixed steps.
export const fixed = 0.02
// Hunter Spell Control, with Injector Band shortening only the charge.
// The export uses Y up, the page uses Y down.
export const fastBind = {
  charge: 1.2 * 0.6,
  // Bind Burst ends on clip completion or the 170 ms timeout.
  burst: Math.min(2 / 12, 0.17),
  deceleration: 0.85,
  riseLimit: 7.5,
  fallLimit: 12,
  releaseSpeed: 0.25,
  cost: 9,
  heal: 3,
} as const
// HeroController and Sprint FSM. Durations are seconds, speeds are game units/s.
export const motion = {
  run: 8.25,
  walk: 5,
  jump: 18.6,
  gravity: 60,
  fallCap: 30,
  bigFall: 0.5,
  doubleFallCap: 10,
  jumpQueueSteps: 2,
  doubleQueueSteps: 10,
  ledgeSteps: 4,
  minJumpSteps: 2,
  hangGravity: 0.1,
  hangAcceleration: 5,
  dash: 28,
  groundTime: 0.1,
  airTime: 0.02,
  cooldown: 0.425,
  roll: 0.235,
  sprint: 17.5,
  sprintJump: 18,
  float: 3,
  airSprint: 12,
  sprintChange: 1.1,
  kickoff: 25,
  shortLock: 5,
  longLock: 15,
  chainSteps: 10,
  jumpSteps: 8,
  bounceStart: 4,
  wallStick: 0.15,
  wallAccel: 24,
  wallAwaySteps: 3,
  gripBrake: 80,
  gripPause: 0.3,
  wallRise: 12,
  brollyRay: 1,
  groundRay: 1,
}
// Silkspeed applies to the Sprint FSM, separate from Quickening and GetRunSpeed.
export const anklets = { speed: 23.5, silkSeconds: 6, pauseSeconds: 4 }
const jumpQueue = motion.jumpQueueSteps * fixed
// The hard roof state waits for all seven frames, including the initial triple hold.
export const apexHold = 7 / 18
// Visible top of Knight 396 (last pull pose), relative to the feet.
export const soarReach = 84.5
export const soarLookahead = 12 * unit
export const hunter = {
  duration: 0.35,
  cooldown: 0.41,
  recovery: 0.15,
  reset: 0.5,
  buffer: 8 * fixed,
  antic: 0.1,
  thrust: 0.1,
  anticClamp: 12,
  anticDamping: 0.8,
  diveSpeed: 26,
  airRecovery: 0.25,
  landRecovery: 1 / 6,
}
// Downspike() finishes only when timer > downspikeTime. Timer zero is
// the first step, so a 100 ms timer yields six 20 ms velocity assignments.
export const thrustDuration = (Math.floor(hunter.thrust / fixed) + 1) * fixed
const runSpeed = motion.run * unit,
  walkSpeed = motion.walk * unit,
  sprintSpeed = motion.sprint * unit,
  airSprintSpeed = motion.airSprint * unit

// Integrate piecewise-constant Unity velocities across a browser tick, including
// ticks straddling a 20 ms boundary. This avoids rounding each step to 25 ms.
function stepSpeed(age: number, start: number, target: number, decrement: number) {
  const i = Math.floor(age / fixed + 1e-8)
  const a = Math.max(target, start - i * decrement)
  const b = Math.max(target, start - (i + 1) * decrement)
  return a + (b - a) * clamp((age + step - (i + 1) * fixed) / step, 0, 1)
}

// Integrate the two source intervals a browser tick can overlap. Gravity
// applies after Jump sets velocity, including the first powered interval.
function fixedAverage(age: number, value: (i: number) => number) {
  const i = Math.floor(age / fixed + 1e-8)
  const overlap = clamp((age + step - (i + 1) * fixed) / step, 0, 1)
  return value(i) * (1 - overlap) + value(i + 1) * overlap
}
function riseVelocity(age: number, speed: number, powered: number) {
  return fixedAverage(age, (i) => gravity * fixed * Math.max(1, i - powered + 2) - speed)
}

type Cast =
  | {
      kind: 'clawline'
      age: number
      startX: number
      tip: Point
      blocked: boolean
      corner?: boolean
    }
  | {
      kind: 'soar'
      age: number
      startY: number
      tip: Point
      ceiling: number
      throwAt: number
      cancelAt: number
      hitAt: number
      reelAt: number
      distant: boolean
      wait: number
    }

const gravity = motion.gravity * unit,
  jumpSpeed = motion.jump * unit

// Coordinates are in scaled document units, with the origin at the character's feet.
export class Controller {
  x = 0
  y = 0
  vx = 0
  vy = 0
  face = 1
  grounded = false
  wall = 0
  clingGrip = false
  silkspeedAnklets = true
  private silkSpentTime = 0
  private sprintPause = 0
  get silkspeedActive() {
    return (
      this.silkspeedAnklets &&
      (!this.vitals || this.vitals.silk >= 1) &&
      this.grounded &&
      this.groundSprintAge < Infinity &&
      !this.held.has('walk') &&
      !this.jumpHeld &&
      !this.attackTime &&
      !this.wall &&
      !this.recovering
    )
  }
  get sprintFps() {
    return this.silkspeedActive ? 20 : 16
  }
  private stickTime = 0
  private awayTime = 0
  private gripCooldown = 0
  private gripping = false
  floating = false
  entering = true
  extraJump = true
  canDash = true
  canSoar = true
  dashTime = 0
  attackTime = 0
  attackDir: Point = { x: 1, y: 0 }
  cast: Cast | null = null
  mantle: { age: number; start: Point; corner: Point } | null = null
  mantleLandAge = Infinity
  binding: { age: number; air: boolean; damping: number } | null = null
  // Embeds with combat can supply their own live counters. The playground is free practice.
  vitals?: { masks: number; maxMasks: number; silk: number }
  held = new Set<Action>()
  pressed = new Set<Action>()
  events: Effect[] = []
  tauntTime = 0
  alt = false
  airDash = false
  wallStrike = false
  soarFallAge = Infinity
  doubleAge = Infinity
  bounceAge = Infinity
  wallJumpAge = Infinity
  private jumpAge = Infinity
  private hangAge = -1
  private attackQueue = 0
  sprintAirAge = Infinity
  private sprintLedge = false
  private sprintJump = 0
  private sprintCarry = 0
  private resumeSprint = false
  rollAge = Infinity
  recoveryAge = Infinity
  private groundSprintAge = Infinity
  private doubleBuffer = 0
  private attackCooldown = 0
  private lastAttack = Infinity
  private grace = 0
  private buffer = 0
  private detach = 0
  private dashCooldown = 0
  private clawCooldown = 0
  private wallLaunch = 0
  private scrambleTime = 0
  private kickDir = 0
  private dropTime = 0
  private jumpHeld = false
  private glideRequested = false
  private hit = false
  lettersHit = 0
  private impacts = new Set<Impact>()
  private previousTip?: Point
  private diveEntry = { x: 0, y: 0 }
  private terminalTime = 0
  get rumbling() {
    return this.terminalTime > motion.bigFall + 1e-8
  }

  get attackAge() {
    return hunter.duration - this.attackTime
  }
  // Hunter body and effect samples change on the same ticks of the 50 Hz export.
  get slashFrame() {
    const sample = Math.floor(this.attackAge * 50 + 1e-8)
    if (this.attackDir.y < 0)
      return sample < 5 ? 0 : sample < 7 ? 2 : sample < 9 ? 3 : sample < 13 ? 4 : 5
    return sample < 3 ? 0 : sample < 5 ? 1 : sample < 8 ? 2 : sample < 10 ? 3 : 4
  }
  get strikeActive() {
    if (this.attackTime <= 0 || this.hit) return false
    const t = this.attackAge
    if (this.wallStrike) return t >= 1 / 16 && t < 4 / 16
    if (this.attackDir.y > 0) return t + 1e-8 >= hunter.antic && this.diving
    return this.slashFrame > 0 && this.slashFrame < 4
  }
  get diving() {
    return (
      this.attackTime > 0 &&
      this.attackDir.y === 1 &&
      this.attackAge + 1e-8 < hunter.antic + thrustDuration
    )
  }
  get recovering() {
    return this.recoveryAge + 1e-8 < (this.grounded ? hunter.landRecovery : hunter.airRecovery)
  }
  get rolling() {
    return this.rollAge < motion.roll
  }
  get airSprinting() {
    return this.sprintAirAge < Infinity && this.held.has('dash')
  }
  get pose() {
    if (this.mantle) return 'mantle'
    if (this.binding) return 'bind'
    if (this.dashTime > 0) return 'dash'
    if (this.cast) return this.cast.kind
    if (this.rolling) return 'roll'
    if (this.attackTime > 0) return 'attack'
    if (this.tauntTime > 0) return 'taunt'
    if (this.wall) return this.vy < 0 ? 'climb' : this.vy > 0 ? 'slide' : 'cling'
    if (this.recovering)
      return this.grounded ? 'diveLand' : this.bounceAge < Infinity ? 'bounce' : 'diveEnd'
    if (this.doubleAge < 0.76 && !this.grounded && !this.floating) return 'double'
    if (this.floating) return 'glide'
    if (!this.grounded) return this.vy < 0 ? 'jump' : 'fall'
    if (this.mantleLandAge < 0.08) return 'mantleLand'
    return Math.abs(this.vx) < 10
      ? 'idle'
      : Math.abs(this.vx) > 400
        ? 'sprint'
        : Math.abs(this.vx) > 210
          ? 'run'
          : 'walk'
  }
  reset(world: World) {
    Object.assign(this, new Controller(), {
      clingGrip: this.clingGrip,
      silkspeedAnklets: this.silkspeedAnklets,
      vitals: this.vitals,
    })
    this.x = world.width / 2
    this.y = -6
    this.floating = true
  }
  input(key: Action, down: boolean) {
    if (down) {
      if (!this.held.has(key)) this.pressed.add(key)
      this.held.add(key)
      this.entering = false
    } else this.held.delete(key)
  }
  clear() {
    this.held.clear()
    this.pressed.clear()
  }
  private recharge() {
    this.canDash = this.extraJump = this.canSoar = true
  }
  get diveFrame() {
    return clamp(Math.floor((this.attackAge - hunter.antic) / (2 * fixed) + 1e-8), 0, 3)
  }
  get holdingApex() {
    return this.soarFallAge + 1e-8 < apexHold
  }
  strike() {
    if (this.attackDir.y === 1) {
      // Visible needle tips on Knight 593, 647, 596 and 591, relative to feet.
      const i = this.diveFrame
      return {
        x: this.x + this.face * [51, 39.75, 31, 29.75][i],
        y: this.y + [35.5, 21.5, 14.5, 14.75][i],
        radius: 0,
        from: this.previousTip ?? { x: this.x, y: this.y },
      }
    }
    return {
      x: this.x + this.attackDir.x * 53,
      y: this.y - 49 + this.attackDir.y * 58,
      radius: 40,
    }
  }
  // One slash can cross both letters and a border on different ticks.
  // A generic contact (e.g. bounce) only fills in an unreported hit.
  impact(kind?: Impact, count = 1) {
    if (!this.strikeActive || (!kind && this.impacts.size)) return
    if (kind === 'letter') {
      if (!Number.isSafeInteger(count) || count < 1) return
      this.lettersHit += count
    }
    const cue = kind ?? 'tink'
    if (this.impacts.has(cue)) return
    this.impacts.add(cue)
    this.events.push(cue)
  }
  bounce(contact?: Point) {
    if (!this.diving || !this.strikeActive || this.grounded) return
    if (contact) {
      const tip = this.strike()
      this.x += contact.x - tip.x
      this.y += contact.y - tip.y
    }
    this.impact()
    this.hit = true
    this.vy = -jumpSpeed
    this.hangAge = -1
    this.vx = 0
    this.attackTime = this.buffer = this.doubleBuffer = 0
    this.bounceAge = this.recoveryAge = 0
    this.jumpHeld = false
    this.recharge()
    this.events.push('pogo')
  }
  private startCast(w: World, soar: boolean) {
    if (soar) {
      // One-way platforms are permeable on a jump, but catch the upward needle.
      // Explicit ceiling coordinates already represent the underside.
      let ceiling = 0
      for (const surface of [...w.platforms, ...(w.ceilings ?? [])]) {
        const underside = surface.bottom ?? surface.top
        if (this.x >= surface.left && this.x <= surface.right && underside <= this.y - soarReach)
          ceiling = Math.max(ceiling, underside)
      }
      const startY = this.y - 54
      this.cast = {
        kind: 'soar',
        age: 0,
        startY,
        tip: { x: this.x, y: startY },
        ceiling,
        throwAt: Infinity,
        cancelAt: Infinity,
        hitAt: Infinity,
        reelAt: Infinity,
        wait: 0,
        distant: this.y - 49.5 - ceiling > 15 * unit,
      }
      this.canSoar = false
      this.events.push('soar')
    } else {
      if (this.wall) this.face = -this.wall
      if (this.grounded) this.y -= 0.25 * unit
      const barrier = this.imageSide(w, this.face, 9.25 * unit)
      const distance = barrier
        ? (barrier.x - this.x) * this.face
        : this.face === 1
          ? w.width - this.x
          : this.x
      const blocked = distance <= 9 * unit
      const reach = blocked ? distance : Math.min(distance, 9.25 * unit)
      const tip = { x: this.x + this.face * reach, y: this.y - 49.5 + 0.5 * unit }
      // Web corner assist. The harpoon FSM's exact target volume isn't in C#.
      const corner = findCorner(w, this, this.face, Math.min(distance, 9 * unit), unit, tip.y)
      this.cast = {
        kind: 'clawline',
        age: 0,
        startX: this.x,
        tip: corner ?? tip,
        ...(corner ? { corner: true } : {}),
        blocked: blocked || !!corner,
      }
      this.clawCooldown = 0.6
      this.events.push('clawline')
    }
    this.attackTime =
      this.doubleBuffer =
      this.dashTime =
      this.detach =
      this.wall =
      this.wallLaunch =
      this.buffer =
      this.grace =
        0
    this.terminalTime = 0
    this.vx = this.vy = 0
    this.grounded = this.floating = this.jumpHeld = false
    this.stopTravel()
    this.doubleAge = Infinity
  }
  private stopTravel() {
    this.glideRequested = false
    this.sprintLedge = false
    this.sprintJump = this.sprintCarry = 0
    this.resumeSprint = false
    this.rollAge = this.sprintAirAge = this.groundSprintAge = Infinity
    this.soarFallAge = this.recoveryAge = this.bounceAge = Infinity
    this.wallJumpAge = Infinity
    this.detach = 0
  }
  rescaleCast(k: number) {
    if (this.mantle && k !== 1) {
      for (const pt of [this.mantle.start, this.mantle.corner]) {
        pt.x *= k
        pt.y *= k
      }
    }
    const cast = this.cast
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
  private advanceCast(w: World) {
    const cast = this.cast!
    const prev = cast.age
    cast.age = Math.round((prev + step) * 120) / 120
    const t = cast.age
    if (cast.kind === 'clawline') {
      if (cast.corner && !ledge(w, this.y, this.face, cast.tip, unit)) {
        this.cast = null
        this.vx = 0
        return
      }
      if (cast.blocked && prev < 0.15 && t >= 0.15) this.events.push('needleHit')
      // Anticipate, throw, travel for five 20 ms physics steps, then brake on catch.
      const dashSpeed = 70 * unit
      const dash = dashSpeed * clamp(t - 0.3, 0, 0.1)
      const braking = -Math.log(0.75) / 0.02
      const coast = (dashSpeed * (1 - Math.exp(-braking * Math.max(0, t - 0.4)))) / braking
      const distance = Math.min(Math.abs(cast.tip.x - cast.startX), dash + coast)
      const side = !cast.corner && this.imageSide(w, this.face, distance, cast.startX)
      const travel = side
        ? Math.min(distance, (side.x - cast.startX) * this.face - radius)
        : distance
      const next = clamp(cast.startX + this.face * travel, radius, w.width - radius)
      if (cast.corner && t >= 0.3 && (cast.tip.x - next) * this.face <= clamber.near * unit) {
        this.startMantle(w, cast.tip, this.face)
        return
      }
      this.vx = (next - this.x) / step
      this.x = next
      if (t >= 0.5) {
        this.cast = null
        this.vx = 0
        if (this.edge(w)) this.catchWall(this.edge(w))
      }
      return
    }
    if (cast.throwAt === Infinity) {
      const ready = t + 1e-8 >= soarReadyAt
      if (cast.cancelAt < Infinity || (!ready && !this.held.has('clawline'))) {
        if (cast.cancelAt === Infinity) {
          cast.cancelAt = t
          this.events.push('soarCancel')
        }
        // Start Delay exits immediately. Ground Charge plays two cancel frames.
        if (cast.cancelAt <= soarDelay || t - cast.cancelAt + 1e-8 >= 2 / soarBodyFps) {
          this.cast = null
          this.grounded = true
          this.canSoar = true
        }
        return
      }
      if (prev < soarDelay && t >= soarDelay) this.events.push('soarCharge')
      if (!ready) return
      if (prev + 1e-8 < soarReadyAt) this.events.push('soarReady')
      if (this.held.has('clawline')) return
      // The dump has an animation event but no frame index. Use release as
      // the throw origin and keep the actual velocity independent of the hold.
      cast.throwAt = t
      cast.hitAt = t + (cast.startY - cast.ceiling) / needleSpeed
      cast.reelAt = cast.hitAt + impactDelay
      this.events.push('soarThrow')
    }
    cast.tip.y = Math.max(cast.ceiling, cast.startY - needleSpeed * (t - cast.throwAt))
    if (prev < cast.hitAt && t >= cast.hitAt) {
      const top = w.viewTop ?? Math.max(0, this.y - (w.viewHeight ?? w.height))
      cast.wait = cast.ceiling < top ? 0.5 : 0
      cast.reelAt = cast.hitAt + cast.wait + impactDelay
      this.events.push('soarHit')
    }
    if (t < cast.reelAt) return
    if (prev < cast.reelAt) this.events.push('soarLaunch')
    const stop = cast.ceiling + soarReach
    const next = Math.max(stop, this.y - pullSpeed * Math.min(step, t - cast.reelAt))
    this.vy = (next - this.y) / step
    this.y = next
    if (this.y <= stop) {
      this.cast = null
      this.vy = 0
      this.soarFallAge = 0
      this.events.push('soarApex')
    }
  }
  private startBind() {
    const sprinting = this.grounded && this.groundSprintAge < Infinity
    const shuttle = this.sprintJump !== 0
    if (sprinting) {
      this.y -= 0.3 * unit
      this.grounded = false
    }
    if (shuttle && this.jumpAge > 0.26) this.vy = 0
    if (this.vitals) this.vitals.silk -= fastBind.cost
    this.binding = {
      age: 0,
      air: !this.grounded,
      damping: sprinting || shuttle ? 0.9 : fastBind.deceleration,
    }
    this.stopTravel()
    this.wall = this.tauntTime = this.attackTime = this.terminalTime = this.wallLaunch = 0
    this.floating = this.jumpHeld = false
    this.doubleAge = this.hangAge = Infinity
    if (this.grounded) this.vx = this.vy = 0
    else this.vy = clamp(this.vy, -fastBind.riseLimit * unit, fastBind.fallLimit * unit)
    this.events.push('bind')
  }
  private advanceBind(w: World) {
    const bind = this.binding!
    const age = bind.age
    this.buffer = this.doubleBuffer = this.attackQueue = 0
    if (this.grounded) {
      const supported =
        this.y >= w.height ||
        w.platforms.some(
          (s) => Math.abs(s.top - this.y) < 0.5 && this.x > s.left - 7 && this.x < s.right + 7,
        )
      if (!supported) {
        this.grounded = false
        this.binding = null
        if (age < fastBind.charge) this.events.push('bindCancel')
        return
      }
    } else {
      // Integrate the two axes across 20 ms physics boundaries. Multiplying
      // by 0.85 every browser tick would stop the drift much too early.
      const end = age + step
      for (let t = age; t < end - 1e-8; ) {
        const index = Math.floor(t / fixed + 1e-8)
        if (Math.abs(t - index * fixed) < 1e-8) {
          this.vx *= bind.damping
          this.vy *= bind.damping
        }
        const next = Math.min(end, (index + 1) * fixed)
        const oldY = this.y
        const x = this.x + this.vx * (next - t)
        this.x = clamp(x, radius, w.width - radius)
        if (this.x !== x) this.vx = 0
        this.y += this.vy * (next - t)
        if (this.y < body && this.vy < 0) {
          this.y = Math.min(oldY, body)
          this.vy = 0
        }
        const floor = this.floorAt(w, oldY)
        if (this.y >= floor && this.vy >= 0) {
          this.y = floor
          this.vx = this.vy = 0
          this.grounded = true
          this.recharge()
          break
        }
        t = next
      }
    }
    bind.age += step
    if (age < fastBind.charge && bind.age >= fastBind.charge) {
      if (this.vitals) {
        this.vitals.masks = Math.min(this.vitals.maxMasks, this.vitals.masks + fastBind.heal)
      }
      this.events.push('bindBurst')
    }
    if (bind.age + 1e-8 >= fastBind.charge + fastBind.burst) {
      this.binding = null
      if (!this.grounded) this.vy = fastBind.releaseSpeed * unit
    }
  }
  private floorAt(w: World, oldY: number) {
    let floor = w.height
    if (this.vy >= 0 && !this.wall) {
      for (const s of w.platforms) {
        if (this.entering && w.entryToFloor && !s.section) continue
        // A short image can end before the usual drop window expires.
        // Only catch a lower edge ahead of us, never the one just left.
        if (this.dropTime > 0 && (s.imageEdge !== 'bottom' || s.top <= oldY)) continue
        const margin = s.imageEdge ? 0 : 7
        if (
          this.x >= s.left - margin &&
          this.x <= s.right + margin &&
          oldY <= s.top + 0.5 &&
          this.y >= s.top
        )
          floor = Math.min(floor, s.top)
      }
    }
    return floor
  }
  // Image sides catch an approach from outside. Dropping through the top
  // leaves the interior open so the player can walk off the lower platform.
  private imageSide(w: World, side: number, reach = 0, from = this.x, feet = this.y) {
    let closest: ImageWall | undefined
    for (const wall of w.walls ?? []) {
      if ((side && side !== wall.side) || feet <= wall.top || feet > wall.bottom) continue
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
  private edge(w: World) {
    const image = this.imageSide(w, this.wall || this.face)
    if (image) return image.side
    return this.x <= radius + 0.01
      ? -1
      : this.x >= w.width - radius - 0.01
        ? 1
        : (this.imageSide(w, 0)?.side ?? 0)
  }
  private startMantle(w: World, corner: Point, dir: number) {
    this.stopTravel()
    this.cast = null
    this.wall = this.wallLaunch = 0
    this.face = dir
    this.x = clamp(corner.x - dir * (clamber.near * unit - 0.5), radius, w.width - radius)
    this.mantle = { age: 0, corner, start: { x: this.x, y: this.y } }
    this.vx = this.vy = this.dashTime = this.terminalTime = 0
    this.buffer = this.doubleBuffer = this.grace = 0
    this.doubleAge = this.jumpAge = Infinity
    this.hangAge = -1
    this.grounded = this.floating = this.jumpHeld = false
    this.entering = false
  }
  private advanceMantle(w: World) {
    const m = this.mantle!
    const support = ledge(w, m.start.y, this.face, m.corner, unit)
    if (!support) {
      this.mantle = null
      return
    }
    m.age += step
    const t = m.age / mantleTime
    // HeroMotion::advanceScript lifts first, then crosses the lip.
    this.y = m.start.y + (m.corner.y - m.start.y) * Math.min(1, t / 0.55)
    this.x = clamp(
      m.start.x + (support.end - m.start.x) * clamp((t - 0.55) / 0.45, 0, 1),
      radius,
      w.width - radius,
    )
    if (t >= 1 - 1e-8) {
      this.mantle = null
      this.mantleLandAge = 0
      this.grounded = true
      this.y = m.corner.y
      this.recharge()
    }
  }
  private catchWall(side: number) {
    if (this.wall === side) return
    this.stopTravel()
    this.scrambleTime = 0
    this.wall = this.face = side
    this.vx = this.vy = this.awayTime = this.dashTime = this.wallLaunch = 0
    this.jumpHeld = this.floating = this.gripping = false
    this.stickTime = motion.wallStick
    this.doubleAge = Infinity
    this.recharge()
  }
  private moveOnWall(dir: number, vertical: number) {
    this.vx = 0
    this.face = this.wall
    const grip = this.clingGrip && dir === this.wall && this.gripCooldown <= 0
    if (this.gripping && !grip) this.gripCooldown = motion.gripPause
    this.gripping = grip
    if (vertical < 0 || this.scrambleTime > 0) {
      // Manual climb and the separate Wall Scramble FSM are web assists.
      // Shuttlecock wall entry instead uses the original decaying impulse.
      this.vy = this.scrambleTime > 0 ? -420 : -260
      this.wallLaunch = 0
      this.stickTime = motion.wallStick
    } else if (grip) {
      this.vy = approach(Math.max(0, this.vy), 0, motion.gripBrake * unit * step)
      this.wallLaunch = 0
      this.stickTime = motion.wallStick
    } else if (this.stickTime > 1e-8) {
      this.wallLaunch = Math.max(0, this.wallLaunch - motion.wallAccel * unit * step)
      this.vy = -this.wallLaunch
      this.stickTime -= step
    } else {
      this.vy = Math.min(motion.fallCap * unit, this.vy + motion.wallAccel * unit * step)
    }
  }
  private launchOnWall() {
    const steps = Math.floor(this.jumpAge / fixed)
    this.wallLaunch =
      motion.wallRise * unit * Math.max(0.55, steps > 0 ? 1 - steps / motion.jumpSteps : 0)
  }
  tick(w: World, onStrike?: () => void) {
    if (this.diving && this.strikeActive) {
      const { x, y } = this.strike()
      this.previousTip = { x, y }
    } else this.previousTip = this.diving ? { x: this.x, y: this.y } : undefined
    const h = this.held,
      p = this.pressed,
      dt = step
    const dir = Number(h.has('right')) - Number(h.has('left'))
    const vertical = Number(h.has('down')) - Number(h.has('up'))
    const oldY = this.y
    // Action timers advance independently of rendering. A buffered jump survives a short landing delay.
    this.mantleLandAge += dt
    this.rollAge += dt
    this.groundSprintAge += dt
    // Track elapsed sprint time across short interruptions, including casts.
    if (this.vitals && this.silkspeedActive) {
      this.sprintPause = 0
      this.silkSpentTime += dt
      if (this.silkSpentTime + 1e-8 >= anklets.silkSeconds) {
        this.vitals.silk--
        this.silkSpentTime = 0
      }
    } else {
      this.sprintPause += dt
      if (!this.silkspeedAnklets || this.sprintPause + 1e-8 >= anklets.pauseSeconds)
        this.silkSpentTime = 0
    }
    this.recoveryAge += dt
    if (!this.recovering) this.recoveryAge = Infinity
    if (this.dashTime > 0) {
      this.dashTime -= dt
      if (this.dashTime < 1e-8) {
        // FinishedDashing sends TRY SPRINT even when the button has been released.
        if (!this.grounded) {
          this.rollAge = Math.max(0, -this.dashTime)
          if (h.has('dash')) this.sprintAirAge = this.rollAge - dt
        } else if (h.has('dash') && dir === this.face) this.groundSprintAge = 0
        this.dashTime = 0
      }
    }
    this.attackTime = this.attackTime <= dt + 1e-8 ? 0 : this.attackTime - dt
    this.jumpAge += dt
    this.doubleAge += dt
    this.bounceAge += dt
    this.detach -= dt
    this.wallJumpAge += dt
    if (
      this.wallJumpAge < Infinity &&
      this.wallJumpAge + 1e-8 >= motion.shortLock * fixed &&
      dir === -this.kickDir
    )
      this.detach = 0
    if (this.detach < 1e-8) this.detach = 0
    this.tauntTime = Math.max(0, this.tauntTime - dt)
    if (dir || p.has('attack') || p.has('jump') || p.has('dash') || p.has('clawline'))
      this.tauntTime = 0
    this.attackCooldown -= dt
    this.attackQueue = p.has('attack') ? hunter.buffer : h.has('attack') ? this.attackQueue - dt : 0
    this.sprintAirAge += dt
    if (!h.has('dash')) this.sprintAirAge = Infinity
    this.lastAttack += dt
    this.soarFallAge += dt
    this.scrambleTime -= dt
    this.gripCooldown -= dt
    this.dropTime -= dt
    this.dashCooldown -= dt
    this.clawCooldown -= dt
    if (!h.has('jump') || p.has('jump') || this.grounded || this.wall) this.glideRequested = false
    this.buffer = p.has('jump') ? jumpQueue : h.has('jump') ? this.buffer - dt : 0
    this.doubleBuffer =
      p.has('jump') && !this.jumpHeld && !this.detach && !this.cast && !this.diving
        ? motion.doubleQueueSteps * fixed
        : h.has('jump')
          ? this.doubleBuffer - dt
          : 0
    this.grace = this.grounded ? motion.ledgeSteps * fixed : this.grace - dt
    if (this.grounded || this.grace <= 0) this.sprintLedge = false
    if (this.mantle) {
      if (p.has('jump')) {
        this.mantle = null
        this.grace = jumpQueue
        this.recharge()
      } else {
        this.advanceMantle(w)
        p.clear()
        return
      }
    }
    if (this.cast) {
      this.advanceCast(w)
      p.clear()
      return
    }
    const locked = this.diving || (this.attackTime > 0 && this.attackAge + 1e-8 < hunter.recovery)
    if (
      !this.binding &&
      p.has('bind') &&
      !this.dashTime &&
      !locked &&
      (!this.vitals || this.vitals.silk >= fastBind.cost)
    )
      this.startBind()
    if (this.binding) {
      this.advanceBind(w)
      p.clear()
      return
    }
    if (
      this.holdingApex &&
      !p.has('jump') &&
      !p.has('dash') &&
      !p.has('attack') &&
      !p.has('clawline')
    ) {
      this.vx = this.vy = 0
      p.clear()
      return
    }
    if (this.grounded || this.wall) this.recharge()
    // HeroController.ShuttleCockCancel and Move. Held direction overrides
    // residual velocity, and turning removes it entirely.
    if (this.sprintJump && this.vy > 0) {
      this.sprintCarry = this.sprintJump
      this.sprintJump = 0
      if (h.has('dash')) this.sprintAirAge = 0
    }
    this.sprintCarry *= 1 - 5 * dt
    if (dir * this.sprintCarry < 0 || Math.abs(this.sprintCarry) < 0.01 * unit) this.sprintCarry = 0
    if (!h.has('dash') || dir !== this.face) this.resumeSprint = false
    if (
      dir &&
      !this.sprintJump &&
      !this.rolling &&
      !this.dashTime &&
      !this.attackTime &&
      this.detach <= 0
    )
      this.face = dir
    const edge = this.edge(w)
    this.awayTime = this.wall && dir === -this.wall ? this.awayTime + dt : 0
    if (
      this.wall &&
      this.buffer <= 0 &&
      (this.awayTime >= motion.wallAwaySteps * fixed ||
        (p.has('down') && dir !== this.wall) ||
        edge !== this.wall)
    ) {
      this.wall = 0
      this.wallLaunch = 0
    }
    // The page also permits climbing directly from its bottom corners.
    const scramble = !locked && edge && dir === edge && p.has('dash') && this.detach <= 0
    const climb = vertical < 0 && (this.wall || this.grounded || this.vy >= 0)
    if (!this.diving && edge && this.detach <= 0 && dir !== -edge && (climb || scramble)) {
      this.catchWall(edge)
      if (scramble) this.scrambleTime = 0.35
    }
    const wantSoar = p.has('clawline') && vertical > 0 && !dir && this.grounded
    const beginSoar = wantSoar && this.canSoar && this.y > soarReach
    const beginClaw = !wantSoar && p.has('clawline') && this.clawCooldown <= 0
    if ((beginSoar || beginClaw) && !this.dashTime && !locked) {
      this.startCast(w, beginSoar)
      p.clear()
      return
    }
    // IsFacingNearWall casts from the actor center, not the wall-facing edge.
    const reach = motion.brollyRay * unit
    const obstacle = this.imageSide(w, this.face, reach)
    const distance = obstacle
      ? (obstacle.x - this.x) * this.face
      : this.face < 0
        ? this.x
        : w.width - this.x
    const near = dir === this.face && distance <= reach
    const jumpSide =
      this.wall ||
      (!this.grounded &&
        !this.detach &&
        (edge && (dir || this.wallJumpAge < (motion.longLock + motion.chainSteps) * fixed)
          ? edge
          : near
            ? this.face
            : 0))

    if (
      (this.buffer > 0 || this.doubleBuffer > 0) &&
      (!this.dashTime || (this.grounded && !this.airDash)) &&
      !this.diving
    ) {
      const approaching = (top: number) =>
        this.vy >= 0 && this.y <= top && top - this.y <= (motion.groundRay + 0.1) * unit
      const closeToFloor =
        approaching(w.height) ||
        (this.dropTime <= 0 &&
          [-radius, radius].every((dx) =>
            w.platforms.some(
              (r) => this.x + dx >= r.left && this.x + dx <= r.right && approaching(r.top),
            ),
          ))
      if (closeToFloor) this.doubleBuffer = 0
      const wallJump = this.buffer > 0 && jumpSide
      const groundJump = this.buffer > 0 && this.grace > 0 && !this.recovering
      const airInput = !locked && !this.grounded && !this.wall && !this.detach && !closeToFloor
      const double =
        !wallJump &&
        !groundJump &&
        airInput &&
        (vertical !== 1 || dir !== 0) &&
        this.extraJump &&
        (p.has('jump') || this.doubleBuffer > 0)
      if (groundJump && !wallJump && vertical > 0 && this.grounded && this.y < w.height - 1) {
        this.dropTime = 0.16
        this.y += 2
        this.grace = this.buffer = this.doubleBuffer = 0
      } else if (wallJump || groundJump || double) {
        // HeroJump also accepts a dash and the sprint buffer just past a ledge.
        const launch =
          groundJump &&
          !wallJump &&
          (this.groundSprintAge < Infinity || this.dashTime > 0 || this.sprintLedge)
        this.stopTravel()
        if (launch) {
          this.dashTime = 0
          this.dashCooldown = 0.05
          this.sprintJump = this.face * motion.sprintJump * unit
          this.resumeSprint = true
        }
        if (wallJump) {
          this.wallJumpAge = 0
          this.face = this.kickDir = -wallJump
          this.wallLaunch = this.wall = 0
          this.detach = (motion.longLock + 1) * fixed
          this.recharge()
        }
        if (double) this.extraJump = false
        this.events.push(double ? 'double' : 'jump')
        this.doubleAge = double ? 0 : Infinity
        this.jumpAge = double ? Infinity : 0
        this.vy = double ? Math.min(this.vy, motion.doubleFallCap * unit) : -jumpSpeed
        this.buffer = this.doubleBuffer = this.grace = 0
        this.jumpHeld = !double
        if (!locked) this.attackTime = 0
      } else if (airInput && p.has('jump') && h.has('jump')) {
        // HeroController dispatches FLOAT from Jump.WasPressed after the
        // jump branches. Holding a consumed jump only affects air hang.
        this.glideRequested = true
        this.buffer = this.doubleBuffer = 0
        this.attackTime = 0
      }
    }
    if (p.has('dash') && !scramble && !locked && this.canDash && this.dashCooldown <= 0) {
      if (this.wall) this.face = -this.wall
      this.stopTravel()
      this.wall = 0
      this.airDash = !this.grounded
      this.dashTime = this.airDash ? motion.airTime : motion.groundTime
      this.detach = this.dashTime
      this.dashCooldown = motion.cooldown
      this.canDash = this.jumpHeld = false
      this.doubleAge = Infinity
      this.attackTime = 0
      this.events.push('dash')
    }
    if (
      this.attackQueue > 0 &&
      this.attackCooldown <= 0 &&
      !this.dashTime &&
      !this.attackTime &&
      !(vertical === 1 && this.recovering)
    ) {
      this.sprintJump = this.sprintCarry = 0
      this.resumeSprint = false
      this.sprintAirAge =
        this.rollAge =
        this.soarFallAge =
        this.recoveryAge =
        this.bounceAge =
          Infinity
      this.attackQueue = 0
      const dy = vertical > 0 && this.grounded ? 0 : vertical
      // Only successive normal slashes alternate. Turning left/right keeps the same attack type.
      const wallStrike = !!this.wall && !dy
      this.alt =
        !wallStrike &&
        !dy &&
        !this.wallStrike &&
        this.attackDir.y === 0 &&
        this.lastAttack <= hunter.recovery + hunter.reset + 1e-8 &&
        !this.alt
      if (wallStrike && this.vy > 0) this.vy = Math.min(5 * unit, this.vy / 2)
      if (this.wall && dy) {
        if (dy < 0) this.x -= this.wall * 0.8 * unit
        this.wall = 0
        this.detach = 0.15
      }
      this.attackDir = { x: dy ? 0 : this.wall ? -this.wall : this.face, y: dy }
      if (dy === 1) {
        this.diveEntry = {
          x: this.vx,
          y: clamp(this.vy, -hunter.anticClamp * unit, hunter.anticClamp * unit),
        }
        this.doubleAge = this.wallJumpAge = Infinity
        this.jumpHeld = false
        this.doubleBuffer = this.buffer = 0
      }
      this.wallStrike = wallStrike
      this.lastAttack = 0
      this.attackCooldown = Math.max(hunter.duration, hunter.cooldown)
      this.attackTime = hunter.duration
      this.glideRequested = false
      this.hit = false
      this.impacts.clear()
      this.lettersHit = 0
      this.events.push('attack')
    }
    if (
      !h.has('jump') &&
      this.jumpHeld &&
      (this.wallJumpAge < Infinity || this.jumpAge >= motion.minJumpSteps * fixed)
    ) {
      if (this.vy < 0) this.vy *= 0.5
      this.jumpHeld = false
    }
    this.floating = false
    if (this.dashTime > 0 || this.rolling) {
      const age = this.dashTime > 0 ? -this.dashTime : this.rollAge
      const speed =
        age <= -dt
          ? motion.dash
          : stepSpeed(age + fixed, motion.dash, motion.airSprint, motion.sprintChange)
      const remaining = Math.min(dt, motion.roll - age)
      this.vx = (this.face * speed * unit * remaining) / dt
      this.vy = 0
    } else if (this.diving) {
      if (this.attackAge + 1e-8 < hunter.antic) {
        const damping = fixedAverage(this.attackAge, (i) => hunter.anticDamping ** (i + 1))
        this.vx = this.diveEntry.x * damping
        this.vy = this.diveEntry.y * damping
      } else {
        // Keep the last fractional tick hittable without extending the thrust.
        const fraction = clamp((hunter.antic + thrustDuration - this.attackAge) / dt, 0, 1)
        this.vy = hunter.diveSpeed * unit * fraction
        this.vx = this.face * this.vy
      }
    } else if (this.wall) {
      this.moveOnWall(dir, vertical)
    } else {
      if (this.attackTime > 0 && this.attackDir.y === 1) {
        // FinishDownspike returns control with 10 units/s downward velocity.
        this.attackTime = 0
        this.recoveryAge = 0
        this.vy = 10 * unit
      }
      if (!this.grounded || !h.has('dash') || dir !== this.face) this.groundSprintAge = Infinity
      let speed = runSpeed
      if (this.grounded) {
        if (this.recovering) speed = 0
        else if (h.has('walk')) speed = walkSpeed
        else if (this.groundSprintAge < Infinity) {
          speed =
            stepSpeed(
              this.groundSprintAge + fixed,
              motion.dash,
              this.silkspeedActive ? anklets.speed : motion.sprint,
              motion.sprintChange,
            ) * unit
        }
      }
      if (this.detach > 0 && this.wallJumpAge < Infinity) {
        this.vx =
          this.kickDir *
          stepSpeed(
            this.wallJumpAge,
            motion.kickoff * unit,
            runSpeed,
            (motion.kickoff * unit - runSpeed) / motion.longLock,
          )
      } else if (this.sprintJump) {
        this.vx = this.sprintJump
      } else if (!this.grounded && this.airSprinting && (!dir || Math.sign(this.vx) === dir)) {
        // The first four roll frames lead into Sprint Air Loop while Dash stays down.
        const sign = Math.sign(this.vx) || this.face
        this.vx =
          this.rollAge < Infinity
            ? sign *
              unit *
              stepSpeed(this.rollAge + fixed, motion.dash, motion.airSprint, motion.sprintChange)
            : approach(this.vx, sign * airSprintSpeed, (motion.sprintChange * unit * dt) / fixed)
      } else {
        this.sprintAirAge = Infinity
        this.vx = dir ? dir * speed : this.sprintCarry
      }
      this.floating =
        this.vy >= 0 &&
        !this.grounded &&
        this.doubleAge >= 0.18 &&
        !this.attackTime &&
        !this.recovering &&
        (this.entering || this.glideRequested)
      if (this.floating) this.doubleAge = Infinity
      const limit = this.entering
        ? Math.max(170, (w.viewHeight ?? w.height) * 0.37)
        : this.floating
          ? motion.float * unit
          : motion.fallCap * unit
      const powered = motion.jumpSteps + 1
      if (this.bounceAge < Infinity && this.vy < 0)
        this.vy = riseVelocity(this.bounceAge - dt, jumpSpeed, powered - motion.bounceStart)
      else if (
        this.doubleAge + 1e-8 >= 0.1 &&
        this.doubleAge < Infinity &&
        (this.doubleAge < 0.18 || this.vy < 0)
      )
        this.vy = riseVelocity(this.doubleAge - 0.1, jumpSpeed * 1.1, 4)
      else if (this.jumpHeld && this.vy < 0)
        this.vy = riseVelocity(this.jumpAge, jumpSpeed, powered)
      else {
        // StartAirHang lightens the first descent while jump stays held.
        if (this.vy > 0 && !this.grounded && this.hangAge < 0) this.hangAge = 0
        let scale = 1
        if (this.hangAge >= 0) {
          this.hangAge = h.has('jump') ? this.hangAge + dt : Infinity
          scale = Math.min(1, motion.hangGravity + motion.hangAcceleration * this.hangAge)
        }
        const cap = this.airSprinting
          ? Math.min(limit, (10 + 20 * this.sprintAirAge) * unit)
          : limit
        this.vy = Math.min(cap, this.vy + gravity * scale * dt)
      }
    }
    const climbing = this.wall && this.vy < 0 && this.imageSide(w, this.wall)
    if (climbing && this.y <= climbing.top + clamber.up * unit) {
      const corner = { x: climbing.x, y: climbing.top }
      if (ledge(w, this.y, this.wall, corner, unit)) {
        this.startMantle(w, corner, this.wall)
        p.clear()
        return
      }
    }
    const previousX = this.x
    this.x = clamp(this.x + this.vx * dt, radius, w.width - radius)
    this.y += this.vy * dt
    const toward = dir || (h.has('dash') ? Math.sign(this.vx) : 0)
    if (
      toward &&
      this.grace <= 0 &&
      !this.grounded &&
      !this.wall &&
      !this.attackTime &&
      !this.recovering &&
      this.doubleAge >= 0.18 &&
      this.dropTime <= 0 &&
      this.detach <= 0 &&
      this.vy > -clamber.maxRise * unit &&
      this.y < w.height
    ) {
      const corner = findCorner(
        w,
        { x: previousX, y: this.y },
        toward,
        (this.x - previousX) * toward + clamber.near * unit,
        unit,
      )
      if (corner && oldY > corner.y && corner.x >= radius && corner.x <= w.width - radius) {
        this.startMantle(w, corner, toward)
        p.clear()
        return
      }
    }
    const approachSpeed = Math.abs(this.vx)
    const move = Math.sign(this.x - previousX)
    const obstacleHit = move && this.imageSide(w, move, Math.abs(this.x - previousX), previousX)
    if (obstacleHit) {
      this.x = clamp(obstacleHit.x - move * radius, radius, w.width - radius)
      this.vx = 0
    }
    const side = this.edge(w)
    if (!side || (this.y >= w.height && this.vy >= 0)) this.wall = 0
    if (side && !this.wall && !this.diving && dir !== -side) {
      // Trigger once on arrival, including an airborne sprint from a platform.
      const dashIntoWall =
        dir === side &&
        (this.dashTime > 0 ||
          this.rolling ||
          (!edge &&
            ((this.grounded && approachSpeed >= runSpeed) ||
              this.airSprinting ||
              this.sprintJump !== 0)))
      const fallingIntoWall =
        dir === side &&
        this.vy >= 0 &&
        !this.grounded &&
        this.y < w.height &&
        !this.attackTime &&
        this.doubleAge >= 0.18
      if (dashIntoWall || (this.detach <= 0 && (climb || fallingIntoWall))) {
        const shuttle = this.sprintJump !== 0
        this.catchWall(side)
        this.detach = 0
        if (shuttle) this.launchOnWall()
        else if (dashIntoWall) this.scrambleTime = 0.35
      }
    }
    if (!this.entering && this.y < body && this.vy < 0) {
      this.y = Math.min(oldY, body)
      this.vy = 0
    }
    // Resolve the active needle before landing. A hit can rebound even when
    // the feet would cross the breakable surface on this same tick.
    if (this.strikeActive) {
      onStrike?.()
      if (!this.impacts.size && this.strikeActive) {
        const { x, y, radius: r } = this.strike()
        const { x: dx, y: dy } = this.attackDir
        const horizontal = dx < 0 ? x - r <= 0 : dx > 0 && x + r >= w.width
        const overhead =
          dy < 0 &&
          (y - r <= 0 ||
            w.ceilings?.some(
              (s) => s.top <= this.y && s.top >= y - r && x >= s.left && x <= s.right,
            ))
        const floorHit =
          dy > 0 &&
          (y + r >= w.height ||
            w.platforms.some((s) => oldY <= s.top && y + r >= s.top && x >= s.left && x <= s.right))
        if (horizontal || overhead || floorHit) this.impact()
      }
    }
    // FallCheck starts rumbling only after sustained terminal velocity.
    if (!this.grounded && !this.wall && !this.floating && this.vy >= motion.fallCap * unit)
      this.terminalTime += dt
    else this.terminalTime = 0
    // One-way platforms only catch the feet when descending across the top.
    const floor = this.floorAt(w, oldY)
    const landed = this.y >= floor && this.vy >= 0 && !this.wall && this.doubleAge >= 0.18
    if (landed) {
      this.dropTime = 0
      if (this.diving) {
        this.attackTime = 0
        this.recoveryAge = 0
      }
      if (
        !this.grounded &&
        h.has('dash') &&
        dir === this.face &&
        (this.resumeSprint || this.airSprinting || this.rollAge < Infinity)
      ) {
        this.groundSprintAge = motion.roll
      }
      this.sprintJump = this.sprintCarry = 0
      this.resumeSprint = false
      this.rollAge = this.sprintAirAge = Infinity
      this.hangAge = -1
      if (this.rumbling) this.events.push('hardLand')
      else if (!this.grounded && this.vy > 70) this.events.push('land')
      this.terminalTime = 0
      this.recharge()
      this.entering = false
      this.floating = false
      this.y = floor
      this.vy = 0
      this.jumpHeld = false
      this.doubleAge = Infinity
      this.bounceAge = Infinity
    } else if (this.y >= w.height) {
      this.y = w.height
      this.vy = Math.min(0, this.vy)
    }
    if (
      this.grounded &&
      !landed &&
      !this.sprintJump &&
      !this.wall &&
      !this.dashTime &&
      h.has('dash') &&
      Math.abs(this.vx) >= sprintSpeed
    ) {
      // The ground-only boost cannot carry into the air sprint.
      if (this.silkspeedActive) this.vx = Math.sign(this.vx) * sprintSpeed
      this.sprintAirAge = 0
      this.sprintLedge = true
    }
    // Resolve a taunt after movement. Climbing or starting a queued action on
    // this tick must not leave a ground-only pose playing in the air.
    if (!landed || this.attackTime || this.dashTime || this.recovering) this.tauntTime = 0
    else if (p.has('taunt') && !dir && !this.tauntTime && !p.has('jump') && !p.has('clawline')) {
      this.tauntTime = 23 / 24
      this.events.push('taunt')
    }
    this.grounded = landed
    p.clear()
  }
}
