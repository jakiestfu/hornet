import { get, startDemo } from './shell'
import { progressiveBlur } from '../../src/ui/blur'
import { bookmarkURL, gameURL } from '../../src/bookmarklet'

for (const dialog of document.querySelectorAll('dialog')) progressiveBlur(dialog)
const game = await startDemo()
const bookmark = get<HTMLAnchorElement>('bookmark')
let timeout = 0
function notice(text: string) {
  const target = document.querySelector<HTMLElement>('dialog[open] [role=status]') ?? get('notice')
  target.textContent = text
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (target.textContent = ''), 2700)
}

function updateBookmark() {
  bookmark.href = bookmarkURL(game.runtime.inputs.bindings)
}
updateBookmark()
game.addEventListener('silk-controls', updateBookmark)
get('snippet').textContent = `<script defer src="${gameURL}" data-hornet="main"></script>`
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.onclick = async () => {
    const code = button.dataset.copy === 'bookmark' ? bookmark.href : get('snippet').textContent!
    try {
      await navigator.clipboard.writeText(code)
      notice(button.dataset.copy === 'bookmark' ? 'Bookmarklet copied' : 'Embed code copied')
    } catch {
      get<HTMLDialogElement>('manual').showModal()
      const area = document.querySelector('textarea')!
      area.value = code
      area.select()
    }
  }
}
const dialogs = [get<HTMLDialogElement>('install'), get<HTMLDialogElement>('embed')]
function show(dialog: HTMLDialogElement) {
  game.paused = true
  game.sounds.stop()
  dialog.showModal()
}
for (const button of document.querySelectorAll<HTMLButtonElement>(
  '[data-dialog]:not([data-dialog=moves])',
)) {
  const id = button.dataset.dialog!
  button.onclick = () => {
    // A focused button swallows the first movement key when the modal closes.
    button.blur()
    show(get<HTMLDialogElement>(id))
  }
}
for (const dialog of dialogs) {
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close()
  })
  dialog.onclose = () => {
    game.paused = dialogs.some((other) => other.open)
    if (location.hash === '#' + dialog.id)
      history.replaceState(null, '', location.pathname + location.search)
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
  }
}
game.panel.dialog.addEventListener('close', () => {
  if (location.hash === '#moves')
    history.replaceState(null, '', location.pathname + location.search)
})
function openHash() {
  if (location.hash === '#moves') return game.panel.open('controls')
  const requested = dialogs.find((dialog) => location.hash === '#' + dialog.id)
  if (requested && !requested.open) show(requested)
}
openHash()
window.addEventListener('hashchange', openHash)

bookmark.onclick = (event) => {
  event.preventDefault()
  document.querySelector<HTMLButtonElement>('[data-copy="bookmark"]')!.click()
}
