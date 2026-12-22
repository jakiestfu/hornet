// Automatic installs run on live pages. Leave text nodes in place until a hit,
// particularly in flex rows, named slots and components that re-render comments.
const protectedContent =
  'script,style,noscript,template,iframe,form,input,textarea,button,select,svg,canvas,dialog,video,audio,[role=textbox],[role=application],[contenteditable],[data-silk-protect],hornet-character'
const exclude = protectedContent + ',[data-silk-fragment]'
const blocks = 'h1,h2,h3,section,article,aside,figure,nav,div,p,header,footer,main'
const support = 'a[href],[role=link],h1,h2,h3,[role=heading],p'
export const sidebars =
  'nav,aside,[role=navigation],[role=complementary],[id*="sidebar" i],[class~="sidebar"]'

export function pageContent(root: HTMLElement, live: boolean, changed: () => void) {
  const images: HTMLElement[] = []
  const inline: HTMLImageElement[] = []
  const sections: HTMLElement[] = []
  const edges: HTMLElement[] = []
  const text = new Set<Text>()
  const words = new Set<HTMLElement>()
  const original = new Map<Text, Node[]>()
  const known = new WeakSet<Node>()
  // Keep distant comments out of strike and debug queries. Newly inserted
  // nodes remain eligible until the browser gives us their first sample.
  const distant = new WeakSet<Element>()
  const visibility = live
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) distant.delete(entry.target)
            else distant.add(entry.target)
          }
        },
        { rootMargin: '140px' },
      )
    : undefined
  const range = document.createRange()
  function rects(node: Text | HTMLElement) {
    if (node instanceof Text) {
      range.selectNodeContents(node)
      return range.getClientRects()
    }
    return node.getClientRects()
  }
  function wrap(node: Text) {
    const children: Node[] = []
    const parent = live ? document.createElement('span') : null
    if (parent) parent.dataset.silkFragment = ''
    for (const value of node.data.split(/(\s+)/u)) {
      if (!value) continue
      if (!value.trim()) children.push(document.createTextNode(value))
      else {
        const word = document.createElement('span')
        word.textContent = value
        words.add(word)
        children.push(word)
      }
    }
    if (parent) parent.append(...children)
    const replacement = parent ? [parent] : children
    original.set(node, replacement)
    text.delete(node)
    node.replaceWith(...replacement)
    return children.filter((n): n is HTMLSpanElement => n instanceof HTMLSpanElement)
  }
  function scan(node: Node) {
    const fresh = !known.has(node)
    if (node instanceof Text) {
      if (node.data.trim()) {
        text.add(node)
        if (
          visibility &&
          node.parentElement &&
          getComputedStyle(node.parentElement).display !== 'contents'
        )
          visibility.observe(node.parentElement)
      } else text.delete(node)
      return
    }
    if (!(node instanceof HTMLElement || node instanceof ShadowRoot)) return
    if (node instanceof HTMLElement) {
      if (node.matches(exclude) || node.isContentEditable) return
      if (fresh && node instanceof HTMLImageElement) {
        inline.push(node)
        images.push(node)
        visibility?.observe(node)
      } else if (fresh) {
        const css = getComputedStyle(node)
        if (css.backgroundImage.includes('url(')) {
          images.push(node)
          visibility?.observe(node)
        } else if (node === root || node.matches(blocks)) sections.push(node)
        if (
          (live &&
            css.height &&
            parseFloat(css.height) <= 4 &&
            css.backgroundColor !== 'rgba(0, 0, 0, 0)') ||
          node.matches('hr,' + sidebars) ||
          css.borderLeftWidth !== '0px' ||
          css.borderRightWidth !== '0px' ||
          (live && (css.borderTopWidth !== '0px' || css.borderBottomWidth !== '0px'))
        )
          edges.push(node)
      }
      if (live && node.shadowRoot) scan(node.shadowRoot)
    }
    known.add(node)
    if (live && (node === root || node instanceof ShadowRoot))
      observer.observe(node, {
        childList: true,
        subtree: true,
        characterData: true,
        attributeFilter: ['open', 'hidden', 'collapsed', 'aria-expanded'],
      })
    for (const child of node.childNodes) scan(child)
  }
  const observer = new MutationObserver((records) => {
    let dirty = false,
      removed = false
    for (const record of records) {
      const parent = record.target instanceof Element ? record.target : record.target.parentElement
      if (parent?.closest(exclude)) continue
      if (record.type === 'attributes') dirty = true
      if (record.type === 'characterData') {
        scan(record.target)
        dirty = true
      }
      for (const node of record.addedNodes) {
        if (node instanceof Element && node.matches(exclude)) continue
        if (node.isConnected) scan(node)
        dirty = true
      }
      for (const node of record.removedNodes) {
        if (!original.has(node as Text) && !(node instanceof Element && node.matches(exclude)))
          dirty = removed = true
      }
    }
    if (removed) {
      for (const group of [images, inline, sections, edges]) {
        for (let i = group.length - 1; i >= 0; i--)
          if (!group[i].isConnected) {
            visibility?.unobserve(group[i])
            known.delete(group[i])
            group.splice(i, 1)
          }
      }
      for (const node of text)
        if (!node.isConnected) {
          if (node.parentElement) visibility?.unobserve(node.parentElement)
          text.delete(node)
        }
      for (const word of words) if (!word.isConnected) words.delete(word)
    }
    if (dirty) changed()
  })
  scan(root)
  if (!live) for (const node of text) wrap(node)
  if (root.matches('main,[role=main],article')) {
    for (const el of document.querySelectorAll<HTMLElement>(
      'footer,footer section,footer div,[role=contentinfo],[role=contentinfo] div',
    ))
      if (!root.contains(el) && !el.closest(protectedContent)) sections.push(el)
  }

  function* nearbyImages() {
    for (const image of images) if (!distant.has(image)) yield image
  }
  function* visible() {
    for (const group of [text, words])
      for (const item of group) {
        if (!item.isConnected) continue
        const parent = item.parentElement
        if (parent && distant.has(parent)) continue
        if (live && parent?.closest(protectedContent)) continue
        if (
          parent?.checkVisibility &&
          !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          getComputedStyle(parent).display !== 'contents'
        )
          continue
        for (const r of rects(item)) {
          if (
            r.width > 0 &&
            r.height > 0 &&
            r.bottom >= 0 &&
            r.top <= innerHeight &&
            r.right >= 0 &&
            r.left <= innerWidth
          ) {
            yield item
            break
          }
        }
      }
  }
  function ledges(
    add: (el: Element, r: { left: number; top: number; right: number }) => void,
    scale: number,
  ) {
    if (!live) return
    // Only use the first line. A paragraph should not trap the player inside
    // a stack of closely spaced platforms. Keep gaps where letters broke.
    const spans = new Map<Element, DOMRect[]>()
    function line(el: Element, r: DOMRect) {
      if (!r.width || !r.height) return
      const rows = spans.get(el)
      if (rows) rows.push(r)
      else spans.set(el, [r])
    }
    for (const group of [text, words])
      for (const item of group) {
        const el = item.parentElement?.closest(support)
        if (
          !el ||
          !el.isConnected ||
          el.closest(protectedContent) ||
          (el.checkVisibility &&
            !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        )
          continue
        if (item instanceof HTMLElement && item.children.length) {
          for (const glyph of item.children)
            if ((glyph as HTMLElement).style.visibility !== 'hidden')
              line(el, glyph.getBoundingClientRect())
        } else for (const r of rects(item)) line(el, r)
      }
    for (const [el, rectangles] of spans) {
      rectangles.sort((a, b) => a.top - b.top || a.left - b.left)
      const top = rectangles[0].top
      let span: DOMRect | undefined
      for (const rect of rectangles) {
        if (rect.top > top + 2) break
        if (span && rect.left >= span.left && rect.left <= span.right + 1)
          span.width = Math.max(span.right, rect.right) - span.left
        else {
          if (span)
            add(el, {
              left: (span.left + scrollX) / scale,
              right: (span.right + scrollX) / scale,
              top: (top + scrollY) / scale,
            })
          span = rect
        }
      }
      if (span)
        add(el, {
          left: (span.left + scrollX) / scale,
          right: (span.right + scrollX) / scale,
          top: (top + scrollY) / scale,
        })
    }
  }
  function dispose() {
    observer.disconnect()
    visibility?.disconnect()
    for (const [node, children] of original) {
      children[0]?.parentNode?.insertBefore(node, children[0])
      for (const child of children) child.parentNode?.removeChild(child)
    }
  }
  return { nearbyImages, inline, sections, edges, visible, wrap, rects, ledges, dispose }
}
