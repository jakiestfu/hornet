import { clips } from './clips.ts'
import { soarDelay, soarBodyFps as bodyFps, type Controller } from './controller.ts'

type Soar = Extract<Controller['cast'], { kind: 'soar' }>

// Use the existing web pull cadence for the throw and cloak. Unity's
// serialized clip rates aren't in Assembly-CSharp. The epsilon keeps exact
// 120 Hz tick boundaries from falling a frame behind after subtraction.
const sample = (elapsed: number, fps: number) => Math.floor(elapsed * fps + 1e-8)
const threadFps = 30

export function soarBodyFrame({ age, throwAt, cancelAt, hitAt, reelAt, wait }: Soar) {
  const { soarAntic, soarThrow, soarThrowWait, soarJumpAntic, soarLoop } = clips
  if (age >= cancelAt) return clips.soarCancel[sample(age - cancelAt, bodyFps)]
  if (age < soarDelay) return clips.idle[0]
  if (age < throwAt)
    return soarAntic[Math.min(sample(age - soarDelay, bodyFps), soarAntic.length - 1)]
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
