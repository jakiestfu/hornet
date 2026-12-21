import { basename, soundName, firstBatch } from './sounds.ts'
import { readArchive } from './archive.ts'

// Own the audio graph and its lifetime. Sources may be scheduled before the
// first user gesture finishes resuming Web Audio.
export class Playback {
  enabled = true
  volume = 0.65
  protected context?: AudioContext
  private unlocking?: Promise<void>
  protected readonly buffers = new Map<string, AudioBuffer>()
  protected readonly active = new Set<AudioBufferSourceNode>()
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

  protected stopSource(source?: AudioBufferSourceNode) {
    // Deleting a pending source also cancels its unlock callback.
    if (!source || !this.active.delete(source)) return
    source.loop = false
    source.disconnect()
    try {
      source.stop()
    } catch (error) {
      // Web Audio rejects stop() before start() when resume is still pending.
      if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error
    }
  }
  stop() {
    for (const source of this.active) this.stopSource(source)
  }
  dispose() {
    this.stop()
    void this.context?.close()
    this.context = undefined
    this.buffers.clear()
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
  protected play(key: string, volume = 1, delay = 0, pitch = 1, offset = 0) {
    const ctx = this.context,
      buf = this.buffers.get(key)
    if (!ctx || !buf || !this.enabled) return
    if (ctx.state !== 'running' && !this.unlocking) return
    const g = ctx.createGain(),
      s = ctx.createBufferSource()
    s.buffer = buf
    s.playbackRate.value = pitch
    g.gain.value = volume * this.volume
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
        }
      })
    } else start()
    return { source: s, level: g.gain }
  }

  protected loop(key: string, volume = 1) {
    const source = this.play(key, volume)?.source
    if (source) source.loop = true
    return source
  }
}
