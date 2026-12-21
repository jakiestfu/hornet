export const step = 1 / 120
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const approach = (v: number, to: number, delta: number) => v + clamp(to - v, -delta, delta)
export const radius = 21,
  body = 112
export const unit = 32
// The web controller throws immediately after Start Delay and Ground Charge.
export const soarDelay = 0.15
export const soarReadyAt = soarDelay + 0.8
// The body and roof rates are estimates, see SOURCES.md.
export const soarBodyFps = 24
export const soarCancelDelay = 0.2
export const updraftExitSpeed = 20 * unit
export const needleSpeed = 150 * unit,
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
export const jumpQueue = motion.jumpQueueSteps * fixed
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
export const runSpeed = motion.run * unit,
  walkSpeed = motion.walk * unit,
  sprintSpeed = motion.sprint * unit,
  airSprintSpeed = motion.airSprint * unit

// Integrate piecewise-constant Unity velocities across a browser tick, including
// ticks straddling a 20 ms boundary. This avoids rounding each step to 25 ms.
export function stepSpeed(age: number, start: number, target: number, decrement: number) {
  const i = Math.floor(age / fixed + 1e-8)
  const a = Math.max(target, start - i * decrement)
  const b = Math.max(target, start - (i + 1) * decrement)
  return a + (b - a) * clamp((age + step - (i + 1) * fixed) / step, 0, 1)
}

// Integrate the two source intervals a browser tick can overlap. Gravity
// applies after Jump sets velocity, including the first powered interval.
export function fixedAverage(age: number, value: (i: number) => number) {
  const i = Math.floor(age / fixed + 1e-8)
  const overlap = clamp((age + step - (i + 1) * fixed) / step, 0, 1)
  return value(i) * (1 - overlap) + value(i + 1) * overlap
}
export function riseVelocity(age: number, speed: number, powered: number) {
  return fixedAverage(age, (i) => gravity * fixed * Math.max(1, i - powered + 2) - speed)
}

export const gravity = motion.gravity * unit,
  jumpSpeed = motion.jump * unit
