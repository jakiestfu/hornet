import { mount, type RebindRequest, type RebindState } from 'keyline-ui'
import {
  actions,
  assign,
  bindings,
  owner,
  sameBindings,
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
  bar: HTMLElement,
  layout: () => void,
  directions: (slot: number) => void,
  saved: (persisted: boolean) => void,
) {
  const message = document.createElement('span')
  message.role = 'status'
  let preview: ReturnType<typeof mount> | undefined
  let waiting = false
  let confirming = false
  let draft: Bindings | undefined
  const device = () => (host.padName ? 'buttons' : 'codes')
  const current = () => draft ?? host.inputs.bindings

  function button(text: string, click: () => void) {
    const el = document.createElement('button')
    el.textContent = text
    el.onclick = click
    return el
  }

  function prompt(text: string, ...choices: HTMLButtonElement[]) {
    message.textContent = text
    bar.replaceChildren(message, ...choices)
  }
  const reset = button('Reset controls', () => {
    confirm('Reset keyboard and gamepad controls?', 'Reset', bindings)
  })
  const cancel = button('Cancel', idle)
  const save = button('Save', () => {
    if (!draft) return
    host.inputs.bindings = draft
    draft = undefined
    const persisted = saveBindings(host.inputs.bindings)
    host.element.dispatchEvent(new CustomEvent('silk-controls'))
    idle()
    saved(persisted)
  })
  save.id = 'save-controls'
  save.disabled = true

  function idle() {
    confirming = false
    save.disabled = !draft
    prompt(
      draft ? 'Save here, then update your bookmarklet.' : 'Select a binding to change it.',
      reset,
      save,
    )
  }
  function edit(map: Bindings) {
    draft = sameBindings(map, host.inputs.bindings) ? undefined : map
    idle()
    layout()
  }
  function confirm(text: string, operation: string, map: Bindings) {
    confirming = true
    prompt(
      text,
      cancel,
      button(operation, () => edit(map)),
    )
    cancel.focus({ preventScroll: true })
    layout()
  }

  // Each Keyline ID addresses one slot. Ask before replacing another action.
  function onRebind(request: RebindRequest) {
    const [id, index] = request.id.split(':')
    const action = actions.find((action) => action === id)
    if (!action || request.device !== (host.padName ? 'gamepad' : 'keyboard')) return
    const slot = Number(index)
    const type = device()
    const map = current()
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
    } else edit(next)
  }

  function onRebindChange(state: RebindState | null) {
    waiting = !!state
    if (!state) {
      if (host.padName) host.inputs.suppressHeldPad()
      idle()
      return
    }
    if (state.id.startsWith('move:')) {
      directions(Number(state.id.split(':')[1]))
      return
    }
    confirming = false
    prompt(
      state.label +
        (host.padName ? ' · Press a button or tilt a stick.' : ' · Press a key.') +
        ' Esc to cancel.',
    )
  }

  // The list can show unassigned inputs and alternatives that have no diagram label.
  // Only mount a Keyline listener for the active slot.
  function listen(action: Control, slot: number, el: HTMLButtonElement) {
    const code = current()[action][device()][slot]
    const id = action + ':' + slot
    const label = labels[action]
    const binding = host.padName && code ? padBinding(code, label) : { label, code: code || '…' }
    try {
      preview = mount(document.createElement('span'), [{ ...binding, id }], {
        ...profile(code ? host.padName : ''),
        mode: 'list',
        labels: false,
        rebind: { hint: false },
        onRebind,
        onRebindChange(state) {
          el.setAttribute('aria-pressed', String(!!state))
          if (!state) {
            preview?.destroy()
            preview = undefined
          }
          onRebindChange(state)
        },
      })
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      prompt('This page blocks Keyline. Try the browser extension.', reset, save)
      return
    }
    preview.beginRebind(id)
  }

  function slot(action: Control, index: number, cap: Node | string) {
    const cell = document.createElement('span')
    const el = button('', () => listen(action, index, el))
    const code = current()[action][device()][index]
    const name = labels[action] + (index ? ' alternate' : ' primary')
    el.dataset.control = action
    el.dataset.slot = String(index)
    el.title = code ? inputName(code, host.padName) : 'Unassigned'
    el.setAttribute('aria-label', name + ', ' + el.title)
    el.append(cap)
    cell.append(el)
    if (code) {
      const clear = button('×', () => edit(assign(current(), device(), action, index)))
      clear.setAttribute('aria-label', 'Clear ' + name)
      cell.append(clear)
    }
    return cell
  }
  function stop() {
    preview?.destroy()
    waiting = false
    idle()
  }
  return {
    get map() {
      return current()
    },
    get busy() {
      return waiting || confirming
    },
    callbacks: { onRebind, onRebindChange },
    slot,
    stop,
    discard() {
      draft = undefined
      stop()
    },
    escape() {
      if (!confirming) return false
      idle()
      return true
    },
  }
}
