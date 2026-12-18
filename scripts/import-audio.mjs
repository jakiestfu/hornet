// Local sources only. The upstream file listing and cue tables are linked in SOURCES.md.
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readArchive, soundName } from '../src/audio.ts'

const inputs = process.argv.slice(2)
if (!inputs.length) throw new Error('Pass a local sound folder, ZIP or individual audio files')
const selected = Object.create(null)
for (const input of inputs) {
  if ((await stat(input)).isDirectory()) {
    for (const file of await readdir(input, { recursive: true, withFileTypes: true })) {
      if (file.isFile() && soundName(file.name)) inputs.push(join(file.parentPath, file.name))
    }
    continue
  }
  const bytes = await readFile(input)
  const entries = /\.zip$/i.test(input) ? readArchive(bytes) : { [basename(input)]: bytes }
  for (const [name, data] of Object.entries(entries)) {
    const key = soundName(name)
    if (key) selected[key] = data
  }
}
const keys = Object.keys(selected)
if (!keys.length) throw new Error('No supported Hornet sound cues found. Previous pack unchanged.')
await mkdir('assets/audio', { recursive: true })
for (const key of keys) await writeFile(join('assets/audio', key), selected[key])
console.log('Imported', keys.length, 'local sounds:', keys.sort().join(', '))
