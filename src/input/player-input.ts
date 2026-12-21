import { keys } from './bindings.ts'
import { readPad } from './gamepad.ts'
import type { Controller, Action } from '../controller'

// Combine keyboard, manual and gamepad actions, keeping menu edges independent
// of gameplay. A pause clears held gameplay actions but not a held Menu button.
export class PlayerInput {
  private padActions = new Set<Action>()
  private manual = new Set<Action>()
  private menuHeld = false
  private tabHeld = false
  private readonly player: Controller
  constructor(player: Controller) {
    this.player = player
  }
  listen(signal: AbortSignal, paused: () => boolean) {
    const keyboard = (e: KeyboardEvent) => {
      if (paused()) return
      const key = keys.get(e.code)
      if (!key) return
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
  }
  input(action: Action, down: boolean) {
    if (down) this.manual.add(action)
    else this.manual.delete(action)
    this.player.input(action, down || this.padActions.has(action))
  }
  clear() {
    this.player.clear()
    this.manual.clear()
    this.padActions.clear()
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
    const { actions, menu } = readPad(pad)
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
    for (const key of changed) {
      const down = actions.has(key) || this.manual.has(key)
      if (down !== this.player.held.has(key)) this.player.input(key, down)
    }
  }
}
