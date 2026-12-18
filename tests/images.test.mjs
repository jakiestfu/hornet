import test from 'node:test'
import assert from 'node:assert/strict'
import { imageEdges } from '../src/terrain.ts'
import { cellContact, fracture, remainder, splinters } from '../src/fracture.ts'
import { Controller, radius } from '../src/controller.ts'

const box = { left: 35, top: 300, right: 235, bottom: 460 }
test('chipped image edges retain support only along the remaining pixels', () => {
  const cells = fracture(200, 160, () => 0.5)
  const crop = { left: 45, top: 315, right: 223, bottom: 443 }
  assert.deepEqual(imageEdges(box, crop, cells), imageEdges(box, crop))
  cells.splice(5, 1)
  const { platforms, walls } = imageEdges(box, crop, cells)
  assert.equal(platforms.length, 2)
  assert.deepEqual(
    walls.filter((w) => w.side === 1).map((w) => [w.top, w.bottom]),
    [
      [315, 340],
      [380, 443],
    ],
  )
  assert.equal(walls.filter((w) => w.side === -1).length, 1)
})
test('no internal grid in the silhouette, and chips stay small on a large photo', () => {
  const cells = fracture(200, 160, () => 0.5)
  cells.splice(6, 1)
  const path = remainder(cells)
  assert.ok(path.startsWith('polygon(evenodd,'))
  assert.ok(!path.includes('60% 50%'))
  const photo = { width: 1600, height: 900 }
  for (const cell of fracture(photo.width, photo.height, () => 0.4)) {
    for (const { vertices, center } of splinters(cell, photo, () => 0.999))
      for (const p of vertices)
        assert.ok(
          Math.hypot((p.x - center.x) * photo.width, (p.y - center.y) * photo.height) <= 14.001,
        )
  }
})
test('a glancing slash starts at the closest remaining edge and misses open space', () => {
  const [cell] = fracture(200, 160, () => 0.5)
  const area = { left: 20, top: 10, width: 200, height: 160 }
  const graze = { x: 70, y: 32, radius: 10 }
  assert.deepEqual(cellContact(cell, area, graze), { x: 60, y: 32 })
  assert.deepEqual(cellContact(cell, area, { x: 63, y: 54, radius: 5 }), { x: 60, y: 50 })
  assert.equal(cellContact(cell, area, { ...graze, radius: 9 }), null)
})

test('a chip separates into three sizes of textured debris', () => {
  const area = { width: 800, height: 600 }
  const [cell] = fracture(area.width, area.height, () => 0.5)
  const pieces = splinters(cell, area, () => 0.5)
  assert.deepEqual(
    pieces.map((piece) => piece.radius),
    [12, 7, 4],
  )
  for (const { vertices } of pieces)
    for (const v of vertices) {
      assert.ok(v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1)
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
