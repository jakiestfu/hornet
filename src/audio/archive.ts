import { unzipSync } from 'fflate'
import { soundName } from './sounds.ts'

export function readArchive(bytes: Uint8Array) {
  let total = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      if (!soundName(entry.name) || entry.originalSize > 12 * 1024 * 1024) return false
      total += entry.originalSize
      if (total > 150 * 1024 * 1024) throw Error('Audio selection too large')
      return true
    },
  })
}
