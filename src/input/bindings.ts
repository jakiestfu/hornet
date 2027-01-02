import { buttons } from 'keyline-ui'
import type { Action } from '../controller'

export type Control = Action | 'menu'
export type Device = 'codes' | 'buttons'
export type Bindings = Record<Control, Record<Device, string[]>>

// Keep directions first so simultaneous presses set the aim before the action.
// Stick directions are independent inputs, separate from pressing L3 or R3.
export const bindings: Bindings = {
  left: { codes: ['KeyA', 'ArrowLeft'], buttons: ['left', 'ls:left'] },
  right: { codes: ['KeyD', 'ArrowRight'], buttons: ['right', 'ls:right'] },
  up: { codes: ['KeyW', 'ArrowUp'], buttons: ['up', 'ls:up'] },
  down: { codes: ['KeyS', 'ArrowDown'], buttons: ['down', 'ls:down'] },
  walk: { codes: ['ShiftLeft', 'ShiftRight'], buttons: [] },
  jump: { codes: ['Space'], buttons: ['south'] },
  bind: { codes: ['KeyB'], buttons: ['east'] },
  dash: { codes: ['KeyK'], buttons: ['rt'] },
  attack: { codes: ['KeyJ'], buttons: ['west'] },
  clawline: { codes: ['KeyE'], buttons: ['lt', 'lb'] },
  taunt: { codes: ['KeyT'], buttons: ['rs'] },
  menu: { codes: [], buttons: ['start'] },
}

export const actions = Object.keys(bindings) as Control[]
export const axes = [
  ['ls:left', 'ls:right'],
  ['ls:up', 'ls:down'],
  ['rs:left', 'rs:right'],
  ['rs:up', 'rs:down'],
]
const padInputs = new Set<string>([...buttons, ...axes.flat()])

export function validInput(device: Device, code: string) {
  if (device === 'buttons') return padInputs.has(code)
  return (
    /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(code) &&
    !['Escape', 'Tab', 'MetaLeft', 'MetaRight', 'Unidentified', 'Process'].includes(code)
  )
}

export function validBindings(value: unknown): value is Bindings {
  const map = value as Bindings
  for (const device of ['codes', 'buttons'] as const) {
    const seen = new Set<string>()
    for (const action of actions) {
      const inputs = map?.[action]?.[device]
      if (!Array.isArray(inputs) || inputs.length > 2) return false
      for (const code of inputs) {
        if (typeof code !== 'string' || !validInput(device, code) || seen.has(code)) return false
        seen.add(code)
      }
    }
  }
  return true
}

export function sameBindings(a: Bindings, b: Bindings) {
  function sameSlots(left: string[], right: string[]) {
    return left.length === right.length && left.every((code, i) => code === right[i])
  }
  return actions.every(
    (id) => sameSlots(a[id].codes, b[id].codes) && sameSlots(a[id].buttons, b[id].buttons),
  )
}

export function owner(map: Bindings, device: Device, code: string) {
  return actions.find((action) => map[action][device].includes(code))
}

// Replace one slot, exchanging inputs on conflict. An empty slot moves the
// input instead. Compact cleared slots so the remaining input is primary.
export function assign(
  map: Bindings,
  device: Device,
  action: Control,
  slot: number,
  code?: string,
) {
  const next = structuredClone(map)
  const target = next[action][device]
  const other = code && owner(next, device, code)
  if (other && code) {
    const source = next[other][device]
    const index = source.indexOf(code)
    if (target[slot]) source[index] = target[slot]
    else if (other === action) return map
    else source.splice(index, 1)
  }
  if (code) target[Math.min(slot, target.length)] = code
  else target.splice(slot, 1)
  return next
}
