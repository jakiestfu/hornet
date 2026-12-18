import type { Action } from './controller'
export function readPad(pad: Gamepad | null) {
  const actions = new Set<Action>()
  const down = (i: number) => !!pad?.buttons[i]?.pressed
  const x = pad?.axes[0] ?? 0,
    y = pad?.axes[1] ?? 0
  if (x < -0.35 || down(14)) actions.add('left')
  if (x > 0.35 || down(15)) actions.add('right')
  if (y < -0.45 || down(12)) actions.add('up')
  if (y > 0.45 || down(13)) actions.add('down')
  if (down(0)) actions.add('jump')
  if (down(1)) actions.add('bind')
  if (down(7)) actions.add('dash')
  if (down(2)) actions.add('attack')
  // LT is the stock harpoon binding. This embed also accepts LB (no quick map).
  if (down(6) || down(4)) actions.add('clawline')
  if (down(11)) actions.add('taunt')
  return { actions, menu: down(9) }
}
