import assert from 'node:assert/strict'
import test from 'node:test'
import { Controller } from '../src/controller.ts'

// Durations are 120 Hz simulation ticks. Capture transitions across actions,
// including events that do not change pose, without depending on the renderer.
function replay(sequence) {
  const world = { width: 900, height: 820, platforms: [{ left: 300, right: 600, top: 540 }] }
  const player = Object.assign(new Controller(), {
    x: 450,
    y: world.height,
    grounded: true,
    entering: false,
  })
  let tick = 0
  let pose = player.pose
  const transitions = []
  for (const [duration, ...inputs] of sequence) {
    for (const key of player.held) if (!inputs.includes(key)) player.input(key, false)
    for (const key of inputs) player.input(key, true)
    for (let i = 0; i < duration; i++) {
      player.tick(world)
      tick++
      if (pose === player.pose && !player.events.length) continue
      pose = player.pose
      const state = [player.x, player.y, player.vx, player.vy].map((v) => Math.round(v * 100) / 100)
      transitions.push([tick, pose, ...state, player.events.splice(0).join(' ')])
    }
  }
  return transitions
}
test('replay sprint, wall kick, air dash and landing', () => {
  const sequence = [
    [60, 'right', 'dash'],
    [25, 'right'],
    [12, 'jump', 'left'],
    [50, 'left', 'dash'],
    [130],
  ]
  // Tick, pose, position, velocity and emitted events.
  assert.deepEqual(replay(sequence), [
    [1, 'dash', 457.47, 820, 896, 0, 'dash'],
    [13, 'sprint', 546.77, 820, 860.8, 0, ''],
    [61, 'run', 847.08, 820, 264, 0, ''],
    [76, 'cling', 879, 820, 0, 0, ''],
    [77, 'climb', 879, 816.5, 0, -420, ''],
    [86, 'jump', 872.33, 783.86, -800, -556.8, 'jump'],
    [98, 'dash', 798.68, 732.82, -896, 0, 'dash'],
    [101, 'roll', 776.75, 732.82, -860.8, 0, ''],
    [129, 'fall', 626.75, 732.95, -445.44, 16, ''],
    [164, 'idle', 568.05, 820, 0, 0, 'land'],
  ])
})

test('replay charged Silk Soar into airborne Bind', () => {
  const sequence = [[120, 'down', 'clawline'], [93], [15, 'bind'], [200]]
  assert.deepEqual(replay(sequence), [
    [1, 'soar', 450, 820, 0, 0, 'soar'],
    [19, 'soar', 450, 820, 0, 0, 'soarCharge'],
    [115, 'soar', 450, 820, 0, 0, 'soarReady'],
    [121, 'soar', 450, 820, 0, 0, 'soarThrow'],
    [127, 'soar', 450, 820, 0, 0, 'soarHit'],
    [152, 'soar', 450, 816.92, 0, -369.6, 'soarLaunch'],
    [174, 'fall', 450, 624.5, 0, 0, 'soarApex'],
    [214, 'bind', 450, 624.5, 0, 0, 'bind'],
    [300, 'bind', 450, 624.5, 0, 0, 'bindBurst'],
    [320, 'fall', 450, 624.5, 0, 8, ''],
    [374, 'idle', 450, 820, 0, 0, 'land'],
  ])
})
