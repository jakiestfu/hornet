import { clips } from './clips.ts'
import { soarDelay, soarBodyFps as bodyFps, type Controller } from '../controller.ts'

type Soar = Extract<Controller['cast'], { kind: 'soar' }>

// Use the existing web pull cadence for the throw and cloak. Unity's
// serialized clip rates aren't in Assembly-CSharp. The epsilon keeps exact
// 120 Hz tick boundaries from falling a frame behind after subtraction.
const sample = (elapsed: number, fps: number) => Math.floor(elapsed * fps + 1e-8)
const threadFps = 30

// Knight.json provides the ordered frames, but omits tk2d loopStart.
// The first three poses plant the needle. Only the last three share its
// planted position.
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

export function soarBodyFrame({ age, throwAt, cancelAt, hitAt, reelAt, wait, recall }: Soar) {
  const { soarAntic, soarThrow, soarThrowWait, soarJumpAntic, soarLoop } = clips
  if (recall?.caught !== undefined) {
    const i = sample(age - recall.caught, bodyFps)
    return clips.soarLoopCancel[Math.min(i, clips.soarLoopCancel.length - 1)]
  }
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
