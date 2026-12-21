import type { Effect } from '../controller'

export type ShakeMode = 'on' | 'reduced' | 'off'
export type ShakeProfile = { magnitude: number; duration: number; decay: (age: number) => number }
const decay = (age: number) => 1 - age
// Web calibration in game units. The serialized CameraShakeProfile assets
// contain the actual magnitudes, durations and curves, absent from Assembly-CSharp.
export const profiles = {
  EnemyKillShake: { magnitude: 0.1, duration: 0.12, decay },
  AverageShake: { magnitude: 0.18, duration: 0.2, decay },
  FallRumble: { magnitude: 0.035, duration: Infinity, decay: () => 1 },
}

type Active = { profile: ShakeProfile; age: number }
export const sampleRate = 60,
  reducedStrength = 0.2
const interval = 1 / sampleRate

// CameraShakeManager.EvaluateShakesTimed + EvaluateShakes. Offset is purely
// visual. A profile shares one random offset among all instances per sample.
export class CameraShake {
  mode: ShakeMode = 'on'
  x = 0
  y = 0
  private elapsed = 0
  private active: Active[] = []
  private samples = new Map<ShakeProfile, { x: number; y: number }>()
  random = Math.random

  action(effect: Effect) {
    if (
      effect === 'tink' ||
      effect === 'break' ||
      effect === 'letter' ||
      effect === 'bind' ||
      effect === 'bindBurst' ||
      effect === 'soarCatch' ||
      effect === 'soarHit'
    )
      this.play(profiles.EnemyKillShake)
    if (effect === 'hardLand' || effect === 'soarApex') this.play(profiles.AverageShake)
  }
  play(profile: ShakeProfile) {
    if (this.mode !== 'off' && profile.duration > 0) this.active.push({ profile, age: 0 })
  }
  clear() {
    this.active.length = 0
    this.elapsed = this.x = this.y = 0
  }
  update(dt: number, rumble: boolean) {
    if (this.mode === 'off') {
      this.clear()
      return
    }
    const fall = this.active.findIndex((t) => t.profile === profiles.FallRumble)
    if (rumble && fall < 0) this.play(profiles.FallRumble)
    if (!rumble && fall >= 0) this.active.splice(fall, 1)
    if (!this.active.length) {
      this.x = this.y = 0
      return
    }
    this.elapsed += dt
    while (this.elapsed + 1e-9 >= interval) {
      this.elapsed -= interval
      this.samples.clear()
      let x = 0,
        y = 0,
        cap = 0
      for (let i = this.active.length - 1; i >= 0; i--) {
        const tracker = this.active[i],
          p = tracker.profile
        tracker.age += interval
        if (tracker.age + 1e-9 >= p.duration) {
          this.active.splice(i, 1)
          continue
        }
        let sample = this.samples.get(p)
        if (!sample) {
          const theta = this.random() * 2 * Math.PI,
            r = Math.sqrt(this.random())
          sample = { x: Math.cos(theta) * r, y: Math.sin(theta) * r }
          this.samples.set(p, sample)
        }
        const strength = p.magnitude * p.decay(tracker.age / p.duration)
        x += sample.x * strength
        y += sample.y * strength
        cap = Math.max(cap, p.magnitude)
      }
      const length = Math.hypot(x, y)
      const scale =
        (length > cap ? cap / length : 1) * (this.mode === 'reduced' ? reducedStrength : 1)
      this.x = x * scale
      this.y = y * scale
    }
  }
}
