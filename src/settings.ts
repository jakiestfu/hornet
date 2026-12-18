import { bindings as controlRows } from './bindings'
import type { CharacterRuntime } from './runtime'
import css from './settings.css'

function ornament() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 180 26')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('ornament')
  for (const flip of [false, true]) {
    const thread = document.createElementNS(ns, 'path')
    thread.setAttribute(
      'd',
      'M2 15 Q38 15 57 11 C74 7 77 22 86 15 C74 16 77 1 86 4 C80 4 84 10 87 12 M27 18 Q53 18 61 13 C72 10 73 23 82 21 M37 15 L43 17 M11 15 L17 13',
    )
    if (flip) thread.setAttribute('transform', 'translate(180) scale(-1 1)')
    svg.append(thread)
  }
  const gem = document.createElementNS(ns, 'path')
  gem.setAttribute('d', 'M90 3 Q91 10 95 13 Q91 16 90 23 Q89 16 85 13 Q89 10 90 3Z')
  gem.setAttribute('fill', '#ce2942')
  svg.append(gem)
  return svg
}
export function settings(host: CharacterRuntime, root: ShadowRoot, canvas: HTMLCanvasElement) {
  const styles = new CSSStyleSheet()
  styles.replaceSync(css)
  root.adoptedStyleSheets = [styles]
  function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    parent: Element | ShadowRoot,
    id = '',
    text = '',
  ) {
    const el = document.createElement(tag)
    if (id) el.id = id
    if (text) el.textContent = text
    parent.append(el)
    return el
  }
  const trigger = make('button', root, 'character')
  trigger.setAttribute('aria-label', 'Hornet settings')
  trigger.setAttribute('aria-haspopup', 'dialog')
  const dialog = make('dialog', root)
  dialog.setAttribute('aria-labelledby', 'title')
  const panel = make('div', dialog, 'panel')
  panel.append(ornament())
  make('h2', panel, 'title', 'Hornet')
  const dismiss = make('button', panel, 'close')
  dismiss.setAttribute('aria-label', 'Close settings')
  const tabs = make('div', panel)
  tabs.role = 'tablist'
  tabs.setAttribute('aria-label', 'Hornet')
  for (const [id, title, section] of [
    ['options', 'Settings', 'config'],
    ['controls', 'Controls', 'bindings'],
  ]) {
    const tab = make('button', tabs, id, title)
    tab.role = 'tab'
    tab.setAttribute('aria-controls', section)
  }
  const config = make('section', panel, 'config')
  const bindings = make('section', panel, 'bindings')
  for (const [section, id] of [
    [config, 'options'],
    [bindings, 'controls'],
  ] as const) {
    section.role = 'tabpanel'
    section.setAttribute('aria-labelledby', id)
  }
  make('small', bindings, 'device')
  make('dl', bindings)
  const foot = ornament()
  foot.classList.add('foot')
  panel.append(foot)
  const footer = make('footer', panel)
  const nav = make('nav', footer)
  nav.setAttribute('aria-label', 'Links')
  function external(label: string, url: string) {
    const link = make('a', nav, '', label)
    link.href = url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  }
  external('Buy Silksong', 'https://store.steampowered.com/app/1030300/Hollow_Knight_Silksong/')
  make('i', nav).setAttribute('aria-hidden', 'true')
  external('Visit Team Cherry', 'https://www.teamcherry.com.au/')
  make('i', nav).setAttribute('aria-hidden', 'true')
  external('GitHub', 'https://github.com/jakiestfu/hornet')
  make('p', footer, '', 'All Silksong material © Team Cherry.')
  make('p', footer, '', 'Unofficial fan project. No endorsement.')
  const bank = host.sounds
  function checkbox(
    id: string,
    title: string,
    change: (checked: boolean) => void,
    parent: HTMLElement = config,
  ) {
    const box = make('input', make('label', parent, '', title), id)
    box.type = 'checkbox'
    box.onchange = () => change(box.checked)
    return box
  }
  function slider(
    id: string,
    title: string,
    min: number,
    max: number,
    change: (amount: number) => void,
  ) {
    const holder = make('span', make('label', config, '', title))
    holder.className = 'value'
    const range = make('input', holder, id)
    range.type = 'range'
    range.setAttribute('aria-label', title)
    range.min = String(min)
    range.max = String(max)
    const output = make('output', holder)
    output.setAttribute('for', id)
    const update = (value: number) => {
      range.value = String(value)
      range.style.setProperty('--value', (100 * (value - min)) / (max - min) + '%')
      output.value = value + '%'
    }
    range.oninput = () => {
      update(range.valueAsNumber)
      change(range.valueAsNumber)
    }
    return update
  }
  const size = slider('size', 'Size', 65, 145, (n) => {
    host.size = n / 100
    host.refresh()
  })
  const pad = checkbox('pad', 'Gamepad', (checked) => (host.gamepad = checked))
  const picker = make('span', make('label', config, '', 'Screen shake'))
  picker.className = 'picker'
  const shake = make('select', picker, 'shake')
  for (const name of ['On', 'Reduced', 'Off'])
    make('option', shake, '', name).value = name.toLowerCase()
  shake.onchange = () => {
    host.shake.mode = shake.value as typeof host.shake.mode
  }
  const audio = checkbox('audio', 'Sound', (enabled) => host.setSound(enabled))
  const volume = slider('volume', 'Volume', 0, 100, (n) => (bank.volume = n / 100))
  const tools = make('fieldset', config, 'tools')
  make('legend', tools, '', 'Tools')
  const grip = checkbox('grip', 'Cling Grip', (checked) => (host.clingGrip = checked), tools)
  const anklets = checkbox(
    'anklets',
    'Silkspeed Anklets',
    (checked) => (host.player.silkspeedAnklets = checked),
    tools,
  )
  anklets.setAttribute('aria-describedby', 'anklets-hint')
  make('small', tools, 'anklets-hint', 'Hold dash to sprint 34% faster on the ground.')
  const status = () => {
    audio.checked = bank.enabled
    audio.disabled = !bank.size && !bank.enabled
  }
  const input = (id: string) => dialog.querySelector<HTMLElement>('#' + id)!
  function controls() {
    const pad = !!host.padName
    input('device').textContent = pad ? 'Gamepad · ' + host.padName : 'Keyboard'
    const list = dialog.querySelector('dl')!
    list.replaceChildren()
    for (const [action, key, button] of controlRows) {
      const value = pad ? button : key
      if (!value) continue
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = action
      dd.textContent = value
      list.append(dt, dd)
    }
    if (dialog.open) position()
  }
  function selectTab(showControls: boolean) {
    input('panel').scrollTop = 0
    input('controls').tabIndex = showControls ? 0 : -1
    input('options').tabIndex = showControls ? -1 : 0
    input('config').hidden = showControls
    input('bindings').hidden = !showControls
    input('controls').setAttribute('aria-selected', String(showControls))
    input('options').setAttribute('aria-selected', String(!showControls))
    if (dialog.open) position()
  }
  input('options').onclick = () => selectTab(false)
  input('controls').onclick = () => selectTab(true)
  dialog.onkeydown = (e) => {
    if (e.target !== input('options') && e.target !== input('controls')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = input('bindings').hidden
      selectTab(next)
      input(next ? 'controls' : 'options').focus()
    }
  }

  function open() {
    if (dialog.open || host.paused) return
    host.paused = true
    bank.stop()
    shake.value = host.shake.mode
    size(Math.round(host.size * 100))
    volume(Math.round(bank.volume * 100))
    grip.checked = host.clingGrip
    anklets.checked = host.player.silkspeedAnklets
    pad.checked = host.gamepad
    status()
    controls()
    selectTab(false)
    // Move the live canvas into the top layer so only the page dims.
    dialog.prepend(canvas)
    dialog.showModal()
    position()
    input('options').focus({ preventScroll: true })
  }
  function position() {
    if (!dialog.open) return
    const r = trigger.getBoundingClientRect()
    const width = dialog.clientWidth,
      height = dialog.clientHeight
    const w = panel.offsetWidth,
      gap = 14,
      edge = 10
    const cx = (r.left + r.right) / 2,
      cy = (r.top + r.bottom) / 2
    const right = width - r.right,
      left = r.left
    const side = Math.max(left, right) >= w + gap + edge
    const above = r.top > height - r.bottom
    const room = above ? r.top : height - r.bottom
    const vertical = !side && room > 140
    panel.style.maxHeight = (vertical ? room - gap - edge : height - edge * 2) + 'px'
    const h = panel.offsetHeight
    const x = side ? (right >= left ? r.right + gap : left - w - gap) : cx - w / 2
    const y = vertical ? (above ? r.top - gap - h : r.bottom + gap) : cy - h / 2
    panel.style.left = Math.max(edge, Math.min(width - w - edge, x)) + 'px'
    panel.style.top = Math.max(edge, Math.min(height - h - edge, y)) + 'px'
  }
  function close() {
    if (!dialog.open) return
    root.prepend(canvas)
    dialog.close()
    host.paused = false
    trigger.blur()
  }
  trigger.onclick = open
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) close()
  }
  dismiss.onclick = close
  return {
    trigger,
    status,
    controls,
    selectTab,
    toggle: () => (dialog.open ? close() : open()),
    open,
    close,
    dialog,
    position,
  }
}
