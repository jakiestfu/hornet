// Paint the page through successively wider blur kernels. The masks overlap
// by one step, so text behind the glass loses fine detail first.
export function progressiveBlur(surface: HTMLElement, nav = false) {
  const stack = document.createElement('div')
  stack.className = nav ? 'blur-stack nav-blur' : 'blur-stack'
  stack.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 6; i++) {
    const layer = document.createElement('div')
    layer.style.setProperty('--radius', 0.75 * 2 ** i + 'px')
    layer.style.setProperty('--start', i * (nav ? 12 : 5) + (nav ? '%' : 'px'))
    stack.append(layer)
  }
  surface.prepend(stack)
}
