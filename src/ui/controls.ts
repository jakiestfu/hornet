import {
  buttons as padButtons,
  describeControls,
  identifyGamepad,
  mount,
  renderSvg,
  type Binding,
  type Options,
} from 'keyline-ui'
import { actions, bindings, type Bindings, type Control } from '../input/bindings'
import type { Action } from '../controller'

export function device(padName: string): Options {
  if (!padName) return { device: 'keyboard' }
  const pad = identifyGamepad(padName)
  return { device: 'gamepad', controller: pad.match === 'fallback' ? 'xbox' : pad.profile }
}

const directionKeys = ['up', 'left', 'down', 'right'] as const
export const labels: Record<Control, string> = {
  left: 'Left',
  right: 'Right',
  up: 'Up',
  down: 'Down',
  walk: 'Walk',
  jump: 'Jump',
  attack: 'Slash',
  dash: 'Dash',
  clawline: 'Clawline',
  bind: 'Fast Bind',
  taunt: 'Taunt',
  menu: 'Settings',
}

export function padBinding(code: string, label: string): Binding {
  if (code.includes(':')) {
    const [side, direction] = code.split(':')
    return {
      label: label + ' (' + direction + ')',
      gamepad: { stick: side === 'ls' ? 'left' : 'right' },
    }
  }
  return { label, gamepad: { button: code as (typeof padButtons)[number] } }
}

export function inputName(code: string, padName: string) {
  if (code.includes(':')) {
    const [stick, direction] = code.split(':')
    return (stick === 'ls' ? 'L' : 'R') + ' stick ' + direction
  }
  const binding = padName ? padBinding(code, 'Input') : { label: 'Input', code }
  const action = describeControls([binding], device(padName)).actions[0]
  return action.available
    ? action.instruction.replace(/ button$/, '')
    : action.inputs[0]?.name || code
}

export function attackKey(padName: string, map: Bindings) {
  const code = map.attack[padName ? 'buttons' : 'codes'][0]
  return code ? inputName(code, padName) : 'an assigned Slash control'
}

function defaultDirections(map: Bindings, pad: boolean) {
  const type = pad ? 'buttons' : 'codes'
  return directionKeys.every((id) => map[id][type].join() === bindings[id][type].join())
}

function diagramBindings(pad: boolean, map: Bindings): Binding[] {
  const moves: Binding[] = []
  const grouped = defaultDirections(map, pad)
  if (grouped) {
    if (pad) moves.push({ id: 'move:1', label: 'Move / aim', gamepad: { stick: 'left' } })
    else
      for (const slot of [0, 1])
        moves.push({
          id: 'move:' + slot,
          label: 'Move',
          codes: directionKeys.map((id) => map[id].codes[slot]),
        })
  }
  for (const id of actions) {
    const direction = grouped && directionKeys.some((key) => id === key)
    for (const [slot, code] of map[id][pad ? 'buttons' : 'codes'].entries()) {
      if (direction && (!pad || code.includes(':'))) continue
      const binding = pad ? padBinding(code, labels[id]) : { label: labels[id], code }
      moves.push({ ...binding, id: id + ':' + slot })
    }
  }
  return moves
}

// A host may enforce Trusted Types. In that case keep the text bindings usable.
function setGraphic(container: HTMLElement, svg: string) {
  try {
    container.innerHTML = svg
    return !!container.querySelector('svg')
  } catch {
    return false
  }
}

function theme(padName: string, light: boolean): Options {
  return {
    ...device(padName),
    ink: light ? '#312733' : '#fff8ef',
    paper: light ? '#fffaf6' : '#211a21',
  }
}

// Hornet owns device selection. Keyline listens for live presses only while
// the diagram is visible, so closing the dialog also stops its gamepad poll.
export function createDiagram(
  root: HTMLElement,
  editing: Pick<Options, 'onRebind' | 'onRebindChange'>,
) {
  let view: ReturnType<typeof mount> | undefined
  let currentPad = ''
  let currentLight = false
  let currentMap: Bindings | undefined

  function hide() {
    view?.destroy()
    view = undefined
  }

  function show(padName: string, light: boolean, map: Bindings) {
    if (view && currentMap === map && currentPad === padName && currentLight === light) return true
    const pad = !!padName
    const moves = diagramBindings(pad, map)
    const options: Options = {
      ...theme(padName, light),
      mode: pad ? 'full' : 'fitted',
      interactive: true,
      rebind: { hint: false },
      ...editing,
      layout: '75',
      labelLayout: pad ? 'columns' : 'spatial',
      labelScale: pad ? 1.55 : 1.15,
    }
    const description = moves.length ? describeControls(moves, options) : null
    if (!description || description.actions.some((a) => !a.available)) {
      hide()
      return false
    }
    const label = description.actions.map((a) => a.label + ', ' + a.instruction).join('. ')
    options.accessibility = { label }
    try {
      if (view) view.update(moves, options)
      else view = mount(root, moves, options)
      currentMap = map
      currentPad = padName
      currentLight = light
      return true
    } catch (error) {
      hide()
      // Trusted Types can block SVG insertion on an embedded page.
      if (error instanceof TypeError) return false
      throw error
    }
  }

  return { show, hide }
}

export function renderList(
  list: HTMLDListElement,
  padName: string,
  light: boolean,
  map: Bindings,
  slot: (action: Control, index: number, cap: Node | string) => HTMLElement,
) {
  const pad = !!padName
  const options = theme(padName, light)
  function badge(binding: Binding) {
    const { inputs, instruction, available } = describeControls([binding], options).actions[0]
    if (!available) return inputs.map((input) => input.name).join(' or ')
    const el = document.createElement('span')
    const svg = renderSvg([binding], {
      ...options,
      mode: 'list',
      labels: false,
      accessibility: { label: instruction },
    })
    if (!setGraphic(el, svg)) el.textContent = instruction
    return el
  }

  const grouped = defaultDirections(map, pad)
  function buttons(action: Control) {
    const { codes, buttons } = map[action]
    if (pad)
      return buttons
        .filter((code) => !grouped || code !== 'ls:' + action)
        .flatMap((code, i) => {
          const item = code.includes(':')
            ? inputName(code, padName)
            : badge(padBinding(code, action))
          return i ? [' or ', item] : [item]
        })
    if (!codes.length) return []
    return [
      badge(
        codes.length === 1
          ? { label: action, code: codes[0] }
          : { label: action, anyOf: codes.map((code) => ({ code })) },
      ),
    ]
  }
  function chord(action: Action) {
    const down = buttons('down')
    const other = buttons(action)
    return down.length && other.length ? [...down, ' + ', ...other] : []
  }
  function row(label: string, inputs: (string | Node)[], hint?: string) {
    const term = document.createElement('dt')
    term.textContent = label
    if (hint) {
      const note = document.createElement('small')
      note.textContent = hint
      term.append(note)
    }
    const value = document.createElement('dd')
    value.append(...(inputs.length ? inputs : ['Unassigned']))
    const pair = document.createElement('div')
    pair.append(term, value)
    list.append(pair)
  }
  list.replaceChildren()
  const hints: Partial<Record<Control, string>> = {
    up: 'Climb or aim up',
    down: 'Let go or aim down',
    walk: 'Hold while moving',
    jump: 'Press again to double jump',
    dash: 'Hold to sprint',
    menu: 'Or click Hornet',
  }
  for (const id of actions) {
    const codes = map[id][pad ? 'buttons' : 'codes']
    const inputs = codes.map((code, index) => {
      const cap = code.includes(':')
        ? inputName(code, padName)
        : badge(pad ? padBinding(code, id) : { label: labels[id], code })
      return slot(id, index, cap)
    })
    if (codes.length < 2) inputs.push(slot(id, codes.length, codes.length ? '+' : 'Unassigned'))
    row(labels[id], inputs, hints[id])
  }
  row('Drop through', chord('jump'))
  row('Pogo in air', chord('attack'))
  row('Silk Soar', chord('clawline'), 'Hold to launch. Jump to flip out.')
}
