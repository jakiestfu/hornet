import { buttons } from 'keyline-ui'
import { actions, bindings } from './bindings.ts'
import type { Action } from '../controller'

// Resolve Keyline's standard button positions once, outside the frame loop.
const inputs = actions.map((action) => ({
  action,
  indices: bindings[action].buttons.map((button) => buttons.indexOf(button)),
  stick: bindings[action].stick,
}))

export function readPad(pad: Gamepad | null) {
  const actions = new Set<Action>()
  let menu = false
  if (pad) {
    for (const { action, indices, stick } of inputs) {
      let pressed = false
      for (const index of indices) if (pad.buttons[index]?.pressed) pressed = true
      if (stick) {
        const [axis, threshold] = stick
        const value = pad.axes[axis] ?? 0
        if (threshold < 0 ? value < threshold : value > threshold) pressed = true
      }
      if (!pressed) continue
      if (action === 'menu') menu = true
      else actions.add(action)
    }
  }
  return { actions, menu }
}
