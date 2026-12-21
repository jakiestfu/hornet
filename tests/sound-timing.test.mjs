import assert from 'node:assert/strict'
import test from 'node:test'
import { AudioBank } from '../src/audio/bank.ts'
import { cue, voices } from '../src/audio/sounds.ts'
import { Controller } from '../src/controller.ts'

// Record Web Audio's scheduled starts with a complete virtual bank. No WAV
// data is needed to test optional recordings or the controller clock.
function timeline(t) {
  t.mock.method(Math, 'random', () => 0)
  const bank = new AudioBank()
  const played = []
  const ctx = {
    state: 'running',
    currentTime: 0,
    createGain: () => ({
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
      connect() {},
    }),
    createBufferSource: () => ({
      playbackRate: {},
      connect: (g) => g,
      disconnect() {
        this.disconnected = true
      },
      start(at, offset) {
        this.at = at
        this.offset = offset
        played.push(this)
      },
      stop() {
        this.stopped = true
      },
    }),
  }
  bank.context = ctx
  for (const key of [...Object.values(cue), ...Object.values(voices).flat()])
    bank.buffers.set(key, key)
  const m = Object.assign(new Controller(), { x: 500, y: 700, grounded: true, entering: false })
  const action = (e) => bank.action(e, m)
  function tick(w) {
    m.tick(w)
    for (const e of m.events.splice(0)) action(e)
    ctx.currentTime += 1 / 120
  }
  const sounds = (key) => played.filter((s) => s.buffer === key)
  const time = (key) => sounds(key)[0]?.at
  return { m, bank, action, tick, sounds, time }
}

test('Cling Grip sounds once when braking finishes and again after releasing and regripping', (t) => {
  const { m, tick, sounds } = timeline(t)
  const world = { width: 1000, height: 1800, platforms: [] }
  const advance = (n) => {
    for (let i = 0; i < n; i++) tick(world)
  }
  const contacts = () => sounds(voices.scramble[1])
  Object.assign(m, { x: 970, grounded: false, vy: 250 })
  m.input('right', true)
  advance(55)
  assert.equal(m.pose, 'slide')
  assert.equal(contacts().length, 0)
  m.clingGrip = true
  tick(world)
  assert.ok(m.vy > 0)
  assert.equal(contacts().length, 0)
  advance(90)
  assert.equal(m.pose, 'cling')
  assert.deepEqual(
    contacts().map((s) => s.offset),
    [0.19],
  )
  m.input('right', false)
  advance(45)
  assert.equal(m.pose, 'slide')
  m.input('right', true)
  advance(60)
  assert.equal(contacts().length, 2)
  m.input('up', true)
  advance(30)
  assert.equal(m.pose, 'climb')
  assert.equal(contacts().length, 2)
  m.input('up', false)
  tick(world)
  assert.equal(contacts().length, 3)
})

test('Soar stops the throw at impact and uses distinct preparation, launch, flight and roof cues', (t) => {
  const { m, tick, sounds, time } = timeline(t)
  m.input('down', true)
  m.input('clawline', true)
  for (let i = 0; i < 115; i++) tick({ width: 1000, height: 700, viewTop: 250, platforms: [] })
  assert.equal(time(cue.soarThrow), time(cue.soarReady))
  assert.ok(sounds(cue.soarCharge)[0].stopped)
  assert.ok(Math.abs(time(cue.soarReady) - 0.95) < 1e-6)
  assert.equal(time(cue.soarCloak), time(cue.soarReady))
  assert.ok(sounds(cue.soarCloak)[0].loop)
  m.input('clawline', false)
  for (let i = 0; i < 320 && !sounds(cue.hardLand)[1]; i++)
    tick({ width: 1000, height: 700, viewTop: 250, platforms: [] })
  assert.ok(Math.abs(time(cue.soarStart) - 0.15) < 1e-6)
  assert.equal(time(cue.soarCharge), time(cue.soarStart))
  assert.ok(Math.abs(time(cue.soarThrow) - 114 / 120) < 1e-6)
  assert.equal(time(voices.heavy[0]), time(cue.soarThrow))
  assert.ok(sounds(cue.soarThrow)[0].stopped)
  assert.ok(sounds(cue.soarCloak)[0].stopped)
  assert.equal(time(cue.soarHit), undefined)
  assert.equal(time(cue.soarAntic), time(cue.soarDistant) + 0.5)
  assert.ok(Math.abs(time(cue.soarLaunch) - time(cue.soarAntic) - 5 / 24) < 1 / 120)
  assert.equal(time(cue.soarLaunch), time(cue.soarFlight))
  assert.equal(time(cue.hardLand), time(cue.soarLaunch))
  assert.ok(sounds(cue.soarFlight)[0].stopped)
  assert.ok(sounds(cue.hardLand)[1].at > time(cue.soarFlight))
})

test('ascent cancel stops flight immediately and the grunt waits for the needle', (t) => {
  const { m, tick, sounds, time } = timeline(t)
  const world = { width: 1000, height: 2400, platforms: [] }
  m.y = world.height
  m.input('down', true)
  m.input('clawline', true)
  for (let i = 0; i < 300; i++) {
    tick(world)
    if (m.cast?.age >= m.cast?.reelAt + 0.25) break
  }
  m.input('jump', true)
  tick(world)
  assert.ok(sounds(cue.soarFlight)[0].stopped)
  assert.equal(sounds(cue.soarRecall).length, 1)
  assert.equal(time(voices.grunt[0]), undefined)
  for (let i = 0; i < 90 && m.cast; i++) tick(world)
  assert.ok(time(voices.grunt[0]) > time(cue.soarRecall))
  assert.equal(sounds(cue.hardLand).length, 1)
})

test('the individual Bind sounds start on entry and burst on the fast heal tick', (t) => {
  const { m, tick, time, sounds } = timeline(t)
  m.input('bind', true)
  const w = { width: 1000, height: 700, platforms: [] }
  tick(w)
  for (const key of [cue.bindStart, cue.bindCloak, cue.bindLoop, voices.bind[0]])
    assert.equal(time(key), 0)
  assert.ok(sounds(cue.bindLoop)[0].loop)
  for (let i = 0; i < 90; i++) tick(w)
  assert.ok(Math.abs(time(cue.bindBurst) - 0.72) < 1 / 120)
  assert.ok(sounds(cue.bindLoop)[0].disconnected)
  assert.equal(time(cue.bind), undefined)
})

test('taunt accents, wall contact, movement and landing use the dedicated clips', (t) => {
  const { m, bank, action, time, sounds } = timeline(t)
  action('taunt')
  for (const key of [cue.taunt, cue.tauntSilk, voices.taunt[0]]) assert.equal(time(key), 0)
  assert.equal(time(cue.tauntSword), 9 / 24)
  assert.equal(time(voices.cloak[0]), 11 / 24)
  action('needleHit')
  assert.deepEqual(
    sounds(cue.clawlineHit).map((s) => s.playbackRate.value),
    [0.75, 0.9],
  )
  action('jump')
  action('dash')
  action('hardLand')
  for (const key of [cue.jump, cue.dash, cue.hardLand]) assert.equal(time(key), 0)
  bank.movement({ ...m, pose: 'run' }, 1 / 120)
  assert.equal(time(voices.hard[0]), 0)
  assert.equal(sounds(voices.cloak[1])[0].at, 0)
})

test('cancelling Silk Soar cuts off preparation and never starts a throw or impact', (t) => {
  const { m, tick, sounds, time } = timeline(t)
  const w = { width: 1000, height: 700, platforms: [] }
  m.input('down', true)
  m.input('clawline', true)
  for (let i = 0; i < 40; i++) tick(w)
  m.input('clawline', false)
  for (let i = 0; i < 140; i++) tick(w)
  assert.ok(sounds(cue.soarStart)[0].stopped)
  assert.ok(sounds(cue.soarCharge)[0].stopped)
  for (const key of [cue.soarThrow, cue.soarHit, cue.soarDistant, cue.soarFlight, cue.soarRecall])
    assert.equal(time(key), undefined)
})

test('stopping playback silences scheduled accents and loops and permits a fresh glide', (t) => {
  const { bank, action, sounds } = timeline(t)
  action('taunt')
  bank.movement({ pose: 'glide' }, 1 / 120)
  const delayed = sounds(cue.tauntSword)[0]
  const glide = sounds(cue.glide)[0]
  assert.ok(delayed.at > 0)
  assert.ok(glide.loop)
  bank.stop()
  assert.ok(delayed.stopped && delayed.disconnected)
  assert.ok(glide.stopped && glide.disconnected && !glide.loop)
  bank.movement({ pose: 'glide' }, 1 / 120)
  assert.equal(sounds(cue.glide).length, 2)
  assert.ok(sounds(cue.glide)[1].loop)
})
