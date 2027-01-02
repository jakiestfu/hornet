import { debugColors } from '../render/debug'
import { bookmarkStep } from './bookmark-step'
import { bindingEditor } from './rebind'
import { saveSound } from '../input/preferences'
import { owner } from '../input/bindings'
import { version } from '../../package.json'
import { attackKey, createDiagram, renderList } from './controls'
import type { CharacterRuntime } from '../runtime'
import css from './settings.css'
import frost from './frost.css'
import { progressiveBlur } from './blur'

export function settings(host: CharacterRuntime, root: ShadowRoot, canvas: HTMLCanvasElement) {
  const styles = new CSSStyleSheet()
  styles.replaceSync(css + frost)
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
  trigger.setAttribute('aria-description', 'Click for settings or drag to move Hornet.')
  trigger.setAttribute('aria-haspopup', 'dialog')
  const dialog = make('dialog', root)
  dialog.setAttribute('aria-labelledby', 'title')
  const surface = make('div', dialog, 'surface')
  surface.className = 'frost'
  progressiveBlur(surface)
  const panel = make('div', surface, 'panel')
  const title = make('h2', panel, 'title', 'hornet')
  title.className = 'wordmark'
  make('span', title, '', '.ts')
  make('small', title, '', ' v' + version)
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
  const inputs = make('div', bindings, 'control-editor')
  const step = make('div', bindings, 'bookmark-step')
  const heading = make('div', inputs, 'device-row')
  const device = make('small', heading, 'device')
  device.setAttribute('aria-live', 'polite')
  const switchView = make('button', heading, 'switch-view')
  const diagram = make('div', inputs, 'diagram')
  const list = make('dl', inputs, 'move-list')
  const showBookmark = bookmarkStep(step, backToControls, position)
  function backToControls() {
    step.hidden = true
    panel.scrollTop = 0
    position()
    input('controls').focus({ preventScroll: true })
  }
  let choosingDirection = false
  const editor = bindingEditor(
    host,
    make('div', inputs, 'edit-actions'),
    () => {
      list.replaceChildren()
      position()
    },
    (slot) => {
      choosingDirection = true
      position()
      list.querySelector<HTMLButtonElement>('[data-slot="' + slot + '"]')?.focus()
    },
    (persisted) => {
      // Keep the tabs and footer in place while the editor is replaced.
      step.style.setProperty('--editor-height', bindings.offsetHeight + 'px')
      panel.scrollTop = 0
      showBookmark(host.inputs.bindings, persisted)
    },
  )
  switchView.setAttribute('aria-controls', 'diagram move-list')
  const preferences = host.preferences
  const viewer = createDiagram(diagram, editor.callbacks)
  switchView.onclick = () => {
    editor.stop()
    preferences.save({ preferList: !(choosingDirection || !!preferences.values.preferList) })
    choosingDirection = false
    position()
  }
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
  external('Visit Team Cherry', 'https://www.teamcherry.com.au/')
  external('GitHub', 'https://github.com/jakiestfu/hornet')
  external('Feedback', 'https://github.com/jakiestfu/hornet/issues')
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
    preferences.save({ size: host.size })
    host.refresh()
  })
  const pad = checkbox('pad', 'Gamepad', (gamepad) => {
    host.gamepad = gamepad
    preferences.save({ gamepad })
  })
  const picker = make('span', make('label', config, '', 'Screen shake'))
  picker.className = 'picker'
  const shake = make('select', picker, 'shake')
  for (const name of ['On', 'Reduced', 'Off'])
    make('option', shake, '', name).value = name.toLowerCase()
  shake.onchange = () => {
    host.shake.mode = shake.value as typeof host.shake.mode
    preferences.save({ shake: host.shake.mode })
  }
  const audio = checkbox('audio', 'Sound', (enabled) => host.setSound(enabled, true))
  const volume = slider('volume', 'Volume', 0, 100, (n) => {
    bank.volume = n / 100
    saveSound(bank.enabled, bank.volume)
  })
  const performanceMode = checkbox('performance-mode', 'Performance mode', (performanceMode) => {
    preferences.save({ performanceMode })
  })
  const description = 'Images still break without flying debris.'
  performanceMode.parentElement!.title = description
  performanceMode.setAttribute('aria-description', description)
  const debug = checkbox('debug', 'Debug hitboxes', (checked) => {
    host.debug.enabled = checked
    preferences.save({ debug: checked })
    host.debug.invalidate()
    legend.hidden = !checked
    position()
  })
  const legend = make('div', config, 'debug-legend')
  for (const [label, color] of Object.entries(debugColors)) {
    const item = make('span', legend, '', label)
    item.style.setProperty('--swatch', color)
  }
  const tools = make('fieldset', config, 'tools')
  make('legend', tools, '', 'Tools')
  const grip = checkbox(
    'grip',
    'Cling Grip',
    (clingGrip) => {
      host.clingGrip = clingGrip
      preferences.save({ clingGrip })
    },
    tools,
  )
  const anklets = checkbox(
    'anklets',
    'Silkspeed Anklets',
    (silkspeedAnklets) => {
      host.player.silkspeedAnklets = silkspeedAnklets
      preferences.save({ silkspeedAnklets })
    },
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
    if (bindings.hidden) return
    editor.stop()
    choosingDirection = false
    device.textContent = host.padName ? 'Gamepad · ' + host.padName : 'Keyboard'
    // Build keycaps only on demand. A device change invalidates the previous list.
    list.replaceChildren()
    if (dialog.open) position()
  }
  function selectTab(showControls: boolean) {
    editor.stop()
    step.hidden = true
    panel.scrollTop = 0
    input('controls').tabIndex = showControls ? 0 : -1
    input('options').tabIndex = showControls ? -1 : 0
    input('config').hidden = showControls
    input('bindings').hidden = !showControls
    input('controls').setAttribute('aria-selected', String(showControls))
    input('options').setAttribute('aria-selected', String(!showControls))
    if (showControls) controls()
    else if (dialog.open) position()
  }
  input('options').onclick = () => selectTab(false)
  input('controls').onclick = () => selectTab(true)
  dialog.onkeydown = (e) => {
    if (editor.busy) return
    if (
      !e.repeat &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      owner(host.inputs.bindings, 'codes', e.code) === 'menu' &&
      !['Space', 'Enter', 'ArrowLeft', 'ArrowRight'].includes(e.code)
    ) {
      e.preventDefault()
      close()
      return
    }
    if (e.target !== input('options') && e.target !== input('controls')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = input('bindings').hidden
      selectTab(next)
      input(next ? 'controls' : 'options').focus()
    }
  }

  function open(tab: 'options' | 'controls' = 'options') {
    if (dialog.open) {
      selectTab(tab === 'controls')
      input(tab).focus({ preventScroll: true })
      return
    }
    if (host.paused) return
    host.paused = true
    // Use dark ink on light host pages so the glass can stay transparent.
    const paper = [document.body, document.documentElement]
      .map((el) => getComputedStyle(el).backgroundColor)
      .find((color) => color.startsWith('rgb('))
    const [r, g, b] = paper?.match(/\d+/g)?.map(Number) ?? [255, 255, 255]
    surface.classList.toggle('light', r * 0.2126 + g * 0.7152 + b * 0.0722 > 150)
    bank.stop()
    shake.value = host.shake.mode
    size(Math.round(host.size * 100))
    volume(Math.round(bank.volume * 100))
    grip.checked = host.clingGrip
    anklets.checked = host.player.silkspeedAnklets
    pad.checked = host.gamepad
    performanceMode.checked = host.performanceMode
    debug.checked = host.debug.enabled
    legend.hidden = !debug.checked
    status()
    selectTab(tab === 'controls')
    // Move the live canvas into the top layer so only the page dims.
    dialog.append(canvas)
    dialog.showModal()
    position()
    input(tab).focus({ preventScroll: true })
  }
  function position() {
    if (!dialog.open) return
    const r = trigger.getBoundingClientRect()
    const width = dialog.clientWidth,
      height = dialog.clientHeight
    const gap = 14,
      edge = 10
    const cx = (r.left + r.right) / 2,
      cy = (r.top + r.bottom) / 2
    const right = width - r.right,
      left = r.left
    const above = r.top > height - r.bottom
    const room = above ? r.top : height - r.bottom
    const beside = Math.floor(Math.max(left, right) - gap - edge)
    // Keep the actor visible. Prefer a full-height panel beside her, or use
    // the space above or below on tablets where neither side fits a diagram.
    const diagramMin = 530
    const available = Math.min(
      width - 26,
      beside >= diagramMin ? beside : room >= 410 ? width - 26 : 0,
    )
    let wide = !bindings.hidden && available >= diagramMin
    const preferList = choosingDirection || !!preferences.values.preferList
    inputs.hidden = !step.hidden
    if (wide && !preferList && step.hidden)
      wide = viewer.show(host.padName, surface.classList.contains('light'), editor.map)
    else viewer.hide()
    if (!bindings.hidden && step.hidden) {
      switchView.hidden = !wide
      switchView.textContent = preferList ? 'Diagram' : 'Move list'
      diagram.hidden = !wide || preferList
      list.hidden = !diagram.hidden
      if (!list.hidden && !list.childElementCount)
        renderList(list, host.padName, surface.classList.contains('light'), editor.map, editor.slot)
    }
    surface.classList.toggle('wide', wide)
    surface.style.width = wide ? Math.min(available, 670) + 'px' : ''
    const w = panel.offsetWidth
    const side = beside >= w
    const vertical = !side && room > 140
    panel.style.maxHeight = (vertical ? room - gap - edge : height - edge * 2) + 'px'
    // Keep the selection, prompt and confirmation in view on small screens.
    panel.style.setProperty('--panel-height', panel.style.maxHeight)
    footer.hidden =
      !bindings.hidden &&
      (!step.hidden || !list.hidden) &&
      parseFloat(panel.style.maxHeight) < (wide ? 615 : 875)
    const h = panel.offsetHeight
    const x = side ? (right >= left ? r.right + gap : left - w - gap) : cx - w / 2
    const y = vertical ? (above ? r.top - gap - h : r.bottom + gap) : cy - h / 2
    surface.style.left = Math.max(edge, Math.min(width - w - edge, x)) + 'px'
    const inset = vertical ? edge : Math.min(36, (height - h) / 2)
    surface.style.top = Math.max(inset, Math.min(height - h - inset, y)) + 'px'
  }
  function close() {
    if (!dialog.open) return
    step.hidden = true
    editor.discard()
    viewer.hide()
    root.prepend(canvas)
    dialog.close()
    host.paused = false
    // Escape can leave focus on a hidden tab until the next paint. Gameplay
    // ignores keys from buttons, so release it before the next keydown.
    if (root.activeElement instanceof HTMLElement) root.activeElement.blur()
  }
  trigger.onclick = () => open()
  dialog.oncancel = (e) => {
    e.preventDefault()
    if (!step.hidden) backToControls()
    else if (!editor.escape()) close()
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) close()
  }
  dismiss.onclick = close
  return {
    trigger,
    surface,
    status,
    controls,
    bindings,
    editor,
    attackKey: () => attackKey(host.padName, host.inputs.bindings),
    selectTab,
    toggle: () => (dialog.open ? close() : open()),
    open,
    close,
    dialog,
    position,
  }
}
