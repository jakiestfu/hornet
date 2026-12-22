import { mount, type RebindRequest, type RebindState } from 'keyline-ui'
import {
  actions,
  assign,
  bindings,
  owner,
  validInput,
  type Bindings,
  type Control,
} from '../input/bindings'
import { connectedPad, stickDirection } from '../input/gamepad'
import { saveBindings } from '../input/preferences'
import type { CharacterRuntime } from '../runtime'
import { device as profile, inputName, labels, padBinding } from './controls'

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
  grid.hidden = bar.hidden = true
  let preview: ReturnType<typeof mount> | undefined
  const slots: (() => void)[] = []
  let waiting = false
  let confirming = false
  let saved = true
  const device = () => (host.padName ? 'buttons' : 'codes')

  function button(text: string, click: () => void) {
    const el = document.createElement('button')
    el.textContent = text
    el.onclick = click
    return el
  }

  function prompt(text: string, ...choices: HTMLButtonElement[]) {
    message.textContent = text
    bar.replaceChildren(message, ...choices)
    bar.hidden = !text
  }
  const reset = button('Reset controls', () => {
    confirm('Reset keyboard and gamepad controls?', 'Reset', bindings)
  })
  const cancel = button('Cancel', idle)
  function idle() {
    confirming = false
    const warning = saved ? '' : 'Storage blocked. Changes last until reload.'
    if (grid.hidden) prompt(warning)
    else prompt(warning || 'Select a slot to change it.', reset)
  }
  function save(map: Bindings) {
    host.inputs.bindings = map
    saved = saveBindings(map)
    host.element.dispatchEvent(new CustomEvent('silk-controls'))
    if (!grid.hidden) for (const refresh of slots) refresh()
    idle()
    layout()
  }
  function confirm(text: string, operation: string, map: Bindings) {
    confirming = true
    prompt(
      text,
      cancel,
      button(operation, () => save(map)),
    )
    cancel.focus({ preventScroll: true })
    layout()
  }

  // Keyline replaces a whole binding. Each ID addresses just one of Hornet's
  // two slots. Keep the other slot and ask before swapping an occupied input.
  function onRebind(request: RebindRequest) {
    const [id, index] = request.id.split(':')
    const action = actions.find((action) => action === id)
    if (!action || request.device !== (host.padName ? 'gamepad' : 'keyboard')) return
    const slot = Number(index)
    const type = device()
    const map = host.inputs.bindings
    const code =
      request.device === 'keyboard'
        ? request.code
        : (request.gamepad.button ?? stickDirection(connectedPad(), request.gamepad.stick))
    if (!code || !validInput(type, code)) return
    const other = owner(map, type, code)
    const next = assign(map, type, action, slot, code)
    if (other && other !== action) {
      confirm(
        inputName(code, host.padName) + ' is assigned to ' + labels[other] + '.',
        map[action][type][slot] ? 'Swap' : 'Move',
        next,
      )
    } else save(next)
  }

  function onRebindChange(state: RebindState | null) {
    waiting = !!state
    if (!state) {
      if (host.padName) host.inputs.suppressHeldPad()
      idle()
      return
    }
    // A grouped movement label needs a direction before it can be rebound.
    if (state.id.startsWith('move:')) {
      start()
      grid.querySelector<HTMLButtonElement>('[data-slot="' + state.id.split(':')[1] + '"]')?.focus()
      return
    }
    confirming = false
    prompt(
      state.label +
        (host.padName ? ' · Press a button or tilt a stick.' : ' · Press a key.') +
        ' Esc to cancel.',
    )
  }

  function listen(action: Control, slot: number, el: HTMLButtonElement) {
    const code = host.inputs.bindings[action][device()][slot]
    const id = action + ':' + slot
    const label = labels[action]
    const binding = host.padName && code ? padBinding(code, label) : { label, code: code || '…' }
    const caption = el.textContent
    const cap = document.createElement('span')
    try {
      preview = mount(cap, [{ ...binding, id }], {
        ...profile(code ? host.padName : ''),
        mode: 'list',
        ink: 'currentColor',
        labels: false,
        rebind: { hint: false },
        onRebind,
        onRebindChange(state) {
          el.setAttribute('aria-pressed', String(!!state))
          if (!state) {
            preview?.destroy()
            preview = undefined
            el.textContent = caption
          }
          onRebindChange(state)
        },
      })
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      prompt('This page blocks Keyline. Try the browser extension.', reset)
      return
    }
    el.replaceChildren(code ? cap : '…')
    preview.beginRebind(id)
  }

  function createSlots() {
    for (const action of actions) {
      const row = document.createElement('div')
      row.append(labels[action])
      for (const slot of [0, 1]) {
        const cell = document.createElement('span')
        const el = button('', () => listen(action, slot, el))
        el.dataset.control = action
        el.dataset.slot = String(slot)
        const clear = button('×', () => {
          save(assign(host.inputs.bindings, device(), action, slot))
          el.focus()
        })
        const name = labels[action] + (slot ? ' alternate' : ' primary')
        clear.setAttribute('aria-label', 'Clear ' + name)
        slots.push(() => {
          const code = host.inputs.bindings[action][device()][slot]
          el.title = code ? inputName(code, host.padName) : 'Unassigned'
          el.textContent = code ? inputName(code, host.padName, true) : '+'
          el.setAttribute('aria-label', name + ', ' + el.title)
          clear.hidden = !code
        })
        cell.append(el, clear)
        row.append(cell)
      }
      grid.append(row)
    }
  }
  function start() {
    grid.hidden = false
    toggle.textContent = 'Done'
    grid.scrollTop = 0
    if (!slots.length) createSlots()
    for (const refresh of slots) refresh()
    idle()
    layout()
  }
  function stop() {
    preview?.destroy()
    if (host.padName && !grid.hidden) host.inputs.suppressHeldPad()
    grid.hidden = bar.hidden = true
    confirming = waiting = false
    toggle.textContent = 'Rebind'
  }
  toggle.onclick = () => {
    if (grid.hidden) start()
    else {
      stop()
      layout()
    }
  }
  function escape() {
    if (!confirming) return false
    idle()
    return true
  }
  return {
    get active() {
      return !grid.hidden
    },
    get busy() {
      return waiting || confirming || !grid.hidden
    },
    callbacks: { onRebind, onRebindChange },
    stop,
    escape,
  }
}
