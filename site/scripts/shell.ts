import { bindReset } from './reset'
import { progressiveBlur } from '../../src/ui/blur'
import type { HornetCharacter } from '../../src/hornet'
import type { Action } from '../../src/controller'

export const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

export async function startDemo(
  options: {
    size?: number
    spawn?: (game: HornetCharacter) => void
  } = {},
) {
  for (const bar of document.querySelectorAll<HTMLElement>('body > header, body > footer'))
    progressiveBlur(bar, true)
  await customElements.whenDefined('hornet-character')
  const game = document.createElement('hornet-character') as HornetCharacter
  game.size = options.size ?? 1
  // Main and the footer share one hit test and one reset on both site pages.
  game.setAttribute('playground', 'body')
  document.body.append(game)
  options.spawn?.(game)
  bindReset(
    game,
    get('reset'),
    () => game.restore(),
    () => {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search)
      options.spawn?.(game)
    },
  )
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dialog="moves"]')) {
    button.onclick = () => {
      button.blur()
      game.panel.open('controls')
    }
  }
  const touch = get('touch')
  const toggleTouch = document.createElement('button')
  toggleTouch.id = 'toggle-touch'
  const preferences = game.runtime.preferences
  game.panel.bindings.prepend(toggleTouch)
  toggleTouch.onclick = () => {
    preferences.save({ touch: !preferences.values.touch })
    showBindings(!!game.runtime.padName)
    game.panel.close()
  }
  function showBindings(pad: boolean) {
    toggleTouch.hidden = pad || !navigator.maxTouchPoints
    touch.hidden = toggleTouch.hidden || !preferences.values.touch
    toggleTouch.textContent = touch.hidden ? 'Show touch controls' : 'Hide touch controls'
    const resetBound = Object.values(game.runtime.inputs.bindings).some((entry) =>
      entry.codes.includes('KeyR'),
    )
    get('reset').title = pad || resetBound ? 'Reset page' : 'Reset page (R)'
    const slash = document.getElementById('slash-key')
    if (slash) slash.textContent = game.panel.attackKey()
  }
  game.addEventListener('silk-gamepad', (event) =>
    showBindings((event as CustomEvent<boolean>).detail),
  )
  game.addEventListener('silk-controls', () => showBindings(!!game.runtime.padName))
  showBindings(!!game.runtime.padName)

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    const action = button.dataset.action as Action
    button.onpointerdown = (e) => {
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      game.input(action, true)
    }
    button.onlostpointercapture = () => game.input(action, false)
    button.oncontextmenu = (e) => e.preventDefault()
  }
  return game
}
