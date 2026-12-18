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
