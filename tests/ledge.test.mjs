import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/controller.ts'
import { advance, fracture, intact, imageContact, diveContact } from '../src/playground/fracture.ts'
const platform = { left: 300, right: 500, top: 400 }
const world = { width: 800, height: 700, platforms: [platform] }
function actor(x, dir = 1) {
  return Object.assign(new Controller(), {
    x,
    y: 440,
    vy: 20,
    entering: false,
    face: dir,
    canDash: false,
    extraJump: false,
  })
}
for (const dir of [-1, 1]) {
  const corner = dir > 0 ? 300 : 500
  test('holding toward a lip pulls up then vaults onto the platform, direction ' + dir, () => {
    const m = actor(corner - dir * 13, dir)
    m.input(dir === 1 ? 'right' : 'left', true)
    for (let i = 0; i < 4 && !m.mantle; i++) m.tick(world)
    assert.equal(m.pose, 'mantle')
    const x = m.x
    for (let i = 0; i < 16; i++) m.tick(world)
    assert.equal(m.x, x)
    assert.ok(m.y < 440 && m.y > 400)
    for (let i = 0; i < 20; i++) m.tick(world)
    assert.equal(m.pose, 'mantleLand')
    assert.ok(m.grounded && m.canDash && m.extraJump && (m.x - corner) * dir > 0)
    assert.equal(m.y, 400)
  })
  test('Clawline latches to the nearest exposed corner, direction ' + dir, () => {
    const m = actor(corner - dir * 195, dir)
    m.input('clawline', true)
    m.tick(world)
    assert.deepEqual(m.cast.tip, { x: corner, y: 400 })
    for (let i = 0; i < 85; i++) m.tick(world)
    assert.ok(m.grounded && (m.x - corner) * dir > 0)
    assert.equal(m.y, 400)
    assert.deepEqual(m.events, ['clawline', 'needleHit'])
  })
}
test('mantling requires directional contact and skips fast ascents and blocked or narrow lips', () => {
  for (const [override, patch, press] of [
    [{}, {}, false],
    [{}, { vy: -500 }, true],
    [{}, { y: 490 }, true],
    [{}, { doubleAge: 0 }, true],
    [{ height: 442 }, {}, true],
    [{ ceilings: [{ ...platform, top: 355 }] }, {}, true],
    [{ platforms: [{ ...platform, right: 307 }] }, {}, true],
    [{ platforms: [{ left: 240, right: 300, top: 400 }, platform] }, {}, true],
  ]) {
    const m = Object.assign(actor(289), patch)
    if (press) m.input('right', true)
    m.tick({ ...world, ...override })
    assert.equal(m.mantle, null)
  }
})
test('a lost target cancels a pull or mantle, and jump cancels a mantle into a full jump', () => {
  for (const input of ['right', 'clawline']) {
    const m = actor(289)
    m.input(input, true)
    m.tick(world)
    assert.ok(m.mantle || m.cast?.corner)
    m.tick({ ...world, platforms: [] })
    assert.ok(!m.cast && !m.mantle && !m.grounded)
  }
  const m = actor(289)
  m.input('right', true)
  m.tick(world)
  m.input('jump', true)
  m.tick(world)
  assert.deepEqual(m.events, ['jump'])
  assert.ok(m.vy < 0 && m.extraJump)
})
test('a pogo passes through a chipped opening to the next solid point', () => {
  const box = { left: 0, top: 0, width: 200, height: 160 }
  const hit = { x: 100, y: 2, from: { x: 100, y: -5 }, radius: 0 }
  const contact = imageContact(intact, box, hit)
  assert.deepEqual(contact, { x: 100, y: 0 })
  const { remaining } = fracture(intact, box, contact, 0, 1, () => 0.5)
  assert.equal(imageContact(remaining, box, hit), null)
  const next = imageContact(remaining, box, { ...hit, y: 65 })
  assert.equal(next.x, 100)
  assert.ok(next.y > 25 && next.y < 45)
})
test('moving pieces bounce on a platform', () => {
  const d = { x: 340, y: 389, vx: 30, vy: 135, spin: 300, angle: 0, age: 0, bottom: 10 }
  advance(d, world, 1 / 60)
  assert.equal(d.y, 390)
  assert.ok(d.vy < 0 && d.vx < 30 && d.spin < 0)
})

test('a wide pogo chips the actual image rim and passes through an opening wider than the strike', () => {
  const box = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }
  const shape = [
    [
      [
        [0, 0],
        [0.25, 0],
        [0.25, 0.5],
        [0.75, 0.5],
        [0.75, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ],
    ],
  ]
  const dive = (x, y) => diveContact(shape, box, box, { x, y: -10 }, { x, y }, 21)
  assert.equal(dive(50, 20), null)
  assert.deepEqual(dive(50, 60)?.center, { x: 50, y: 50 })
  for (const x of [40, 60]) {
    const contact = dive(x, 20)
    assert.deepEqual(contact.center, { x, y: 0 })
    assert.ok(contact.point.x <= 25 || contact.point.x >= 75)
  }
})
