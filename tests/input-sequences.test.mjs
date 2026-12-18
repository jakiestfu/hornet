import test from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { Controller, radius, soarReach, step, hunter } from '../src/controller.ts'

const controls = [
  'left',
  'right',
  'up',
  'down',
  'jump',
  'walk',
  'dash',
  'attack',
  'clawline',
  'taunt',
  'bind',
]
const sequence = fc.array(
  fc.record({
    held: fc.subarray(controls, { maxLength: 4 }),
    ticks: fc.integer({ min: 1, max: 55 }),
    target: fc.boolean(),
  }),
  { minLength: 1, maxLength: 30 },
)
const surface = fc.record({
  width: fc.integer({ min: 280, max: 1400 }),
  height: fc.integer({ min: 460, max: 3500 }),
  side: fc.constantFrom(-1, 0, 1),
  grip: fc.boolean(),
})
const options = {
  seed: Number(process.env.HORNET_SEED ?? 4173),
  numRuns: Number(process.env.HORNET_RUNS ?? 300),
}

test('mixed input sequences keep actions consistent and always settle after release', () => {
  fc.assert(
    fc.property(surface, sequence, ({ width, height, side, grip }, inputs) => {
      const m = new Controller()
      const world = {
        width,
        height,
        platforms: [{ left: 0, right: width * 0.6, top: height * 0.6 }],
        ceilings: [{ left: width / 2, right: width, top: 73 }],
      }
      m.entering = false
      m.clingGrip = grip
      m.x = width / 2 + side * (width / 2 - radius)
      m.y = height
      m.grounded = true
      let ticksSinceSlash = Infinity
      for (const { held, ticks, target } of inputs) {
        // Update as a pad snapshot. Retained buttons must not produce a second press.
        for (const key of controls) m.input(key, held.includes(key))
        for (let i = 0; i < ticks; i++) {
          m.tick(
            world,
            target
              ? () => {
                  m.bounce()
                  m.bounce()
                }
              : undefined,
          )
          ticksSinceSlash++
          assert.ok(m.x >= radius && m.x <= width - radius, 'horizontal bounds')
          assert.ok(m.y >= soarReach && m.y <= height, 'vertical bounds')
          assert.ok(Number.isFinite(m.vx) && Number.isFinite(m.vy), 'finite velocity')
          assert.ok(
            !m.wall || Math.abs(m.x - (m.wall < 0 ? radius : width - radius)) <= 0.01,
            'wall contact',
          )
          assert.ok(!m.grounded || (!m.wall && !m.floating && m.vy === 0), 'ground contact')
          assert.ok(
            [m.binding, m.cast, m.mantle, m.dashTime, m.rolling, m.attackTime, m.tauntTime].filter(
              Boolean,
            ).length <= 1,
            'overlapping actions',
          )
          assert.ok(!m.rolling || (!m.wall && !m.grounded && m.vy === 0), 'air sprint')
          assert.ok(!m.cast || (!m.wall && !m.grounded), 'unobstructed cast')
          assert.ok(!m.wall || !m.floating, 'clinging during glide')
          assert.ok(!m.dashTime || !m.wall, 'dash into wall')
          assert.ok(!m.tauntTime || m.grounded, 'midair taunt')
          if (m.cast?.kind === 'soar')
            assert.ok(m.cast.tip.y >= m.cast.ceiling, 'ceiling penetration')
          if (m.events.includes('pogo')) {
            assert.equal(m.events.filter((k) => k === 'pogo').length, 1)
            assert.ok(m.vy < 0 && m.extraJump && m.canDash, 'recharged rebound')
          }
          if (m.events.includes('attack')) {
            assert.ok(ticksSinceSlash * step >= hunter.cooldown, 'early follow-up')
            ticksSinceSlash = 0
          }
          m.events.length = 0
        }
      }
      m.clear()
      // Budget includes the slowest possible descent, sliding the entire wall.
      for (let i = 0; i < (height / 160 + 8) / step && m.pose !== 'idle'; i++) m.tick(world)
      assert.equal(m.pose, 'idle')
      assert.ok(m.grounded && m.canDash && m.extraJump)
    }),
    options,
  )
})
