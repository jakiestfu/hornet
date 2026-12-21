import {
  describeControls,
  identifyGamepad,
  renderSvg,
  type Binding,
  type Options,
} from 'keyline-ui'
import { bindings } from './bindings'
import type { Action } from './controller'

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

// Use Keyline's compact list prompts inside a semantic list. Separate prompts
// let a chord contain alternatives on either device (e.g. Down + LT or LB).
export function renderControls(list: HTMLDListElement, padName: string, light: boolean) {
  const pad = !!padName
  const options: Options = {
    ...device(padName),
    mode: 'list',
    labels: false,
    ink: light ? '#312733' : '#fff8ef',
    paper: light ? '#ffffff66' : '#21192366',
  }
  function badge(binding: Binding) {
    const { inputs, instruction } = describeControls([binding], options).actions[0]
    // Show one cap for identical legends (left and right Shift), but announce both.
    const key =
      binding.anyOf && inputs.every((i) => i.legend === inputs[0].legend)
        ? { label: binding.label, code: inputs[0].id }
        : binding
    const el = document.createElement('span')
    const svg = renderSvg([key], { ...options, accessibility: { label: instruction } })
    try {
      // Only Keyline's own markup from the static bindings goes into the shadow root.
      el.innerHTML = svg
    } catch {
      // Host pages can enforce Trusted Types, including for the bookmarklet.
      el.textContent = instruction
    }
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
  row('Climb / let go', directions('up', 'down'))
  const walk = buttons('walk')
  if (walk.length) row('Walk', walk, 'Hold while moving')
  row('Jump / double jump', buttons('jump'), 'Hold the next jump to glide')
  row('Drop through', chord('jump'))
  row('Dash', buttons('dash'), 'Hold to sprint. Dash into walls to scramble.')
  row('Slash / aim', buttons('attack'))
  row('Pogo in air', chord('attack'))
  row('Clawline', buttons('clawline'))
  row('Silk Soar', chord('clawline'), 'Hold, then release')
  row('Fast Bind', buttons('bind'))
  row('Taunt', buttons('taunt'))
  row('Settings', pad ? buttons('menu') : ['Click Hornet'])
}
