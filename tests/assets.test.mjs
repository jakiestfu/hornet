import test from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { zipSync } from 'fflate'
import { AudioBank } from '../src/audio/bank.ts'
import { readArchive } from '../src/audio/archive.ts'
import { cleanAudio } from '../scripts/clean-audio.mjs'
import { localSoundName, soundName } from '../src/audio/sounds.ts'
import { readPad } from '../src/input/gamepad.ts'
import { clips } from '../src/animation/clips.ts'
import sharp from 'sharp'
import frames from '../assets/frames.json' with { type: 'json' }
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

test('every shipped recording is selected by a playback path', async (t) => {
  const bank = new AudioBank()
  const unheard = new Set()
  const recordings = new Map()
  for (const file of await readdir('assets/audio')) {
    if (file.startsWith('.')) continue
    const name = soundName(file)
    assert.ok(name, 'unused recording: ' + file)
    assert.equal(localSoundName(name), file)
    assert.match(file, /^[a-z0-9_]+[.](wav|mp3|ogg|m4a)$/)
    const bytes = await readFile(join('assets/audio', file))
    assert.ok(bytes.equals(cleanAudio(file, bytes)), 'tagged recording: ' + file)
    const digest = createHash('sha256').update(bytes).digest('hex')
    assert.ok(!recordings.has(digest), `${file} duplicates ${recordings.get(digest)}`)
    recordings.set(digest, file)
    const key = name.slice(0, name.lastIndexOf('.'))
    assert.ok(!unheard.has(key), 'duplicate recording: ' + file)
    unheard.add(key)
    bank.buffers.set(key, {})
  }
  assert.ok(unheard.size)
  bank.play = (key) => {
    unheard.delete(key)
  }
  // Exercise random voice and footstep variants reproducibly without a browser.
  let seed = 21
  t.mock.method(
    Math,
    'random',
    () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32,
  )
  for (let i = 0; i < 1000 && unheard.size; i++) {
    const actor = {
      attackDir: { y: (i % 3) - 1 },
      alt: !!(i % 2),
      wallJumpAge: i % 2,
      lettersHit: 3,
      cast: { kind: 'soar', distant: i % 2 === 0 },
    }
    for (const event of [
      'attack',
      'letter',
      'jump',
      'wallGrip',
      'double',
      'dash',
      'taunt',
      'bind',
      'bindBurst',
      'clawline',
      'needleHit',
      'land',
      'hardLand',
      'soar',
      'soarCharge',
      'soarReady',
      'soarThrow',
      'soarHit',
      'soarLaunch',
      'soarApex',
    ]) {
      bank.voiceTime = 0
      bank.action(event, actor)
    }
    for (const pose of ['walk', 'run', 'climb', 'slide', 'glide', 'sprint'])
      bank.movement({ pose, silkspeedActive: true, sprintFps: 20 }, 0.02)
  }
  assert.deepEqual([...unheard], [])
})

test('all clip IDs fit the shipped atlas, including FX', async () => {
  const { width, height } = await sharp('assets/hornet.webp').metadata()
  const ids = new Set(Object.values(clips).flat().filter(Boolean))
  assert.equal(ids.size, Object.keys(frames).length)
  for (const id of ids) {
    const [x, y, w, h] = frames[id]
    assert.ok(
      w > 3 && h > 3 && x >= 0 && y >= 0 && x + w <= width && y + h <= height,
      'sprite ' + id,
    )
  }
  assert.equal(clips.taunt.length, 23)
})
test('WAV cleanup strips both ID3 and INFO and preserves the exact recording', async () => {
  const original = await readFile('assets/audio/land_hard.wav')
  const tagged = Buffer.concat([
    original,
    Buffer.from('LIST\x04\0\0\0INFOid3 \x03\0\0\0ID3\0ID3 \x03\0\0\0ID3\0'),
  ])
  tagged.writeUInt32LE(tagged.length - 8, 4)
  assert.deepEqual(cleanAudio('land_hard.wav', tagged), original)
  assert.equal(localSoundName('hornet land hard new.wav'), 'land_hard.wav')
  assert.equal(soundName('land_hard.mp3'), 'hornet_land_hard_new.mp3')
})

test('MP3 cleanup leaves audio frames between the ID3v2 and ID3v1 tags intact', () => {
  const body = Buffer.from([255, 251, 144, 100])
  const tagged = Buffer.concat([
    Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, 1, 0]),
    body,
    Buffer.from('TAG'),
    Buffer.alloc(125),
  ])
  assert.deepEqual(cleanAudio('land_hard.mp3', tagged), body)
})

test('sound ZIP import handles nested paths and filters unused recordings', () => {
  const zip = zipSync({
    'Hornet/Voices/t1.wav': new Uint8Array(10),
    'Hornet/Sounds/hornet_wall_scramble_2.wav': new Uint8Array(20),
    'unused.wav': new Uint8Array(20),
  })
  assert.deepEqual(Object.keys(readArchive(zip)), [
    'Hornet/Voices/t1.wav',
    'Hornet/Sounds/hornet_wall_scramble_2.wav',
  ])
})
test('archive names with spaces map to the existing bank and skip vibration tracks', () => {
  assert.equal(soundName('Sounds of Pharloom/hornet sword 1.wav'), 'hornet_sword_1.wav')
  assert.equal(soundName('hornet land hard new.wav'), 'hornet_land_hard_new.wav')
  assert.equal(soundName('hornet_land_hard new.wav'), 'hornet_land_hard_new.wav')
  assert.equal(soundName('hornet sword 1 vibration.wav'), null)
})
test('stick dead zone, D-pad, R3 and Menu map independently', () => {
  const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: [0, 9, 11, 13].includes(i) }))
  const pad = readPad({ buttons, axes: [-0.62, 0.07] })
  assert.equal(pad.menu, true)
  assert.deepEqual([...pad.actions], ['left', 'down', 'jump', 'taunt'])
  assert.equal(readPad(null).actions.size, 0)
})
test(
  'every packed frame agrees with the original pixels and offsets',
  { skip: !process.env.HORNET_ATLASES },
  async () => {
    const { data, info } = await sharp('assets/hornet.webp')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    let count = 0
    for (let n = 0; n < 4; n++) {
      const source = await sharp(join(process.env.HORNET_ATLASES, 'Knight', 'atlas' + n + '.png'))
        .ensureAlpha()
        .raw()
        .toBuffer()
      const lines = await readFile('scripts/atlas' + n + '.tsv', 'utf8')
      for (const line of lines.trim().split('\n')) {
        const [id, , u, v, w, h, rot, ox, oy] = line.split('\t').map(Number)
        if (!frames[id]) continue
        count++
        const [x, y, width, height, cx, cy] = frames[id]
        assert.deepEqual([width, height, cx, cy], [rot ? h : w, rot ? w : h, ox, oy])
        for (let sy = 0; sy < h; sy++)
          for (let sx = 0; sx < w; sx++) {
            const a = 4 * ((v + sy) * 4096 + u + sx)
            const b = 4 * ((y + (rot ? w - 1 - sx : sy)) * info.width + x + (rot ? h - 1 - sy : sx))
            if (
              source[a + 3] !== data[b + 3] ||
              (source[a + 3] === 255 && source.readUInt32LE(a) !== data.readUInt32LE(b))
            )
              assert.fail('Incorrect pixel at ' + [id, sx, sy])
          }
      }
    }
    assert.equal(count, Object.keys(frames).length)
  },
)
test('RT dashes, B binds, LB and LT share one directional ability, RB and Y stay unused', () => {
  const read = (...ids) =>
    readPad({
      buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: ids.includes(i) })),
      axes: [0, 0],
    }).actions
  assert.deepEqual([...read(7)], ['dash'])
  assert.deepEqual([...read(1)], ['bind'])
  assert.deepEqual([...read(3, 5)], [])
  for (const button of [4, 6]) {
    assert.deepEqual([...read(button)], ['clawline'])
    assert.deepEqual([...read(button, 13)], ['down', 'clawline'])
  }
})

test('anklet burst and overlays stay well below the ordinary footstep', () => {
  const bank = new AudioBank()
  for (const name of ['hornet_silk_sprint_overlay_1', 'step_sprint']) bank.buffers.set(name, {})
  const played = new Map()
  bank.play = (key, gain = 1) => played.set(key, gain)
  bank.movement({ pose: 'sprint', silkspeedActive: true, sprintFps: 20 }, 0.02)
  assert.equal(played.get('step_sprint'), 1)
  assert.equal(played.get('hornet_silk_sprint_start_burst'), 0.06)
  assert.equal(played.get('hornet_silk_sprint_overlay_1'), 0.095)
})
