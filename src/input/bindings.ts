import type { buttons } from 'keyline-ui'
import type { Action } from '../controller'

type Binding = {
  codes: readonly string[]
  buttons: readonly (typeof buttons)[number][]
  // Web Gamepad left stick axis and signed activation threshold.
  stick?: readonly [axis: 0 | 1, threshold: number]
}

// Keep directions first so simultaneous presses set the aim before the action.
export const bindings: Record<Action | 'menu', Binding> = {
  left: { codes: ['KeyA', 'ArrowLeft'], buttons: ['left'], stick: [0, -0.35] },
  right: { codes: ['KeyD', 'ArrowRight'], buttons: ['right'], stick: [0, 0.35] },
  up: { codes: ['KeyW', 'ArrowUp'], buttons: ['up'], stick: [1, -0.45] },
  down: { codes: ['KeyS', 'ArrowDown'], buttons: ['down'], stick: [1, 0.45] },
  walk: { codes: ['ShiftLeft', 'ShiftRight'], buttons: [] },
  jump: { codes: ['Space'], buttons: ['south'] },
  bind: { codes: ['KeyB'], buttons: ['east'] },
  dash: { codes: ['KeyK'], buttons: ['rt'] },
  attack: { codes: ['KeyJ'], buttons: ['west'] },
  clawline: { codes: ['KeyE'], buttons: ['lt', 'lb'] },
  taunt: { codes: ['KeyT'], buttons: ['rs'] },
  menu: { codes: [], buttons: ['start'] },
}

export const actions = Object.keys(bindings) as (keyof typeof bindings)[]
export const keys = new Map<string, Action>()
for (const action of actions) {
  if (action !== 'menu') for (const code of bindings[action].codes) keys.set(code, action)
}
