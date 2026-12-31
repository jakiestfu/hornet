import { selectPose } from './animation/pose.ts'
import { beginBind, advanceBind, type Bind, type Vitals } from './physics/bind.ts'
import { aimSoar, aimClawline, advanceCast, rescaleNeedle } from './physics/casts.ts'
import { approachingFloor, floorAt, hitsSurface, imageSide, wallSide } from './physics/surfaces.ts'
import { clamber, findCorner, ledge, advanceMantle, type Mantle } from './physics/ledge.ts'
import type { Action, Cast, Effect, Impact, Point, World } from './physics/types.ts'
import {
  approach,
  body,
  clamp,
  fastBind,
  fixed,
  gravity,
  hunter,
  jumpQueue,
  jumpSpeed,
  updraftExitSpeed,
  motion,
  anklets,
  apexHold,
  soarReach,
  radius,
  step,
  unit,
  stepSpeed,
  thrustDuration,
  fixedAverage,
  riseVelocity,
  runSpeed,
  walkSpeed,
  sprintSpeed,
  airSprintSpeed,
} from './physics/motion.ts'
export type { Action, Effect, Impact, Point, World, ImageWall, Surface } from './physics/types.ts'
export {
  step,
  clamp,
  radius,
  body,
  unit,
  soarDelay,
  soarReadyAt,
  soarBodyFps,
  fixed,
  fastBind,
  motion,
  anklets,
  apexHold,
  soarReach,
  soarLookahead,
  hunter,
  thrustDuration,
} from './physics/motion.ts'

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
  carry: 'hold' | 'rail' | 'up' | 'down' | null = null
  entering = true
  extraJump = true
  canDash = true
  canSoar = true
  dashTime = 0
  attackTime = 0
  attackDir: Point = { x: 1, y: 0 }
  // Only one ability can own movement. Keep the individual read accessors for embeds.
  private ability: Cast | Mantle | Bind | null = null
  get cast() {
    return this.ability?.kind === 'soar' || this.ability?.kind === 'clawline' ? this.ability : null
  }
  get binding() {
    return this.ability?.kind === 'bind' ? this.ability : null
  }
  get mantle() {
    return this.ability?.kind === 'mantle' ? this.ability : null
  }
  mantleLandAge = Infinity
  // Embeds with combat can supply their own live counters. The playground is free practice.
  vitals?: Vitals
  held = new Set<Action>()
  pressed = new Set<Action>()
  events: Effect[] = []
  tauntTime = 0
  alt = false
  airDash = false
  wallStrike = false
  soarFallAge = Infinity
  doubleAge = Infinity
  private bounceSpeed = jumpSpeed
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
    return selectPose(this)
  }
  private resetMotion() {
    Object.assign(this, new Controller(), {
      clingGrip: this.clingGrip,
      silkspeedAnklets: this.silkspeedAnklets,
      vitals: this.vitals,
    })
  }
  pickUp() {
    // Cancel active abilities without refilling air moves or changing tools.
    const { x, y, face, canDash, canSoar, extraJump } = this
    this.resetMotion()
    Object.assign(this, { x, y, face, canDash, canSoar, extraJump })
    this.entering = false
    this.carry = 'hold'
  }
  reset(world: World) {
    this.resetMotion()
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
        // The horizontal contact strip has no extra reach below the needle.
        // Approximate its width with the body diameter until we have the polygon.
        halfWidth: radius,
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
    this.beginRebound(jumpSpeed)
    this.events.push('pogo')
  }
  private beginRebound(speed: number) {
    this.bounceSpeed = speed
    this.vy = -speed
    this.hangAge = -1
    this.vx = 0
    this.attackTime = this.buffer = this.doubleBuffer = 0
    this.bounceAge = this.recoveryAge = 0
    this.jumpHeld = false
    this.recharge()
  }
  private startCast(w: World, soar: boolean) {
    if (soar) {
      this.ability = aimSoar(w, this)
      this.canSoar = false
      this.events.push('soar')
    } else {
      if (this.wall) this.face = -this.wall
      if (this.grounded) this.y -= 0.25 * unit
      this.ability = aimClawline(w, this)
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
    rescaleNeedle(this.cast, k)
  }
  private startBind() {
    const sprinting = this.grounded && this.groundSprintAge < Infinity
    this.ability = beginBind(this, sprinting, this.sprintJump !== 0, this.jumpAge)
    this.stopTravel()
    this.wall = this.tauntTime = this.attackTime = this.terminalTime = this.wallLaunch = 0
    this.floating = this.jumpHeld = false
    this.doubleAge = this.hangAge = Infinity
  }
  private startMantle(w: World, corner: Point, dir: number) {
    this.stopTravel()
    this.wall = this.wallLaunch = 0
    this.face = dir
    this.x = clamp(corner.x - dir * (clamber.near * unit - 0.5), radius, w.width - radius)
    this.ability = { kind: 'mantle', age: 0, corner, start: { x: this.x, y: this.y } }
    this.vx = this.vy = this.dashTime = this.terminalTime = 0
    this.buffer = this.doubleBuffer = this.grace = 0
    this.doubleAge = this.jumpAge = Infinity
    this.hangAge = -1
    this.grounded = this.floating = this.jumpHeld = false
    this.entering = false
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
    const wasLocked = this.gripping && this.vy === 0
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
      if (!wasLocked && this.vy === 0) this.events.push('wallGrip')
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
  // Preserve the source order. In particular a cast consumes the frame before a
  // jump, and a pogo can replace a landing on the same simulation tick.
  tick(w: World, onStrike?: () => void) {
    const dir = Number(this.held.has('right')) - Number(this.held.has('left'))
    const vertical = Number(this.held.has('down')) - Number(this.held.has('up'))
    this.advancePlayer(w, dir, vertical, onStrike)
    this.pressed.clear()
  }

  private advancePlayer(w: World, dir: number, vertical: number, onStrike?: () => void) {
    if (this.diving && this.strikeActive) {
      const { x, y } = this.strike()
      this.previousTip = { x, y }
    } else this.previousTip = this.diving ? { x: this.x, y: this.y } : undefined
    const oldY = this.y
    this.updateTimers(dir)
    const locked = this.diving || (this.attackTime > 0 && this.attackAge + 1e-8 < hunter.recovery)
    if (this.advanceAbility(w, locked)) return
    if (this.grounded || this.wall) this.recharge()
    this.updateFacing(dir)
    const edge = wallSide(w, this)
    this.checkWallRelease(dir, edge)
    const scramble =
      !locked && !!edge && dir === edge && this.pressed.has('dash') && this.detach <= 0
    const climb = vertical < 0 && (!!this.wall || this.grounded || this.vy >= 0)
    if (!this.diving && edge && this.detach <= 0 && dir !== -edge && (climb || scramble)) {
      this.catchWall(edge)
      if (scramble) this.scrambleTime = 0.35
    }
    const wantSoar = this.pressed.has('clawline') && vertical > 0 && !dir && this.grounded
    const beginSoar = wantSoar && this.canSoar && this.y > soarReach
    const beginClaw = !wantSoar && this.pressed.has('clawline') && this.clawCooldown <= 0
    if ((beginSoar || beginClaw) && !this.dashTime && !locked) {
      this.startCast(w, beginSoar)
      return
    }

    this.tryJump(w, dir, vertical, edge, locked)
    if (!scramble && !locked) this.tryDash()
    this.tryAttack(vertical)
    this.updateVelocity(w, dir, vertical)
    const previousX = this.x
    if (this.moveAndCheckMantle(w, dir, oldY, previousX)) return
    this.resolveWalls(w, dir, edge, climb, oldY, previousX)
    this.resolveStrike(w, oldY, onStrike)
    this.resolveLanding(w, dir, oldY)
  }

  private updateTimers(dir: number) {
    const h = this.held,
      p = this.pressed
    // Action timers advance independently of rendering. A buffered jump survives a short landing delay.
    this.mantleLandAge += step
    this.rollAge += step
    this.groundSprintAge += step
    // Track elapsed sprint time across short interruptions, including casts.
    if (this.vitals && this.silkspeedActive) {
      this.sprintPause = 0
      this.silkSpentTime += step
      if (this.silkSpentTime + 1e-8 >= anklets.silkSeconds) {
        this.vitals.silk--
        this.silkSpentTime = 0
      }
    } else {
      this.sprintPause += step
      if (!this.silkspeedAnklets || this.sprintPause + 1e-8 >= anklets.pauseSeconds)
        this.silkSpentTime = 0
    }
    this.recoveryAge += step
    if (!this.recovering) this.recoveryAge = Infinity
    if (this.dashTime > 0) {
      this.dashTime -= step
      if (this.dashTime < 1e-8) {
        // FinishedDashing sends TRY SPRINT even when the button has been released.
        if (!this.grounded) {
          this.rollAge = Math.max(0, -this.dashTime)
          if (h.has('dash')) this.sprintAirAge = this.rollAge - step
        } else if (h.has('dash') && dir === this.face) this.groundSprintAge = 0
        this.dashTime = 0
      }
    }
    this.attackTime = this.attackTime <= step + 1e-8 ? 0 : this.attackTime - step
    this.jumpAge += step
    this.doubleAge += step
    this.bounceAge += step
    this.detach -= step
    this.wallJumpAge += step
    if (
      this.wallJumpAge < Infinity &&
      this.wallJumpAge + 1e-8 >= motion.shortLock * fixed &&
      dir === -this.kickDir
    )
      this.detach = 0
    if (this.detach < 1e-8) this.detach = 0
    this.tauntTime = Math.max(0, this.tauntTime - step)
    if (dir || p.has('attack') || p.has('jump') || p.has('dash') || p.has('clawline'))
      this.tauntTime = 0
    this.attackCooldown -= step
    this.attackQueue = p.has('attack')
      ? hunter.buffer
      : h.has('attack')
        ? this.attackQueue - step
        : 0
    this.sprintAirAge += step
    if (!h.has('dash')) this.sprintAirAge = Infinity
    this.lastAttack += step
    this.soarFallAge += step
    this.scrambleTime -= step
    this.gripCooldown -= step
    this.dropTime -= step
    this.dashCooldown -= step
    this.clawCooldown -= step
    if (!h.has('jump') || p.has('jump') || this.grounded || this.wall) this.glideRequested = false
    this.buffer = p.has('jump') ? jumpQueue : h.has('jump') ? this.buffer - step : 0
    this.doubleBuffer =
      p.has('jump') && !this.jumpHeld && !this.detach && !this.cast && !this.diving
        ? motion.doubleQueueSteps * fixed
        : h.has('jump')
          ? this.doubleBuffer - step
          : 0
    this.grace = this.grounded ? motion.ledgeSteps * fixed : this.grace - step
    if (this.grounded || this.grace <= 0) this.sprintLedge = false
  }

  private advanceAbility(w: World, locked: boolean) {
    const p = this.pressed
    const ability = this.ability
    if (ability?.kind === 'mantle') {
      if (p.has('jump')) {
        this.ability = null
        this.grace = jumpQueue
        this.recharge()
      } else {
        const result = advanceMantle(w, this, ability)
        if (result !== 'active') this.ability = null
        if (result === 'landed') {
          this.mantleLandAge = 0
          this.grounded = true
          this.recharge()
        }
        return true
      }
    }
    if (ability?.kind === 'soar' || ability?.kind === 'clawline') {
      this.buffer = this.doubleBuffer = 0
      const result = advanceCast(w, this, ability, this.held.has('clawline'), p.has('jump'))
      if (result === 'rebound') this.beginRebound(updraftExitSpeed)
      if (result !== 'active') this.ability = null
      if (result === 'mantle') this.startMantle(w, ability.tip, this.face)
      if (result === 'wall') {
        const side = wallSide(w, this)
        if (side) this.catchWall(side)
      }
      return true
    }
    if (
      !this.ability &&
      p.has('bind') &&
      !this.dashTime &&
      !locked &&
      (!this.vitals || this.vitals.silk >= fastBind.cost)
    )
      this.startBind()
    if (this.ability?.kind === 'bind') {
      this.buffer = this.doubleBuffer = this.attackQueue = 0
      const wasGrounded = this.grounded
      if (!advanceBind(w, this, this.ability, this.dropTime)) this.ability = null
      if (!wasGrounded && this.grounded) this.recharge()
      return true
    }
    if (
      this.holdingApex &&
      !p.has('jump') &&
      !p.has('dash') &&
      !p.has('attack') &&
      !p.has('clawline')
    ) {
      this.vx = this.vy = 0
      return true
    }
    return false
  }

  private updateFacing(dir: number) {
    const h = this.held
    // HeroController.ShuttleCockCancel and Move. Held direction overrides
    // residual velocity, and turning removes it entirely.
    if (this.sprintJump && this.vy > 0) {
      this.sprintCarry = this.sprintJump
      this.sprintJump = 0
      if (h.has('dash')) this.sprintAirAge = 0
    }
    this.sprintCarry *= 1 - 5 * step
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
  }

  private checkWallRelease(dir: number, edge: number) {
    this.awayTime = this.wall && dir === -this.wall ? this.awayTime + step : 0
    if (
      this.wall &&
      this.buffer <= 0 &&
      (this.awayTime >= motion.wallAwaySteps * fixed ||
        (this.pressed.has('down') && dir !== this.wall) ||
        edge !== this.wall)
    ) {
      this.wall = 0
      this.wallLaunch = 0
    }
  }

  private tryJump(w: World, dir: number, vertical: number, edge: number, locked: boolean) {
    const h = this.held,
      p = this.pressed
    // IsFacingNearWall casts from the actor center, not the wall-facing edge.
    const reach = motion.brollyRay * unit
    const obstacle = imageSide(w, this, this.face, reach)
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
      const closeToFloor = approachingFloor(w, this, this.dropTime)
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
  }

  private tryDash() {
    if (this.pressed.has('dash') && this.canDash && this.dashCooldown <= 0) {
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
  }

  private tryAttack(vertical: number) {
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
  }

  private updateVelocity(w: World, dir: number, vertical: number) {
    if (
      !this.held.has('jump') &&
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
        age <= -step
          ? motion.dash
          : stepSpeed(age + fixed, motion.dash, motion.airSprint, motion.sprintChange)
      const remaining = Math.min(step, motion.roll - age)
      this.vx = (this.face * speed * unit * remaining) / step
      this.vy = 0
    } else if (this.diving) {
      if (this.attackAge + 1e-8 < hunter.antic) {
        const damping = fixedAverage(this.attackAge, (i) => hunter.anticDamping ** (i + 1))
        this.vx = this.diveEntry.x * damping
        this.vy = this.diveEntry.y * damping
      } else {
        // Keep the last fractional tick hittable without extending the thrust.
        const fraction = clamp((hunter.antic + thrustDuration - this.attackAge) / step, 0, 1)
        this.vy = hunter.diveSpeed * unit * fraction
        this.vx = this.face * this.vy
      }
    } else if (this.wall) {
      this.moveOnWall(dir, vertical)
    } else {
      this.updateHorizontalSpeed(dir)
      this.updateVerticalSpeed(w)
    }
  }

  private updateHorizontalSpeed(dir: number) {
    const h = this.held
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
          : approach(this.vx, sign * airSprintSpeed, (motion.sprintChange * unit * step) / fixed)
    } else {
      this.sprintAirAge = Infinity
      this.vx = dir ? dir * speed : this.sprintCarry
    }
  }

  private updateVerticalSpeed(w: World) {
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
      this.vy = riseVelocity(this.bounceAge - step, this.bounceSpeed, powered - motion.bounceStart)
    else if (
      this.doubleAge + 1e-8 >= 0.1 &&
      this.doubleAge < Infinity &&
      (this.doubleAge < 0.18 || this.vy < 0)
    )
      this.vy = riseVelocity(this.doubleAge - 0.1, jumpSpeed * 1.1, 4)
    else if (this.jumpHeld && this.vy < 0) this.vy = riseVelocity(this.jumpAge, jumpSpeed, powered)
    else {
      // StartAirHang lightens the first descent while jump stays held.
      if (this.vy > 0 && !this.grounded && this.hangAge < 0) this.hangAge = 0
      let scale = 1
      if (this.hangAge >= 0) {
        this.hangAge = this.held.has('jump') ? this.hangAge + step : Infinity
        scale = Math.min(1, motion.hangGravity + motion.hangAcceleration * this.hangAge)
      }
      const cap = this.airSprinting ? Math.min(limit, (10 + 20 * this.sprintAirAge) * unit) : limit
      this.vy = Math.min(cap, this.vy + gravity * scale * step)
    }
  }

  private moveAndCheckMantle(w: World, dir: number, oldY: number, previousX: number) {
    const climbing = this.wall && this.vy < 0 && imageSide(w, this, this.wall)
    if (climbing && this.y <= climbing.top + clamber.up * unit) {
      const corner = { x: climbing.x, y: climbing.top }
      if (ledge(w, this.y, this.wall, corner, unit)) {
        this.startMantle(w, corner, this.wall)
        return true
      }
    }
    this.x = clamp(this.x + this.vx * step, radius, w.width - radius)
    this.y += this.vy * step
    const toward = dir || (this.held.has('dash') ? Math.sign(this.vx) : 0)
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
        return true
      }
    }
    return false
  }

  private resolveWalls(
    w: World,
    dir: number,
    edge: number,
    climb: boolean,
    oldY: number,
    previousX: number,
  ) {
    const approachSpeed = Math.abs(this.vx)
    const move = Math.sign(this.x - previousX)
    const obstacleHit = move && imageSide(w, this, move, Math.abs(this.x - previousX), previousX)
    if (obstacleHit) {
      this.x = clamp(obstacleHit.x - move * radius, radius, w.width - radius)
      this.vx = 0
    }
    const side = wallSide(w, this)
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
  }

  private resolveStrike(w: World, oldY: number, onStrike?: () => void) {
    // Resolve the active needle before landing. A hit can rebound even when
    // the feet would cross the breakable surface on this same tick.
    if (this.strikeActive) {
      onStrike?.()
      if (!this.impacts.size && this.strikeActive) {
        if (hitsSurface(w, this.strike(), this.attackDir, this.y, oldY)) this.impact()
      }
    }
  }

  private resolveLanding(w: World, dir: number, oldY: number) {
    const h = this.held,
      p = this.pressed
    // FallCheck starts rumbling only after sustained terminal velocity.
    if (!this.grounded && !this.wall && !this.floating && this.vy >= motion.fallCap * unit)
      this.terminalTime += step
    else this.terminalTime = 0
    // One-way platforms only catch the feet when descending across the top.
    const floor = floorAt(w, this, oldY, this.dropTime)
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
  }
}
