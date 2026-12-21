// Keep the encoded samples and timing information intact. WAVs from archives
// can include both a RIFF INFO list and an ID3 chunk with embedded artwork.
export function cleanAudio(name, bytes) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (name.endsWith('.mp3')) {
    let start = 0,
      end = data.length
    while (data.toString('latin1', start, start + 3) === 'ID3') {
      if (start + 10 > end) throw Error('Truncated ID3 header in ' + name)
      const size = data.subarray(start + 6, start + 10)
      if (size.some((b) => b > 127)) throw Error('Invalid ID3 size in ' + name)
      const footer = data[start + 3] === 4 && data[start + 5] & 16 ? 10 : 0
      start += 10 + size.reduce((n, b) => 128 * n + b, 0) + footer
    }
    if (end >= 128 && data.toString('latin1', end - 128, end - 125) === 'TAG') end -= 128
    if (start >= end) throw Error('Missing MP3 data in ' + name)
    return data.subarray(start, end)
  }
  if (!name.endsWith('.wav')) return data
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WAVE')
    throw Error('Invalid RIFF WAV: ' + name)
  const parts = [data.subarray(0, 12)]
  const limit = data.readUInt32LE(4) + 8
  if (limit > data.length || limit < 12) throw Error('Invalid RIFF size: ' + name)
  for (let pos = 12; pos < limit; ) {
    if (pos + 8 > limit) throw Error('Incomplete WAV chunk: ' + name)
    const type = data.toString('latin1', pos, pos + 4)
    const size = data.readUInt32LE(pos + 4)
    const next = pos + 8 + size + (size % 2)
    if (next > limit) throw Error('Truncated WAV chunk: ' + name)
    const info = type === 'LIST' && data.toString('latin1', pos + 8, pos + 12) === 'INFO'
    if (!info && type.toLowerCase() !== 'id3 ') parts.push(data.subarray(pos, next))
    pos = next
  }
  const result = Buffer.concat(parts)
  result.writeUInt32LE(result.length - 8, 4)
  return result
}
