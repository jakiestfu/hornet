import { cue, voices, steps, wallGrip } from './sounds.ts'
import { Playback } from './playback.ts'
import type { Controller, Effect } from '../controller.ts'

export const tinkPitch = [0.85, 1.15] as const
// The first glyph rings on its own. Each extra glyph adds one step up to a full hit.
export const fullSmashLetters = 8
export const smashGain = 0.56
export function letterSmashGain(count: number) {
  return smashGain * Math.max(0, Math.min(1, (count - 1) / (fullSmashLetters - 1)))
}
// Stagger the accents and cap their number so dense lines don't stack dozens of voices.
const tinkGains = [0.42, 0.21, 0.12]

// Map controller events and locomotion to the Hunter cues.
export class AudioBank extends Playback {
  private soarCues: (AudioBufferSourceNode | undefined)[] = []
  private glide?: AudioBufferSourceNode
  private bindLoop?: AudioBufferSourceNode
  private previous = new Map<string, string>()
  private lastPose = ''
  private silkRunning = false
  private stepTime = 0
  private voiceTime = 0
  private damageGain = 0
  private damageLevel?: AudioParam
  private tinks = 0
  private firstTinkAt = 0

  private stopSoar() {
    for (const source of this.soarCues) this.stopSource(source)
    this.soarCues = []
  }
  override stop() {
    super.stop()
    this.soarCues = []
    this.glide = this.bindLoop = undefined
  }
  private stopBindLoop() {
    this.stopSource(this.bindLoop)
    this.bindLoop = undefined
  }
  private pick(group: keyof typeof voices, delay = 0) {
    const options = voices[group].filter((k) => this.buffers.has(k))
    if (!options.length) return
    if (group === 'attack' || group === 'grunt') {
      if (Math.random() > 0.7 || performance.now() < this.voiceTime) return
      this.voiceTime = performance.now() + (group === 'grunt' ? 300 : 200)
    }
    const choices =
      options.length > 1 ? options.filter((k) => k !== this.previous.get(group)) : options
    const key = choices[Math.floor(Math.random() * choices.length)]
    this.previous.set(group, key)
    const levels: Partial<Record<keyof typeof voices, number>> = {
      tink: tinkGains[this.tinks],
      attack: 0.7,
      heavy: 0.85,
      grunt: 0.7,
      taunt: 0.9,
      bind: 0.75,
      hard: 1.5,
      scramble: 0.82,
      silkSteps: 0.095,
    }
    this.play(
      key,
      levels[group] ?? 1,
      delay,
      group === 'tink'
        ? tinkPitch[0] + Math.random() * (tinkPitch[1] - tinkPitch[0])
        : group === 'cloak'
          ? 0.95 + Math.random() * 0.1
          : 1,
    )
  }
  private previousPitch = 0
  private coral(gain = smashGain) {
    let pitch = 0.91 + Math.random() * 0.18
    if (Math.abs(pitch - this.previousPitch) < 0.035) pitch += pitch < 1 ? 0.09 : -0.09
    this.previousPitch = pitch
    this.damageLevel = this.play(cue.crush, gain, 0, pitch)?.level
  }
  private smash(gain: number) {
    if (gain <= this.damageGain) return
    if (!this.damageGain) this.coral(gain)
    else if (this.damageLevel && this.context) {
      // Bring up the existing recording smoothly if the needle catches more text.
      this.damageLevel.setTargetAtTime(gain * this.volume, this.context.currentTime, 0.003)
    }
    this.damageGain = gain
  }
  action(e: Effect, m: Controller) {
    if (e === 'attack') {
      this.damageGain = this.tinks = 0
      this.damageLevel = undefined
    }
    if (
      e === 'soarHit' ||
      e === 'soar' ||
      e === 'soarReady' ||
      e === 'soarCancel' ||
      e === 'soarApex'
    )
      this.stopSoar()
    if (!this.enabled) return
    switch (e) {
      case 'bind':
        this.pick('bind')
        this.play(cue.bindNeedles, 0.78, 0.3)
        this.play(cue.bindStart)
        this.play(cue.bindCloak)
        this.bindLoop = this.loop(cue.bindLoop)
        break
      case 'bindCancel':
        this.stopBindLoop()
        break
      case 'bindBurst':
        this.stopBindLoop()
        if (this.buffers.has(cue.bindBurst)) this.play(cue.bindBurst)
        // The supplied combined recording has a lead-in before the burst.
        else this.play(cue.bind, 0.72, 0, 1, 0.26)
        break
      case 'jump':
        if (m.wallJumpAge !== 0) this.pick('grunt')
        this.play(m.wallJumpAge === 0 ? cue.wallJump : cue.jump, 0.5, 0, 0.9 + Math.random() * 0.2)
        break
      case 'double':
        this.play(cue.doubleJump)
        break
      case 'wallGrip':
        this.play(wallGrip.key, 0.82, 0, 1, wallGrip.offset)
        break
      case 'dash':
        this.play(cue.dash)
        this.pick('grunt')
        break
      case 'clawline':
        this.play(cue.clawline)
        this.pick('attack')
        break
      case 'soarCancel':
        if (m.cast?.kind === 'soar' && m.cast.recall)
          this.play(cue.soarRecall, 1, 0, 0.98 + Math.random() * 0.04)
        break
      case 'soarCatch':
        this.pick('grunt')
        break
      case 'soarApex':
      case 'hardLand':
      case 'land': {
        const hard = e !== 'land'
        // HeroAudioController.hardLanding is independent of the footstep surface.
        // Standalone builds can still omit the dedicated hard impact.
        if (hard && this.buffers.has(cue.hardLand)) this.play(cue.hardLand)
        else this.play(cue.land, hard ? 2 : 1)
        if (hard) this.pick('grunt')
        break
      }
      case 'soarCharge':
        this.soarCues = [
          this.play(cue.soarStart, 1, 0, 0.95 + Math.random() * 0.1)?.source,
          this.play(cue.soarCharge)?.source,
        ]
        break
      case 'soarReady': {
        const cloak = this.loop(cue.soarCloak)
        this.soarCues.push(
          this.play(cue.soarReady, 1, 0, 0.95 + Math.random() * 0.1)?.source,
          cloak,
        )
        break
      }
      case 'soarThrow':
        this.pick('heavy')
        this.soarCues.push(this.play(cue.soarThrow)?.source)
        break
      case 'soarHit': {
        const cast = m.cast?.kind === 'soar' ? m.cast : null
        const distant = cast?.distant && this.buffers.has(cue.soarDistant)
        this.play(distant ? cue.soarDistant : cue.soarHit, 1, 0, 0.95 + Math.random() * 0.1)
        if (this.buffers.has(cue.soarAntic))
          this.soarCues.push(
            this.play(cue.soarAntic, 1, cast?.wait ?? 0, 0.95 + Math.random() * 0.1)?.source,
          )
        break
      }
      case 'soarLaunch': {
        // Dash Start invokes DoHardLandingEffectNoHit before the launch cue.
        if (this.buffers.has(cue.hardLand)) this.play(cue.hardLand)
        this.play(cue.soarLaunch, 1, 0, 0.95 + Math.random() * 0.1)
        this.soarCues.push(this.loop(cue.soarFlight))
        break
      }
      case 'break':
      case 'tink':
        this.smash(smashGain)
        break
      case 'letter': {
        const count = m.lettersHit
        const now = this.context?.currentTime ?? 0
        if (!this.tinks) this.firstTinkAt = now
        while (this.tinks < Math.min(count, tinkGains.length)) {
          this.pick('tink', Math.max(0, this.firstTinkAt + this.tinks * 0.025 - now))
          this.tinks++
        }
        this.smash(letterSmashGain(count))
        break
      }
      case 'needleHit':
        // Wall Needle plays the same terrain clip twice at distinct pitches.
        // The supplied sound pack has tinks but no sword_terrain_temp.
        if (this.buffers.has(cue.clawlineHit)) {
          this.play(cue.clawlineHit, 1, 0, 0.75 + Math.random() * 0.5)
          this.play(cue.clawlineHit, 1, 0, 0.9 + Math.random() * 0.2)
        } else this.coral()
        break
      case 'attack':
        this.pick('attack')
        const slash =
          m.attackDir.y < 0
            ? cue.up
            : m.attackDir.y > 0
              ? cue.dive
              : m.alt && !m.wallStrike
                ? cue.alternate
                : cue.slash
        // The supplied Hunter pack has only the upward swing. Keep the
        // action timing and prefer its own recording whenever available.
        const clip = this.buffers.has(slash) ? slash : cue.up
        this.play(clip, 1, m.attackDir.y > 0 ? 0.1 : 0)
        break
      case 'taunt':
        this.pick('taunt')
        this.play(cue.tauntSilk)
        this.play(cue.taunt)
        this.play(cue.tauntSword, 1, 9 / 24)
        this.pick('cloak', 11 / 24)
        break
    }
  }
  movement(m: Controller, dt: number) {
    if (!this.enabled) return
    const pose = m.pose
    if (pose === 'glide') {
      if (!this.glide || !this.active.has(this.glide)) this.glide = this.loop(cue.glide, 2)
    } else if (this.glide) {
      this.stopSource(this.glide)
      this.glide = undefined
    }
    const boosted = pose === 'sprint' && m.silkspeedActive
    if (boosted && !this.silkRunning) this.play(cue.sprint, 0.06)
    this.silkRunning = boosted
    if (pose !== this.lastPose) {
      this.stepTime = 0
      if (['walk', 'run', 'sprint'].includes(pose)) this.pick('cloak')
      this.lastPose = pose
    }
    // Custom surface samples are optional. Cadence follows the web clip cycles.
    this.stepTime -= dt
    if (this.stepTime <= 0) {
      const interval = {
        walk: 5 / 12,
        run: 5 / 15,
        sprint: 4 / m.sprintFps,
        climb: 5 / 12,
        slide: 1,
      }
      if (Object.hasOwn(interval, pose)) {
        const sample = steps[pose as keyof typeof steps]
        if (this.buffers.has(sample)) this.play(sample)
        else if (pose === 'climb') this.pick('scramble')
        else if (pose !== 'slide') this.pick('hard')
        if (boosted) this.pick('silkSteps')
        this.stepTime = interval[pose as keyof typeof interval]
      }
    }
  }
}
