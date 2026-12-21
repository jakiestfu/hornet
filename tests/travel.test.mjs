import assert from 'node:assert/strict'
import test from 'node:test'
import { Controller, unit } from '../src/controller.ts'
import { tipContact } from '../src/physics/contact.ts'
import { reboundClips, reboundPlaying } from '../src/animation/rebound.ts'

const world = { width: 4000, height: 3000, platforms: [] }
const near = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} vs ${expected}`)
function dive(face = 1, vx = 0, vy = 0) {
  const m = Object.assign(new Controller(), {
    x: 1500,
    y: 1300,
    entering: false,
    grounded: false,
    vx,
    vy,
    face,
  })
  m.input('down', true)
  m.input('attack', true)
  return m
}
function advance(m, count, onStrike) {
  for (let i = 0; i < count; i++) m.tick(world, onStrike)
}

test('Hunter anticipation damps incoming velocity on five source ticks, then travels six diagonal steps', () => {
  for (const face of [-1, 1]) {
    const m = dive(face, face * 8 * unit, face * 20 * unit)
    advance(m, 12)
    const drift = 0.02 * (0.8 + 0.64 + 0.512 + 0.4096 + 0.32768)
    near(m.x, 1500 + face * 8 * unit * drift)
    near(m.y, 1300 + face * 12 * unit * drift)
    const { x, y } = m
    advance(m, 15)
    near((m.x - x) * face, 3.12 * unit)
    near(m.y - y, 3.12 * unit)
  }
})

test('last partial thrust tick catches a thin edge, snaps the tip and rebounds to the measured height', () => {
  for (const offset of [113.9, 114.4]) {
    const m = dive()
    const top = m.y + offset
    let hitAt = 0
    for (let i = 1; i <= 27; i++)
      m.tick(world, () => {
        const tip = m.strike()
        const hit = tipContact(tip.from, tip, { left: 0, right: world.width, top, bottom: top + 1 })
        if (hit) {
          hitAt = i
          m.bounce(hit)
        }
      })
    if (offset > 114.34) {
      assert.equal(hitAt, 0)
      continue
    }
    assert.equal(hitAt, 27)
    near(m.y + 14.5, top)
    const contact = m.y
    advance(m, 12)
    near(contact - m.y, (18.6 - 60 * 0.02) * 0.1 * unit)
    advance(m, 34)
    // The continuous apex falls between two 120 Hz samples.
    near(contact - m.y, 4.092 * unit, 0.065)
  }
})

test('rebound art plays to clip completion beyond the input lockout', () => {
  for (const [name, frames] of [
    ['DownSpikeBounce 1', 37],
    ['DownSpikeBounce 2', 12],
    ['Recoil Twirl', 13],
  ]) {
    const end = frames / reboundClips[name].fps
    assert.equal(reboundPlaying(name, end - 0.001), true)
    assert.equal(reboundPlaying(name, end), false)
  }
})

test('charged Silk Soar fires on release and only offscreen hits wait half a second', () => {
  for (const viewTop of [0, 800]) {
    const w = { ...world, viewTop }
    const m = Object.assign(new Controller(), {
      x: 1500,
      y: w.height,
      entering: false,
      grounded: true,
    })
    m.input('down', true)
    m.input('clawline', true)
    for (let i = 0; i < 180; i++) m.tick(w)
    near(m.cast.tip.y, m.cast.startY)
    assert.equal(m.events.includes('soarThrow'), false)
    m.input('clawline', false)
    m.tick(w)
    assert.equal(m.events.at(-1), 'soarThrow')
    m.tick(w)
    near(m.cast.startY - m.cast.tip.y, (150 * unit) / 120)
    for (let i = 0; i < 100 && m.cast.tip.y > 0; i++) m.tick(w)
    near(m.cast.tip.y, 0)
    near(m.cast.wait, viewTop ? 0.5 : 0)
    for (let i = 0; i < 100 && m.y === w.height; i++) m.tick(w)
    const start = m.y
    m.tick(w)
    near(start - m.y, (33 * unit) / 120)
  }
})

test('a held ground jump uses nine powered source steps with full run speed', () => {
  const m = Object.assign(new Controller(), {
    x: 1500,
    y: world.height,
    entering: false,
    grounded: true,
  })
  m.input('right', true)
  advance(m, 10)
  const start = m.x
  m.input('jump', true)
  advance(m, 55)
  // Nine 20 ms steps at 17.4 after gravity, then 14 decreasing upward steps.
  near(world.height - m.y, (9 * 0.348 + 2.352) * unit, 0.033)
  near(m.x - start, (55 / 120) * 8.25 * unit)
  const peak = m.y
  advance(m, 1)
  assert.ok(m.y > peak)
})

test('ground jump cannot cancel a missed pogo during landing recovery', () => {
  const m = dive()
  m.y = world.height - 31
  advance(m, 17)
  assert.equal(m.pose, 'diveLand')
  m.input('down', false)
  m.input('jump', true)
  advance(m, 1)
  assert.equal(m.grounded, true)
  assert.equal(m.pose, 'diveLand')
  m.input('jump', false)
  advance(m, 20)
  m.input('jump', true)
  advance(m, 1)
  assert.ok(m.vy < 0)
})
