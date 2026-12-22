import test from 'node:test'
import assert from 'node:assert/strict'
import { imageEdges } from '../src/playground/terrain.ts'
import {
  advance,
  debrisFloors,
  crossings,
  imageContact,
  intact,
  remainder,
  fracture,
  splinters,
} from '../src/playground/fracture.ts'
import { Controller, radius } from '../src/controller.ts'

const box = { left: 35, top: 300, right: 235, bottom: 460 }
const photo = { left: 0, top: 0, width: 800, height: 600 }
const center = { x: 400, y: 300 }
const fixed = () => 0.5

test('shared debris floor checks preserve every bounce as ledges move', () => {
  const world = {
    height: 1200,
    platforms: Array.from({ length: 300 }, (_, i) => ({
      top: 30 + i * 7,
      left: (i % 5) * 30,
      right: (i % 5) * 30 + 90,
    })),
  }
  const pieces = Array.from({ length: 48 }, (_, i) => ({
    x: 50 + i * 3,
    y: 120 + i * 4,
    vx: 100 - i * 4,
    vy: i * 24 - 500,
    age: 0,
    angle: 0,
    spin: i * 5,
    bottom: i % 13,
  }))
  const reference = structuredClone(pieces)
  for (let tick = 0; tick < 65; tick++) {
    const dt = [0, 1 / 60, 1 / 30, 0.05][tick % 4]
    world.platforms[tick].top += 14
    const floors = debrisFloors(pieces, world, dt)
    assert.ok(floors.length < world.platforms.length)
    for (const d of pieces) advance(d, world, dt, floors)
    for (const d of reference) advance(d, world, dt)
    assert.deepEqual(pieces, reference)
  }
})

test('an impact splits only the wall it crosses, including when cropped', () => {
  const crop = { left: 45, top: 315, right: 223, bottom: 443 }
  assert.deepEqual(imageEdges(box, crop, intact), imageEdges(box, crop))
  const rect = { ...box, width: 200, height: 160 }
  const { remaining } = fracture(intact, rect, { x: 45, y: 360 }, 0, 1, fixed)
  const { platforms, walls } = imageEdges(box, crop, remaining)
  assert.equal(platforms.length, 2)
  const left = walls.filter((w) => w.side === 1)
  assert.equal(left[0].top, 315)
  assert.ok(left[0].bottom < 360)
  assert.ok(left.at(-1).top > 360)
  assert.equal(left.at(-1).bottom, 443)
  assert.equal(walls.filter((w) => w.side === -1).length, 1)
  assert.ok(!left.some((w) => w.top < 360 && w.bottom > 360))
})

test('damage makes a compact chipped opening even on large artwork', () => {
  for (const [width, height] of [
    [800, 600],
    [3840, 2160],
  ]) {
    const { removed, remaining } = fracture(
      intact,
      { left: 0, top: 0, width, height },
      center,
      0,
      1,
      fixed,
    )
    const path = remainder(remaining)
    assert.ok(path.startsWith('polygon(evenodd,'))
    assert.ok(!path.includes('NaN'))
    const start = { x: center.x / width, y: center.y / height }
    const span = (step) => {
      const edges = crossings(removed, start, step)
      return edges.at(-1) - edges[0]
    }
    const w = span({ x: 1 / width, y: 0 }),
      h = span({ x: 0, y: 1 / height })
    assert.ok(w > 75 && w < 125 && h > 50 && h < 95)
    // No large straight facets around the opening.
    for (const [ring] of removed)
      for (let i = 1; i < ring.length; i++) {
        const [x, y] = ring[i]
        const [prevX, prevY] = ring[i - 1]
        assert.ok(Math.hypot((x - prevX) * width, (y - prevY) * height) < 12)
      }
  }
})

test('overlapping swings keep previous holes open and only eject newly removed art', () => {
  const first = fracture(intact, photo, center, -0.4, 1, fixed)
  const graze = imageContact(first.remaining, photo, { ...center, radius: 40 })
  assert.ok(graze && graze.y !== center.y)
  const second = fracture(first.remaining, photo, graze, 0.45, 1, fixed)
  const empty = { ...center, radius: 0 }
  assert.equal(imageContact(second.remaining, photo, empty), null)
  assert.equal(imageContact(second.removed, photo, empty), null)
  const chips = splinters(second.removed, photo, 24, fixed)
  assert.ok(chips.length > 6)
  for (const { center } of chips) {
    const point = { x: center.x * photo.width, y: center.y * photo.height, radius: 0 }
    assert.ok(imageContact(first.remaining, photo, point))
    assert.equal(imageContact(second.remaining, photo, point), null)
  }
})

test('a glancing slash starts at the closest remaining edge and misses open space', () => {
  const area = { left: 20, top: 10, width: 40, height: 40 }
  const graze = { x: 70, y: 32, radius: 10 }
  assert.deepEqual(imageContact(intact, area, graze), { x: 60, y: 32 })
  assert.deepEqual(imageContact(intact, area, { x: 63, y: 54, radius: 5 }), { x: 60, y: 50 })
  assert.equal(imageContact(intact, area, { ...graze, radius: 9 }), null)
})

test('three sizes of textured debris stay small on a large photo', () => {
  const pieces = splinters(intact, photo, 3, fixed)
  assert.deepEqual(
    pieces.map((piece) => piece.radius),
    [12, 7, 4],
  )
  for (const { vertices, center } of splinters(intact, photo, 24, () => 0.999)) {
    for (const v of vertices) {
      assert.ok(v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1)
      assert.ok(
        Math.hypot((v.x - center.x) * photo.width, (v.y - center.y) * photo.height) <= 14.001,
      )
    }
  }
})

test('a slim gutter permits climbing, then releases Hornet when the wall breaks', () => {
  const world = { ...imageEdges(box, box), width: 800, height: 900 }
  const m = Object.assign(new Controller(), { entering: false, x: radius, y: 410, vy: 30 })
  m.input('right', true)
  m.input('up', true)
  for (let i = 0; i < 8; i++) m.tick(world)
  assert.equal(m.wall, 1)
  assert.ok(m.y < 410)
  m.tick({ ...world, walls: [] })
  assert.equal(m.wall, 0)
})
