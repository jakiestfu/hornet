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
  assert.equal(m.cast.kind, 'soar')
  return { m, tick }
}

test('the throw and four-frame cloak loop have the same cadence across page heights', () => {
  const near = launch(1800)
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
      if ((Math.round(a.age * 120) - 54) % 5 === 0) body.push(soarBodyFrame(a))
    }
    near.tick()
    far.tick()
  }
  assert.deepEqual(
    body.slice(0, 13),
    [414, 384, 380, 404, 392, 407, 375, 416, 412, 407, 375, 416, 412],
  )
  assert.equal(soarBodyFrame(near.m.cast), 394)
  const trail = new Set()
  while (far.m.cast.age < far.m.cast.hitAt) {
    const c = far.m.cast
    assert.ok([407, 375, 416, 412].includes(soarBodyFrame(c)))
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
        assert.ok(![394, 377, 381].includes(id))
        if (height === 130) assert.ok(![407, 375, 416, 412].includes(id))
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
    assert.deepEqual([...crouch], [394, 377, 381])
    assert.equal(m.events.filter((a) => a === 'soarHit').length, 1)
  }
})
