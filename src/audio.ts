import { unzipSync } from 'fflate'
import { throwAt, type Controller, type Effect } from './controller.ts'
export const tinkPitch = [0.85, 1.15] as const
// The first glyph rings on its own. Each extra glyph adds one step up to a full hit.
export const fullSmashLetters = 8
export const smashGain = 0.56
export function letterSmashGain(count: number) {
  return smashGain * Math.max(0, Math.min(1, (count - 1) / (fullSmashLetters - 1)))
}
// Stagger the accents and cap their number so dense lines don't stack dozens of voices.
const tinkGains = [0.64, 0.32, 0.18]
const range = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => prefix + (i + 1))
const surface = (type: string) => range('hornet_footstep_' + type + '_0', 8)
const voices = {
  bind: range('bind', 4),
  tink: range('tink_option_0', 8).slice(3),
  hard: surface('hard'),
  silkSteps: range('hornet_silk_sprint_overlay_', 8),
  scramble: range('hornet_wall_scramble_', 3),
  attack: range('a', 23).filter((x) => !['a14', 'a15', 'a16', 'a18', 'a21', 'a22'].includes(x)),
  grunt: range('g', 30),
  taunt: range('t', 4),
  cloak: range('hornet_run_start_', 6),
}
const accepted = new Set([
  ...Object.values(voices).flat(),
  'hornet_silk_sprint_start_burst',
  'hornet_wall_jump_kickoff_1',
  'hornet_jump_ss',
  'hornet_double_jump',
  'hornet_bind',
  'hornet_bind_pt_1',
  'hornet_bind_pt_2',
  'hornet_bind_loop',
  'hornet_cloak_swish_for_umbrella_quest_fin',
  'hornet_tool_quickbind_needles',
  'hero_dash',
  'hornet_needle_dash',
  'hornet_land_bone',
  'hornet_land_hard_new',
  'hornet_taunt_silk',
  'hornet_taunt',
  'sword_5',
  ...range('hornet_sword_', 4),
  'hornet_superjump_pt_1_into_position',
  'hornet_superjump_pt_2_charge_2d',
  'hornet_superjump_pt_4_throw',
  'hornet_superjump_pt_5_needle_impact_2d',
  'sword_terrain_temp',
  'coral_wall_damage_2',
  'hornet_umbrella_floating_loop',
  'step_walk',
  'step_run',
  'step_sprint',
  'step_climb',
  'step_slide',
])
function basename(name: string) {
  return name
    .split(/[\\/]/)
    .at(-1)!
    .toLowerCase()
    .replace('hornet_land_hard new', 'hornet_land_hard_new')
    .replace(/\.(wav|mp3|ogg|m4a)$/, '')
}
export function soundName(name: string) {
  const suffix = name.match(/\.(wav|mp3|ogg|m4a)$/i)
  const key = basename(name)
  return suffix && accepted.has(key) ? key + suffix[0].toLowerCase() : null
}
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
      const k = basename(name)
      if (!accepted.has(k)) return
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
        // Decode contacts in the first batch, ahead of the larger voice bank.
        const priority = (name: string) =>
          /^(tink_option_|coral_wall_damage_2)/.test(basename(name))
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
    if (key === 'coral_wall_damage_2') this.damageLevel = g.gain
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
      attack: 0.65,
      grunt: 0.7,
      taunt: 0.48,
      bind: 0.64,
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
    this.play('coral_wall_damage_2', gain, 0, pitch)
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
    if (e === 'soarHit' || e === 'soar') this.stopSoar()
    if (!this.enabled) return
    switch (e) {
      case 'bind':
        this.pick('bind')
        this.play('hornet_tool_quickbind_needles', 0.78)
        this.play('hornet_bind_pt_1')
        this.play('hornet_cloak_swish_for_umbrella_quest_fin')
        this.bindLoop = this.play('hornet_bind_loop')
        if (this.bindLoop) this.bindLoop.loop = true
        break
      case 'bindCancel':
        this.stopBindLoop()
        break
      case 'bindBurst':
        this.stopBindLoop()
        if (this.buffers.has('hornet_bind_pt_2')) this.play('hornet_bind_pt_2')
        // The supplied combined recording has a lead-in before the burst.
        else this.play('hornet_bind', 0.72, 0, 1, 0.26)
        break
      case 'jump':
        if (m.wallJumpAge !== 0) this.pick('grunt')
        this.play(
          m.wallJumpAge === 0 ? 'hornet_wall_jump_kickoff_1' : 'hornet_jump_ss',
          0.5,
          0,
          0.9 + Math.random() * 0.2,
        )
        break
      case 'double':
        this.play('hornet_double_jump')
        break
      case 'dash':
        this.play('hero_dash')
        this.pick('grunt')
        break
      case 'clawline':
        this.play('hornet_needle_dash')
        this.pick('attack')
        break
      case 'hardLand':
      case 'land': {
        const hard = e === 'hardLand'
        // HeroAudioController.hardLanding is independent of the footstep surface.
        // The supplied pack omits this source. Preserve the one-sample fallback.
        if (hard && this.buffers.has('hornet_land_hard_new')) this.play('hornet_land_hard_new')
        else this.play('hornet_land_bone', hard ? 2 : 1)
        if (hard) this.pick('grunt')
        break
      }
      case 'soar':
        this.soarCues = [
          this.play('hornet_superjump_pt_1_into_position'),
          this.play('hornet_superjump_pt_2_charge_2d', 1, 0.13),
          this.play('hornet_superjump_pt_4_throw', 1, throwAt),
        ]
        break
      case 'soarHit':
        this.play('hornet_superjump_pt_5_needle_impact_2d', 0.7)
        break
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
        if (this.buffers.has('sword_terrain_temp')) {
          this.play('sword_terrain_temp', 1, 0, 0.75 + Math.random() * 0.5)
          this.play('sword_terrain_temp', 1, 0, 0.9 + Math.random() * 0.2)
        } else this.coral()
        break
      case 'attack':
        this.pick('attack')
        const slash =
          'hornet_sword_' +
          (m.attackDir.y < 0 ? 4 : m.attackDir.y > 0 ? 3 : m.alt && !m.wallStrike ? 2 : 1)
        this.play(slash, 0.84, m.attackDir.y > 0 ? 0.1 : 0)
        break
      case 'taunt':
        this.pick('taunt')
        this.play('hornet_taunt_silk')
        this.play('hornet_taunt')
        this.play('sword_5', 1, 9 / 24)
        this.pick('cloak', 11 / 24)
        break
    }
  }
  movement(m: Controller, dt: number) {
    if (!this.enabled) return
    const pose = m.pose
    if (pose === 'glide' && !this.glide) {
      this.glide = this.play('hornet_umbrella_floating_loop', 2)
      if (this.glide) this.glide.loop = true
    } else if (pose !== 'glide' && this.glide) {
      this.glide.disconnect()
      this.active.delete(this.glide)
      this.glide.loop = false
      this.glide = undefined
    }
    const boosted = pose === 'sprint' && m.silkspeedActive
    if (boosted && !this.silkRunning) this.play('hornet_silk_sprint_start_burst', 0.06)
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
        sprint: 4 / (16 * m.sprintRate),
        climb: 5 / 12,
        slide: 1,
      }
      if (Object.hasOwn(interval, pose)) {
        if (this.buffers.has('step_' + pose)) this.play('step_' + pose)
        else if (pose === 'climb') this.pick('scramble')
        else if (pose !== 'slide') this.pick('hard')
        if (boosted) this.pick('silkSteps')
        this.stepTime = interval[pose as keyof typeof interval]
      }
    }
  }
}
