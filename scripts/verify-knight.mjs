// Read metadata only. Map atlas rectangles back to local IDs, retaining aliases.
import { readFile } from 'node:fs/promises'
import { clips } from '../src/animation/clips.ts'

const url =
  'https://raw.githubusercontent.com/abo-coder/silksongskincreator/7fe42c9c2c014170a4a2393e9f0e043a753f655d/Animations/Data/Knight.json'
const { animations } = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await fetch(url).then((r) => {
      if (!r.ok) throw Error('Knight.json returned ' + r.status)
      return r.json()
    })
// GUID order established by matching rectangles against atlas0 through atlas3.
const sheets = [
  '85cbff83be723474cbc6a4362986b0a2',
  'a5f09ba5f0b5dc44eba30569e4170c56',
  'caa3c1c5eb78127478dac0812c578b07',
  '82c9c824dca61c449a242ffdf1b1dfcd',
]
const ids = new Map()
for (const [index, guid] of sheets.entries()) {
  const table = await readFile(new URL('atlas' + index + '.tsv', import.meta.url), 'utf8')
  for (const row of table.trim().split('\n')) {
    const [id, , x, y, w, h, rotation] = row.split('\t').map(Number)
    const key = [guid, x, 4096 - y - h, w, h, rotation].join()
    if (!ids.has(key)) ids.set(key, [])
    ids.get(key).push(id)
  }
}
// Shared blank from atlas0 (max alpha 1/255), omitted by the TSV exporter.
ids.set([sheets[0], 1066, 401, 5, 5, 0].join(), [0])
const comparisons = {
  'Super Jump Antic Effect': 'soarCharge',
  'Super Jump Thread': 'soarCast',
  Idle: 'idle',
  Walk: 'walk',
  Run: 'run',
  Sprint: 'sprint',
  Dash: 'dash',
  Taunt: 'taunt',
  'Wall Slide': 'slide',
  'Ring Grab Hornet': 'ringGrab',
  'Ring Grab Rail': 'ringRail',
  'Ring Turn': 'ringTurn',
  'Ring Look Up': 'ringLookUp',
  'Ring Look Down': 'ringLookDown',
  'Ring Look Up End': 'ringLookUpEnd',
  'Ring Look Down End': 'ringLookDownEnd',
  'Ring Drop Impact': 'ringDrop',
  'Ring Eject': 'ringEject',
  'DownSpikeBounce 1': 'bounce1',
  'DownSpikeBounce 2': 'bounce2',
  'Recoil Twirl': 'recoilTwirl',
  'Super Jump Antic': 'soarAntic',
  'Super Jump Antic Cancel': 'soarCancel',
  'Super Jump Antic Effect End': 'soarChargeEnd',
  'Super Jump Throw': 'soarThrow',
  'Super Jump Throw Wait': 'soarThrowWait',
  'Super Jump Jump Antic': 'soarJumpAntic',
  'Super Jump Loop': 'soarLoop',
  'Super Jump Loop Cancel': 'soarLoopCancel',
  'Super Jump Hit Roof': 'soarRoof',
  'Super Jump Hit Roof Q': null,
  'Super Jump Fall': 'soarFall',
  'Super Jump Thread Loop': 'soarTrail',
}
console.log(
  Object.keys(animations).length,
  'Knight animations. Comparing frame order only, not FPS.',
)
for (const [name, clip] of Object.entries(comparisons)) {
  const sequence = animations[name].sprites.map(({ atlasGUID, x, y, w, h, rotated }) => {
    const options = ids.get([atlasGUID, x, y, w, h, Number(rotated)].join())
    if (!options) throw Error('No local rectangle for ' + name + ' at ' + [x, y])
    return options
  })
  const current = clip && clips[clip]
  const match =
    current &&
    current.length === sequence.length &&
    sequence.every((options, i) => options.includes(current[i]))
  if (clip && !match) process.exitCode = 1
  console.log(
    name,
    match ? 'matches' : current ? 'differs' : 'reference',
    sequence.map((options) => options.join('/')).join(' '),
  )
}
