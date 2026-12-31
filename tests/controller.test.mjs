import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller, radius, body, soarReach } from '../src/controller.ts'

const empty = { width: 1200, height: 700, platforms: [] }
const playground = {
  ...empty,
  platforms: [{ left: 450, right: 750, top: 480 }],
}
function scene(world = empty) {
  const m = new Controller()
  m.reset(world)
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) m.tick(world)
  }
  const hold = (k) => {
    m.input(k, true)
    tick()
  }
  const release = (k) => m.input(k, false)
  const tap = (k) => {
    hold(k)
    release(k)
  }
  tick(375)
  assert.equal(m.grounded, true)
  return { m, tick, hold, release, tap }
}

test('picking up cancels an active cast without refreshing spent air moves', () => {
  const { m, tap, tick } = scene()
  m.clingGrip = true
  m.silkspeedAnklets = false
  tap('jump')
  tick(18)
  tap('clawline')
  assert.equal(m.cast?.kind, 'clawline')
  m.extraJump = m.canDash = false
  const { x, y } = m
  m.pickUp()
  assert.equal(m.cast, null)
  assert.deepEqual([m.x, m.y, m.vx, m.vy], [x, y, 0, 0])
  assert.equal(m.pose, 'hang')
  assert.deepEqual(m.events, [])
  assert.deepEqual([m.clingGrip, m.silkspeedAnklets], [true, false])
  m.carry = null
  tick()
  assert.equal(m.pose, 'fall')
  assert.deepEqual([m.extraJump, m.canDash], [false, false])
})

test('entry floats onto a ledge, then drops through to the floor', () => {
  const { m, hold, tap, tick } = scene(playground)
  assert.equal(m.y, 480)
  hold('down')
  tap('jump')
  tick(100)
  assert.equal(m.y, 700)
  tap('jump')
  assert.ok(m.vy < 0)
})
test('walk, run, turn and decelerate', () => {
  const { m, hold, release, tick } = scene()
  hold('right')
  tick(10)
  assert.equal(m.pose, 'run')
  assert.equal(m.vx, 264)
  hold('walk')
  tick(10)
  assert.equal(m.pose, 'walk')
  assert.equal(m.vx, 160)
  release('walk')
  tick()
  assert.equal(m.pose, 'run')
  release('right')
  hold('left')
  tick(30)
  assert.ok(m.vx < 0)
  release('left')
  tick(20)
  assert.equal(m.pose, 'idle')
})
test('holding the takeoff jump through the apex never opens the cloak', () => {
  const { m, hold, tick } = scene()
  hold('jump')
  for (let i = 0; i < 90; i++) {
    m.input('jump', true)
    tick()
    assert.equal(m.floating, false)
  }
  assert.ok(!m.grounded && m.vy > 100 && m.extraJump)
})
test('Down plus a fresh airborne press glides without consuming double jump', () => {
  const { m, hold, release, tick } = scene()
  hold('jump')
  tick(64)
  hold('down')
  assert.equal(m.floating, false)
  release('jump')
  hold('jump')
  release('down')
  tick(10)
  assert.equal(m.pose, 'glide')
  assert.equal(m.extraJump, true)
  release('jump')
  tick()
  assert.equal(m.floating, false)
  hold('jump')
  assert.equal(m.events.at(-1), 'double')
})
test('a consumed double jump requires a new press for glide, which ends on release', () => {
  const { m, hold, release, tap, tick } = scene()
  hold('jump')
  tick(35)
  release('jump')
  hold('jump')
  tick(82)
  assert.equal(m.floating, false)
  assert.equal(m.events.at(-1), 'double')
  release('jump')
  hold('jump')
  assert.equal(m.floating, true)
  assert.ok(m.vy > 0 && m.vy <= 100)
  release('jump')
  tap('jump')
  assert.ok(m.vy > 0)
  assert.equal(m.extraJump, false)
  tick(120)
  assert.equal(m.extraJump, true)
  assert.equal(m.grounded, true)
})
test('interrupting a glide requires a new press to reopen the cloak', () => {
  const { m, hold, release, tap, tick } = scene()
  Object.assign(m, { y: 170, grounded: false, extraJump: false, grace: 0, vy: 200 })
  hold('jump')
  assert.equal(m.pose, 'glide')
  tap('attack')
  tick(45)
  assert.equal(m.pose, 'fall')
  release('jump')
  hold('jump')
  assert.equal(m.pose, 'glide')
})
test('air dash consumes one charge and preserves height', () => {
  const { m, tap, hold, tick } = scene()
  hold('jump')
  tick(25)
  const x = m.x,
    y = m.y
  tap('dash')
  tick(12)
  assert.equal(m.y, y)
  assert.equal(m.pose, 'roll')
  assert.ok(Math.abs(m.x - x - 88.56) < 1e-6)
  tick(26)
  tap('dash')
  assert.equal(m.dashTime, 0)
  assert.equal(m.canDash, false)
})
test('wall climb, cling at the top and jump away with directional input', () => {
  const { m, hold, release, tick } = scene()
  hold('left')
  tick(300)
  assert.equal(m.x, radius)
  hold('up')
  tick(320)
  assert.equal(m.y, body)
  release('left')
  release('up')
  tick(15)
  assert.equal(m.wall, -1)
  m.input('right', true)
  hold('jump')
  assert.equal(m.wall, 0)
  assert.equal(m.vx, 25 * 32)
})
test('both walls are climbable even from a bare viewport floor', () => {
  for (const key of ['left', 'right']) {
    const { m, hold, release, tick } = scene()
    hold(key)
    tick(480)
    release(key)
    hold('up')
    tick(60)
    assert.ok(m.y < 600)
    release('up')
    hold('down')
    tick(90)
    assert.equal(m.wall, 0)
    assert.equal(m.grounded, true)
  }
})
test('Clawline fires only along the facing direction, then travels and catches', () => {
  for (const face of [-1, 1]) {
    const { m, tap, tick } = scene(playground)
    m.face = face
    const start = m.x
    tap('clawline')
    const tip = m.cast.tip.x
    assert.equal(tip, start + face * 296)
    tick(36)
    assert.equal(m.x, start)
    assert.equal(m.y, 472)
    tick(12)
    assert.ok(Math.abs(m.x - start - face * 224) < 0.001)
    assert.equal(m.cast.tip.x, tip)
    tick(12)
    assert.equal(m.cast, null)
    assert.equal(m.x, tip)
    assert.equal(m.y, 472)
    tick(100)
    assert.equal(m.y, 700)
  }
})
test('Clawline stops at the wall and transitions into climbing', () => {
  const { m, tap, tick, hold } = scene()
  m.x = 1050
  tap('clawline')
  tick(60)
  assert.equal(m.wall, 1)
  assert.equal(m.x, 1200 - radius)
  assert.ok(m.events.includes('needleHit'))
  hold('up')
  tick(30)
  assert.ok(m.y < 640)
})
test('Silk Soar anchors at the document origin and pauses at the roof', () => {
  const { m, hold, tap, tick } = scene()
  hold('down')
  hold('clawline')
  tick(114)
  m.input('clawline', false)
  tick(7)
  assert.ok(m.cast.tip.y < 646 && m.cast.tip.y > 0)
  assert.equal(m.y, 700)
  tick(12)
  assert.equal(m.cast.tip.y, 0)
  assert.equal(m.y, 700)
  assert.ok(m.events.includes('soarHit'))
  tick(24)
  assert.ok(m.y < 700)
  while (m.cast && m.cast.age < 3) tick()
  assert.equal(m.y, soarReach)
  assert.equal(m.grounded, false)
  tick(46)
  assert.equal(m.y, soarReach)
  assert.equal(m.vy, 0)
  tick()
  assert.ok(m.vy > 0)
  tick(160)
  assert.ok(m.canSoar)
})
test('Down + Clawline selects Silk Soar and respects the closest ceiling overhead', () => {
  const { m, hold, tap, tick } = scene({
    ...empty,
    ceilings: [
      { left: 0, right: 200, top: 430 },
      { left: 100, right: 800, top: 230 },
      { left: 0, right: 700, top: 60 },
    ],
  })
  hold('down')
  hold('clawline')
  tick(114)
  m.input('clawline', false)
  assert.equal(m.cast.kind, 'soar')
  assert.equal(m.cast.ceiling, 230)
  tick(14)
  assert.equal(m.cast.tip.y, 230)
  while (m.cast && m.cast.age < 3) tick()
  assert.equal(m.y, 230 + soarReach)
})
test('holding dash scrambles, holding toward either wall unlocks the kick at step five', () => {
  for (const key of ['left', 'right']) {
    const { m, hold, release, tick } = scene()
    m.x = key === 'left' ? radius : empty.width - radius
    hold(key)
    hold('dash')
    tick(40)
    assert.equal(m.pose, 'climb')
    assert.ok(m.y > 550 && m.y < 560)
    release('dash')
    release(key)
    tick(5)
    assert.equal(m.pose, 'cling')
    const from = m.x
    hold('jump')
    hold(key)
    tick(10)
    const expected = 32 * 0.02 * (5 * 25 - (10 * (25 - 8.25)) / 15)
    assert.ok(Math.abs(Math.abs(m.x - from) - expected) < 1e-6)
    tick()
    assert.equal(m.vx, key === 'left' ? -264 : 264)
    tick(33)
    assert.equal(m.x, from)
    release('jump')
    hold('jump')
    assert.equal(m.events.at(-1), 'jump')
    assert.equal(m.extraJump, true)
  }
})
test('dash into a wall from a ledge transitions to scramble with no away kick', () => {
  const { m, hold, tick } = scene(playground)
  m.x = 1100
  hold('right')
  hold('dash')
  tick(38)
  assert.equal(m.x, 1200 - radius)
  assert.equal(m.pose, 'climb')
})
test('down strike bounces only once per hit and restores air moves', () => {
  const { m, tap, hold, tick } = scene()
  tap('jump')
  tick(12)
  tap('jump')
  tick(13)
  hold('down')
  tap('attack')
  assert.ok(m.strike().y > m.y)
  m.bounce()
  assert.ok(!m.events.includes('pogo'))
  tick(12)
  assert.equal(m.strikeActive, true)
  m.bounce()
  m.bounce()
  assert.ok(m.vy < 0)
  assert.equal(m.extraJump, true)
  assert.equal(m.events.filter((k) => k === 'pogo').length, 1)
})
test('taunt runs once per button press and cancels on movement', () => {
  const { m, hold, release, tick } = scene()
  hold('taunt')
  tick(112)
  assert.equal(m.pose, 'taunt')
  tick(6)
  assert.equal(m.pose, 'idle')
  release('taunt')
  hold('taunt')
  hold('left')
  assert.equal(m.tauntTime, 0)
})
test('alternating slashes and grounded versus airborne dash', () => {
  const { m, tap, hold, tick } = scene()
  tap('attack')
  assert.equal(m.alt, false)
  tick(51)
  tap('attack')
  assert.equal(m.alt, true)
  tap('dash')
  assert.equal(m.airDash, false)
  tick(60)
  hold('jump')
  tick(21)
  tap('dash')
  assert.equal(m.airDash, true)
})
test('wall slide catches briefly, accelerates, then lands on either side', () => {
  for (const side of ['left', 'right']) {
    const { m, hold, release, tick } = scene()
    hold(side)
    tick(290)
    hold('up')
    tick(120)
    release('up')
    const y = m.y
    tick(12)
    assert.equal(m.y, y)
    tick(12)
    assert.equal(m.pose, 'slide')
    const initial = m.vy
    tick(40)
    assert.ok(m.vy > initial && m.vy <= 960)
    tick(300)
    assert.equal(m.wall, 0)
    assert.ok(m.grounded)
  }
})
test('Cling grip brakes while pushing into the wall, releases to slide and survives reset', () => {
  const { m, hold, release, tick } = scene()
  hold('right')
  tick(300)
  hold('up')
  tick(140)
  release('up')
  tick(70)
  assert.equal(m.pose, 'slide')
  m.clingGrip = true
  tick(15)
  const y = m.y
  tick(80)
  assert.equal(m.y, y)
  assert.equal(m.pose, 'cling')
  release('right')
  tick(40)
  assert.ok(m.y > y)
  assert.equal(m.pose, 'slide')
  hold('down')
  assert.equal(m.wall, 0)
  m.reset(empty)
  assert.equal(m.clingGrip, true)
})
test('holding dash does not chain wall scrambles indefinitely', () => {
  const { m, hold, tick } = scene()
  hold('right')
  hold('dash')
  tick(120)
  assert.equal(m.pose, 'climb')
  tick(70)
  assert.equal(m.pose, 'slide')
})
test('pressing dash while already climbing toward the wall scrambles upward', () => {
  const { m, hold, tick } = scene()
  hold('left')
  tick(290)
  hold('up')
  tick(30)
  const speed = m.vy
  hold('dash')
  tick(6)
  assert.equal(m.x, radius)
  assert.equal(m.pose, 'climb')
  assert.ok(m.vy < speed)
})
test('run and walk off both ledge ends, with direct airborne steering', () => {
  for (const key of ['right', 'left'])
    for (const walk of [false, true]) {
      const { m, hold, release, tick } = scene(playground)
      const sign = key === 'right' ? 1 : -1
      if (walk) hold('walk')
      hold(key)
      assert.equal(m.vx, sign * (walk ? 160 : 264))
      for (let i = 0; m.grounded && i < 150; i++) tick()
      assert.ok(!m.grounded)
      tick()
      assert.equal(m.vx, sign * 264)
      release(key)
      tick()
      assert.equal(m.vx, 0)
      hold(sign === 1 ? 'left' : 'right')
      assert.equal(m.vx, -sign * 264)
    }
})
test('leaving a platform preserves a four-step jump grace period', () => {
  for (const delay of [7, 10]) {
    const { m, hold, tick } = scene(playground)
    hold('right')
    tick(71)
    assert.ok(!m.grounded)
    tick(delay)
    hold('jump')
    assert.equal(m.events.at(-1), delay === 7 ? 'jump' : 'double')
  }
})
test('held air sprint loops at 12 units per second until release', () => {
  const { m, hold, tick, release } = scene({
    ...empty,
    platforms: [{ left: 300, right: 870, top: 240 }],
  })
  hold('right')
  hold('dash')
  for (let i = 0; m.grounded && i < 100; i++) tick()
  assert.equal(m.vx, 560)
  tick(20)
  assert.equal(m.vx, 384)
  tick(10)
  assert.equal(m.vx, 384)
  release('dash')
  tick()
  assert.equal(m.vx, 264)
})
test('running into a wall initiates one scramble, walking does not', () => {
  for (const side of [-1, 1])
    for (const walk of [false, true]) {
      const { m, hold, tick } = scene()
      m.x = side < 0 ? radius + 50 : empty.width - radius - 50
      if (walk) hold('walk')
      hold(side < 0 ? 'left' : 'right')
      tick(42)
      assert.equal(m.pose, walk ? 'walk' : 'climb')
      assert.equal(m.wall, walk ? 0 : side)
    }
})
test('Hunter alternates two swings, resets after 650 ms and separates aimed slashes', () => {
  const { m, tap, tick, hold, release } = scene()
  for (const alt of [false, true, false, true]) {
    tap('attack')
    assert.equal(m.alt, alt)
    tick(70)
  }
  tap('attack')
  tick(78)
  tap('attack')
  assert.equal(m.alt, false)
  tick(55)
  hold('up')
  tap('attack')
  assert.equal(m.alt, false)
  release('up')
  tick(55)
  tap('attack')
  assert.equal(m.alt, false)
})
test('Hunter slash effects and hits share the sampled frames, queued input requires a hold', () => {
  const { m, tap, tick, hold } = scene()
  tap('attack')
  tick(7)
  assert.ok(!m.strikeActive)
  tick()
  assert.ok(m.strikeActive)
  tick(17)
  assert.ok(!m.strikeActive)
  tick(14)
  hold('attack')
  tick(9)
  assert.equal(m.events.filter((e) => e === 'attack').length, 1)
  tick()
  assert.equal(m.events.filter((e) => e === 'attack').length, 2)
  tick(80)
  assert.equal(m.events.filter((e) => e === 'attack').length, 2)
})
test('Hunter swing timelines follow the 13 exported 20ms samples', () => {
  const { m, tap, tick } = scene()
  for (const alt of [false, true]) {
    tap('attack')
    assert.equal(m.alt, alt)
    for (const [i, idx] of [0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4].entries()) {
      while (m.attackAge + 0.000001 < i * 0.02) tick()
      assert.equal(m.slashFrame, idx)
      assert.equal(m.strikeActive, i >= 3 && i < 10)
    }
    tick(26)
  }
})

test('air dash integrates 20 ms at full speed, then 235 ms of flat air sprint', () => {
  for (const sign of [-1, 1])
    for (const held of [false, true]) {
      const { m, hold, release, tick } = scene()
      m.face = sign
      hold('jump')
      tick(25)
      const x = m.x,
        y = m.y
      hold('dash')
      if (!held) release('dash')
      tick(2)
      assert.equal(m.pose, 'dash')
      tick()
      assert.equal(m.pose, 'roll')
      tick(27)
      assert.equal(m.y, y)
      // 11 full reduced-speed steps plus the final 15 ms.
      const distance = 32 * (0.02 * (28 * 12 - 1.1 * 66) + 0.015 * (28 - 1.1 * 12))
      assert.ok(Math.abs(m.x - x - sign * distance) < 1e-6)
      tick()
      assert.ok(m.vy > 0)
      assert.equal(m.canDash, false)
    }
})

test('a ground dash crossing a platform edge enters the roll even after release', () => {
  const { m, tap, tick } = scene(playground)
  m.x = 730
  tap('dash')
  tick(11)
  assert.ok(Math.abs(m.x - 730 - 89.6) < 1e-6)
  tick()
  assert.equal(m.pose, 'roll')
  assert.equal(m.y, 480)
  tap('attack')
  assert.equal(m.pose, 'attack')
  assert.ok(m.vy > 0)
})

test('direct contact and near-wall input win over double jump while ascending on both sides', () => {
  for (const sign of [-1, 1])
    for (const gap of [0, 7, 35]) {
      const { m, hold, release, tick, tap } = scene()
      hold('jump')
      tick(16)
      release('jump')
      m.x = sign < 0 ? radius + gap : empty.width - radius - gap
      m.input(sign < 0 ? 'left' : 'right', true)
      assert.ok(m.vy < 0 && m.wall === 0)
      tap('jump')
      if (gap === 35) {
        assert.equal(m.events.at(-1), 'double')
        continue
      }
      assert.equal(m.events.at(-1), 'jump')
      assert.equal(m.vx, -sign * 800)
      tap('jump')
      tick(12)
      assert.ok(m.extraJump)
      assert.ok(!m.events.includes('double'))
    }
})

test('a landing jump queued over the floor does not waste the extra jump', () => {
  const { m, hold, tick } = scene()
  Object.assign(m, { y: 693, grounded: false, grace: 0, vy: 540 })
  hold('jump')
  tick(3)
  assert.equal(m.events.at(-1), 'jump')
  assert.ok(m.vy < 0 && m.extraJump)
})

test('Hunter diagonal thrust, single rebound and five powered steps in either direction', () => {
  for (const sign of [-1, 1]) {
    const { m, tap, hold, tick } = scene()
    Object.assign(m, {
      face: sign,
      grounded: false,
      extraJump: false,
      canDash: false,
      y: 330,
      grace: 0,
    })
    hold('down')
    m.vy = 0
    const x = m.x,
      y = m.y
    tap('attack')
    tick(11)
    assert.equal(m.x, x)
    assert.equal(m.y, y)
    tick()
    assert.equal(m.vx, sign * 832)
    assert.equal(m.vy, 832)
    assert.equal(m.strike().x, m.x + sign * 51)
    tick(5)
    m.bounce()
    const start = m.y
    tick(12)
    assert.ok(Math.abs(m.y - start + 55.68) < 1e-6)
    assert.equal(m.vx, 0)
    assert.equal(m.pose, 'bounce')
    assert.ok(Math.abs(m.vy + 556.8) < 1e-6)
    assert.ok(m.extraJump && m.canDash)
    tick()
    assert.ok(m.vy > -556.8)
    tick(17)
    assert.equal(m.pose, 'jump')
    assert.equal(m.events.at(-1), 'pogo')
  }
})

test('only a confirmed hit bounces, a miss falls and has a separate landing recovery', () => {
  const { m, tap, hold, tick } = scene()
  Object.assign(m, { grounded: false, y: 310, grace: 0 })
  hold('down')
  tap('attack')
  tick(26)
  assert.ok(Math.abs(m.x - 600 - 99.84) < 1e-6)
  tick()
  m.bounce()
  assert.equal(m.pose, 'diveEnd')
  assert.equal(m.vy, 336)
  assert.ok(!m.events.includes('pogo'))
  tick(30)
  assert.equal(m.pose, 'fall')
  const close = scene()
  Object.assign(close.m, { grounded: false, y: 669, grace: 0 })
  close.hold('down')
  close.tap('attack')
  close.tick(16)
  assert.equal(close.m.pose, 'diveLand')
  close.hold('right')
  assert.equal(close.m.vx, 0)
  close.tick(20)
  assert.equal(close.m.pose, 'run')
})

test('a long page entrance passes ledges, then Silk Soar catches the nearest overhead platform', () => {
  const w = { ...playground, height: 4200, viewHeight: 700, entryToFloor: true }
  const m = new Controller()
  m.reset(w)
  for (let i = 0; i < 2100; i++) m.tick(w)
  assert.equal(m.y, w.height)
  m.input('down', true)
  m.input('clawline', true)
  for (let i = 0; i < 115; i++) m.tick(w)
  m.input('clawline', false)
  for (let i = 0; i < 850 && m.cast; i++) {
    assert.ok(m.cast.tip.y >= 480)
    if (m.y < w.height) assert.equal(m.cast.tip.y, 480)
    m.tick(w)
  }
  assert.equal(m.y, 480 + soarReach)
  assert.equal(m.events.filter((e) => e === 'soarHit').length, 1)
  for (let i = 0; i < 900 && !m.grounded; i++) m.tick(w)
  assert.equal(m.y, w.height)
})

test('Silk Soar checks platform undersides and marked ceilings in the same column', () => {
  for (const [bottom, expected] of [
    [548, 548],
    [210, 300],
  ]) {
    const { m, tap, hold } = scene({
      ...empty,
      entryToFloor: true,
      platforms: [
        { left: 100, right: 590, top: 590 },
        { left: 510, right: 675, top: bottom - 12, bottom },
        { left: 300, right: 620, top: 700 },
      ],
      ceilings: [{ left: 0, right: 900, top: 300 }],
    })
    hold('down')
    tap('clawline')
    assert.equal(m.cast.ceiling, expected)
  }
})

test('Hunter recovery gates dash, and a released early slash does not auto-repeat', () => {
  const { m, tap, tick } = scene()
  tap('attack')
  tick(16)
  tap('dash')
  assert.equal(m.pose, 'attack')
  tap('dash')
  assert.equal(m.pose, 'dash')
  tick(20)
  tap('attack')
  tick(11)
  assert.equal(m.events.filter((e) => e === 'attack').length, 1)
  tap('attack')
  assert.equal(m.events.filter((e) => e === 'attack').length, 2)
})

test('the needle wins a same-tick surface crossing and can rebound a second time', () => {
  const { m, hold, tap, tick } = scene()
  Object.assign(m, { grounded: false, grace: 0, y: 695 })
  hold('down')
  tap('attack')
  tick(11)
  const w = { ...empty, platforms: [{ left: 400, right: 800, top: 698 }] }
  m.tick(w, () => m.bounce())
  assert.equal(m.pose, 'bounce')
  assert.equal(m.grounded, false)
  assert.ok(m.y <= w.height)
  tick(40)
  tap('attack')
  tick(12)
  m.bounce()
  assert.equal(m.pose, 'bounce')
  assert.equal(m.events.filter((e) => e === 'pogo').length, 2)
})

test('climbing at a bottom corner takes precedence over a simultaneous ground taunt', () => {
  const { m, hold } = scene()
  m.x = radius
  m.input('up', true)
  hold('taunt')
  assert.equal(m.pose, 'climb')
  assert.equal(m.tauntTime, 0)
  assert.ok(!m.events.includes('taunt'))
})

test('Silkspeed Anklets affect ground sprint only, default on and persist across resets', () => {
  const world = { width: 50000, height: 700, platforms: [] }
  for (const enabled of [true, false]) {
    const { m, hold, tick } = scene(world)
    assert.equal(m.silkspeedAnklets, true)
    m.silkspeedAnklets = enabled
    hold('right')
    assert.equal(m.vx, 264)
    hold('dash')
    assert.equal(m.vx, 896)
    tick(60)
    assert.equal(m.pose, 'sprint')
    assert.equal(m.silkspeedActive, enabled)
    assert.ok(Math.abs(m.vx - (enabled ? 752 : 560)) < 1e-6)
    hold('jump')
    assert.ok(!m.silkspeedActive)
    assert.equal(m.vx, 576)
    tick(45)
    assert.ok(m.vy < 0)
    assert.equal(m.vx, 576)
    tick(36)
    assert.equal(m.vx, 384)
    tick(60)
    assert.equal(m.pose, 'sprint')
    m.reset(world)
    assert.equal(m.silkspeedAnklets, enabled)
  }
})
test('anklets spend one silk per six seconds, retaining partial time for under four seconds', () => {
  for (const pause of [100, 500]) {
    const { m, hold, tick, release } = scene({ width: 50000, height: 700, platforms: [] })
    m.vitals = { silk: 1, masks: 3, maxMasks: 5 }
    hold('right')
    hold('dash')
    tick(400)
    assert.equal(m.vitals.silk, 1)
    release('dash')
    tick(pause)
    hold('dash')
    tick(400)
    assert.equal(m.vitals.silk, pause < 480 ? 0 : 1)
    assert.equal(m.silkspeedActive, pause >= 480)
    tick(350)
    assert.equal(m.vitals.silk, 0)
    assert.equal(m.vx, 560)
  }
})

test('normal run keeps its speed on takeoff and ground dash jumps carry sprint into the rise', () => {
  const { m, hold, tick, release } = scene({ ...empty, width: 8000 })
  hold('right')
  hold('jump')
  tick(24)
  assert.equal(m.vx, 264)
  release('jump')
  tick(120)
  hold('dash')
  tick(3)
  hold('jump')
  release('dash')
  release('right')
  tick(24)
  assert.equal(m.vx, 576)
  assert.ok(m.vy < 0)
  tick(40)
  assert.ok(m.vy > 0 && m.vx > 0 && m.vx < 576)
  hold('left')
  assert.equal(m.vx, -264)
})

test('sprint jump stays buffered for a late jump after leaving a platform', () => {
  const { m, hold, release, tick } = scene({
    ...empty,
    platforms: [{ left: 300, right: 870, top: 240 }],
  })
  hold('right')
  hold('dash')
  for (let i = 0; m.grounded && i < 100; i++) tick()
  release('dash')
  tick(5)
  hold('jump')
  assert.equal(m.events.at(-1), 'jump')
  assert.equal(m.vx, 576)
})
