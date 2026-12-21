import { clips } from './clips.ts'
import { soarReadyAt, soarDelay, soarBodyFps as bodyFps, type Controller } from '../controller.ts'

type Soar = Extract<Controller['cast'], { kind: 'soar' }>

// Use the existing web pull cadence for the throw and cloak. Unity's
// serialized clip rates aren't in Assembly-CSharp. The epsilon keeps exact
// 120 Hz tick boundaries from falling a frame behind after subtraction.
const sample = (elapsed: number, fps: number) => Math.floor(elapsed * fps + 1e-8)
const threadFps = 30

// Knight.json provides the ordered frames, but omits tk2d loopStart.
// The first three poses plant the needle. Only the last three share its
// planted position. Both Antic clips keep playing through Ground Charged.
function chargeFrame(ids: readonly number[], elapsed: number) {
  const i = sample(elapsed, bodyFps)
  return ids[i < 3 ? i : 3 + ((i - 3) % (ids.length - 3))]
}

export function soarChargeFrame({ age, throwAt, cancelAt }: Soar) {
  if (age < soarDelay) return 0
  const end = Math.min(cancelAt, throwAt)
  if (age >= end) return clips.soarChargeEnd[sample(age - end, bodyFps)] ?? 0
  // The effect has three blank lead-in frames, then the visible silk.
  return chargeFrame(clips.soarCharge, age - soarDelay)
}

// SpriteFlash.FlashingSuperDashHandled and the linear ramps in FlashRoutine.
export const readyFlash = { amount: 0.7, up: 0.1, hold: 0.01, down: 0.1 }
export function soarFlash({ age, throwAt, cancelAt }: Soar, reducedMotion = false) {
  if (age + 1e-8 < soarReadyAt || age >= Math.min(throwAt, cancelAt)) return 0
  const { amount, up, hold, down } = readyFlash
  if (reducedMotion) return amount / 2
  const period = up + hold + down
  const phase = Math.max(0, age - soarReadyAt) % period
  return amount * Math.min(1, phase / up, (period - phase) / down)
}

export function soarBodyFrame({ age, throwAt, cancelAt, hitAt, reelAt, wait }: Soar) {
  const { soarAntic, soarThrow, soarThrowWait, soarJumpAntic, soarLoop } = clips
  if (age >= cancelAt) return clips.soarCancel[sample(age - cancelAt, bodyFps)]
  if (age < soarDelay) return clips.idle[0]
  if (age < throwAt) return chargeFrame(soarAntic, age - soarDelay)
  if (age < hitAt + wait) {
    const i = sample(age - throwAt, bodyFps)
    if (i < soarThrow.length) return soarThrow[i]
    return soarThrowWait[(i - soarThrow.length) % soarThrowWait.length]
  }
  // Throw Wait checks visibility once when the needle sticks.
  if (age < reelAt) {
    const i = sample(age - hitAt - wait, bodyFps)
    return soarJumpAntic[Math.min(i, soarJumpAntic.length - 1)]
  }
  return soarLoop[sample(age - reelAt, bodyFps) % soarLoop.length]
}

export function soarThreadFrame({ age, throwAt, reelAt }: Soar) {
  const { soarCast, soarTrail } = clips
  if (age < throwAt) return 0
  const i = sample(age - throwAt, threadFps)
  if (age < reelAt && i < soarCast.length) return soarCast[i]
  const loopAt = Math.min(throwAt + soarCast.length / threadFps, reelAt)
  return soarTrail[sample(age - loopAt, threadFps) % soarTrail.length]
}
