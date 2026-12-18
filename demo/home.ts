import { bindings } from '../src/bindings'
import type { HornetCharacter } from '../src/hornet'
import type { Action } from '../src/controller'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const gameURL = 'https://jakiestfu.github.io/hornet/dist/hornet.js'
const bookmark = get<HTMLAnchorElement>('bookmark')
const play = get<HTMLButtonElement>('play')
const controls = get<HTMLDialogElement>('moves')
let game: HornetCharacter | undefined
let timeout = 0
function notice(text: string) {
  get('notice').textContent = text
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (get('notice').textContent = ''), 2700)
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
for (const row of bindings) {
  const tr = document.querySelector('tbody')!.insertRow()
  for (const cell of row) tr.insertCell().textContent = cell || '—'
}
for (const el of document.querySelectorAll<HTMLButtonElement>('[data-controls]')) {
  el.onclick = () => {
    if (game) game.paused = true
    controls.showModal()
  }
}
controls.onclose = () => {
  if (game) game.paused = false
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
}

function reset() {
  if (!game) return
  game.restore()
  game.reset()
  const box = get('target').getBoundingClientRect()
  // Put the first slash within reach of the headline. The rest of the page
  // stays open below it, including drop-throughs and the image.
  game.player.entering = false
  game.player.x = Math.min(box.right + 16, innerWidth - 25) / game.scale
  game.player.face = -1
  get('reset').blur()
}
function exit() {
  game?.remove()
  game = undefined
  get('session').hidden = get('touch').hidden = true
  play.querySelector('span')!.textContent = 'Play on this page'
  window.scrollTo(0, 0)
}
async function toggle() {
  if (game) return exit()
  if (play.disabled) return
  play.blur()
  play.disabled = true
  const label = play.querySelector('span')!
  label.textContent = 'Loading…'
  try {
    if (!customElements.get('hornet-character')) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'dist/hornet.js'
        script.onload = () => resolve()
        script.onerror = reject
        document.head.append(script)
      })
    }
    game = document.createElement('hornet-character') as HornetCharacter
    game.setAttribute('playground', 'main')
    game.size = 0.84
    document.body.append(game)
    game.sounds.unlock()
    reset()
    label.textContent = 'Stop playing'
    get('session').hidden = get('touch').hidden = false
  } catch {
    exit()
    notice('Unable to load Hornet. Please try again.')
  } finally {
    play.disabled = false
  }
}
play.onclick = toggle
bookmark.onclick = (event) => {
  event.preventDefault()
  void toggle()
}
get('reset').onclick = reset
get('exit').onclick = exit
window.addEventListener('keydown', (event) => {
  if (
    !game ||
    game.paused ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.repeat
  )
    return
  if (event.code === 'Escape') exit()
  if (event.code === 'KeyR') reset()
})
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  const action = button.dataset.action as Action
  button.onpointerdown = (e) => {
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    game?.input(action, true)
  }
  button.onlostpointercapture = () => game?.input(action, false)
  button.oncontextmenu = (e) => e.preventDefault()
}
for (const link of document.querySelectorAll('a[href="#install"],a[href="#top"]')) {
  link.addEventListener('click', () => {
    if (game) exit()
  })
}
