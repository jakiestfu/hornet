// Separate the paint layer only on first damage. Clipping the host itself
// would also erase its text, links and inline images.
export function detachBackground(host: HTMLElement) {
  const css = getComputedStyle(host)
  const layer = document.createElement('span')
  layer.dataset.silkFragment = ''
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText =
    'position:absolute;inset:0;z-index:-1;pointer-events:none;border-radius:inherit;'
  const paint = {
    backgroundImage: css.backgroundImage,
    backgroundSize: css.backgroundSize,
    backgroundPosition: css.backgroundPosition,
    backgroundRepeat: css.backgroundRepeat,
    backgroundBlendMode: css.backgroundBlendMode,
    backgroundOrigin: css.backgroundOrigin,
    backgroundClip: css.backgroundClip,
  }
  Object.assign(layer.style, paint)
  const empty = !host.hasAttribute('style')
  const undo: (() => void)[] = []
  function set(name: string, value: string) {
    const old = host.style.getPropertyValue(name)
    const priority = host.style.getPropertyPriority(name)
    host.style.setProperty(name, value, 'important')
    undo.push(() => host.style.setProperty(name, old, priority))
  }
  if (css.position === 'static') set('position', 'relative')
  set('isolation', 'isolate')
  set('background-image', 'none')
  host.append(layer)
  return {
    layer,
    paint,
    restore() {
      layer.remove()
      for (const reset of undo) reset()
      if (empty && !host.style.length) host.removeAttribute('style')
    },
  }
}
