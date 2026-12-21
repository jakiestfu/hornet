import type { AudioBank } from '../audio/bank'

// Gesture policy and retry timing belong to the browser, outside the simulation.
export class AudioActivation {
  private padRetryAt = 0
  private padRetryDelay = 500
  private readonly sounds: AudioBank
  constructor(sounds: AudioBank) {
    this.sounds = sounds
  }
  listen(signal: AbortSignal, prompt: HTMLElement) {
    // Capture activation before page handlers can consume it. Touch and pen
    // interactions can grant autoplay permission on release instead of press.
    const unlock = (e: Event) => {
      if (document.hidden || !this.sounds.suspended || !this.sounds.volume) return
      if (e.composedPath().includes(prompt)) return
      if (!(e instanceof KeyboardEvent && e.repeat)) this.sounds.unlock()
    }
    for (const type of [
      'keydown',
      'pointerdown',
      'pointerup',
      'touchend',
      'click',
      'focus',
      'pageshow',
      'gamepadconnected',
    ]) {
      window.addEventListener(type, unlock, { signal, capture: true, passive: true })
    }
    document.addEventListener('visibilitychange', unlock, { signal })
  }
  poll(pad: Gamepad | null, active: boolean, pressed: boolean) {
    // Stick movement and buttons can recover interrupted audio. Browsers
    // may still require a click, so back off while an input stays held.
    if (!pad || !this.sounds.suspended || !this.sounds.volume) {
      this.padRetryAt = 0
      this.padRetryDelay = 500
    } else if (
      active ||
      pad.axes.some((v) => Math.abs(v) > 0.35) ||
      pad.buttons.some((b) => b.pressed)
    ) {
      const now = performance.now()
      if (now >= this.padRetryAt || pressed) {
        this.sounds.unlock()
        this.padRetryAt = now + this.padRetryDelay
        this.padRetryDelay = Math.min(8000, this.padRetryDelay * 2)
      }
    }
  }
}
