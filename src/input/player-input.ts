import { loadBindings } from './preferences.ts'
import { owner } from './bindings.ts'
import { pressedInputs, readPad } from './gamepad.ts'
import type { Controller, Action } from '../controller'

// Combine keyboard, manual and gamepad actions, keeping menu edges independent
// of gameplay. A pause clears held gameplay actions but not a held Menu button.
export class PlayerInput {
  bindings = loadBindings()
  private heldCodes = new Set<string>()
  private waitForRelease = false
  private padActions = new Set<Action>()
  private manual = new Set<Action>()
  private menuHeld = false
  private tabHeld = false
  private readonly player: Controller
  constructor(player: Controller) {
    this.player = player
  }
  listen(signal: AbortSignal, paused: () => boolean, toggle: () => void) {
    const keyboard = (e: KeyboardEvent) => {
      const key = owner(this.bindings, 'codes', e.code)
      if (!key) return
      if (e.type === 'keyup') {
        if (key !== 'menu' && this.heldCodes.delete(e.code)) this.sync(key)
        return
      }
      if (
        paused() ||
        (e.ctrlKey && !e.code.startsWith('Control') && !this.hasModifier('Control')) ||
        e.metaKey ||
        (e.altKey && !e.code.startsWith('Alt') && !this.hasModifier('Alt')) ||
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
      e.preventDefault()
      if (e.repeat) return
      if (key === 'menu') return toggle()
      this.heldCodes.add(e.code)
      this.sync(key)
    }
    window.addEventListener('keydown', keyboard, { signal })
    window.addEventListener('keyup', keyboard, { signal })
  }
  private hasModifier(prefix: string) {
    return this.heldCodes.has(prefix + 'Left') || this.heldCodes.has(prefix + 'Right')
  }
  private sync(action: Action) {
    const down =
      this.manual.has(action) ||
      this.padActions.has(action) ||
      this.bindings[action].codes.some((code) => this.heldCodes.has(code))
    if (down !== this.player.held.has(action)) this.player.input(action, down)
  }
  input(action: Action, down: boolean) {
    if (down) this.manual.add(action)
    else this.manual.delete(action)
    this.sync(action)
  }
  clear() {
    this.player.clear()
    this.heldCodes.clear()
    this.manual.clear()
    this.padActions.clear()
  }
  suppressHeldPad() {
    this.waitForRelease = true
  }
  poll(enabled: boolean, lastName: string, paused: boolean) {
    let pad: Gamepad | null = null
    const active = !document.hidden && document.hasFocus()
    if (enabled && active) {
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
    const name = !active && enabled ? lastName : pad ? pad.id || 'Controller' : ''
    if (this.waitForRelease && (!pad || !pressedInputs(pad).size)) this.waitForRelease = false
    const { actions, menu } = readPad(this.waitForRelease ? null : pad, this.bindings)
    const toggle = menu && !this.menuHeld
    this.menuHeld = menu
    const horizontal = actions.has('left') || actions.has('right')
    const tab = horizontal && !this.tabHeld ? actions.has('right') : undefined
    this.tabHeld = horizontal
    let pressed = toggle
    if (!paused) {
      for (const action of actions) {
        if (!this.padActions.has(action)) {
          pressed = true
          break
        }
      }
    }
    return { pad, name, toggle, tab, actions, active: menu || actions.size > 0, pressed }
  }
  apply(actions: Set<Action>) {
    if (!actions.size && !this.padActions.size) return
    const changed = new Set([...this.padActions, ...actions])
    this.padActions = actions
    for (const key of changed) this.sync(key)
  }
}
