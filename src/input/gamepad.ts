import { buttons } from 'keyline-ui'
import { actions, axes, bindings, type Bindings } from './bindings.ts'
import type { Action } from '../controller'

export function connectedPad() {
  try {
    return (
      Array.from(navigator.getGamepads?.() ?? []).find(
        (g) => g?.connected && g.mapping === 'standard',
      ) ?? null
    )
  } catch {
    // Cross-origin embeds can lack gamepad permission.
    return null
  }
}

// Keyline identifies stick movement. Bind its dominant axis independently
// of the other directions and of clicking the same stick.
export function stickDirection(pad: Gamepad | null, stick: 'left' | 'right') {
  if (!pad) return
  const x = stick === 'left' ? 0 : 2
  const i = Math.abs(pad.axes[x + 1]) > Math.abs(pad.axes[x]) ? x + 1 : x
  const value = pad.axes[i]
  if (Math.abs(value) >= 0.35) return axes[i][value < 0 ? 0 : 1]
}

export function pressedInputs(pad: Gamepad) {
  const pressed = new Set<string>()
  for (let i = 0; i < buttons.length; i++) if (pad.buttons[i]?.pressed) pressed.add(buttons[i])
  for (let i = 0; i < axes.length; i++) {
    const value = pad.axes[i] ?? 0
    const threshold = i % 2 ? 0.45 : 0.35
    if (Math.abs(value) > threshold) pressed.add(axes[i][value < 0 ? 0 : 1])
  }
  return pressed
}

export function readPad(pad: Gamepad | null, map: Bindings = bindings) {
  const down = new Set<Action>()
  let menu = false
  if (pad) {
    const pressed = pressedInputs(pad)
    for (const action of actions) {
      if (!map[action].buttons.some((key) => pressed.has(key))) continue
      if (action === 'menu') menu = true
      else down.add(action)
    }
  }
  return { actions: down, menu }
}
