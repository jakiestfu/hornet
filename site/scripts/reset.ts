import type { HornetCharacter } from '../../src/hornet'

// Reset belongs to the demos. An embed should leave the host's R key alone.
export function bindReset(
  game: HornetCharacter,
  button: HTMLButtonElement,
  restore: () => void,
  afterReset?: () => void,
) {
  function reset() {
    restore()
    game.reset()
    afterReset?.()
    button.blur()
  }
  button.onclick = reset
  window.addEventListener('keydown', (event) => {
    if (
      event.code === 'KeyR' &&
      !game.paused &&
      !event.defaultPrevented &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.repeat
    )
      reset()
  })
}
