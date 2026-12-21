export const bindings = [
  ['Run', 'A / D or ← →', 'Stick / D-pad'],
  ['Walk', 'Shift + move', ''],
  ['Jump / double', 'Space', 'A / Cross'],
  ['Glide', 'Hold next jump', 'Hold next jump'],
  ['Drop through', '↓ + Space', '↓ + A / Cross'],
  ['Dash', 'K', 'RT / R2'],
  ['Sprint', 'Hold K', 'Hold RT / R2'],
  ['Wall scramble', 'Toward wall + K', 'Toward wall + RT'],
  ['Climb / let go', 'W / S or ↑ / ↓', '↑ / ↓'],
  ['Attack / aim', 'J + direction', 'X / Square + direction'],
  ['Pogo in air', '↓ + J', '↓ + X / Square'],
  ['Clawline', 'E', 'LT or LB / L2 or L1'],
  ['Silk Soar', '↓ + hold E, release', '↓ + hold LT or LB, release'],
  ['Fast Bind', 'B', 'B / Circle'],
  ['Taunt', 'T', 'R3'],
  ['Settings', 'Click Hornet', 'Menu'],
] as const

export function* bindingsFor(gamepad: boolean) {
  for (const [action, key, button] of bindings) {
    const value = gamepad ? button : key
    if (value) yield [action, value] as const
  }
}
