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
  const seeds = Array.from({ length: 20 }, (_, i) => ({
    x: (width * ((i % 5) + 0.12 + random() * 0.76)) / 5,
    y: (height * (Math.floor(i / 5) + 0.12 + random() * 0.76)) / 4,
  }))
  return seeds.map((seed) => {
    let vertices = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ]
    for (const other of seeds) {
      if (other === seed) continue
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
// against its edges. Return the first contact on a dive.
export function cellContact(cell: Cell, box: Box, hit: Point & { from?: Point; radius: number }) {
  const start = hit.from ?? hit
  let enter = 0,
    exit = 1,
    inside = true,
    nearest = Infinity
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
      const d = delta(hit, mix(a, b, t))
      nearest = Math.min(nearest, dot(d, d))
    }
    a = b
  }
  if (hit.from) return enter <= exit ? mix(start, hit, enter) : null
  return inside || nearest <= hit.radius ** 2 ? hit : null
}

export function remainder(cells: Cell[]) {
  // Each path returns to the common origin over the same segment, so the
  // even-odd fill supports separate islands without cutting through them.
  return (
    'polygon(evenodd,0% 0%,' +
    cells
      .map(({ vertices, center }) => {
        const path = vertices.map((v) => percent(mix(v, center, 0.018)))
        return [...path, path[0], '0% 0%'].join(',')
      })
      .join(',') +
    ')'
  )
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
