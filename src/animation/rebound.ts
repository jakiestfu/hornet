import { clips } from './clips.ts'
export const reboundClips = {
  'DownSpikeBounce 1': { clip: 'bounce1', fps: 40 },
  'DownSpikeBounce 2': { clip: 'bounce2', fps: 14 },
  'Recoil Twirl': { clip: 'recoilTwirl', fps: 15 },
} as const
// The attack lockout expires earlier than the airborne recoil animation.
export function reboundPlaying(name: keyof typeof reboundClips, age: number) {
  const { clip, fps } = reboundClips[name]
  return age * fps < clips[clip].length
}

// HeroAnimationController.downspikeAnims and Probability.GetRandomItemByProbabilityFair.
// The chosen clip returns to base weight. Each unchosen weight doubles.
export const reboundNames = ['DownSpikeBounce 1', 'DownSpikeBounce 2', 'Recoil Twirl'] as const
export class ReboundPicker {
  private weights = [1, 1, 1]
  next(random = Math.random()) {
    const order = [0, 1, 2].sort((a, b) => this.weights[a] - this.weights[b])
    let draw = random * this.weights.reduce((a, b) => a + b)
    const selected = order.find((i) => (draw -= this.weights[i]) < 0) ?? order[2]
    this.weights = this.weights.map((w, i) => (i === selected ? 1 : w * 2))
    return reboundNames[selected]
  }
}
