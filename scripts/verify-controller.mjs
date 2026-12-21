import { soundFiles, soundGroups } from '../src/audio/sounds.ts'
import { clamber, mantleTime } from '../src/physics/ledge.ts'
// Read only text and numeric references. The game bundle does not import them.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  Controller,
  anklets,
  motion as m,
  fixed,
  step,
  hunter,
  unit,
  fastBind,
} from '../src/controller.ts'
import { soarCancelDelay, updraftExitSpeed } from '../src/physics/motion.ts'
import { clips } from '../src/animation/clips.ts'

const cs =
  'https://raw.githubusercontent.com/ROWANIVERSON-debug/decompiled-silksong/f837dd3a2c4ee0f6a8dcb4dd1f3d54c586b50ff1/Assembly-CSharp/'
const exportsURL =
  'https://raw.githubusercontent.com/Lilya-xing/Hornet/b8058ed2f6e07b92f13094ae7f5c919904084a18/assets/'
const extra = {
  'game-dump.md':
    'https://raw.githubusercontent.com/TheNordicOne/Silksong.SilkSoarDash/a7f1ef10c23fd62622de3e2179fa99a318a402eb/notes/game-dump.md',
  'hero_config.hpp':
    'https://raw.githubusercontent.com/1ceseismic/silksong-agent/cbc308ddebded646e044180a5a6d91d19cf39ee1/sim/silksong_sim/src/hero_config.hpp',
  'sprint.md':
    'https://raw.githubusercontent.com/TheNordicOne/SilkSong.RebalancedCrests/a73e54fa4a9fe738e7e1c3e4fc480f7083038a24/docs/knowledge-base/mechanics/sprint.md',
}
const directory = process.argv[2]
async function read(name) {
  if (directory) return readFile(join(directory, name), 'utf8')
  const response = await fetch(extra[name] ?? (name.endsWith('.cs') ? cs : exportsURL) + name)
  if (!response.ok) throw new Error(name + ' returned ' + response.status)
  return response.text()
}
const [source, bounce, config, timeline, superjump] = await Promise.all([
  read('HeroController.cs'),
  read('HeroSlashBounceConfig.cs'),
  read('crest-actions.json').then(JSON.parse),
  read('action-timelines.json').then(JSON.parse),
  read('game-dump.md'),
])
const {
  hero,
  sprint,
  crests: { hunter: h },
} = config
let count = 0
function compare(name, actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-5,
    name + ' differs. Web ' + actual + ', reference ' + expected,
  )
  count++
}
function field(text, name) {
  const match = text.match(new RegExp('\\b' + name + '\\s*=\\s*(-?\\d+)\\s*;'))
  assert.ok(match, 'Missing C# field ' + name)
  return Number(match[1])
}
for (const [key, value] of Object.entries({
  RUN_SPEED: m.run,
  WALK_SPEED: m.walk,
  JUMP_SPEED: m.jump,
  JUMP_STEPS: m.jumpSteps,
  JUMP_STEPS_MIN: m.minJumpSteps,
  AIR_HANG_GRAVITY: m.hangGravity,
  AIR_HANG_ACCEL: m.hangAcceleration,
  MAX_FALL_VELOCITY: m.fallCap,
  BIG_FALL_TIME: m.bigFall,
  MAX_FALL_VELOCITY_DJUMP: m.doubleFallCap,
  WJ_KICKOFF_SPEED: m.kickoff,
  WJLOCK_STEPS_SHORT: m.shortLock,
  WJLOCK_STEPS_LONG: m.longLock,
  DASH_SPEED: m.dash,
  AIR_DASH_TIME: m.airTime,
  DASH_TIME: m.groundTime,
  DASH_COOLDOWN: m.cooldown,
  DOWNSPIKE_LAND_RECOVERY_TIME: hunter.landRecovery,
  ALT_ATTACK_RESET: hunter.reset,
}))
  compare(key, value, hero[key])
for (const [key, value] of Object.entries({
  attackDuration: hunter.duration,
  attackRecoveryTime: hunter.recovery,
  attackCooldownTime: hunter.cooldown,
  downspikeAnticTime: hunter.antic,
  downspikeTime: hunter.thrust,
  downspikeSpeed: hunter.diveSpeed,
  downspikeRecoveryTime: hunter.airRecovery,
}))
  compare(key, value, h[key])
for (const [key, value] of Object.entries({
  airSprintTime: m.roll,
  airSprintSpeed: m.airSprint,
  accelerate: m.sprintChange,
}))
  compare(key, value, sprint[key])
for (const [key, value] of Object.entries({
  JUMP_QUEUE_STEPS: m.jumpQueueSteps,
  DOUBLE_JUMP_QUEUE_STEPS: m.doubleQueueSteps,
  LEDGE_BUFFER_STEPS: m.ledgeSteps,
  ATTACK_QUEUE_STEPS: hunter.buffer / fixed,
}))
  compare(key, value, field(source, key))
// The live FSM table and the older crest export disagree on sprint targets.
const [prefab, runtimeSprint] = await Promise.all([read('hero_config.hpp'), read('sprint.md')])
for (const [label, speed] of [
  ['Regular', m.sprint],
  ['Quick', anklets.speed],
]) {
  const row = runtimeSprint
    .split('\n')
    .find((line) => line.includes('| `Sprint Speed ' + label + '` |'))
  assert.ok(row, 'Missing sprint row ' + label)
  compare('sprint ' + label, speed, Math.abs(Number(row.split('|')[2])))
}
for (const [field, value] of Object.entries({
  JUMP_SPEED_UPDRAFT_EXIT: updraftExitSpeed / unit,
  SHUTTLECOCK_SPEED: m.sprintJump,
  WJLOCK_CHAIN_STEPS: m.chainSteps,
  DOWNSPIKE_ANTIC_DECELERATION: hunter.anticDamping,
  DOWNSPIKE_ANTIC_CLAMP_VEL_Y_MAX: hunter.anticClamp,
  DOWNSPIKE_ANTIC_CLAMP_VEL_Y_MIN: -hunter.anticClamp,
  WALLSLIDE_STICK_TIME: m.wallStick,
  WALLCLING_DECEL: m.gripBrake,
  WALLCLING_COOLDOWN: m.gripPause,
  WALL_STICKY_STEPS: m.wallAwaySteps,
  WALLJUMP_BROLLY_RAY_LENGTH: m.brollyRay,
  JUMP_ABILITY_GROUND_RAY_LENGTH: m.groundRay,
  FLOAT_SPEED: -m.float,
  WALLSLIDE_SHUTTLECOCK_VEL: m.wallRise,
})) {
  const match = prefab.match(new RegExp('\\b' + field + '\\s*=\\s*(-?[0-9.]+)f?;'))
  assert.ok(match, 'Missing prefab field ' + field)
  compare(field, value, Number(match[1]))
}
compare('fixed step', fixed, config.fixedStep)
assert.match(
  source,
  /public bool CanBind\(\)[\s\S]*?attack_time < Config.AttackRecoveryTime[\s\S]*?Config.CanBind/,
)
for (const where of ['ground', 'air']) {
  const { program, stopAt, sounds } = config.actions['hunter_bind_' + where]
  const start = program[0],
    end = program.at(-1)
  assert.equal(start.gravity, false)
  assert.ok(end.gravity && end.release)
  compare('fast bind charge', fastBind.charge, stopAt.t * 0.6)
  compare('bind burst duration', +fastBind.burst.toFixed(4), end.t - stopAt.t)
  compare('bind release', fastBind.releaseSpeed, -end.vy)
  assert.equal(sounds.find((s) => s.clip === soundFiles.bindBurst).t, stopAt.t)
  if (where === 'ground') {
    assert.deepEqual([start.vx, start.vy], [0, 0])
  } else {
    assert.deepEqual(start.clampVy, [-fastBind.fallLimit, fastBind.riseLimit])
    compare('bind deceleration', fastBind.deceleration, start.decel)
    compare('bind deceleration interval', fixed, program[1].t)
    compare('bind continued deceleration', fastBind.deceleration, program[1].decel)
  }
}
compare('gravity', m.gravity, config.gravity)
compare('default bounce step', m.bounceStart, field(bounce, 'jumpSteps'))
assert.match(source, /jump_steps <= JUMP_STEPS/)
assert.match(source, /jump_steps = bounceConfig.JumpSteps/)
const press = source.match(
  /else if \(inputHandler\.inputActions\.Jump\.WasPressed\)([\s\S]*?)if \(inputHandler\.inputActions\.Dash\.WasPressed\)/,
)?.[1]
assert.ok(press)
assert.match(
  press,
  /CanWallJump\(\)[\s\S]*?CanJump\(\)[\s\S]*?CanDoubleJump\(\)[\s\S]*?DoDoubleJump\(\);[\s\S]*?CanFloat\(\)[\s\S]*?StartFloat\(\);/,
)
assert.match(
  source,
  /public bool CanDoubleJump\([^)]*\)\s*\{[^]*?if \(inputHandler\.inputActions\.Down\.IsPressed && !inputHandler\.inputActions\.Right\.IsPressed && !inputHandler\.inputActions\.Left\.IsPressed\)\s*\{\s*return false;/,
)
assert.match(source, /else if \(regainControlJumpQueued && CanFloat\(\)\)\s*\{\s*StartFloat\(\);/)
assert.match(
  source,
  /Jump\.WasReleased\)[\s\S]*?if \(cState\.floating\)\s*\{\s*cState\.floating = false;/,
)
// Compare filenames even when the original recording was absent from the local pack.
for (const [group, table] of Object.entries({
  attack: 'Attack Normal Hornet Voice',
  heavy: 'Attack Heavy Hornet Voice',
  grunt: 'Grunt Hornet Voice',
  taunt: 'Taunt Hornet Voice',
  bind: 'Bind Hornet Voice',
  cloak: 'small_movement_cloak',
})) {
  assert.deepEqual(
    soundGroups[group],
    // The supplied g20 recording is byte-identical to g10.
    config.tables[table].clips.map(([, file]) => file).filter((file) => file !== 'g20.wav'),
    table,
  )
}
for (const [action, key, at = 0] of [
  ['jump', 'jump'],
  ['wall_jump', 'wallJump'],
  ['double_jump', 'doubleJump'],
  ['dash', 'dash'],
  ['land_hard', 'hardLand'],
  ['hunter_attack', 'slash'],
  ['hunter_wall_slash', 'slash'],
  ['hunter_attack_alt', 'alternate'],
  ['hunter_attack_up', 'up'],
  ['hunter_attack_down', 'dive', hunter.antic],
  ['hunter_taunt', 'tauntSilk'],
  ['hunter_taunt', 'taunt'],
  ['hunter_taunt', 'tauntSword', 9 / 24],
  ['needle_wall_hit', 'clawlineHit', 0.15],
  ...['ground', 'air'].flatMap((place) =>
    ['bindStart', 'bindLoop', 'bindCloak'].map((id) => ['hunter_bind_' + place, id]),
  ),
]) {
  const event = config.actions[action].sounds.find((s) => s.clip === soundFiles[key])
  assert.ok(event, 'Missing ' + key + ' in ' + action)
  compare(action + ' ' + key, at, event.t)
}
const hardLanding = config.actions.land_hard.sounds
assert.equal(config.actions.land_soft.sounds[0].clip, 'hornet_land_hard_surface.wav')
assert.equal(hardLanding[0].clip, 'hornet_land_hard_new.wav')
assert.equal(hardLanding[0].volume, 1)
assert.equal(hardLanding[1].table, 'Grunt Hornet Voice')
assert.match(
  source,
  /DoHardLandingEffectNoHit\(\)\s*\{\s*audioCtrl.PlaySound\(HeroSounds.HARD_LANDING/,
)
const ledgeSource = source
  .slice(source.indexOf('public bool CheckClamberLedge('))
  .split('return true;')[0]
assert.ok(source.includes('rb2d.linearVelocity.y < ' + clamber.maxRise + 'f'))
assert.ok(source.includes('mantleFSM.SendEvent("AIR MANTLE")'))
for (const offset of [clamber.near, clamber.far]) {
  for (const dir of [-1, 1])
    assert.ok(ledgeSource.includes('new Vector2(' + dir * offset + 'f, ' + clamber.up + 'f)'))
}
for (const value of [clamber.down, clamber.clearance, clamber.step, clamber.tolerance]) {
  assert.ok(ledgeSource.includes(value + 'f'))
}
const wall = timeline['wall.webp']
for (const [name, ids, rates] of [
  ['mantle', clips.mantle, [25, 25, 25, 25, 25, 30, 30, 30]],
  ['mantle_land', clips.mantleLand, [25, 25]],
]) {
  const { start, count } = wall.segments[name]
  assert.equal(count, ids.length)
  const times = wall.frames_ms.slice(start, start + count)
  if (name === 'mantle')
    compare('mantle duration', mantleTime, times.reduce((a, b) => a + b) / 1000)
  times.forEach((ms, i) => compare(name + i, ms / 1000, 1 / rates[i]))
}
const dash = timeline['dash.webp']
const roll = dash.segments.sprint_air
assert.equal(roll.count, clips.sprintAir.length)
assert.equal(roll.loop, 4)
assert.ok(
  dash.frames_ms
    .slice(roll.start, roll.start + roll.count)
    .every((ms) => Math.abs(ms - 1000 / 17) < 0.001),
)
const down = timeline['crest_hunter_attack_down.webp']
assert.equal(down.segments.land.count, clips.downLand.length)
assert.equal(down.segments.recovery.count, clips.downRecovery.length)
const world = { height: 1000, width: 1600, platforms: [] }
// The runtime dump includes more than one speed of 150. Only compare the
// upward Throw Needle velocity, not the later tween for a falling needle.
function state(name) {
  const section = superjump.split('### ' + name + '\n')[1]
  assert.ok(section, 'Missing Superjump state ' + name)
  return section.split('\n### ')[0]
}
const delay = Number(state('Start Delay').match(/time = <literal> = ([\d.]+)/)[1])
const charge = Number(state('Ground Charge').match(/time = Charge Time = ([\d.]+)/)[1])
const needle = Number(state('Throw Needle').match(/vector = <literal> = \(0\.00, ([\d.]+)\)/)[1])
const pull = Number(state('Dash Start').match(/y = Jump Speed = ([\d.]+)/)[1])
for (const sound of [soundFiles.soarReady, soundFiles.soarCloak]) {
  assert.ok(
    state('Ground Charged').includes('audioClip = <literal> = ' + sound.slice(0, -4) + ' '),
    sound,
  )
}
assert.match(state('Ground Charged'), /transition BUTTON UP -> Throw Needle Start/)
assert.match(state('Ground Charge'), /transition BUTTON UP -> Charge Cancel Ground/)
const soar = Object.assign(new Controller(), {
  x: 800,
  y: world.height,
  grounded: true,
  entering: false,
})
soar.input('down', true)
soar.input('clawline', true)
const events = new Map()
for (let i = 0; i <= 150 && !events.has('soarThrow'); i++) {
  soar.tick(world)
  for (const event of soar.events.splice(0)) events.set(event, i * step)
}
compare('soar start delay', events.get('soarCharge'), delay)
compare('soar charge duration', events.get('soarReady') - delay, charge)
// The web control skips the original charged hold.
compare('auto-release', events.get('soarThrow'), delay + charge)
soar.tick(world)
compare('needle speed', (soar.cast.startY - soar.cast.tip.y) / unit / step, needle)
for (let i = 0; i < 120 && soar.y === world.height; i++) soar.tick(world)
const from = soar.y
soar.tick(world)
compare('pull speed', (from - soar.y) / unit / step, pull)
const lock = Number(state('Dashing').match(/time = Cancelable Time = ([\d.]+)/)[1])
compare('ascent jump lock', soarCancelDelay, lock)
assert.match(
  state('Cancelable'),
  /ListenForJump\s+eventTarget = .*\s+wasPressed = event:NORM CANCEL/,
)
assert.match(state('Air Cancel'), /clipName = <literal> = Super Jump Loop Cancel/)
const recall = state('Fall Needle Cancel')
assert.ok(recall.includes('audioClip = <literal> = ' + soundFiles.soarRecall.slice(0, -4) + ' '))
const recallSpeed = Number(recall.match(/speed = <literal> = ([\d.]+)/)[1])
const damping = Number(recall.match(/deceleration = <literal> = ([\d.]+)/)[1])
for (let i = 0; i < Math.ceil(lock / step); i++) soar.tick(world)
const tip = soar.cast.tip.y
soar.input('jump', true)
soar.tick(world)
compare('return speed', (soar.cast.tip.y - tip) / unit / step, recallSpeed)
compare('cancel damping', -soar.vy / unit, pull * damping)
const c = new Controller()
c.x = 800
c.y = 500
c.input('dash', true)
const duration = hero.AIR_DASH_TIME + sprint.airSprintTime
let distance = 0
for (let t = 0, i = 0; t < duration; t += config.fixedStep, i++) {
  distance +=
    Math.max(sprint.airSprintSpeed, hero.DASH_SPEED - i * sprint.accelerate) *
    Math.min(duration - t, config.fixedStep)
}
for (let i = 0; i < Math.ceil(duration / step); i++) {
  c.tick(world)
  c.input('dash', false)
}
compare('air dash distance', (c.x - 800) / unit, distance)
compare('air dash height', c.y, 500)
const fighter = new Controller()
fighter.x = 800
fighter.y = world.height
fighter.grounded = true
fighter.input('attack', true)
fighter.tick(world)
fighter.input('attack', false)
const next = Math.ceil(Math.max(h.attackDuration, h.attackCooldownTime) / step)
for (let tick = 1; tick <= next; tick++) {
  if (tick === next - 2) fighter.input('attack', true)
  fighter.tick(world)
  assert.equal(fighter.alt, tick === next)
}
console.log(
  count +
    ' numeric comparisons passed. Air travel ' +
    distance.toFixed(3) +
    ' units. Follow-up slash on tick ' +
    next +
    '.',
)
console.log(
  'Checked jump priority, rebound setup and clip segments. No check for missing PlayMaker states or collider shapes.',
)
