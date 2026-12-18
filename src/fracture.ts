import type { Point, World } from './controller.ts'
export type Cell = { center: Point; vertices: Point[] }
type Box = { left: number; top: number; width: number; height: number }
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

// A jittered Voronoi partition. Keep vertices normalized for responsive images.
export function fracture(width: number, height: number, random = Math.random): Cell[] {
  // Keep shards at needle scale instead of scaling the same twenty
  // polygons to fill a poster. Cap the partition cost for full-page images.
  const spacing = Math.max(34, Math.sqrt((width * height) / 288))
  const cols = Math.min(24, Math.max(5, Math.floor(width / spacing)))
  const rows = Math.min(24, Math.max(4, Math.floor(height / spacing)))
  const seeds = Array.from({ length: cols * rows }, (_, i) => ({
    x: (width * ((i % cols) + 0.06 + random() * 0.88)) / cols,
    y: (height * (Math.floor(i / cols) + 0.06 + random() * 0.88)) / rows,
  }))
  // Each point is at most one grid diagonal from its nearest seed.
  const cutoff = 2 * Math.hypot(width / cols, height / rows)
  return seeds.map((seed) => {
    let vertices = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ]
    for (const other of seeds) {
      if (
        other === seed ||
        Math.abs(seed.x - other.x) > cutoff ||
        Math.abs(seed.y - other.y) > cutoff
      )
        continue
      const normal = delta(other, seed),
        middle = mix(seed, other, 0.5)
      const next: Point[] = []
      let a = vertices.at(-1)!
      for (const b of vertices) {
        const da = dot(delta(a, middle), normal),
          db = dot(delta(b, middle), normal)
        if (da < 0 !== db < 0) next.push(mix(a, b, da / (da - db)))
        if (db < 0) next.push(b)
        a = b
      }
      vertices = next
    }
    const normalize = (p: Point) => ({ x: p.x / width, y: p.y / height })
    return { center: normalize(seed), vertices: vertices.map(normalize) }
  })
}

// Sweep the diving point through the convex cell, or test a slash circle
// against its edges. Return the first dive contact or closest point on solid art.
export function cellContact(cell: Cell, box: Box, hit: Point & { from?: Point; radius: number }) {
  const start = hit.from ?? hit
  let enter = 0,
    exit = 1,
    inside = true,
    nearest = Infinity
  let contact: Point | null = null
  let a = pixel(cell.vertices.at(-1)!, box)
  for (const vertex of cell.vertices) {
    const b = pixel(vertex, box),
      v = delta(b, a),
      normal = { x: -v.y, y: v.x }
    const da = dot(delta(start, a), normal),
      db = dot(delta(hit, a), normal)
    if (hit.from) {
      if (da < 0 && db < 0) return null
      if (da < 0) enter = Math.max(enter, da / (da - db))
      if (db < 0) exit = Math.min(exit, da / (da - db))
    } else if (db < 0) {
      inside = false
      const t = Math.min(1, Math.max(0, dot(delta(hit, a), v) / dot(v, v)))
      const point = mix(a, b, t)
      const d = delta(hit, point)
      const distance = dot(d, d)
      if (distance < nearest) {
        contact = point
        nearest = distance
      }
    }
    a = b
  }
  if (hit.from) return enter <= exit ? mix(start, hit, enter) : null
  if (inside) return hit
  return nearest <= hit.radius ** 2 ? contact : null
}

// Trace the silhouette, cancelling edges shared by two surviving shards.
// Insetting each polygon separately leaves a white grid over untouched art.
export function remainder(cells: Cell[]) {
  const key = (v: Point) => Math.round(v.x * 1e6) + ',' + Math.round(v.y * 1e6)
  const edges = new Map<string, { a: Point; b: Point }>()
  for (const { vertices } of cells) {
    let a = vertices.at(-1)!
    for (const b of vertices) {
      const from = key(a),
        to = key(b)
      if (from !== to && !edges.delete(to + '/' + from)) edges.set(from + '/' + to, { a, b })
      a = b
    }
  }
  const next = new Map<string, Point[]>()
  for (const { a, b } of edges.values()) {
    const id = key(a)
    const out = next.get(id) ?? []
    out.push(b)
    next.set(id, out)
  }
  const paths = ['0% 0%']
  for (const { a } of edges.values()) {
    if (!next.get(key(a))?.length) continue
    paths.push(percent(a))
    let b = a
    do {
      const end = next.get(key(b))?.pop()
      if (!end) break
      b = end
      paths.push(percent(b))
    } while (key(b) !== key(a))
    paths.push('0% 0%')
  }
  return 'polygon(evenodd,' + paths.join(',') + ')'
}

// Split each removed cell into a broad chip and two lighter splinters.
// Keep their texture coordinates anchored to the original image.
export function splinters(cell: Cell, box: Box, random = Math.random) {
  const chips = []
  const { vertices } = cell
  const start = Math.floor(random() * vertices.length)
  for (let i = 0; i < 3; i++) {
    const wedge = [cell.center]
    const first = Math.floor((i * vertices.length) / 3)
    const last = Math.floor(((i + 1) * vertices.length) / 3)
    for (let j = first; j <= last; j++) wedge.push(vertices[(start + j) % vertices.length])
    const center = wedge.reduce((mean, v, n) => mix(mean, v, 1 / (n + 1)))
    const extent = Math.max(
      ...wedge.map((v) => Math.hypot((v.x - center.x) * box.width, (v.y - center.y) * box.height)),
    )
    const radius = Math.min(extent, [10, 5, 2][i] + 4 * random())
    const size = radius / extent
    chips.push({ center, radius, vertices: wedge.map((v) => mix(center, v, size)) })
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
export function advance(d: Debris, w: World, dt: number) {
  d.age += dt
  d.vy += 1600 * dt
  d.vx *= Math.exp(-0.65 * dt)
  d.angle += d.spin * dt
  d.x += d.vx * dt
  const last = d.y + d.bottom
  d.y += d.vy * dt
  if (d.vy <= 0) return
  let floor = w.height
  for (const s of w.platforms) {
    if (d.x >= s.left && d.x <= s.right && last <= s.top + 0.01) floor = Math.min(floor, s.top)
  }
  if (d.y + d.bottom >= floor) {
    d.y = floor - d.bottom
    d.vy = d.vy > 65 ? -d.vy * 0.34 : 0
    d.vx *= 0.68
    d.spin *= -0.5
  }
}
