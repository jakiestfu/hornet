import { bindings, validBindings, type Bindings } from './bindings.ts'
import type { ShakeMode } from '../render/shake.ts'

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

const toggles = [
  'gamepad',
  'performanceMode',
  'debug',
  'clingGrip',
  'silkspeedAnklets',
  'preferList',
  'touch',
] as const
type Settings = Partial<Record<(typeof toggles)[number], boolean>> & {
  size?: number
  shake?: ShakeMode
}

// Only explicit choices override the page's initial size and motion defaults.
function loadSettings(): Settings {
  const saved = read('settings.v1')
  if (!saved || typeof saved !== 'object') return {}
  const data = saved as Record<string, unknown>
  const settings: Settings = {}
  for (const key of toggles) {
    const value = data[key]
    if (typeof value === 'boolean') settings[key] = value
  }
  const { size, shake } = data
  if (typeof size === 'number' && size >= 0.65 && size <= 1.45) settings.size = size
  if (shake === 'on' || shake === 'off' || shake === 'reduced') settings.shake = shake
  return settings
}

export class Preferences {
  readonly values = loadSettings()
  save(change: Settings) {
    Object.assign(this.values, change)
    // Preserve independent changes from another tab on the same origin.
    return write('settings.v1', { ...loadSettings(), ...change })
  }
}
