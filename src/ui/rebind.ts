import {
  actions,
  assign,
  bindings,
  owner,
  validInput,
  type Bindings,
  type Control,
  type Device,
} from '../input/bindings'
import { pressedInputs } from '../input/gamepad'
import { saveBindings } from '../input/preferences'
import type { CharacterRuntime } from '../runtime'
import { inputName, labels } from './controls'

export function bindingEditor(
  host: CharacterRuntime,
  root: HTMLElement,
  toggle: HTMLButtonElement,
  layout: () => void,
) {
  const grid = document.createElement('div')
  grid.id = 'slots'
  const bar = document.createElement('div')
  bar.id = 'edit-actions'
  const message = document.createElement('span')
  message.role = 'status'
  root.append(grid, bar)
  root.hidden = true
  let device: Device = 'codes'
  let target: { action: Control; slot: number; button: HTMLButtonElement } | undefined
  let listening = false
  let confirming = false
  let neutral = false
  let saved = true

  function button(text: string, click: () => void) {
    const el = document.createElement('button')
    el.textContent = text
    el.onclick = click
    return el
  }

  function prompt(text: string, ...choices: HTMLButtonElement[]) {
    message.textContent = text
    bar.replaceChildren(message, ...choices)
    layout()
  }
  const reset = button('Reset controls', () => {
    confirming = true
    prompt(
      'Reset keyboard and gamepad controls?',
      cancel,
      button('Reset', () => save(bindings)),
    )
    cancel.focus()
  })
  const cancel = button('Cancel', () => idle())
  function idle() {
    const focus = target?.button ?? (confirming ? reset : undefined)
    target?.button.removeAttribute('aria-pressed')
    target = undefined
    listening = confirming = false
    prompt(
      saved ? 'Select a slot to change it.' : 'Storage blocked. Changes last until reload.',
      reset,
    )
    focus?.focus({ preventScroll: true })
  }
  function save(map: Bindings) {
    host.inputs.bindings = map
    saved = saveBindings(map)
    host.element.dispatchEvent(new CustomEvent('silk-controls'))
    refresh()
    idle()
  }
  function update(code?: string) {
    if (!target) return
    const { action, slot } = target
    const map = host.inputs.bindings
    const other = code && owner(map, device, code)
    const next = assign(map, device, action, slot, code)
    if (code && other && other !== action) {
      listening = false
      const operation = map[action][device][slot] ? 'Swap' : 'Move'
      prompt(
        inputName(code, host.padName) + ' is assigned to ' + labels[other] + '.',
        cancel,
        button(operation, () => save(next)),
      )
      cancel.focus()
    } else save(next)
  }
  function refresh() {
    for (const el of grid.querySelectorAll('button')) {
      const action = el.dataset.control as Control
      const slot = Number(el.dataset.slot)
      const code = host.inputs.bindings[action][device][slot]
      const name = code ? inputName(code, host.padName) : 'Unassigned'
      el.textContent = code ? name : '+'
      el.title = name
      el.setAttribute('aria-label', labels[action] + (slot ? ' alternate, ' : ' primary, ') + name)
    }
  }
  function start() {
    device = host.padName ? 'buttons' : 'codes'
    root.hidden = false
    toggle.textContent = 'Done'
    grid.replaceChildren()
    grid.scrollTop = 0
    for (const action of actions) {
      const row = document.createElement('div')
      row.append(labels[action])
      for (const slot of [0, 1]) {
        const el = button('', () => {
          target?.button.removeAttribute('aria-pressed')
          target = { action, slot, button: el }
          el.setAttribute('aria-pressed', 'true')
          el.focus({ preventScroll: true })
          listening = true
          confirming = false
          const choices = [cancel]
          if (host.inputs.bindings[action][device][slot])
            choices.unshift(button('Clear', () => update()))
          prompt(
            device === 'buttons' ? 'Press a button or tilt a stick.' : 'Press a key.',
            ...choices,
          )
        })
        el.dataset.control = action
        el.dataset.slot = String(slot)
        row.append(el)
      }
      grid.append(row)
    }
    refresh()
    idle()
  }
  function stop() {
    if (root.hidden) return
    if (device === 'buttons') host.inputs.suppressHeldPad()
    target = undefined
    listening = confirming = neutral = false
    root.hidden = true
    toggle.textContent = 'Rebind'
  }
  toggle.onclick = () => {
    if (root.hidden) start()
    else {
      stop()
      layout()
    }
  }
  function escape() {
    if (!target && !confirming) return false
    idle()
    return true
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && escape()) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (!listening || device !== 'codes' || e.code === 'Tab' || e.metaKey) return
    if (e.target !== target?.button && (e.code === 'Enter' || e.code === 'Space')) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat && validInput(device, e.code)) update(e.code)
  }
  function poll(pad: Gamepad | null) {
    if (!pad || device !== 'buttons') return
    const pressed = pressedInputs(pad, true)
    if (neutral && listening && pressed.size === 1) update([...pressed][0])
    neutral = !pressed.size
  }
  return {
    get active() {
      return !root.hidden
    },
    stop,
    escape,
    keydown,
    poll,
  }
}
