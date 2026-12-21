import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller, hunter, step } from '../src/controller.ts'
import { Animator } from '../src/animation/animator.ts'
import { clips } from '../src/animation/clips.ts'

test('a landing and a running stop use distinct planted transitions', () => {
  const animator = new Animator()
  const m = new Controller()
  animator.sample(m, 0)
  m.grounded = true
  assert.deepEqual(animator.sample(m, 1), { body: clips.land[0], planted: true })
  m.vx = 264
  assert.equal(animator.sample(m, 2).body, clips.run[0])
  m.vx = 0
  assert.deepEqual(animator.sample(m, 3), { body: clips.stop[0], planted: true })
  assert.equal(animator.sample(m, 3.5).body, clips.idle[0])
})

test('both horizontal swings advance their effect on the body clock even after a skipped paint', () => {
  const m = new Controller()
  const animator = new Animator()
  for (const alt of [false, true]) {
    m.alt = alt
    m.attackTime = hunter.duration - 0.11
    const expected = {
      body: (alt ? clips.alt : clips.slash)[2],
      effect: (alt ? clips.altFx : clips.slashFx)[2],
    }
    assert.deepEqual(animator.sample(m, 1), expected)
    assert.deepEqual(animator.sample(m, 2), expected)
  }
})

test('Bind switches from the charge and silk to the correct burst on the heal tick', () => {
  const w = { width: 1000, height: 900, platforms: [] }
  for (const air of [false, true]) {
    const animator = new Animator()
    const m = Object.assign(new Controller(), { grounded: !air, x: 500, y: air ? 450 : w.height })
    m.input('bind', true)
    for (let i = 1; i <= 87; i++) {
      m.tick(w)
      const frame = animator.sample(m, i * step)
      if (i === 1) {
        assert.equal(frame.body, (air ? clips.bindAir : clips.bindGround)[0])
        assert.equal(frame.silk, clips.bindSilk[0])
      }
      if (i === 86) assert.equal(frame.silk, clips.bindSilk.at(-1))
      if (i === 87) {
        assert.ok(m.events.includes('bindBurst'))
        assert.equal(frame.silk, undefined)
        assert.equal(frame.body, (air ? clips.bindBurstAir : clips.bindBurstGround)[0])
      }
    }
  }
})
