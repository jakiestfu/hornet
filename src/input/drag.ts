import { body, clamp, radius } from '../physics/motion'
import type { CharacterRuntime } from '../runtime'

// Speeds in CSS pixels per second. Move the document only near the viewport
// edges so the usual follow camera never pulls the grab away from the pointer.
function edgeSpeed(position: number, size: number) {
  const band = Math.min(60, size / 5)
  const distance = Math.min(position, size - position)
  if (distance >= band) return 0
  return Math.sign(position - size / 2) * 900 * clamp(1 - distance / band, 0, 1) ** 2
}

export function characterDrag(host: CharacterRuntime, signal: AbortSignal, pickUp: () => void) {
  const { trigger } = host.panel
  const player = host.player
  let grab: { id: number; x: number; y: number; dx: number; dy: number } | undefined
  let suppressClick = false
  let moving = 0

  function update(dt: number) {
    if (!grab || !player.carry) return
    const { x, y, dx, dy } = grab
    const { scale, world } = host
    if (dt) {
      const vx = edgeSpeed(x, host.element.clientWidth)
      const vy = edgeSpeed(y, host.element.clientHeight)
      if (vx || vy) window.scrollBy({ left: vx * dt, top: vy * dt, behavior: 'instant' })
    }
    const nextX = clamp((x + scrollX) / scale + dx, radius, world.width - radius)
    const nextY = clamp((y + scrollY) / scale + dy, body, world.height)
    // Briefly hold direction between pointer samples. Include page travel
    // so a stationary pointer at the bottom still makes her look down.
    const horizontal = nextX - player.x
    const vertical = nextY - player.y
    if (Math.max(Math.abs(horizontal), Math.abs(vertical)) > 1) {
      moving = 0.14
      if (Math.abs(horizontal) >= Math.abs(vertical)) {
        player.face = Math.sign(horizontal)
        player.carry = 'rail'
      } else player.carry = vertical < 0 ? 'up' : 'down'
    } else if ((moving -= dt) <= 0) player.carry = 'hold'
    player.x = nextX
    player.y = nextY
  }
  function cancel() {
    if (!grab) return
    const { id } = grab
    grab = undefined
    if (player.carry) {
      player.carry = null
      host.inputs.clear()
      trigger.classList.remove('dragging')
    }
    if (trigger.hasPointerCapture(id)) trigger.releasePointerCapture(id)
  }
  function move(e: PointerEvent) {
    if (!grab || grab.id !== e.pointerId) return
    if (!player.carry) {
      if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 5) return
      pickUp()
      trigger.classList.add('dragging')
      suppressClick = true
      moving = 0
    }
    grab.x = e.clientX
    grab.y = e.clientY
  }
  trigger.addEventListener(
    'pointerdown',
    (e) => {
      if (grab || host.paused || !e.isPrimary || e.button !== 0) return
      // Keep mouse focus off the button after a drop. WebKit needs an
      // uncancelled touch press to dispatch the settings click after a tap.
      if (e.pointerType === 'mouse') e.preventDefault()
      trigger.setPointerCapture(e.pointerId)
      suppressClick = false
      grab = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        dx: player.x - e.pageX / host.scale,
        dy: player.y - e.pageY / host.scale,
      }
    },
    { signal },
  )
  trigger.addEventListener('pointermove', move, { signal })
  trigger.addEventListener(
    'pointerup',
    (e) => {
      if (grab?.id !== e.pointerId) return
      move(e)
      update(0)
      cancel()
    },
    { signal },
  )
  for (const type of ['lostpointercapture', 'pointercancel'] as const)
    trigger.addEventListener(
      type,
      (e) => {
        if (grab?.id === e.pointerId) cancel()
      },
      { signal },
    )
  // A captured drag can still produce a click, even when released far away.
  trigger.addEventListener(
    'click',
    (e) => {
      if (suppressClick && e.detail) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    },
    { signal, capture: true },
  )
  window.addEventListener('blur', cancel, { signal })
  signal.addEventListener('abort', cancel, { once: true })
  return { update, cancel }
}
