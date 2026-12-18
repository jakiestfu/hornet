import { game } from './common'

game.size = 0.8
const article = game.playground(document.querySelector('main')!)
function repair() {
  article.restore()
  game.reset()
}
document.querySelector<HTMLButtonElement>('#restore')!.onclick = (e) => {
  repair()
  ;(e.currentTarget as HTMLButtonElement).blur()
}
window.addEventListener('keydown', (e) => {
  if (
    e.code === 'KeyR' &&
    !e.repeat &&
    !game.paused &&
    !(e.ctrlKey || e.altKey || e.metaKey) &&
    !e.defaultPrevented
  )
    repair()
})
