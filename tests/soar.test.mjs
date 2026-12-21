import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/controller.ts'
import { soarBodyFrame, soarChargeFrame, soarThreadFrame } from '../src/animation/soar.ts'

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
  for (let i = 0; i < 114; i++) tick()
  m.input('clawline', false)
  tick()
  assert.equal(m.events.at(-1), 'soarThrow')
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
    if (a.age >= a.throwAt) {
      assert.equal(soarThreadFrame(a), soarThreadFrame(b))
      assert.ok(Number.isInteger(soarThreadFrame(b)))
      if ((Math.round(a.age * 120) - Math.round(a.throwAt * 120)) % 5 === 0)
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

test('the needle plants once and the cloak and silk keep moving until automatic release', () => {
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
  for (let i = 0; i < 18; i++) m.tick(w)
  assert.equal(m.events.at(-1), 'soarCharge')
  const start = [410, 393, 417]
  const planted = [400, 406, 382]
  const silk = [383, 378, 398, 376, 408, 401, 385]
  for (let tick = 0; tick < 96; tick++) {
    const frame = Math.floor(tick / 5)
    assert.equal(soarBodyFrame(m.cast), frame < 3 ? start[frame] : planted[(frame - 3) % 3])
    assert.equal(soarChargeFrame(m.cast), frame < 3 ? 0 : silk[(frame - 3) % 7])
    assert.equal(soarThreadFrame(m.cast), 0)
    assert.ok(!m.events.includes('soarThrow'))
    m.tick(w)
  }
  assert.equal(m.events.at(-1), 'soarThrow')
  assert.equal(soarBodyFrame(m.cast), 414)
  assert.equal(soarChargeFrame(m.cast), 402)
  for (let i = 0; i < 400; i++) m.tick(w)
  assert.ok(m.grounded)
  assert.deepEqual(
    m.events.filter((e) => e.startsWith('soar')),
    ['soar', 'soarCharge', 'soarReady', 'soarThrow', 'soarHit', 'soarLaunch', 'soarApex'],
  )
})

test('releasing during Start Delay or Ground Charge cancels without launching and permits retry', () => {
  for (const heldTicks of [1, 17, 19, 65, 113]) {
    const w = { width: 1000, height: 700, platforms: [] }
    const m = Object.assign(new Controller(), {
      x: 500,
      y: w.height,
      grounded: true,
      entering: false,
    })
    m.input('down', true)
    m.input('clawline', true)
    for (let i = 0; i < heldTicks; i++) m.tick(w)
    m.input('clawline', false)
    m.tick(w)
    if (heldTicks > 18) {
      assert.equal(soarBodyFrame(m.cast), 417)
      for (let i = 0; i < 5; i++) m.tick(w)
      assert.equal(soarBodyFrame(m.cast), 393)
    }
    for (let i = 0; i < 12; i++) m.tick(w)
    assert.equal(m.cast, null)
    assert.ok(m.grounded && m.canSoar)
    assert.equal(m.events.includes('soarThrow'), false)
    assert.equal(m.events.at(-1), 'soarCancel')
    m.input('clawline', true)
    m.tick(w)
    assert.equal(m.cast.kind, 'soar')
  }
})

test('only a fresh jump after the launch lock recalls the needle and somersaults', () => {
  const { m, tick } = launch(3000)
  while (m.cast.age < m.cast.reelAt + 0.18) tick()
  m.input('jump', true)
  for (let i = 0; i < 12; i++) tick()
  assert.equal(m.cast.recall, undefined)
  m.input('jump', false)
  m.input('down', false)
  tick()
  const tip = m.cast.tip.y
  m.input('jump', true)
  tick()
  assert.equal(m.cast.tip.y, tip + 40)
  assert.ok(m.vy < 0 && m.vy > -33 * 32)
  const frames = new Set()
  for (let i = 0; i < 100 && m.cast; i++) {
    if (m.cast.recall.caught !== undefined) frames.add(soarBodyFrame(m.cast))
    tick()
  }
  assert.deepEqual([...frames], [396, 1072, 345])
  assert.equal(m.cast, null)
  assert.equal(m.vy, -20 * 32)
  assert.ok(m.canDash && m.extraJump)
  assert.deepEqual(m.events.slice(-3), ['soarLaunch', 'soarCancel', 'soarCatch'])
  m.input('jump', false)
  tick()
  m.input('jump', true)
  tick()
  assert.ok(m.events.includes('double'))
})
