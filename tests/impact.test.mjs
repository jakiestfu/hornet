import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controller, radius, step } from '../src/controller.ts'
import { CameraShake, profiles } from '../src/render/shake.ts'
import { soundName } from '../src/audio/sounds.ts'
import { AudioBank, letterSmashGain } from '../src/audio/bank.ts'
import { tipContact } from '../src/physics/contact.ts'

const world = { width: 1000, height: 2500, platforms: [] }
test('pogo follows the needle to a thin platform, including a crossing between ticks', () => {
  for (const face of [-1, 1]) {
    const m = actor()
    Object.assign(m, { grounded: false, y: 500, face })
    const target = { left: 350, right: 650, top: 562, bottom: 563 }
    m.input('down', true)
    m.input('attack', true)
    let confirmed = false
    advance(m, 24, () => {
      const tip = m.strike()
      assert.equal(tip.radius, 0)
      assert.equal(tip.halfWidth, radius)
      const hit = tipContact(tip.from, tip, target, tip.halfWidth)
      if (!hit) {
        assert.ok(tip.y < target.top)
        assert.ok(!m.events.includes('pogo'))
        return
      }
      assert.equal(hit.y, target.top)
      const offset = tip.y - m.y
      m.bounce(hit)
      assert.equal(m.y + offset, target.top)
      confirmed = true
    })
    assert.ok(confirmed)
    assert.equal(m.events.filter((a) => a === 'pogo').length, 1)
  }
})
test('a nearby downward strike cannot bounce off a missed corner', () => {
  const box = { left: 21, right: 80, top: 20, bottom: 21 }
  assert.equal(tipContact({ x: 0, y: 0 }, { x: 20, y: 40 }, box), null)
  assert.equal(tipContact({ x: 30, y: 0 }, { x: 30, y: 19 }, box), null)
  assert.deepEqual(tipContact({ x: 30, y: 18 }, { x: 30, y: 24 }, box), { x: 30, y: 20 })
})
test('Soar has separate needle and stronger arrival shakes and respects Off', () => {
  const cam = new CameraShake()
  cam.random = () => 0.99
  cam.action('soarHit')
  cam.update(step * 2, false)
  const impact = Math.hypot(cam.x, cam.y)
  assert.ok(impact > 0)
  cam.clear()
  cam.action('soarApex')
  cam.update(step * 2, false)
  assert.ok(Math.hypot(cam.x, cam.y) > impact)
  cam.mode = 'off'
  cam.action('soarApex')
  cam.update(step * 2, false)
  assert.deepEqual([cam.x, cam.y], [0, 0])
})
function actor(x = 500) {
  const m = new Controller()
  Object.assign(m, { entering: false, x, y: world.height, grounded: true })
  return m
}
function advance(m, n, contact) {
  for (let i = 0; i < n; i++) m.tick(world, contact)
}

test('the importer includes the supplied hit recordings without pulling in unrelated audio', () => {
  for (const file of ['hornet_land_moss.wav', 'tink_option_08.wav', 'coral_wall_damage_2.wav']) {
    assert.equal(soundName('Hornet/Sounds/' + file), file)
  }
  for (const key of [
    'cursed_cocoon_break',
    'tink_option_01',
    'hornet_land_bone',
    'hornet_land_bell',
  ])
    assert.equal(soundName(key + '.wav'), null)
})

test('each attack plays one needle sound, preferring its own recording and preserving the dive delay', () => {
  const bank = new AudioBank(),
    m = actor(),
    heard = []
  bank.play = (...args) => heard.push(args)
  bank.buffers.set('hornet_sword_4', {})
  for (const full of [false, true]) {
    if (full) for (const n of [1, 2, 3]) bank.buffers.set('hornet_sword_' + n, {})
    for (const [y, alt, wallStrike, n] of [
      [0, false, false, 1],
      [0, true, false, 2],
      [0, true, true, 1],
      [1, false, false, 3],
      [-1, false, false, 4],
    ]) {
      Object.assign(m, { attackDir: { x: y ? 0 : 1, y }, alt, wallStrike })
      bank.action('attack', m)
      assert.deepEqual(heard.splice(0), [['hornet_sword_' + (full ? n : 4), 1, y > 0 ? 0.1 : 0]])
    }
  }
  bank.enabled = false
  bank.action('attack', m)
  assert.deepEqual(heard, [])
})

test('only actual hits sound, once per swing even on repeated collision frames', () => {
  const m = actor()
  m.input('attack', true)
  advance(m, 52)
  assert.deepEqual(m.events, ['attack'])
  m.input('attack', false)
  m.input('attack', true)
  advance(m, 52, () => {
    m.impact('break')
    m.impact()
  })
  assert.deepEqual(m.events, ['attack', 'attack', 'break'])
  m.impact()
  assert.equal(m.events.length, 3)
  for (const side of [-1, 1]) {
    const edge = actor(side < 0 ? radius : world.width - radius)
    edge.face = side
    edge.input('attack', true)
    advance(edge, 45)
    assert.deepEqual(edge.events, ['attack', 'tink'])
  }
})

test('a border cannot swallow a letter hit on the same swing or a later swing', () => {
  for (const [first, second] of [
    ['break', 'letter'],
    ['letter', 'break'],
  ]) {
    const m = actor()
    for (let swing = 0; swing < 2; swing++) {
      m.input('attack', true)
      let contacts = 0
      advance(m, 52, () => {
        m.impact(first)
        if (contacts++ > 0) m.impact(second)
        m.impact()
      })
      m.input('attack', false)
      assert.deepEqual(m.events.splice(0), ['attack', first, second])
    }
  }
})

test('a breakable pogo confirms a single hit and a single rebound', () => {
  const m = actor()
  m.grounded = false
  m.y -= 150
  m.input('down', true)
  m.input('attack', true)
  advance(m, 30, () => {
    m.impact('break')
    m.bounce()
  })
  assert.deepEqual(m.events, ['attack', 'break', 'pogo'])
})

test('rumble needs over half a second at terminal speed and ends at hard landing', () => {
  const m = actor()
  Object.assign(m, { y: 500, vy: 960, grounded: false })
  advance(m, 60)
  assert.equal(m.rumbling, false)
  advance(m, 1)
  assert.equal(m.rumbling, true)
  advance(m, 220)
  assert.equal(m.rumbling, false)
  assert.deepEqual(m.events, ['hardLand'])
  const soft = actor()
  Object.assign(soft, { grounded: false, y: world.height - 250, vy: 960 })
  advance(soft, 100)
  assert.deepEqual(soft.events, ['land'])
})

test('camera combines offsets at 60 Hz, caps at the largest magnitude and clears on expiry', () => {
  const cam = new CameraShake()
  let calls = 0
  cam.random = () => {
    calls++
    return 0.81
  }
  cam.action('attack')
  cam.action('jump')
  cam.update(2 * step, false)
  assert.equal(calls, 0)
  cam.action('tink')
  cam.action('break')
  cam.update(step, false)
  assert.equal(calls, 0)
  cam.update(step, false)
  assert.equal(calls, 2)
  assert.ok(Math.abs(Math.hypot(cam.x, cam.y) - profiles.EnemyKillShake.magnitude) < 1e-8)
  cam.update(0.25, false)
  assert.deepEqual([cam.x, cam.y], [0, 0])
})

test('fall rumble stays level, supports reduced and off modes and stops immediately', () => {
  const cam = new CameraShake()
  cam.random = () => 0.25
  cam.update(0.2, true)
  const full = Math.hypot(cam.x, cam.y)
  assert.ok(full > 0)
  cam.mode = 'reduced'
  cam.update(0.2, true)
  assert.ok(Math.abs(Math.hypot(cam.x, cam.y) - full * 0.2) < 1e-8)
  cam.update(step, false)
  assert.deepEqual([cam.x, cam.y], [0, 0])
  cam.mode = 'off'
  cam.action('hardLand')
  cam.update(0.05, true)
  assert.deepEqual([cam.x, cam.y], [0, 0])
})

test('unchosen rebound clips gain weight while the selected clip resets', async () => {
  const { ReboundPicker } = await import('../src/animation/rebound.ts')
  const picker = new ReboundPicker()
  assert.equal(picker.next(0.25), 'DownSpikeBounce 1')
  // Weights are now 1,2,2. The same draw picks the second entry.
  assert.equal(picker.next(0.25), 'DownSpikeBounce 2')
  // Weights are now 2,1,4.
  assert.equal(picker.next(0.5), 'Recoil Twirl')
})

test('letter impacts rise evenly to the quieter smash limit and never stack coral', (t) => {
  const bank = new AudioBank(),
    m = actor(),
    heard = []
  bank.play = (...args) => heard.push(args)
  for (const id of [4, 5, 6]) bank.buffers.set('tink_option_0' + id, {})
  t.mock.method(Math, 'random', () => 0.9)
  let previous = 0
  for (const count of [1, 2, 3, 4, 5, 6, 7, 8, 9, 30]) {
    heard.length = 0
    bank.action('attack', m)
    m.lettersHit = count
    bank.action('letter', m)
    const tinks = heard.filter(([key]) => key.startsWith('tink_'))
    assert.deepEqual(
      tinks.map(([, gain, delay]) => [gain, delay]),
      [
        [0.42, 0],
        [0.21, 0.025],
        [0.12, 0.05],
      ].slice(0, count),
    )
    const coral = heard.filter(([key]) => key === 'coral_wall_damage_2')
    assert.equal(coral.length, count === 1 ? 0 : 1)
    const expected = (0.56 * Math.min(count - 1, 7)) / 7
    assert.ok(Math.abs(letterSmashGain(count) - expected) < 1e-9)
    if (count === 1) continue
    const [, gain, , pitch] = coral[0]
    assert.ok(Math.abs(gain - expected) < 1e-9)
    assert.ok(pitch >= 0.91 && pitch <= 1.09 && Math.abs(pitch - previous) >= 0.034)
    previous = pitch
  }
})
test('letters on later ticks strengthen one hit while solid objects always use the cap', () => {
  const m = actor(),
    bank = new AudioBank(),
    heard = []
  bank.buffers.set('tink_option_04', {})
  bank.context = { currentTime: 0 }
  bank.play = (...args) => heard.push(args)
  m.input('attack', true)
  let frame = 0
  advance(m, 52, () => {
    const batch = [1, 1, 3][frame++]
    if (!batch) return
    m.impact('letter', batch)
    bank.action('letter', m)
    if (frame === 2) bank.damageLevel = { setTargetAtTime: (value) => heard.push(['ramp', value]) }
  })
  assert.equal(m.lettersHit, 5)
  assert.deepEqual(m.events, ['attack', 'letter'])
  assert.deepEqual(
    heard.filter(([k]) => k === 'ramp'),
    [['ramp', 0.65 * letterSmashGain(5)]],
  )
  bank.action('break', m)
  assert.equal(heard.at(-1)[1], 0.65 * 0.56)
  assert.equal(heard.filter(([k]) => k === 'coral_wall_damage_2').length, 1)
  m.input('attack', false)
  m.input('attack', true)
  advance(m, 52)
  assert.equal(m.lettersHit, 0)
  for (const kind of ['tink', 'break']) {
    bank.action('attack', m)
    heard.length = 0
    bank.action(kind, m)
    assert.deepEqual(
      heard.map(([k, g]) => [k, g]),
      [['coral_wall_damage_2', 0.56]],
    )
  }
})
test('one surface recording plays at two landing strengths', () => {
  const bank = new AudioBank(),
    heard = []
  bank.play = (...args) => heard.push(args)
  bank.action('land', actor())
  bank.action('hardLand', actor())
  bank.action('soarApex', actor())
  assert.deepEqual(heard, [
    ['hornet_land_moss', 1],
    ['hornet_land_moss', 2],
    ['hornet_land_moss', 2],
  ])
})

test('every letter swing adds a tink without repeating the last clip', (t) => {
  const bank = new AudioBank(),
    m = actor(),
    tinks = []
  for (const suffix of ['04', '05', '06', '07', '08']) bank.buffers.set('tink_option_' + suffix, {})
  bank.play = (key) => {
    if (key.startsWith('tink_')) tinks.push(key)
  }
  let roll = 0
  t.mock.method(Math, 'random', () => roll)
  m.lettersHit = 1
  for (let i = 0; i < 100; i++) {
    roll = i / 100
    bank.action('attack', m)
    bank.action('letter', m)
  }
  assert.equal(tinks.length, 100)
  assert.ok(tinks.every((key, i) => key !== tinks[i - 1]))
})

test('a hard fall prefers the dedicated impact while a surface landing stays distinct', () => {
  const bank = new AudioBank()
  const sounds = []
  bank.play = (name, gain = 1) => sounds.push([name, gain])
  bank.buffers.set('hornet_land_hard_new', {})
  assert.equal(soundName('hornet_land_hard new.wav'), 'hornet_land_hard_new.wav')
  assert.equal(soundName('hornet_footstep_moss_02.wav'), null)
  bank.action('hardLand', actor())
  bank.action('land', actor())
  bank.action('soarHit', actor())
  bank.action('soarApex', actor())
  assert.deepEqual(sounds, [
    ['hornet_land_hard_new', 1],
    ['hornet_land_moss', 1],
    ['hornet_superjump_pt_5_needle_impact_2d', 1],
    ['hornet_land_hard_new', 1],
  ])
})

test('pogo catches a narrow glyph, a border or a ledge on either flank without extra depth or lateral snap', () => {
  const from = { x: 0, y: 0 }
  for (const face of [-1, 1]) {
    const to = { x: face * 40, y: 40 }
    for (const offset of [-18, 18]) {
      const x = face * 20 + offset
      for (const height of [0, 1, 10]) {
        const target = { left: x - 1, right: x + 1, top: 20, bottom: 20 + height }
        assert.equal(tipContact(from, to, target), null)
        assert.deepEqual(tipContact(from, to, target, radius), { x: face * 20, y: 20 })
        assert.equal(tipContact(from, { x: to.x, y: 19 }, target, radius), null)
      }
    }
    const x = face * 20 + radius + 1
    assert.equal(tipContact(from, to, { left: x, right: x + 2, top: 20, bottom: 20 }, radius), null)
  }
})
