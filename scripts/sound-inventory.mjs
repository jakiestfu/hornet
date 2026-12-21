// Compare catalog metadata only. The importer handles local audio separately.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { soundFiles, soundGroups, basename, soundName } from '../src/audio/sounds.ts'

const revision = 'b8058ed2f6e07b92f13094ae7f5c919904084a18'
async function metadata(file, url) {
  if (file) return JSON.parse(await readFile(file, 'utf8'))
  const response = await fetch(url)
  if (!response.ok) throw Error(url + ' returned ' + response.status)
  return response.json()
}
const archive = await metadata(
  process.argv[2],
  'https://archive.org/metadata/the-sounds-of-pharloom',
)
const git = await metadata(
  process.argv[3],
  'https://api.github.com/repos/Lilya-xing/Hornet/git/trees/' + revision + '?recursive=1',
)
if (git.truncated) throw Error('Incomplete Git tree')
const local = await readdir(new URL('../assets/audio/', import.meta.url))
const wavs = archive.files.map((f) => f.name).filter((n) => n.endsWith('.wav'))
const paths = git.tree
  .map((t) => t.path)
  .filter((n) => n.startsWith('assets/audio/game/') && n.endsWith('.wav'))
const rows = [['ID', 'Mapped filename', 'Included file', 'Archive filename', 'GitHub listing']]
function add(id, filename) {
  const matches = (n) => basename(n) === basename(filename)
  const path = paths.find(matches)
  const source = wavs.find(matches)
  rows.push([
    id,
    filename,
    local.find((n) => soundName(n) && matches(soundName(n))) ?? '',
    source?.split('/').at(-1) ?? '',
    path ? 'https://github.com/Lilya-xing/Hornet/blob/' + revision + '/' + path : '',
  ])
}
for (const [id, file] of Object.entries(soundFiles)) add('soundFiles.' + id, file)
for (const [id, group] of Object.entries(soundGroups))
  group.forEach((name, i) => add('soundGroups.' + id + '[' + i + ']', name))
const quote = (value) => (/[,"\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value)
await writeFile(
  new URL('../docs/sounds.csv', import.meta.url),
  rows.map((row) => row.map(quote).join(',')).join('\n') + '\n',
)
