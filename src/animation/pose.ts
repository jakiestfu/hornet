import type { Controller } from '../controller.ts'

// Keep precedence shared by animation, audio and the public pose getter.
export function selectPose(m: Controller) {
  if (m.carry) return 'hang'
  if (m.mantle) return 'mantle'
  if (m.binding) return 'bind'
  if (m.dashTime > 0) return 'dash'
  if (m.cast) return m.cast.kind
  if (m.rolling) return 'roll'
  if (m.attackTime > 0) return 'attack'
  if (m.tauntTime > 0) return 'taunt'
  if (m.wall) return m.vy < 0 ? 'climb' : m.vy > 0 ? 'slide' : 'cling'
  if (m.recovering) return m.grounded ? 'diveLand' : m.bounceAge < Infinity ? 'bounce' : 'diveEnd'
  if (m.doubleAge < 0.76 && !m.grounded && !m.floating) return 'double'
  if (m.floating) return 'glide'
  if (!m.grounded) return m.vy < 0 ? 'jump' : 'fall'
  if (m.mantleLandAge < 0.08) return 'mantleLand'
  return Math.abs(m.vx) < 10
    ? 'idle'
    : Math.abs(m.vx) > 400
      ? 'sprint'
      : Math.abs(m.vx) > 210
        ? 'run'
        : 'walk'
}
