import { basename, cue, voices, steps, soundName, firstBatch } from './sounds.ts'
import { unzipSync } from 'fflate'
import type { Controller, Effect } from './controller.ts'
export { soundName } from './sounds.ts'

export const tinkPitch = [0.85, 1.15] as const
// The first glyph rings on its own. Each extra glyph adds one step up to a full hit.
export const fullSmashLetters = 8
export const smashGain = 0.56
export function letterSmashGain(count: number) {
  return smashGain * Math.max(0, Math.min(1, (count - 1) / (fullSmashLetters - 1)))
}
// Stagger the accents and cap their number so dense lines don't stack dozens of voices.
const tinkGains = [0.42, 0.21, 0.12]
export function readArchive(bytes: Uint8Array) {
  let total = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      if (!soundName(entry.name) || entry.originalSize > 12 * 1024 * 1024) return false
      total += entry.originalSize
      if (total > 150 * 1024 * 1024) throw Error('Audio selection too large')
      return true
    },
  })
}
// The names and trigger times come from the Hunter action export.
// Local recordings are decoded in memory for this page session.
export class AudioBank {
  enabled = true
  volume = 0.65
  private soarCues: (AudioBufferSourceNode | undefined)[] = []
  private glide?: AudioBufferSourceNode
  private bindLoop?: AudioBufferSourceNode
  private context?: AudioContext
  private unlocking?: Promise<void>
  private buffers = new Map<string, AudioBuffer>()
  private previous = new Map<string, string>()
  private active = new Set<AudioBufferSourceNode>()
  private lastPose = ''
  private silkRunning = false
  private stepTime = 0
  private voiceTime = 0
  private damageGain = 0
  private damageLevel?: AudioParam
  private tinks = 0
  private firstTinkAt = 0
  get size() {
    return this.buffers.size
  }
  get suspended() {
    return this.enabled && !!this.context && this.context.state !== 'running'
  }
  unlock() {
    const ctx = (this.context ??= new AudioContext())
    if (ctx.state === 'running') return
    // A blocked resume() can stay pending indefinitely. Never let it block
    // the next gesture or accumulate sounds to burst out after a tab switch.
    const pending = new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 200)
      const done = () => {
        clearTimeout(timeout)
        resolve()
      }
      ctx.resume().then(done, done)
    })
    this.unlocking = pending
    void pending.then(() => {
      if (this.unlocking === pending) this.unlocking = undefined
    })
  }
  private stopSoar() {
    for (const source of this.soarCues) {
      // Removing a pending source from active also cancels its unlock callback.
      if (!source || !this.active.delete(source)) continue
      source.disconnect()
      try {
        source.stop()
      } catch (error) {
        // Web Audio rejects stop() before start() when resume is still pending.
        if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error
      }
    }
    this.soarCues = []
  }
  stop() {
    this.stopSoar()
    this.stopBindLoop()
    for (const s of this.active) s.disconnect()
    if (this.glide) this.glide.loop = false
    this.active.clear()
    this.glide = undefined
  }
  dispose() {
    this.stop()
    void this.context?.close()
    this.context = undefined
    this.buffers.clear()
  }
  private stopBindLoop() {
    const loop = this.bindLoop
    if (!loop) return
    loop.loop = false
    loop.disconnect()
    this.active.delete(loop)
    this.bindLoop = undefined
  }
  async add(files: FileList | File[]) {
    const context = (this.context ??= new AudioContext())
    let decoded = 0
    const decode = async (name: string, bytes: ArrayBuffer) => {
      const source = soundName(name)
      if (!source) return
      const k = basename(source)
      try {
        const buffer = await context.decodeAudioData(bytes)
        if (this.context !== context) return
        this.buffers.set(k, buffer)
        decoded++
      } catch {
        console.warn('Unsupported sound', name)
      }
    }
    for (const file of Array.from(files)) {
      if (/\.zip$/i.test(file.name)) {
        const archive = readArchive(new Uint8Array(await file.arrayBuffer()))
        // Decode the swing and contacts in the first batch, ahead of the larger voice bank.
        const priority = (name: string) => firstBatch.has(basename(soundName(name)!))
        const entries = Object.entries(archive).sort(
          ([a], [b]) => Number(priority(b)) - Number(priority(a)),
        )
        for (let i = 0; i < entries.length && this.context === context; i += 8)
          await Promise.all(
            entries.slice(i, i + 8).map(([name, data]) => decode(name, data.slice().buffer)),
          )
      } else await decode(file.name, await file.arrayBuffer())
    }
    if (!decoded) throw Error('No decodable clips')
    return this.size
  }
  private play(key: string, volume = 1, delay = 0, pitch = 1, offset = 0) {
    const ctx = this.context,
      buf = this.buffers.get(key)
    if (!ctx || !buf || !this.enabled) return
    if (ctx.state !== 'running' && !this.unlocking) return
    const g = ctx.createGain(),
      s = ctx.createBufferSource()
    s.buffer = buf
    s.playbackRate.value = pitch
    g.gain.value = volume * this.volume
    if (key === cue.crush) this.damageLevel = g.gain
    s.connect(g).connect(ctx.destination)
    this.active.add(s)
    s.onended = () => this.active.delete(s)
    const start = () => {
      const at = ctx.currentTime + delay
      if (offset) {
        g.gain.setValueAtTime(0, at)
        g.gain.linearRampToValueAtTime(volume * this.volume, at + 0.005)
      }
      s.start(at, offset)
    }
    // A first key press can start an action one tick before Web Audio resumes.
    if (ctx.state !== 'running' && this.unlocking) {
      void this.unlocking.then(() => {
        if (!this.active.has(s)) return
        if (ctx.state === 'running') start()
        else {
          this.active.delete(s)
          s.disconnect()
          if (this.glide === s) this.glide = undefined
        }
      })
    } else start()
    return s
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
    this.play(cue.crush, gain, 0, pitch)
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
        this.bindLoop = this.play(cue.bindLoop)
        if (this.bindLoop) this.bindLoop.loop = true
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
      case 'dash':
        this.play(cue.dash)
        this.pick('grunt')
        break
      case 'clawline':
        this.play(cue.clawline)
        this.pick('attack')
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
          this.play(cue.soarStart, 1, 0, 0.95 + Math.random() * 0.1),
          this.play(cue.soarCharge),
        ]
        break
      case 'soarReady': {
        const cloak = this.play(cue.soarCloak)
        if (cloak) cloak.loop = true
        this.soarCues.push(this.play(cue.soarReady, 1, 0, 0.95 + Math.random() * 0.1), cloak)
        break
      }
      case 'soarThrow':
        this.pick('heavy')
        this.soarCues.push(this.play(cue.soarThrow))
        break
      case 'soarHit': {
        const cast = m.cast?.kind === 'soar' ? m.cast : null
        const distant = cast?.distant && this.buffers.has(cue.soarDistant)
        this.play(distant ? cue.soarDistant : cue.soarHit, 1, 0, 0.95 + Math.random() * 0.1)
        if (this.buffers.has(cue.soarAntic))
          this.soarCues.push(
            this.play(cue.soarAntic, 1, cast?.wait ?? 0, 0.95 + Math.random() * 0.1),
          )
        break
      }
      case 'soarLaunch': {
        // Dash Start invokes DoHardLandingEffectNoHit before the launch cue.
        if (this.buffers.has(cue.hardLand)) this.play(cue.hardLand)
        this.play(cue.soarLaunch, 1, 0, 0.95 + Math.random() * 0.1)
        const flight = this.play(cue.soarFlight)
        if (flight) flight.loop = true
        this.soarCues.push(flight)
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
    if (pose === 'glide' && !this.glide) {
      this.glide = this.play(cue.glide, 2)
      if (this.glide) this.glide.loop = true
    } else if (pose !== 'glide' && this.glide) {
      this.glide.disconnect()
      this.active.delete(this.glide)
      this.glide.loop = false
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
