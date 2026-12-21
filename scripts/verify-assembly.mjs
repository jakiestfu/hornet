// Read-only. Compare the local .cs files to the pinned GitHub recursive tree
// using Git blob IDs, without checking in the decompiled sources.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import assert from 'node:assert/strict'
import { reboundNames } from '../src/animation/rebound.ts'
import { reducedStrength, sampleRate } from '../src/render/shake.ts'
import { tinkPitch } from '../src/audio/bank.ts'
import { soarLookahead, unit } from '../src/controller.ts'

const dir = process.argv[2]
if (!dir) throw new Error('Provide the path to the extracted Assembly-CSharp directory.')
const files = readdirSync(dir, { recursive: true })
const read = (name) => readFileSync(join(dir, name), 'utf8')
const ids = files
  .filter((f) => f.endsWith('.cs'))
  .map((name) => {
    const bytes = readFileSync(join(dir, name))
    const hash = createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex')
    return name.split(sep).join('/') + ' ' + hash
  })
// SHA-256 of sorted "relative-path git-blob-id" lines at f837dd3.
const digest = createHash('sha256').update(ids.sort().join('\n')).digest('hex')
assert.equal(
  digest,
  '797b9768a6b003cab30c474a59cf6fe74131efcd87e1704707a7e532110ddd02',
  'Source files differ from f837dd3',
)
console.log(ids.length + ' C# files match f837dd3.')
const animation = read('HeroAnimationController.cs')
assert.deepEqual(
  [...animation.matchAll(/new ProbabilityString\("([^"]+)", 1f\)/g)].map((m) => m[1]),
  reboundNames,
)
assert.match(read('Probability.cs'), /float multiplier = 2f/)
assert.match(read('CameraShakeProfile.cs'), /Random.insideUnitCircle/)
assert.match(read('CameraShakeManager.cs'), /vector = vector.normalized \* num/)
assert.ok(read('CameraShakeManager.cs').includes('WaitForSeconds(1f / ' + sampleRate + 'f)'))
assert.ok(read('ConfigManager.cs').includes('ReducedCameraShake = ' + reducedStrength + 'f'))
assert.ok(read('TinkEffect.cs').includes('Random.Range(' + tinkPitch.join('f, ') + 'f)'))
for (const name of ['TinkEffect', 'Breakable', 'BreakableObject'])
  assert.match(read(name + '.cs'), /SendEvent\("EnemyKillShake"\)/)
assert.match(read('HardLandEffect.cs'), /SendEvent\("AverageShake"\)/)
console.log(
  'Verified impact pitch, shake triggers, sampling, cap, reduced strength and rebound choices.',
)
const missing = [
  'SHUTTLECOCK_SPEED',
  'DOWN_DASH_TIME',
  'DOWNSPIKE_ANTIC_DECELERATION',
  'DOWNSPIKE_ANTIC_CLAMP_VEL_Y',
  'WALLJUMP_BROLLY_RAY_LENGTH',
  'JUMP_ABILITY_GROUND_RAY_LENGTH',
  'WJLOCK_CHAIN_STEPS',
]
const hero = read('HeroController.cs')
assert.match(
  hero,
  /if \(checkSprint && \(sprintBufferSteps > 0 \|\| cState.dashing \|\| cState.isSprinting\)[^{]+\{\s*OnShuttleCockJump\(\);/,
)
assert.ok(hero.includes('sprintBufferSteps = ledgeBufferSteps;'))
assert.ok(hero.includes('shuttlecockSpeed = SHUTTLECOCK_SPEED;'))
assert.ok(hero.includes('new Vector3(shuttlecockSpeed, rb2d.linearVelocity.y)'))
assert.match(hero, /ShuttleCockCancel\(\)\s*\{[^;]*Decay = 5f,[^;]*SkipBehaviours.WhileMoving/)
console.log(
  'Checked sprint-jump launch, buffered ledge jumps, horizontal override and release decay.',
)
const runs = read('RunEffects.cs')
assert.match(hero, /GetRunSpeed\(\)\s*\{\s*if \(IsUsingQuickening\)/)
assert.ok(hero.includes('FindFsmBool("Sprintmaster Active")'))
assert.ok(runs.includes('hc.AudioCtrl.OnPlayFootstep += SprintmasterEmitSound'))
assert.ok(runs.includes('runEffectsWrapper.SprintmasterEmitAudio.SpawnAndPlayOneShot'))
console.log('Verified sprint flag, footstep overlay hook and separate GetRunSpeed branch.')
assert.match(
  read('HeroDownAttack.cs'),
  /OnTriggerEnter2D[\s\S]*?IsDamagerActive[\s\S]*?ContinueBounceTrigger[\s\S]*?attack\.QueueBounce\(\);/,
)
assert.match(
  read('Downspike.cs'),
  /queuedBounce && \(!waitForBounceTrigger \|\| bounceTriggerHit\) && heroCtrl\.CanCustomRecoil\(\)/,
)
assert.match(
  hero,
  /public void DownspikeBounce\([\s\S]*?ResetAirMoves\(\);[\s\S]*?jump_steps = bounceConfig.JumpSteps;/,
)
assert.match(hero, /superJumpFSM\.SendEventSafe\("DO MOVE"\)/)
assert.match(
  hero,
  /if \(startWithUpdraftExit\)[^}]*useUpdraftExitJumpSpeed = true;[^}]*DownspikeBounce\(harpoonRecoil: false\)/,
)
assert.match(hero, /useUpdraftExitJumpSpeed \? JUMP_SPEED_UPDRAFT_EXIT : JUMP_SPEED/)
const deceleration = read('HutongGames.PlayMaker.Actions/DecelerateV2.cs')
for (const method of ['OnEnter', 'OnFixedUpdate'])
  assert.ok(
    deceleration
      .split(method + '()')[1]
      .split('}')[0]
      .includes('DecelerateSelf();'),
  )
assert.ok(deceleration.includes('linearVelocity.y *= deceleration.Value;'))
assert.match(animation, /Play\("Super Jump Fall"\)/)
assert.ok(read('CameraTarget.cs').includes('superJumpLookahead = ' + soarLookahead / unit + 'f;'))
assert.match(read('CameraTarget.cs'), /wallSprintOffset = superJumpDestinationY - y;/)
console.log(
  'Checked pogo trigger, rebound, Super Jump dispatch, fall animation and camera lookahead.',
)
console.log(
  'Fields declared without a value:',
  missing.filter((name) => hero.includes(' ' + name + ';')).join(', '),
)
console.log(
  'Serialized asset candidates:',
  files.filter((f) => /\.(asset|prefab|assets|bundle|controller|unity|anim|json)$/i.test(f)),
)
