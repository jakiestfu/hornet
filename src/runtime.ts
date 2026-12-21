import { playground } from './playground'
import type { Measure } from './terrain'
import localSounds from 'local-sounds'
import { AudioBank } from './audio'
import { readPad } from './gamepad'
import { settings } from './settings'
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
  type World,
  type Surface,
  type ImageWall,
} from './controller'
import { tipContact, type Target } from './contact'
import { CameraShake } from './shake'
import { Painter } from './paint'

const keys: Record<string, Action> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyS: 'down',
  KeyW: 'up',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ShiftLeft: 'walk',
  ShiftRight: 'walk',
  Space: 'jump',
  KeyJ: 'attack',
  KeyK: 'dash',
  KeyE: 'clawline',
  KeyB: 'bind',
  KeyT: 'taunt',
}
export class CharacterRuntime {
  readonly player = new Controller()
  readonly paint = new Painter()
  paused = false
  readonly sounds = new AudioBank()
  readonly panel: ReturnType<typeof settings>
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
  private tabHeld = false
  private menuHeld = false
  private audioPrompt = document.createElement('button')
  private padRetryAt = 0
  private padRetryDelay = 500
  private padActions = new Set<Action>()
  private manual = new Set<Action>()
  world: World = { width: 0, height: 0, platforms: [], ceilings: [] }
  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d')!
  private frame = 0
  private listeners?: AbortController
  private last = 0
  private clock = 0
  private elapsed = 0
  scale = 1
  private ratio = 1
  private dirty = true
  private observed = new Set<Element>()
  readonly pageLayouts = new Set<Measure>()
  private platformNodes: Element[] = []
  private resizeObserver = new ResizeObserver(() => {
    this.dirty = true
  })
  readonly element: HTMLElement
  constructor(element: HTMLElement) {
    this.element = element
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
      this.setSound(true)
      this.audioPrompt.blur()
    }
    this.audioPrompt.id = 'unlock'
    root.append(this.canvas, this.audioPrompt)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.shake.mode = 'off'
    this.panel = settings(this, root, this.canvas)
  }
  connectedCallback() {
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
    // Capture activation before page handlers can consume it. Touch and pen
    // interactions can grant autoplay permission on release instead of press.
    const unlock = (e: Event) => {
      if (document.hidden || !this.sounds.suspended || !this.sounds.volume) return
      if (e.composedPath().includes(this.audioPrompt)) return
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
    const keyboard = (e: KeyboardEvent) => {
      if (this.panel.dialog.open) return
      const key = keys[e.code]
      if (!key || this.paused) return
      if (e.type === 'keyup') {
        this.input(key, false)
        return
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.defaultPrevented ||
        e
          .composedPath()
          .some(
            (el) =>
              el instanceof Element &&
              el.closest('input,select,button,textarea,[contenteditable],dialog,[role="textbox"]'),
          )
      )
        return
      if (key !== 'walk') e.preventDefault()
      if (!e.repeat) this.input(key, true)
    }
    window.addEventListener('keydown', keyboard, { signal })
    window.addEventListener('keyup', keyboard, { signal })
    window.addEventListener(
      'blur',
      () => {
        this.clearInput()
        this.sounds.stop()
      },
      { signal },
    )
    window.addEventListener(
      'scroll',
      (event) => {
        // Document scrolling only changes the camera. Nested scroll regions
        // actually move their children relative to the document.
        if (event.target !== document && event.target !== window) this.dirty = true
      },
      { capture: true, passive: true, signal },
    )
    window.addEventListener(
      'resize',
      () => {
        this.dirty = true
      },
      { signal },
    )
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
    this.resizeObserver.disconnect()
    this.observed.clear()
    cancelAnimationFrame(this.frame)
  }
  setSound(enabled: boolean) {
    if (enabled) this.sounds.unlock()
    else this.sounds.stop()
    this.sounds.enabled = enabled
    this.element.dispatchEvent(new CustomEvent('silk-sound', { detail: enabled }))
  }
  input(action: Action, down: boolean) {
    if (down) this.manual.add(action)
    else this.manual.delete(action)
    this.player.input(action, down || this.padActions.has(action))
  }
  private clearInput() {
    this.player.clear()
    this.manual.clear()
    this.padActions.clear()
  }
  private poll() {
    let pad: Gamepad | null = null
    const active = !document.hidden && document.hasFocus()
    if (this.gamepad && active) {
      try {
        pad =
          Array.from(navigator.getGamepads?.() ?? []).find(
            (g) => g?.connected && g.mapping === 'standard',
          ) ?? null
      } catch {
        /* A cross-origin iframe may not have gamepad permission. */
      }
    }
    // Losing focus releases held buttons without changing the displayed layout.
    const name = !active && this.gamepad ? this.padName : pad ? pad.id || 'Controller' : ''
    if (this.padName !== name) {
      this.padName = name
      if (this.panel.dialog.open) this.panel.controls()
      this.element.dispatchEvent(new CustomEvent('silk-gamepad', { detail: !!name }))
    }
    const { actions, menu } = readPad(pad)
    // Stick movement and buttons can recover interrupted audio. Browsers
    // may still require a click, so back off while an input stays held.
    if (!pad || !this.sounds.suspended || !this.sounds.volume) {
      this.padRetryAt = 0
      this.padRetryDelay = 500
    } else if (
      actions.size ||
      menu ||
      pad.axes.some((v) => Math.abs(v) > 0.35) ||
      pad.buttons.some((b) => b.pressed)
    ) {
      const now = performance.now()
      const pressed =
        (menu && !this.menuHeld) ||
        (!this.paused && [...actions].some((a) => !this.padActions.has(a)))
      if (now >= this.padRetryAt || pressed) {
        this.sounds.unlock()
        this.padRetryAt = now + this.padRetryDelay
        this.padRetryDelay = Math.min(8000, this.padRetryDelay * 2)
      }
    }
    if (menu && !this.menuHeld) this.panel.toggle()
    this.menuHeld = menu
    const tab = actions.has('left') || actions.has('right')
    if (this.panel.dialog.open && tab && !this.tabHeld) this.panel.selectTab(actions.has('right'))
    this.tabHeld = tab
    if (this.paused) return
    if (!actions.size && !this.padActions.size) return
    const changed = new Set([...this.padActions, ...actions])
    this.padActions = actions
    for (const key of changed) {
      const down = actions.has(key) || this.manual.has(key)
      if (down !== this.player.held.has(key)) this.player.input(key, down)
    }
  }
  playground(root: HTMLElement) {
    return playground(this, root)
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
  reset() {
    this.paint.contact = undefined
    this.paint.particles.clear()
    this.clearShake()
    this.clearInput()
    this.sounds.stop()
    this.player.reset(this.world)
    this.follow()
    this.last = 0
  }
  refresh() {
    if (!this.element.isConnected) return
    this.lastAnchor = ''
    const m = this.player
    const onFloor = m.grounded && Math.abs(m.y - this.world.height) < 0.01
    // Preserve contact across page reflow, even with offscreen elements.
    const support = m.grounded
      ? this.world.platforms.findIndex(
          (r) => Math.abs(m.y - r.top) < 0.01 && m.x >= r.left && m.x <= r.right,
        )
      : -1
    const anchor = this.platformNodes[support]
    const edge = this.world.platforms[support]?.section
    const imageEdge = this.world.platforms[support]?.imageEdge
    const pageWall =
      m.wall && Math.abs(m.x - (m.wall < 0 ? radius : this.world.width - radius)) < 0.01
    const surfaces = [...document.querySelectorAll('[data-silk-platform]')]
    const ceilings = [...document.querySelectorAll('[data-silk-ceiling]')]
    const floor = document.querySelector('[data-silk-floor]')
    const observed = new Set<Element>([
      this.element,
      document.documentElement,
      document.body,
      ...surfaces,
      ...ceilings,
    ])
    if (floor) observed.add(floor)
    const w = this.element.clientWidth,
      h = this.element.clientHeight
    const oldScale = this.scale
    this.scale = clamp(Math.min(w / 800, h / 700), 0.68, 1.2) * this.size
    this.player.x *= oldScale / this.scale
    this.player.y *= oldScale / this.scale
    this.ratio = this.scale * Math.min(devicePixelRatio, 2)
    const width = Math.round((w * this.ratio) / this.scale),
      height = Math.round((h * this.ratio) / this.scale)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    const s = this.scale
    const page = document.scrollingElement ?? document.documentElement
    const pageWidth = Math.max(w, page.scrollWidth)
    const pageHeight = Math.max(h, page.scrollHeight)
    const left = window.scrollX,
      top = window.scrollY
    const bounds = (el: Element, underside = false) => {
      const r = el.getBoundingClientRect()
      const moved = this.shakeLayers.size && el.closest('[data-silk-camera]')
      const dx = moved ? this.shiftX : 0,
        dy = moved ? this.shiftY : 0
      return {
        left: (r.left + left - dx) / s,
        right: (r.right + left - dx) / s,
        top: ((underside ? r.bottom : r.top) + top - dy) / s,
        bottom: (r.bottom + top - dy) / s,
      }
    }
    const limit = floor && bounds(floor)
    const bottom = limit && limit.right > limit.left && limit.top > 0 ? limit.top : pageHeight / s
    this.platformNodes = []
    const platforms: Surface[] = []
    const add = (el: Element, r: Surface) => {
      if (r.right <= r.left || r.top <= 0 || el === floor) return
      this.platformNodes.push(el)
      platforms.push(r)
      if (
        el === anchor &&
        r.section === edge &&
        r.imageEdge === imageEdge &&
        r.top > body &&
        m.x >= r.left &&
        m.x <= r.right
      )
        m.y = r.top
    }
    for (const el of surfaces) add(el, bounds(el))
    const walls: ImageWall[] = []
    for (const layout of this.pageLayouts) layout(bounds, add, observed, s, walls)
    for (const el of this.observed) if (!observed.has(el)) this.resizeObserver.unobserve(el)
    for (const el of observed) if (!this.observed.has(el)) this.resizeObserver.observe(el)
    this.observed = observed
    this.world = {
      width: pageWidth / s,
      height: bottom,
      viewHeight: h / s,
      entryToFloor: !limit && pageHeight > h,
      platforms,
      walls,
      ceilings: ceilings
        .map((el) => bounds(el, true))
        .filter((r) => r.right > r.left && r.top >= 0),
    }
    if (pageWall) m.x = m.wall < 0 ? radius : this.world.width - radius
    m.x = clamp(m.x, radius, this.world.width - radius)
    m.y = onFloor ? bottom : Math.min(m.y, bottom)
    m.rescaleCast(oldScale / s)
    this.paint.silkFilter =
      getComputedStyle(this.element).getPropertyValue('--silk-thread-filter').trim() || 'none'
    this.dirty = false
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
      cast?.kind === 'soar' && cast.age >= cast.reelAt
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
    const { x, y, radius: reach, from } = m.strike()
    const scale = this.scale,
      ox = scrollX - this.shiftX,
      oy = scrollY - this.shiftY
    const tip = { x: x * scale - ox, y: y * scale - oy }
    const start = from && { x: from.x * scale - ox, y: from.y * scale - oy }
    // Stop the swept tip at the first solid ledge. The page adapter can
    // still resolve closer glyphs, border tiles or shards on this segment.
    let ledge: Point | null = null
    if (start && m.diving && tip.y >= start.y) {
      for (const surface of this.world.platforms) {
        const p = tipContact(start, tip, {
          left: surface.left * scale - ox,
          right: surface.right * scale - ox,
          top: surface.top * scale - oy,
          bottom: surface.top * scale - oy,
        })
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
          contact: (rect: Target) => (start ? tipContact(start, tip, rect) : null),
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
    if (this.dirty) this.refresh()
    this.poll()
    if (this.paused) {
      this.clearShake()
      this.clearInput()
      this.draw()
      return
    }
    this.elapsed += dt
    this.clock += dt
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
  }
}
