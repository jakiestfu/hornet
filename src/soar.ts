import { clips } from './clips.ts'
import { throwAt, type Controller } from './controller.ts'

type Soar = Extract<Controller['cast'], { kind: 'soar' }>

// Use the existing web pull cadence for the throw and cloak. Unity's
// serialized clip rates aren't in Assembly-CSharp. The epsilon keeps exact
// 120 Hz tick boundaries from falling a frame behind after subtraction.
const sample = (elapsed: number, fps: number) => Math.floor(elapsed * fps + 1e-8)
const bodyFps = 24
const threadFps = 30

export function soarBodyFrame({ age, hitAt, reelAt }: Soar) {
  const { soarAntic, soarThrow, soarThrowWait, soarJumpAntic, soarLoop } = clips
  if (age < throwAt) return soarAntic[Math.floor((age / throwAt) * soarAntic.length)]
  if (age < hitAt) {
    const i = sample(age - throwAt, bodyFps)
    if (i < soarThrow.length) return soarThrow[i]
    return soarThrowWait[(i - soarThrow.length) % soarThrowWait.length]
  }
  // Contact interrupts even a short throw. Only the launch crouch plays
  // during the fixed impact delay, before the controller moves the body.
  if (age < reelAt) {
    const progress = (age - hitAt) / (reelAt - hitAt)
    return soarJumpAntic[Math.floor(progress * soarJumpAntic.length)]
  }
  return soarLoop[sample(age - reelAt, bodyFps) % soarLoop.length]
}

export function soarThreadFrame({ age, reelAt }: Soar) {
  const { soarCast, soarTrail } = clips
  const i = sample(age - throwAt, threadFps)
  if (age < reelAt && i < soarCast.length) return soarCast[i]
  const loopAt = Math.min(throwAt + soarCast.length / threadFps, reelAt)
  return soarTrail[sample(age - loopAt, threadFps) % soarTrail.length]
}
