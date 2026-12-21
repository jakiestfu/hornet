// Local sources only. The upstream file listing and cue tables are linked in SOURCES.md.
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readArchive } from '../src/audio/archive.ts'
import { cleanAudio } from './clean-audio.mjs'
import { basename as id, localSoundName } from '../src/audio/sounds.ts'

const args = process.argv.slice(2)
const missingOnly = args.includes('--missing')
const inputs = args.filter((arg) => arg !== '--missing')
if (!inputs.length) throw new Error('Pass a local sound folder, ZIP or individual audio files')
const selected = Object.create(null)
for (const input of inputs) {
  if ((await stat(input)).isDirectory()) {
    for (const file of await readdir(input, { recursive: true, withFileTypes: true })) {
      if (file.isFile() && localSoundName(file.name)) inputs.push(join(file.parentPath, file.name))
    }
    continue
  }
  const bytes = await readFile(input)
  const entries = /\.zip$/i.test(input) ? readArchive(bytes) : { [basename(input)]: bytes }
  for (const [name, data] of Object.entries(entries)) {
    const key = localSoundName(name)
    if (key) selected[key] = data
  }
}
const keys = Object.keys(selected)
if (!keys.length) throw new Error('No supported Hornet sound cues found. Previous pack unchanged.')
await mkdir('assets/audio', { recursive: true })
const existing = new Set((await readdir('assets/audio')).filter(localSoundName).map(id))
const imported = []
for (const key of keys) {
  if (missingOnly && existing.has(id(key))) continue
  await writeFile(join('assets/audio', key), cleanAudio(key, selected[key]))
  imported.push(key)
  existing.add(id(key))
}
console.log('Imported', imported.length, 'local sounds', imported.sort().join(', '))
