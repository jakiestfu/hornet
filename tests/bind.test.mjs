import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller, step, unit } from '../src/controller.ts'
import { BindParticles } from '../src/render/bind-particles.ts'
import { readPad } from '../src/input/gamepad.ts'
const world = { width: 1200, height: 1400, platforms: [] }
function actor(fields = {}) {
  return Object.assign(
    new Controller(),
    { x: 600, y: world.height, grounded: true, entering: false },
    fields,
  )
}
function tick(m, n, w = world) {
  for (let i = 0; i < n; i++) m.tick(w)
}
test('one press commits once, heals at 720 ms, and returns control after the flash', () => {
  const vitals = { masks: 1, maxMasks: 5, silk: 18 }
  const m = actor({ vitals, vx: 264 })
  m.input('right', true)
  m.input('bind', true)
  tick(m, 86)
  assert.equal(m.pose, 'bind')
  assert.deepEqual([m.vx, m.vy, m.x], [0, 0, 600])
  assert.deepEqual(m.events, ['bind'])
  assert.equal(vitals.masks, 1)
  tick(m, 1)
  assert.deepEqual(vitals, { masks: 4, maxMasks: 5, silk: 9 })
  assert.deepEqual(m.events, ['bind', 'bindBurst'])
  tick(m, 19)
  assert.ok(m.binding)
  tick(m, 1)
  assert.equal(m.binding, null)
  tick(m, 110)
  assert.equal(m.events.length, 2)
  m.input('bind', false)
  m.input('bind', true)
  tick(m, 107)
  assert.deepEqual(vitals, { masks: 5, maxMasks: 5, silk: 0 })
  m.input('bind', false)
  m.input('bind', true)
  tick(m, 1)
  assert.equal(m.binding, null)
})
test('midair Bind clamps, damps every 20 ms, then releases down without refreshing abilities', () => {
  for (const [vy, cap] of [
    [-700, -7.5 * unit],
    [960, 12 * unit],
  ]) {
    const m = actor({ grounded: false, vx: 264, vy, y: 500, extraJump: false, canDash: false })
    m.input('bind', true)
    tick(m, 1)
    m.input('bind', false)
    assert.deepEqual([m.vx, m.vy], [264 * 0.85, cap * 0.85])
    tick(m, 11)
    const distance = (0.02 * 0.85 * (1 - 0.85 ** 5)) / (1 - 0.85)
    assert.ok(Math.abs(m.x - 600 - 264 * distance) < 1e-6)
    assert.ok(Math.abs(m.y - 500 - cap * distance) < 1e-6)
    assert.ok(m.binding.air)
    m.input('jump', true)
    m.input('attack', true)
    tick(m, 74)
    assert.ok(Math.abs(m.vy) < 1.2)
    tick(m, 21)
    assert.deepEqual(m.events, ['bind', 'bindBurst'])
    assert.equal(m.vy, 8)
    assert.ok(!m.extraJump && !m.canDash && !m.grounded)
    tick(m, 1)
    assert.ok(m.vy > 8)
  }
})
test('a disappearing support cancels a charge and air drift cannot cross platforms', () => {
  const w = { ...world, platforms: [{ left: 300, right: 900, top: 500 }] }
  const m = actor({ grounded: false, y: 490, vy: 600 })
  m.input('bind', true)
  tick(m, 20, w)
  assert.deepEqual([m.y, m.vy, m.grounded], [500, 0, true])
  tick(m, 99)
  assert.deepEqual(m.events, ['bind', 'bindCancel'])
  assert.ok(!m.binding && m.y > 500)
})
test('bind respects dash and attack recovery locks and maps to the east button', () => {
  assert.ok(readPad({ axes: [], buttons: [{}, { pressed: true }] }).actions.has('bind'))
  for (const action of ['dash', 'attack']) {
    const m = actor()
    m.input(action, true)
    tick(m, 1)
    m.input('bind', true)
    tick(m, 1)
    assert.equal(m.binding, null)
  }
  const m = actor()
  m.input('attack', true)
  tick(m, 20)
  m.input('bind', true)
  tick(m, 1)
  assert.ok(m.binding && !m.attackTime)
})
test('release particles are randomized, move independently and expire', () => {
  const p = new BindParticles()
  let seed = 0
  p.emit(0, 0, () => (seed += 0.37) % 1)
  const n = p.count
  assert.equal(n, 18)
  const [a, b] = [p.motes[0], p.motes.at(-1)]
  const x = a.x
  p.update(0.05)
  assert.notEqual(x, a.x)
  assert.notEqual(a.vx, b.vx)
  p.emit(0, 0, () => 0.1)
  assert.notEqual(n, p.count)
  for (let i = 0; i < 120; i++) p.update(step)
  assert.equal(p.count, 0)
})

test('only the heal flashes white and the fade continues after control returns', () => {
  const p = new BindParticles()
  p.charge(0, 0)
  p.update(0.1)
  assert.ok(p.count > 0)
  assert.equal(p.flash, 0)
  p.emit(0, 0)
  for (const [dt, alpha, frame] of [
    [0.005, 0.425, 0],
    [0.005, 0.85, 0],
    [0.01, 0.85, 0],
    [0.03, (0.85 * 0.32) / 0.35, 1],
    [0.05, (0.85 * 0.27) / 0.35, 2],
    [0.095, 0.425, 3],
    [0.175, 0, 7],
  ]) {
    p.update(dt)
    assert.ok(Math.abs(p.flash - alpha) < 1e-6)
    assert.equal(p.lightFrame, frame)
  }
  p.clear()
  assert.equal(p.flash, 0)
  assert.equal(p.count, 0)
})
