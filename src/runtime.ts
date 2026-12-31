import { DebugOverlay } from './render/debug'
import { loadSound, Preferences, saveSound } from './input/preferences'
import { playground } from './playground/playground'
import { PageLayout } from './playground/layout'
import type { Outline } from './playground/fracture'
import localSounds from 'local-sounds'
import { AudioBank } from './audio/bank'
import { PlayerInput } from './input/player-input'
import { characterDrag } from './input/drag'
import { AudioActivation } from './input/activation'
import { settings } from './ui/settings'
import {
  Controller,
  step,
  body,
  radius,
  unit,
  clamp,
  soarLookahead,
  soarReach,
  type Point,
  type Action,
  type Impact,
} from './controller'
import { tipContact, type Target } from './physics/contact'
import { CameraShake } from './render/shake'
import { Painter } from './render/paint'

export class CharacterRuntime {
  readonly preferences = new Preferences()
  readonly player = new Controller()
  readonly debug = new DebugOverlay()
  readonly paint = new Painter()
  paused = false
  readonly sounds = new AudioBank()
  readonly panel: ReturnType<typeof settings>
  get performanceMode() {
    return this.preferences.values.performanceMode ?? false
  }
  get clingGrip() {
    return this.element.hasAttribute('cling-grip')
  }
  set clingGrip(enabled: boolean) {
    this.element.toggleAttribute('cling-grip', enabled)
    this.player.clingGrip = enabled
  }
  gamepad = true
  padName = ''
  size = 1
  readonly shake = new CameraShake()
  private shakeLayers = new Map<Element, Animation>()
  private shiftX = 0
  private shiftY = 0
  private lastAnchor = ''
  private audioPrompt = document.createElement('button')
  private readonly activation = new AudioActivation(this.sounds)
  readonly inputs = new PlayerInput(this.player)
  private readonly layout = new PageLayout()
  get world() {
    return this.layout.world
  }
  get scale() {
    return this.layout.scale
  }
  get pageLayouts() {
    return this.layout.adapters
  }
  updateImage(el: HTMLImageElement, shape: Outline) {
    this.debug.invalidate()
    return this.layout.updateImage(el, shape)
  }
  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d')!
  private frame = 0
  private listeners?: AbortController
  private drag?: ReturnType<typeof characterDrag>
  private last = 0
  private clock = 0
  private elapsed = 0
  private ratio = 1
  readonly element: HTMLElement
  constructor(element: HTMLElement) {
    this.element = element
    loadSound(this.sounds)
    const root = element.attachShadow({ mode: 'open' })
    this.audioPrompt.hidden = true
    this.audioPrompt.type = 'button'
    this.audioPrompt.title = 'Enable sound'
    this.audioPrompt.setAttribute('aria-label', 'Enable sound')
    const ns = 'http://www.w3.org/2000/svg'
    const speaker = document.createElementNS(ns, 'svg')
    speaker.setAttribute('viewBox', '0 0 24 24')
    speaker.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5')
    speaker.append(path)
    this.audioPrompt.append(speaker)
    this.audioPrompt.onclick = () => {
      if (this.sounds.volume === 0) this.sounds.volume = 0.65
      this.setSound(true, true)
      this.audioPrompt.blur()
    }
    this.audioPrompt.id = 'unlock'
    root.append(this.canvas, this.audioPrompt)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.shake.mode = 'off'
    this.panel = settings(this, root, this.canvas)
  }
  connectedCallback() {
    // Apply choices after the host sets its defaults, before measuring the page.
    const saved = this.preferences.values
    this.size = saved.size ?? this.size
    this.gamepad = saved.gamepad ?? this.gamepad
    this.shake.mode = saved.shake ?? this.shake.mode
    this.debug.enabled = saved.debug ?? this.debug.enabled
    if (saved.clingGrip !== undefined) this.clingGrip = saved.clingGrip
    this.player.silkspeedAnklets = saved.silkspeedAnklets ?? this.player.silkspeedAnklets
    this.listeners = new AbortController()
    const { signal } = this.listeners
    if (localSounds && typeof AudioContext !== 'undefined') {
      // Request playback immediately where autoplay is allowed. Keep the
      // gesture listeners below for browsers that require user activation.
      if (this.sounds.enabled) this.sounds.unlock()
      void this.sounds
        .add([new File([localSounds], 'local.zip')])
        .then(() => {
          if (!signal.aborted) this.panel.status()
        })
        .catch(() => {
          if (signal.aborted) return
          this.sounds.enabled = false
          this.panel.status()
        })
    } else if (!this.sounds.size) this.sounds.enabled = false
    this.activation.listen(signal, this.audioPrompt)
    this.drag = characterDrag(this, signal, () => {
      this.clearAction()
      this.player.pickUp()
    })
    this.inputs.listen(
      signal,
      () => this.paused || !!this.player.carry || this.panel.dialog.open,
      this.panel.toggle,
    )
    window.addEventListener(
      'blur',
      () => {
        this.inputs.clear()
        this.sounds.stop()
      },
      { signal },
    )
    this.layout.listen(signal)
    this.player.clingGrip = this.clingGrip
    this.refresh()
    this.reset()
    this.frame = requestAnimationFrame(this.loop)
  }
  disconnectedCallback() {
    this.panel.close()
    this.clearShake()
    this.sounds.dispose()
    this.listeners?.abort()
    this.layout.disconnect()
    cancelAnimationFrame(this.frame)
  }
  setSound(enabled: boolean, remember = false) {
    if (enabled) this.sounds.unlock()
    else this.sounds.stop()
    this.sounds.enabled = enabled
    if (remember) saveSound(enabled, this.sounds.volume)
    this.element.dispatchEvent(new CustomEvent('silk-sound', { detail: enabled }))
  }
  input(action: Action, down: boolean) {
    this.inputs.input(action, down)
  }
  private poll() {
    const { name, pad, active, pressed, toggle, tab, actions } = this.inputs.poll(
      this.gamepad,
      this.padName,
      this.paused,
    )
    if (this.padName !== name) {
      this.padName = name
      if (this.panel.dialog.open) this.panel.controls()
      this.element.dispatchEvent(new CustomEvent('silk-gamepad', { detail: !!name }))
    }
    this.activation.poll(pad, active, pressed)
    if (this.panel.editor.busy || this.player.carry) return
    if (toggle) this.panel.toggle()
    if (this.panel.dialog.open && tab !== undefined) this.panel.selectTab(tab)
    if (!this.paused) this.inputs.apply(actions)
  }
  playground(root: HTMLElement, live = false) {
    this.layout.live = live
    return playground(this, root, live)
  }
  private clearShake() {
    this.shake.clear()
    this.shiftX = this.shiftY = 0
    for (const animation of this.shakeLayers.values()) animation.cancel()
    this.shakeLayers.clear()
  }
  private applyShake() {
    const x = this.shake.x * unit * this.scale
    const y = this.shake.y * unit * this.scale
    if (this.shiftX === x && this.shiftY === y) return
    if (!x && !y) {
      for (const animation of this.shakeLayers.values()) animation.cancel()
      this.shakeLayers.clear()
    } else {
      // Only opt-in scenery moves. Additive translation preserves author styles
      // and leaves the document scroll position and dialog untouched.
      const offset = x + 'px ' + y + 'px'
      const frames = [{ translate: offset }, { translate: offset }]
      if (!this.shakeLayers.size) {
        for (const el of document.querySelectorAll('[data-silk-camera]')) {
          const animation = el.animate(frames, { duration: 1, fill: 'both', composite: 'add' })
          animation.pause()
          this.shakeLayers.set(el, animation)
        }
      } else {
        for (const animation of this.shakeLayers.values())
          (animation.effect as KeyframeEffect).setKeyframes(frames)
      }
    }
    this.shiftX = x
    this.shiftY = y
  }
  private clearAction() {
    this.paint.contact = undefined
    this.paint.particles.clear()
    this.clearShake()
    this.inputs.clear()
    this.sounds.stop()
  }
  reset() {
    this.drag?.cancel()
    this.clearAction()
    this.player.reset(this.world)
    this.follow()
    this.last = 0
  }
  refresh() {
    if (!this.element.isConnected) return
    this.lastAnchor = ''
    this.debug.invalidate()
    this.layout.measure(
      this.element,
      this.player,
      this.size,
      this.shakeLayers.size ? { x: this.shiftX, y: this.shiftY } : undefined,
    )
    const w = this.element.clientWidth,
      h = this.element.clientHeight
    this.ratio = this.scale * Math.min(devicePixelRatio, 2)
    const width = Math.round((w * this.ratio) / this.scale),
      height = Math.round((h * this.ratio) / this.scale)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    this.paint.silkFilter =
      getComputedStyle(this.element).getPropertyValue('--silk-thread-filter').trim() || 'none'
  }
  private follow() {
    // The canvas stays viewport sized. Never allocate a page-sized bitmap.
    const m = this.player
    const s = this.scale
    const x = clamp(
      m.x * s - this.element.clientWidth / 2,
      0,
      this.world.width * s - this.element.clientWidth,
    )
    // CameraTarget.superJumpLookahead is capped at the destination.
    const center = m.y - body / 2
    const cast = m.cast
    const focus =
      cast?.kind === 'soar' && !cast.recall && cast.age >= cast.reelAt
        ? Math.max(
            center - Math.min(soarLookahead, this.element.clientHeight / (3 * s)),
            cast.ceiling + soarReach - body / 2,
          )
        : center
    const y = clamp(
      focus * s - this.element.clientHeight / 2,
      0,
      this.world.height * s - this.element.clientHeight,
    )
    if (Math.abs(scrollY - y) >= 0.5 || Math.abs(scrollX - x) >= 0.5)
      window.scrollTo({ left: x, top: y, behavior: 'instant' })
  }
  private emitStrike = () => {
    const m = this.player
    const { x, y, radius: reach, from, halfWidth = 0 } = m.strike()
    const scale = this.scale,
      ox = scrollX - this.shiftX,
      oy = scrollY - this.shiftY
    const spread = halfWidth * scale
    const tip = { x: x * scale - ox, y: y * scale - oy }
    const start = from && { x: from.x * scale - ox, y: from.y * scale - oy }
    // Stop the swept tip at the first solid ledge. The page adapter can
    // still resolve closer glyphs, border tiles or shards on this segment.
    let ledge: Point | null = null
    if (start && m.diving && tip.y >= start.y) {
      for (const surface of this.world.platforms) {
        const p = tipContact(
          start,
          tip,
          {
            left: surface.left * scale - ox,
            right: surface.right * scale - ox,
            top: surface.top * scale - oy,
            bottom: surface.top * scale - oy,
          },
          spread,
        )
        if (p) {
          ledge = p
          Object.assign(tip, p)
        }
      }
    }
    const bounce = (point?: Point) => {
      if (!m.diving || !m.strikeActive || m.grounded) return
      const frame = m.diveFrame
      m.bounce(point && { x: (point.x + ox) / scale, y: (point.y + oy) / scale })
      this.paint.contact = { x: m.x, y: m.y, face: m.face, frame }
      m.x = clamp(m.x, radius, this.world.width - radius)
    }
    this.element.dispatchEvent(
      new CustomEvent('silk-strike', {
        detail: {
          ...tip,
          pageX: x * this.scale,
          pageY: y * this.scale,
          from: start,
          radius: reach * scale,
          halfWidth: spread,
          contact: (rect: Target) => (start ? tipContact(start, tip, rect, spread) : null),
          dx: m.attackDir.x,
          dy: m.attackDir.y,
          impact: (kind?: Impact, count?: number) => m.impact(kind, count),
          bounce,
        },
      }),
    )
    if (ledge) bounce(ledge)
  }
  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop)
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.08) : 0
    this.last = now
    if (this.layout.dirty) this.refresh()
    this.poll()
    if (this.paused) {
      this.drag?.cancel()
      this.clearShake()
      this.inputs.clear()
      this.draw()
      return
    }
    this.clock += dt
    if (this.player.carry) {
      this.drag?.update(dt)
      this.draw()
      return
    }
    this.elapsed += dt
    const m = this.player
    const prevX = m.x,
      prevY = m.y
    while (this.elapsed >= step) {
      this.paint.particles.update(step)
      const previousLetters = m.lettersHit
      this.world.viewTop = scrollY / this.scale
      m.tick(this.world, this.emitStrike)
      // Later contacts can add to a swing without repeating the action or camera shake.
      if (previousLetters > 0 && m.lettersHit > previousLetters) this.sounds.action('letter', m)
      this.elapsed -= step
      for (const action of m.events.splice(0)) {
        if (action === 'bind') this.paint.particles.charge(m.x, m.y - 49.5)
        if (action === 'bindCancel') this.paint.particles.clear()
        if (action === 'bindBurst') this.paint.particles.emit(m.x, m.y - 49.5)
        this.shake.action(action)
        this.sounds.action(action, m)
        this.element.dispatchEvent(new CustomEvent('silk-action', { detail: { action } }))
      }
      this.shake.update(step, m.rumbling)
    }
    this.applyShake()
    // Let readers scroll away when stationary. Resume tracking on movement.
    if (prevX !== m.x || prevY !== m.y || m.cast || m.attackTime || m.holdingApex) this.follow()
    this.sounds.movement(m, dt)
    this.draw()
  }
  private draw() {
    const m = this.player
    const x = m.x * this.scale - scrollX + this.shiftX
    const y = m.y * this.scale - scrollY + this.shiftY
    const show =
      this.sounds.size > 0 &&
      (!this.sounds.enabled || this.sounds.suspended || !this.sounds.volume) &&
      !m.carry &&
      !this.panel.dialog.open &&
      x > 0 &&
      x < innerWidth &&
      y > 0 &&
      y - 105 * this.scale < innerHeight
    if (this.audioPrompt.hidden === show) this.audioPrompt.hidden = !show
    const transform =
      'translate(' +
      ((m.x - 33) * this.scale - scrollX + this.shiftX) +
      'px,' +
      ((m.y - 105) * this.scale - scrollY + this.shiftY) +
      'px) scale(' +
      this.scale +
      ')'
    if (this.lastAnchor !== transform) {
      this.lastAnchor = transform
      this.panel.trigger.style.transform = transform
      const iconX = clamp(x + 28 * this.scale, 4, this.element.clientWidth - 34)
      const iconY = clamp(y - 112 * this.scale - 13, 4, this.element.clientHeight - 34)
      this.audioPrompt.style.transform = 'translate(' + iconX + 'px,' + iconY + 'px)'
      if (this.panel.dialog.open) this.panel.position()
    }
    const c = this.ctx
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    c.scale(this.ratio, this.ratio)
    const dy = m.holdingApex && m.y === soarReach ? 0 : this.shiftY
    c.translate((this.shiftX - scrollX) / this.scale, (dy - scrollY) / this.scale)
    this.paint.draw(c, m, this.clock)
    if (this.debug.enabled) {
      c.save()
      if (this.panel.dialog.open) {
        const r = this.panel.surface.getBoundingClientRect()
        c.setTransform(1, 0, 0, 1, 0, 0)
        c.beginPath()
        c.rect(0, 0, c.canvas.width, c.canvas.height)
        const ratio = this.ratio / this.scale
        c.rect(r.left * ratio, r.top * ratio, r.width * ratio, r.height * ratio)
        c.clip('evenodd')
      }
      this.debug.draw(c, m, this.world, this.scale, this.ratio / this.scale, this.shiftX, dy)
      c.restore()
    }
  }
}
