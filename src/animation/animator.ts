import type { Controller } from '../controller.ts'
import { apexHold, soarReach, fastBind, hunter } from '../physics/motion.ts'
import { ReboundPicker, reboundClips, reboundPlaying } from './rebound.ts'
import { clips } from './clips.ts'
import { soarBodyFrame, soarChargeFrame } from './soar.ts'
import { RingAnimation } from './ring.ts'

type Clip = keyof typeof clips

export function frame(name: Clip, time: number, fps: number, loop?: number) {
  const ids = clips[name]
  const i = Math.max(0, Math.floor(time * fps))
  if (i < ids.length) return ids[i]
  return loop === undefined ? ids[ids.length - 1] : ids[loop + ((i - loop) % (ids.length - loop))]
}

type SpriteFrame = {
  body: number
  planted?: boolean
  offsetY?: number
  effect?: number
  silk?: number
  mirrorSilk?: boolean
}

// Crown offsets measured from the first opaque row of each supplied frame.
const crown: Record<number, number> = { 413: 79.25, 379: 84, 415: 87, 395: 87.25, 403: 84.75 }

function attackFrame(m: Controller): SpriteFrame {
  const a = m.attackAge
  if (m.wallStrike) return { body: frame('wall', a, 16), effect: frame('wallFx', a, 16) }
  if (m.attackDir.y === 1) {
    if (a + 1e-8 < hunter.antic) return { body: clips.down[Math.min(2, Math.floor(a / 0.023333))] }
    return {
      body: clips.down[3 + m.diveFrame],
      effect: frame('downFx', Math.max(0, a - hunter.antic), 1 / 0.03),
    }
  }
  const idx = m.slashFrame
  if (m.attackDir.y === -1) return { body: clips.up[idx], effect: clips.upFx[idx] }
  return {
    body: (m.alt ? clips.alt : clips.slash)[idx],
    effect: (m.alt ? clips.altFx : clips.slashFx)[idx],
  }
}

// A single animator per character preserves transitions and fair rebound selection.
// Simulation clocks drive abilities. Only locomotion loops use time since pose change.
export class Animator {
  private ring = new RingAnimation()
  private rebounds = new ReboundPicker()
  private rebound: ReturnType<ReboundPicker['next']> = 'DownSpikeBounce 1'
  private last = ''
  private changed = 0
  private transition: 'stop' | 'land' | 'slashRun' | 'release' | null = null
  sample(m: Controller, t: number): SpriteFrame {
    const action = m.pose
    const pose =
      (action === 'jump' || action === 'fall') && reboundPlaying(this.rebound, m.bounceAge)
        ? 'bounce'
        : action
    if (this.last !== pose) {
      this.transition =
        pose !== 'idle'
          ? null
          : ['walk', 'run', 'sprint', 'dash'].includes(this.last)
            ? 'stop'
            : ['fall', 'jump', 'glide', 'double', 'bounce'].includes(this.last)
              ? 'land'
              : null
      if (pose === 'run' && this.last === 'attack' && !m.attackDir.y && !m.wallStrike)
        this.transition = 'slashRun'
      if (pose === 'hang') this.ring.start(m.face)
      if (this.last === 'hang' && pose === 'fall') this.transition = 'release'
      if (pose === 'bounce') this.rebound = this.rebounds.next()
      this.last = pose
      this.changed = t
    }
    const age = t - this.changed

    const play = (name: Clip, fps: number, loop?: number, time = age): SpriteFrame => ({
      body: frame(name, time, fps, loop),
      planted: m.grounded && (pose === 'idle' || pose === 'walk' || pose === 'mantleLand'),
    })
    switch (pose) {
      case 'hang':
        return this.ring.sample(m.carry!, m.face, age)
      case 'idle':
        if (this.transition === 'land' && age < 14 / 24) return play('land', 24)
        if (this.transition === 'stop' && age < 6 / 15) return play('stop', 15)
        return play('idle', 12, 0)
      case 'walk':
        return play('walk', 12, 0)
      case 'run':
        if (this.transition === 'slashRun' && age < 0.21) return play('slashRun', 1 / 0.07)
        return play('run', 15, 0, this.transition === 'slashRun' ? age - 0.21 : age)
      case 'sprint':
        return play('sprint', m.sprintFps, 1)
      case 'taunt':
        return play('taunt', 24, undefined, 23 / 24 - m.tauntTime)
      case 'bind': {
        const { air, age } = m.binding!
        if (age < fastBind.charge) {
          const sample = Math.floor(age * 50 + 1e-8)
          return {
            body: (air ? clips.bindAir : clips.bindGround)[sample],
            silk: clips.bindSilk[sample],
          }
        }
        return play(air ? 'bindBurstAir' : 'bindBurstGround', 12, undefined, age - fastBind.charge)
      }
      case 'dash':
        return play(m.airDash ? 'airDash' : 'dash', m.airDash ? 36 : 16)
      case 'roll':
        return play('sprintAir', 17, 4, m.rollAge)
      case 'jump':
        return play('airborne', 18)
      case 'fall':
        if (this.transition === 'release' && age < clips.ringEject.length / 24)
          return { body: frame('ringEject', age, 24), offsetY: age < 1 / 24 ? -82 : -54 }
        if (m.holdingApex) {
          const id = frame('soarRoof', m.soarFallAge, clips.soarRoof.length / apexHold)
          return { body: id, offsetY: 2 * (crown[id] - soarReach) }
        }
        if (m.soarFallAge < apexHold + clips.soarFall.length / 18)
          return play('soarFall', 18, undefined, m.soarFallAge - apexHold)
        if (m.airSprinting) return play('sprintAir', 17, 4, m.sprintAirAge)
        return play('airborne', 15, 12, age + 7 / 15)
      case 'double':
        return play('double', 22, undefined, m.doubleAge)
      case 'glide':
        return play('glide', 18, 5)
      case 'bounce': {
        const { clip, fps } = reboundClips[this.rebound]
        return play(clip, fps, undefined, m.bounceAge)
      }
      case 'diveEnd':
        return play('downRecovery', 15, undefined, m.recoveryAge)
      case 'diveLand':
        return play('downLand', 15, undefined, m.recoveryAge)
      case 'climb':
        return play('climb', 12, 7)
      case 'slide':
        return play('slide', 12, 6)
      case 'mantle': {
        const a = m.mantle!.age
        const index = a < 0.2 ? Math.floor(a * 25) : 5 + Math.floor((a - 0.2) * 30)
        return { body: clips.mantle[Math.min(7, index)] }
      }
      case 'mantleLand':
        return play('mantleLand', 25, undefined, m.mantleLandAge)
      case 'cling':
        return play('cling', 14, 3)
      case 'soar': {
        const cast = m.cast
        if (cast?.kind !== 'soar') throw Error('Soar pose requires a Silk Soar cast')
        return {
          body: soarBodyFrame(cast),
          silk: soarChargeFrame(cast),
          mirrorSilk: true,
        }
      }
      case 'clawline':
        return play('clawline', 20, undefined, m.cast?.age)
      case 'attack':
        return attackFrame(m)
    }
  }
}
