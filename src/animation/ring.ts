import type { Controller } from '../controller.ts'
import { clips } from './clips.ts'

type Direction = NonNullable<Controller['carry']>
// Knight.json gives the sequence and holds. Rates and loop points are web
// playback choices. The grab, rail and turn have doubled idle samples.
const playback = {
  ringGrab: [24, 10],
  ringRail: [24, 8],
  ringTurn: [24, 4],
  ringDrop: [12, 4],
  ringLookUp: [12, 1],
  ringLookDown: [12, 1],
  ringLookUpEnd: [12, 1],
  ringLookDownEnd: [12, 1],
} as const

export class RingAnimation {
  private clip: keyof typeof playback = 'ringGrab'
  private face = 1
  private since = 0

  start(face: number) {
    this.face = face
    this.clip = 'ringGrab'
    this.since = 0
  }
  sample(direction: Direction, face: number, age: number) {
    // Both entries start with the same six frames. Keep the needle steady
    // as the sprite origin changes from an airborne pose to the ring pivot.
    const entry = Math.floor(age * 24)
    if (entry < 6) {
      this.face = face
      return { body: clips.ringGrab[entry], offsetY: [0, -18, -40, -60, -74, -82][entry] }
    }
    const previous = this.clip
    if (this.face !== face) {
      this.face = face
      this.clip = 'ringTurn'
    } else if (previous !== 'ringTurn' || age - this.since >= 4 / 24) {
      if (direction === 'rail') this.clip = 'ringRail'
      else if (direction === 'up') this.clip = 'ringLookUp'
      else if (direction === 'down') this.clip = 'ringLookDown'
      else if (previous === 'ringLookUp') this.clip = 'ringLookUpEnd'
      else if (previous === 'ringLookDown') this.clip = 'ringLookDownEnd'
      else if (previous === 'ringRail') this.clip = 'ringDrop'
    }
    if (previous !== this.clip) this.since = age
    const ids = clips[this.clip]
    const [fps, loop] = playback[this.clip]
    const index = Math.floor((age - this.since) * fps) + (this.clip === 'ringRail' ? 6 : 0)
    const body = ids[index] ?? ids[loop + ((index - loop) % (ids.length - loop))]
    return { body, offsetY: -82 }
  }
}
