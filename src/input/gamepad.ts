import { buttons } from 'keyline-ui'
import { actions, axes, bindings, type Bindings } from './bindings.ts'
import type { Action } from '../controller'

// Capture uses a higher threshold so stick drift won't assign a direction.
export function pressedInputs(pad: Gamepad, capture = false) {
  const pressed = new Set<string>()
  for (let i = 0; i < buttons.length; i++) if (pad.buttons[i]?.pressed) pressed.add(buttons[i])
  for (let i = 0; i < axes.length; i++) {
    const value = pad.axes[i] ?? 0
    const threshold = capture ? 0.7 : i % 2 ? 0.45 : 0.35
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
