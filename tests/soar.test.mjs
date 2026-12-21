import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller, throwAt } from '../src/controller.ts'
import { soarBodyFrame, soarThreadFrame } from '../src/soar.ts'

function launch(distance) {
  const m = new Controller()
  const world = {
    width: 900,
    height: 9000,
    platforms: [{ left: 0, right: 900, top: 9000 - distance }],
  }
  Object.assign(m, { x: 450, y: world.height, entering: false, grounded: true })
  m.input('down', true)
  m.input('clawline', true)
  const tick = () => m.tick(world)
  tick()
  m.input('clawline', false)
  assert.equal(m.cast.kind, 'soar')
  return { m, tick }
}

test('the throw and three-frame cloak loop have the same cadence across page heights', () => {
  const near = launch(3000)
  const far = launch(8500)
  const body = []
  while (near.m.cast.age < near.m.cast.hitAt) {
    const a = near.m.cast,
      b = far.m.cast
    assert.equal(soarBodyFrame(a), soarBodyFrame(b))
    assert.ok(Number.isInteger(soarBodyFrame(b)))
    if (a.age >= throwAt) {
      assert.equal(soarThreadFrame(a), soarThreadFrame(b))
      assert.ok(Number.isInteger(soarThreadFrame(b)))
      if ((Math.round(a.age * 120) - Math.round(throwAt * 120)) % 5 === 0)
        body.push(soarBodyFrame(a))
    }
    near.tick()
    far.tick()
  }
  assert.deepEqual(
    body.slice(0, 13),
    [414, 384, 380, 404, 392, 407, 375, 416, 407, 375, 416, 407, 375],
  )
  assert.equal(soarBodyFrame(near.m.cast), 412)
  const trail = new Set()
  while (far.m.cast.age < far.m.cast.hitAt) {
    const c = far.m.cast
    assert.ok([407, 375, 416].includes(soarBodyFrame(c)))
    trail.add(soarThreadFrame(c))
    far.tick()
  }
  assert.equal(trail.size, 9)
  assert.equal(far.m.cast.tip.y, 500)
})

test('contact can interrupt a short throw, and the launch crouch only plays after impact', () => {
  for (const height of [130, 710, 4800]) {
    const { m, tick } = launch(height)
    const crouch = new Set()
    while (m.cast) {
      const cast = m.cast
      const id = soarBodyFrame(cast)
      if (cast.age < cast.hitAt) {
        assert.ok(![412, 394, 377, 381].includes(id))
        if (height === 130) assert.ok(![407, 375, 416].includes(id))
      } else if (cast.age < cast.reelAt) {
        assert.equal(m.y, 9000)
        assert.equal(cast.tip.y, 9000 - height)
        assert.ok(m.events.includes('soarHit'))
        crouch.add(id)
      } else {
        assert.ok([399, 411, 396].includes(id))
      }
      tick()
    }
    assert.deepEqual([...crouch], [412, 394, 377, 381])
    assert.equal(m.events.filter((a) => a === 'soarHit').length, 1)
  }
})

test('the six startup poses play at 24 fps and holding cannot stall or repeat a cast', () => {
  const w = { width: 1000, height: 700, platforms: [] }
  const m = Object.assign(new Controller(), {
    x: 500,
    y: w.height,
    entering: false,
    grounded: true,
  })
  m.input('down', true)
  m.input('clawline', true)
  m.tick(w)
  const start = [410, 393, 417, 400, 406, 382]
  for (let tick = 0; tick < 54; tick++) {
    assert.equal(soarBodyFrame(m.cast), start[Math.min(5, Math.floor(tick / 5))])
    assert.ok(!m.events.includes('soarThrow'))
    m.tick(w)
  }
  assert.equal(m.events.at(-1), 'soarThrow')
  for (let i = 0; i < 400; i++) m.tick(w)
  assert.ok(m.grounded)
  assert.deepEqual(
    m.events.filter((e) => e.startsWith('soar')),
    ['soar', 'soarThrow', 'soarHit', 'soarLaunch', 'soarApex'],
  )
})
