import clipping, { type MultiPolygon, type Pair, type Ring } from 'polygon-clipping'
import { tipContact, type Target } from '../physics/contact.ts'
import type { Point, World } from '../controller.ts'
export type Outline = MultiPolygon
type Box = { left: number; top: number; width: number; height: number }
export const intact: Outline = [
  [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
]
const dot = (p: Point, q: Point) => p.x * q.x + p.y * q.y
const delta = (p: Point, q: Point) => ({ x: p.x - q.x, y: p.y - q.y })
const mix = (a: Point, b: Point, t: number) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})
export const pixel = (p: Point, r: Box) => ({
  x: r.left + p.x * r.width,
  y: r.top + p.y * r.height,
})
export const percent = (p: Point) => p.x * 100 + '% ' + p.y * 100 + '%'

// Keep the old size-based hit counts independent of the shape of each cut.
export function durability({ width, height }: Box) {
  const spacing = Math.max(34, Math.sqrt((width * height) / 288))
  const columns = Math.min(24, Math.max(5, Math.floor(width / spacing)))
  const rows = Math.min(24, Math.max(4, Math.floor(height / spacing)))
  const health = columns * rows
  return { health, damage: Math.max(4, Math.min(10, Math.ceil(health / 16))) }
}

// Keep cut coordinates relative to the artwork, including after a reflow.
const local = (p: Point, box: Box) => ({
  x: (p.x - box.left) / box.width,
  y: (p.y - box.top) / box.height,
})

// Return alternating entry and exit distances along origin + t * step.
// Both the swept needle and the four climbable edges use the painted outline.
export function crossings(shape: Outline, origin: Point, step: Point) {
  const values: number[] = []
  const side = ([x, y]: Pair) => (x - origin.x) * step.y - (y - origin.y) * step.x
  for (const polygon of shape)
    for (const ring of polygon) {
      let a = ring[0],
        da = side(a)
      for (let i = 1; i < ring.length; i++) {
        const b = ring[i],
          db = side(b)
        if (da < 0 !== db < 0) {
          const t = da / (da - db)
          values.push(
            Math.abs(step.x) > Math.abs(step.y)
              ? (a[0] - origin.x + t * (b[0] - a[0])) / step.x
              : (a[1] - origin.y + t * (b[1] - a[1])) / step.y,
          )
        }
        a = b
        da = db
      }
    }
  return values.sort((a, b) => a - b)
}

export function imageContact(
  shape: Outline,
  box: Box,
  hit: Point & { from?: Point; radius: number },
) {
  const start = hit.from ?? hit
  const origin = local(start, box)
  const step = delta(local(hit, box), origin)
  const swept = step.x !== 0 || step.y !== 0
  const spans = crossings(shape, origin, swept ? step : { x: 1, y: 0 })
  for (let i = 0; i < spans.length; i += 2) {
    if (spans[i + 1] < -1e-8) continue
    if (spans[i] <= 0) return start
    if (swept) return spans[i] <= 1 + 1e-8 ? mix(start, hit, Math.min(1, spans[i])) : null
    break
  }
  if (swept) return null
  // A grazing hit can be centered outside the photo or inside an old cut.
  let contact: Point | null = null
  let nearest = hit.radius ** 2
  for (const polygon of shape)
    for (const ring of polygon) {
      let a = pixel({ x: ring[0][0], y: ring[0][1] }, box)
      for (let i = 1; i < ring.length; i++) {
        const b = pixel({ x: ring[i][0], y: ring[i][1] }, box)
        const v = delta(b, a)
        const t = Math.min(1, Math.max(0, dot(delta(hit, a), v) / dot(v, v)))
        const point = mix(a, b, t)
        const d = delta(hit, point)
        if (dot(d, d) <= nearest) {
          nearest = dot(d, d)
          contact = point
        }
        a = b
      }
    }
  return contact
}

// A dive can graze either rim of a cut. Clip each painted edge against the
// swept strip in coordinates relative to the moving tip. Keep the point on
// the artwork separate from the needle center used for the rebound.
export function diveContact(
  shape: Outline,
  box: Box,
  visible: Target,
  from: Point,
  to: Point,
  width: number,
) {
  const entry = tipContact(from, to, visible, width)
  if (!entry) return null
  const nearest = (center: Point) => ({
    x: Math.max(visible.left, Math.min(center.x, visible.right)),
    y: center.y,
  })
  if (shape === intact) return { center: entry, point: nearest(entry) }
  const first = nearest(entry)
  if (imageContact(shape, box, { ...first, radius: 0 })) return { center: entry, point: first }

  const dy = to.y - from.y
  const dx = to.x - from.x
  const shear = (p: Point) => ({ x: p.x - from.x - (dy ? ((p.y - from.y) * dx) / dy : 0), y: p.y })
  const strip = {
    left: -width + (dy ? 0 : Math.min(0, dx)),
    right: width + (dy ? 0 : Math.max(0, dx)),
    top: Math.max(visible.top, Math.min(from.y, to.y)),
    bottom: Math.min(visible.bottom, Math.max(from.y, to.y)),
  }
  let best: { center: Point; point: Point } | null = null
  let distance = Infinity
  for (const polygon of shape)
    for (const ring of polygon) {
      let prev = pixel({ x: ring[0][0], y: ring[0][1] }, box)
      for (let i = 1; i < ring.length; i++) {
        const next = pixel({ x: ring[i][0], y: ring[i][1] }, box)
        const a = tipContact(prev, next, visible)
        const b = tipContact(next, prev, visible)
        prev = next
        if (!a || !b) continue
        const forward = dy ? (b.y - a.y) * dy >= 0 : (b.x - a.x) * dx >= 0
        const hit = tipContact(shear(forward ? a : b), shear(forward ? b : a), strip)
        if (!hit) continue
        const x = from.x + hit.x
        const center = {
          x: dy
            ? from.x + ((hit.y - from.y) * dx) / dy
            : Math.max(x - width, Math.min(from.x, x + width)),
          y: hit.y,
        }
        const d = Math.hypot(center.x - from.x, center.y - from.y)
        if (d < distance) {
          distance = d
          best = { center, point: { x: dy ? center.x + hit.x : x, y: hit.y } }
        }
      }
    }
  return best
}

// A strike punches out a cluster at the actual point of contact. Break up
// the large facets first, then chip their rims at progressively smaller scales.
export function fracture(
  shape: Outline,
  box: Box,
  contact: Point,
  angle: number,
  scale: number,
  random = Math.random,
) {
  const origin = local(contact, box)
  const radius = Math.min(34 * scale, Math.min(box.width, box.height) * 0.23)
  const theta = angle + (random() - 0.5) * 0.55
  const c = Math.cos(theta),
    s = Math.sin(theta)
  const phase = random() * 2 * Math.PI
  let rim = Array.from({ length: 10 }, () => 0.76 + 0.4 * random())
  for (const roughness of [0.22, 0.11, 0.052]) {
    rim = rim.flatMap((r, i) => [
      r,
      (r + rim[(i + 1) % rim.length]) / 2 + (random() * 2 - 1) * roughness,
    ])
  }
  const point = (a: number, r: number): Pair => {
    const x = radius * (0.14 + 1.4 * r * Math.cos(a))
    const y = radius * r * Math.sin(a)
    return [origin.x + (x * c - y * s) / box.width, origin.y + (x * s + y * c) / box.height]
  }
  const arc = (2 * Math.PI) / rim.length
  const cut: Ring = rim.map((r, i) => point(phase + arc * (i + 0.72 * random()), r))
  // Small flakes can lift just outside the break. Keep the outer wall continuous
  // there so a tiny pinhole cannot split a climbable ledge in two.
  const holes: Outline = [[cut]]
  for (let i = 0; i < 5; i++) {
    const index = Math.floor((rim.length * (i + random())) / 5)
    const a = phase + arc * index
    const r = rim[index] + 0.1 + 0.14 * random()
    const size = 0.4 + random() * 0.6
    const flake = [
      point(a - arc * size, r),
      point(a + arc * size, r - 0.045 * size),
      point(a + arc * (random() - 0.5), r + 0.14 * size),
    ]
    if (flake.every(([x, y]) => x > 0 && x < 1 && y > 0 && y < 1)) holes.push([flake])
  }
  // Only flying debris needs the outline of the detached pixels.
  let removed: Outline | undefined
  return {
    remaining: clipping.difference(shape, holes),
    get removed() {
      return (removed ??= clipping.intersection(shape, holes))
    },
  }
}

// Bridge each closed loop back to the same point for CSS even-odd fill.
export function remainder(shape: Outline) {
  const paths = ['0% 0%']
  for (const polygon of shape)
    for (const ring of polygon) {
      for (const [x, y] of ring) paths.push(percent({ x, y }))
      paths.push('0% 0%')
    }
  return 'polygon(evenodd,' + paths.join(',') + ')'
}

// Sample only newly detached artwork, even where several slashes cross.
export function splinters(shape: Outline, box: Box, count: number, random = Math.random) {
  const chips = []
  let top = Infinity,
    bottom = -Infinity
  for (const polygon of shape)
    for (const [, y] of polygon[0]) {
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  for (let i = 0; i < count; i++) {
    const y = top + ((bottom - top) * (i + random())) / count
    const spans = crossings(shape, { x: 0, y }, { x: 1, y: 0 })
    if (!spans.length) continue
    const j = 2 * Math.floor((random() * spans.length) / 2)
    const center = { x: spans[j] + random() * (spans[j + 1] - spans[j]), y }
    const radius = Math.min([10, 5, 2][i % 3] + random() * 4, box.width / 6, box.height / 6)
    const angle = random() * Math.PI * 2
    const offsets = i % 3 ? [0, 2.5, 3.7] : [0, 1.9, 3.1, 3.9]
    const vertices = offsets.map((offset) => ({
      x: Math.max(0, Math.min(1, center.x + (Math.cos(angle + offset) * radius) / box.width)),
      y: Math.max(0, Math.min(1, center.y + (Math.sin(angle + offset) * radius) / box.height)),
    }))
    chips.push({ center, radius, vertices })
  }
  return chips
}

export type Debris = {
  x: number
  y: number
  vx: number
  vy: number
  spin: number
  angle: number
  bottom: number
  age: number
}
const gravity = 1600

// A single sweep of the page for the whole cloud. Recompute from live
// positions each frame so sticky ledges and newly broken surfaces stay valid.
export function debrisFloors(pieces: Iterable<Debris>, w: World, dt: number) {
  if (w.platforms.length < 64) return w.platforms
  let top = Infinity,
    bottom = -Infinity
  for (const d of pieces) {
    const vy = d.vy + gravity * dt
    if (vy <= 0) continue
    top = Math.min(top, d.y + d.bottom)
    bottom = Math.max(bottom, d.y + vy * dt + d.bottom)
  }
  return w.platforms.filter((s) => top <= s.top + 0.01 && s.top <= bottom)
}

export function advance(d: Debris, w: World, dt: number, floors = w.platforms) {
  d.age += dt
  d.vy += gravity * dt
  d.vx *= Math.exp(-0.65 * dt)
  d.angle += d.spin * dt
  d.x += d.vx * dt
  const last = d.y + d.bottom
  d.y += d.vy * dt
  if (d.vy <= 0) return
  let floor = w.height
  for (const s of floors) {
    if (d.x >= s.left && d.x <= s.right && last <= s.top + 0.01) floor = Math.min(floor, s.top)
  }
  if (d.y + d.bottom >= floor) {
    d.y = floor - d.bottom
    d.vy = d.vy > 65 ? -d.vy * 0.34 : 0
    d.vx *= 0.68
    d.spin *= -0.5
  }
}
