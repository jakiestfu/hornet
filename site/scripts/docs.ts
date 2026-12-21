import { startDemo } from './shell'

const article = document.querySelector('article')!
const landing = document.querySelector<HTMLElement>('.landing .start')!
const menu = document.querySelector('aside select') as HTMLSelectElement
const links = [...document.querySelectorAll<HTMLAnchorElement>('.chapters a')]
const chapters = [...article.querySelectorAll('h2')]

for (const el of article.querySelectorAll('h2:first-child,h3'))
  el.setAttribute('data-silk-platform', '')

// Keep snippets usable after a hit, even when their surrounding text has gone.
for (const el of article.querySelectorAll('code,a')) el.setAttribute('data-silk-protect', '')
for (const block of article.querySelectorAll('pre')) {
  block.setAttribute('data-silk-protect', '')
  const frame = document.createElement('div')
  frame.className = 'example'
  const copy = document.createElement('button')
  copy.textContent = 'Copy'
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(block.textContent ?? '')
      copy.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(block)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      copy.textContent = 'Selected'
    }
    window.setTimeout(() => (copy.textContent = 'Copy'), 1500)
  }
  block.replaceWith(frame)
  frame.append(block, copy)
}

const game = await startDemo({
  size: 0.85,
  spawn(game) {
    const r = landing.getBoundingClientRect()
    game.player.x = (r.left + r.width / 2 + scrollX) / game.scale
    game.player.face = -1
  },
})

// Anchor navigation is a reading action. Start on the selected section's
// ledge so the entrance camera doesn't drag the reader back to the title.
function visitSection() {
  const heading = document.getElementById(location.hash.slice(1))
  if (!heading || !article.contains(heading)) return
  game.reset()
  heading.scrollIntoView()
  const r = heading.getBoundingClientRect()
  const x = r.right - Math.min(64, r.width / 4)
  Object.assign(game.player, {
    x: (x + scrollX) / game.scale,
    y: (r.top + scrollY) / game.scale,
    entering: false,
    floating: false,
    grounded: true,
    face: -1,
  })
}
window.addEventListener('hashchange', visitSection)
menu.onchange = () => {
  location.hash = menu.value
  menu.blur()
}
const headingOffset = () => parseFloat(getComputedStyle(chapters[0]).scrollMarginTop) + 4
let current = -1
function updateChapter() {
  const top = headingOffset()
  let index = 0
  while (index + 1 < chapters.length && chapters[index + 1].getBoundingClientRect().top <= top)
    index++
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2)
    index = chapters.length - 1
  if (index === current) return
  links[current]?.removeAttribute('aria-current')
  links[index].setAttribute('aria-current', 'location')
  menu.selectedIndex = index
  current = index
}
await document.fonts.ready
game.refresh()
visitSection()
updateChapter()
window.addEventListener('scroll', updateChapter, { passive: true })
window.addEventListener('resize', updateChapter)
