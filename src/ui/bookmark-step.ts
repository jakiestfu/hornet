import { bookmarkURL } from '../bookmarklet'
import type { Bindings } from '../input/bindings'

export function bookmarkStep(step: HTMLElement, back: () => void, position: () => void) {
  step.hidden = true
  const title = document.createElement('h3')
  title.textContent = 'Update your bookmarklet'
  title.tabIndex = -1
  const note = document.createElement('p')
  note.id = 'bookmark-note'
  title.setAttribute('aria-describedby', note.id)
  const link = document.createElement('a')
  link.textContent = 'hornet.ts'
  link.draggable = true
  link.title = 'Drag to your bookmarks bar or click to copy'
  const copy = document.createElement('button')
  copy.textContent = 'Copy code'
  const manual = document.createElement('textarea')
  manual.readOnly = true
  manual.setAttribute('aria-label', 'Bookmarklet code')
  const status = document.createElement('p')
  status.role = 'status'
  const done = document.createElement('button')
  done.textContent = 'Back to controls'
  done.onclick = back

  function option(action: HTMLElement, text: string) {
    const row = document.createElement('div')
    const instruction = document.createElement('span')
    instruction.textContent = text
    row.append(action, instruction)
    return row
  }
  step.append(
    title,
    note,
    option(link, 'Drag to your bookmarks bar and remove the old bookmark.'),
    option(copy, 'Or replace your bookmark’s URL with this code and save it.'),
    manual,
    status,
    done,
  )

  return (map: Bindings, persisted: boolean) => {
    const url = bookmarkURL(map, true)
    link.href = url
    note.textContent = persisted
      ? 'Changes saved on this site only. Your bookmarklet will keep using the old controls until you update it.'
      : 'Storage blocked. Your changes last until reload. Update your bookmarklet to keep these controls.'
    manual.hidden = true
    status.textContent = ''
    link.onclick = copy.onclick = async (event: MouseEvent) => {
      event.preventDefault()
      try {
        await navigator.clipboard.writeText(url)
        status.textContent =
          'Code copied. Paste it into your bookmark’s URL field and save the bookmark.'
      } catch {
        status.textContent =
          'Copy the selected code, then paste it into your bookmark’s URL field and save.'
        manual.hidden = false
        manual.value = url
        manual.select()
      }
      position()
    }
    step.hidden = false
    position()
    title.focus({ preventScroll: true })
  }
}
