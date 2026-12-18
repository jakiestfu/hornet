import { CharacterRuntime } from './runtime'
import type { Action } from './controller'

// Browsers expose custom elements to the page. The isolated extension uses
// the same runtime with a plain shadow host and no access to page scripts.
export class HornetCharacter extends HTMLElement {
  readonly runtime = new CharacterRuntime(this)
  private adapter?: ReturnType<CharacterRuntime['playground']>
  static observedAttributes = ['cling-grip']
  attributeChangedCallback() {
    this.player.clingGrip = this.clingGrip
  }
  connectedCallback() {
    this.runtime.connectedCallback()
    const selector = this.getAttribute('playground')
    if (selector) {
      const target = document.querySelector<HTMLElement>(selector)
      if (target) this.adapter = this.playground(target)
    }
  }
  disconnectedCallback() {
    this.adapter?.dispose()
    this.adapter = undefined
    this.runtime.disconnectedCallback()
  }
  get player() {
    return this.runtime.player
  }
  get panel() {
    return this.runtime.panel
  }
  get sounds() {
    return this.runtime.sounds
  }
  get shake() {
    return this.runtime.shake
  }
  get gamepad() {
    return this.runtime.gamepad
  }
  set gamepad(enabled: boolean) {
    this.runtime.gamepad = enabled
  }
  get silkspeedAnklets() {
    return this.player.silkspeedAnklets
  }
  set silkspeedAnklets(enabled: boolean) {
    this.player.silkspeedAnklets = enabled
  }
  get clingGrip() {
    return this.runtime.clingGrip
  }
  set clingGrip(enabled: boolean) {
    this.runtime.clingGrip = enabled
  }
  get paused() {
    return this.runtime.paused
  }
  set paused(value: boolean) {
    this.runtime.paused = value
  }
  get size() {
    return this.runtime.size
  }
  set size(value: number) {
    this.runtime.size = value
    if (this.isConnected) this.refresh()
  }
  get world() {
    return this.runtime.world
  }
  get scale() {
    return this.runtime.scale
  }
  input(action: Action, down: boolean) {
    this.runtime.input(action, down)
  }
  setSound(enabled: boolean) {
    this.runtime.setSound(enabled)
  }
  reset() {
    this.runtime.reset()
  }
  restore() {
    this.adapter?.restore()
  }
  refresh() {
    this.runtime.refresh()
  }
  playground(root: HTMLElement) {
    return this.runtime.playground(root)
  }
}
const tag = 'hornet-character'
if (!customElements.get(tag)) customElements.define(tag, HornetCharacter)
const script = document.currentScript
if (script?.hasAttribute('data-hornet')) {
  const mount = () => {
    if (document.querySelector(tag)) return
    const character = document.createElement(tag)
    const selector = script.getAttribute('data-hornet')
    if (selector) character.setAttribute('playground', selector)
    document.body.append(character)
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', mount, { once: true })
  else mount()
}

// The bookmarklet owns only the element it creates. Leave existing embeds alone.
if (script?.hasAttribute('data-hornet-bookmark') && !document.querySelector(tag)) {
  const toy = document.createElement(tag) as HornetCharacter
  toy.dataset.hornetBookmark = ''
  toy.size = 0.8
  const root = document.querySelector('article,main,[role=main]') ?? document.body
  if (
    root instanceof HTMLElement &&
    !root.isContentEditable &&
    !root.closest('[role=application]') &&
    root.childElementCount < 2000 &&
    root.getElementsByTagName('*').length < 15000
  ) {
    toy.setAttribute('playground', root === document.body ? 'body' : 'article,main,[role=main]')
  }
  document.body.append(toy)
}
