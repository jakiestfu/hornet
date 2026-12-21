import { bindings, validBindings, type Bindings } from './bindings.ts'

// The host page owns localStorage. Validate its contents, keep preferences
// per origin and allow play in contexts where storage access is denied.
const prefix = 'hornet.ts.'
function read(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(prefix + name) ?? 'null')
  } catch {
    return null
  }
}
function write(name: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(prefix + name)
    else localStorage.setItem(prefix + name, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function loadBindings() {
  const saved = read('controls.v1')
  return validBindings(saved) ? saved : bindings
}
export function saveBindings(map: Bindings) {
  return write('controls.v1', map === bindings ? null : map)
}
export function loadSound(bank: { enabled: boolean; volume: number }) {
  const value = read('sound') as { enabled?: unknown; volume?: unknown } | null
  if (typeof value?.enabled === 'boolean') bank.enabled = value.enabled
  if (typeof value?.volume === 'number' && value.volume >= 0 && value.volume <= 1)
    bank.volume = value.volume
}
export function saveSound(enabled: boolean, volume: number) {
  return write('sound', { enabled, volume })
}
