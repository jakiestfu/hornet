import { progressiveBlur } from '../src/blur'
import { bindingsFor } from '../src/bindings'
import type { HornetCharacter } from '../src/hornet'
import type { Action } from '../src/controller'

progressiveBlur(document.querySelector('header')!, true)
for (const dialog of document.querySelectorAll('dialog')) progressiveBlur(dialog)

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const gameURL = 'https://jakiestfu.github.io/hornet/dist/hornet.js'
const bookmark = get<HTMLAnchorElement>('bookmark')
const game = document.createElement('hornet-character') as HornetCharacter
game.setAttribute('playground', 'main')
document.body.append(game)
const controls = get<HTMLDialogElement>('moves')
let timeout = 0
function notice(text: string) {
  const target = document.querySelector<HTMLElement>('dialog[open] [role=status]') ?? get('notice')
  target.textContent = text
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (target.textContent = ''), 2700)
}

// Keep the saved URL independent of the target site's paths and any page scripts.
// Only remove our own instance. A repeated click while the script loads does nothing.
const loader = `(()=>{
  const toy=document.querySelector('hornet-character[data-hornet-bookmark]');
  if(toy){toy.remove();return}
  if(document.querySelector('hornet-character,script[data-hornet-bookmark]'))return;
  const s=document.createElement('script');
  s.dataset.hornetBookmark='';
  s.src=${JSON.stringify(gameURL)};
  s.onload=()=>s.remove();
  s.onerror=()=>{s.remove();alert('Hornet could not load here. Try another page or the browser extension.')};
  document.head.append(s)
})()`
const bookmarkURL = 'javascript:' + encodeURIComponent(loader.replace(/\n\s*/g, ''))
bookmark.href = bookmarkURL
get('snippet').textContent = `<script defer src="${gameURL}" data-hornet="main"></script>`
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.onclick = async () => {
    const code = button.dataset.copy === 'bookmark' ? bookmarkURL : get('snippet').textContent!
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
function showBindings(pad: boolean) {
  get('keyboard-keys').hidden = pad
  get('pad-keys').hidden = !pad
  get('touch').hidden = pad
  get('device-name').textContent = pad ? 'Gamepad' : 'Keyboard'
  get('reset').title = pad ? 'Reset page' : 'Reset page (R)'
  get('slash-key').textContent = pad ? 'X or Square' : 'J'
  get('controls-note').textContent = pad
    ? 'Press Menu for settings. Use Reset to repair the page.'
    : 'Click Hornet for settings. Press R to restore this page and float back in.'
  const body = controls.querySelector('tbody')!
  body.replaceChildren()
  for (const [action, binding] of bindingsFor(pad)) {
    const tr = body.insertRow()
    tr.insertCell().textContent = action
    tr.insertCell().textContent = binding
  }
}
game.addEventListener('silk-gamepad', (event) =>
  showBindings((event as CustomEvent<boolean>).detail),
)
showBindings(!!game.runtime.padName)

const dialogs = [controls, get<HTMLDialogElement>('install'), get<HTMLDialogElement>('embed')]
function show(dialog: HTMLDialogElement) {
  game.paused = true
  game.sounds.stop()
  dialog.showModal()
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dialog]')) {
  button.onclick = () => show(get<HTMLDialogElement>(button.dataset.dialog!))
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
function openHash() {
  const requested = dialogs.find((dialog) => location.hash === '#' + dialog.id)
  if (requested && !requested.open) show(requested)
}
openHash()
window.addEventListener('hashchange', openHash)

bookmark.onclick = (event) => {
  event.preventDefault()
  document.querySelector<HTMLButtonElement>('[data-copy="bookmark"]')!.click()
}
function reset() {
  game.restore()
  game.reset()
  if (hint.hidden) {
    hint.hidden = false
    watchEntrance()
  }
  get('reset').blur()
}
get('reset').onclick = reset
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

// Retire the landing hint on first input, including touch and gamepad movement.
const hint = document.querySelector<HTMLElement>('.hint')!
function watchEntrance() {
  if (game.player.held.size || game.player.vx || game.player.attackTime) hint.hidden = true
  else requestAnimationFrame(watchEntrance)
}
watchEntrance()
