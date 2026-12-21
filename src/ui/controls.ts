import {
  describeControls,
  identifyGamepad,
  mount,
  renderSvg,
  type Binding,
  type Options,
} from 'keyline-ui'
import { bindings } from '../input/bindings'
import type { Action } from '../controller'

function device(padName: string): Options {
  if (!padName) return { device: 'keyboard' }
  const pad = identifyGamepad(padName)
  return { device: 'gamepad', controller: pad.match === 'fallback' ? 'xbox' : pad.profile }
}

function prompts(action: Action | 'menu', pad: boolean): Binding[] {
  const { codes, buttons } = bindings[action]
  const label = action
  if (pad) return buttons.map((button) => ({ label, gamepad: { button } }))
  if (!codes.length) return []
  return codes.length === 1
    ? [{ label, code: codes[0] }]
    : [{ label, anyOf: codes.map((code) => ({ code })) }]
}

export function attackKey(padName: string) {
  return describeControls(prompts('attack', !!padName), device(padName)).actions[0].instruction
}

const directionKeys = ['up', 'left', 'down', 'right'] as const
const labels = {
  walk: 'Walk',
  jump: 'Jump',
  attack: 'Slash',
  dash: 'Dash',
  clawline: 'Clawline',
  bind: 'Fast Bind',
  taunt: 'Taunt',
  menu: 'Settings',
} satisfies Record<Exclude<keyof typeof bindings, (typeof directionKeys)[number]>, string>

function diagramBindings(pad: boolean): Binding[] {
  const moves: Binding[] = []
  if (pad) {
    if (directionKeys.some((id) => bindings[id].stick))
      moves.push({ label: 'Move / aim', gamepad: { stick: 'left' } })
    for (const id of directionKeys) {
      for (const button of bindings[id].buttons)
        moves.push({ label: id[0].toUpperCase() + id.slice(1), gamepad: { button } })
    }
  } else {
    // Give WASD and the arrow cluster separate callouts.
    const clusters = Math.max(...directionKeys.map((id) => bindings[id].codes.length))
    for (let i = 0; i < clusters; i++)
      moves.push({
        label: 'Move',
        codes: directionKeys.map((id) => bindings[id].codes[i]).filter(Boolean),
      })
  }
  for (const id of Object.keys(labels) as (keyof typeof labels)[]) {
    const label = labels[id]
    if (pad) for (const button of bindings[id].buttons) moves.push({ label, gamepad: { button } })
    else for (const code of bindings[id].codes) moves.push({ label, code })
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
export function createDiagram(root: HTMLElement) {
  let view: ReturnType<typeof mount> | undefined
  let currentPad = ''
  let currentLight = false

  function hide() {
    view?.destroy()
    view = undefined
  }

  function show(padName: string, light: boolean) {
    if (view && currentPad === padName && currentLight === light) return true
    const pad = !!padName
    const moves = diagramBindings(pad)
    const options: Options = {
      ...theme(padName, light),
      mode: pad ? 'full' : 'fitted',
      interactive: true,
      layout: '75',
      labelLayout: pad ? 'columns' : 'spatial',
      labelScale: pad ? 1.55 : 1.15,
    }
    const description = describeControls(moves, options)
    const label = description.actions.map((a) => a.label + ', ' + a.instruction).join('. ')
    options.accessibility = { label }
    try {
      if (view) view.update(moves, options)
      else view = mount(root, moves, options)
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

export function renderList(list: HTMLDListElement, padName: string, light: boolean) {
  const pad = !!padName
  const options = theme(padName, light)
  function badge(binding: Binding) {
    const { inputs, instruction } = describeControls([binding], options).actions[0]
    // Show one cap for identical legends (left and right Shift), but announce both.
    const key =
      binding.anyOf && inputs.every((i) => i.legend === inputs[0].legend)
        ? { label: binding.label, code: inputs[0].id }
        : binding
    const el = document.createElement('span')
    const svg = renderSvg([key], {
      ...options,
      mode: 'list',
      labels: false,
      accessibility: { label: instruction },
    })
    if (!setGraphic(el, svg)) el.textContent = instruction
    return el
  }

  function buttons(action: Action | 'menu') {
    return prompts(action, pad).flatMap((binding, i) =>
      i ? ['or', badge(binding)] : [badge(binding)],
    )
  }
  function directions(first: Action, second: Action) {
    const a = bindings[first],
      b = bindings[second]
    if (pad) {
      const stick =
        a.stick && b.stick ? [badge({ label: first, gamepad: { stick: 'left' } }), 'or'] : []
      return [...stick, ...buttons(first), ...buttons(second)]
    }
    return a.codes.flatMap((code, i) => {
      const pair = badge({ label: first, codes: [code, b.codes[i]] })
      return i ? ['or', pair] : [pair]
    })
  }
  function chord(action: Action) {
    return [...buttons('down'), '+', ...buttons(action)]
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
    value.append(...inputs)
    const pair = document.createElement('div')
    pair.append(term, value)
    list.append(pair)
  }
  list.replaceChildren()
  row('Run', directions('left', 'right'))
  const walk = buttons('walk')
  if (walk.length) row(labels.walk, walk, 'Hold while moving')
  row('Jump / double jump', buttons('jump'), 'Hold again to glide')
  row('Drop through', chord('jump'))
  row(labels.dash, buttons('dash'), 'Hold to sprint')
  row('Climb / let go', directions('up', 'down'), 'Dash into a wall to scramble')
  row('Slash / aim', buttons('attack'))
  row('Pogo in air', chord('attack'))
  row(labels.clawline, buttons('clawline'))
  row('Silk Soar', chord('clawline'), 'Hold to launch. Jump to flip out.')
  row(labels.bind, buttons('bind'))
  row(labels.taunt, buttons('taunt'))
  row(labels.menu, pad ? buttons('menu') : ['Click Hornet'])
}
