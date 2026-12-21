import test from 'node:test'
import assert from 'node:assert/strict'
import { actions, assign, bindings, validBindings, owner } from '../src/input/bindings.ts'
import { readPad } from '../src/input/gamepad.ts'
import { loadBindings, loadSound, saveBindings, saveSound } from '../src/input/preferences.ts'

test('every action can be reassigned, swapped or cleared independently on both devices', () => {
  for (const device of ['codes', 'buttons']) {
    for (const action of actions) {
      const spare = device === 'codes' ? 'KeyP' : 'rs:down'
      const next = assign(bindings, device, action, 0, spare)
      assert.equal(owner(next, device, spare), action)
      assert.equal(owner(bindings, device, spare), undefined)
      assert.ok(validBindings(next))
      const cleared = assign(next, device, action, 0)
      assert.ok(validBindings(cleared))
      assert.equal(owner(cleared, device, spare), undefined)
    }
  }
  const swapped = assign(bindings, 'codes', 'jump', 0, 'KeyJ')
  assert.deepEqual(swapped.attack.codes, ['Space'])
  assert.deepEqual(swapped.jump.codes, ['KeyJ'])
  const moved = assign(swapped, 'codes', 'attack', 1, 'KeyJ')
  assert.deepEqual(moved.jump.codes, [])
  assert.deepEqual(moved.attack.codes, ['Space', 'KeyJ'])
  assert.deepEqual(moved.jump.buttons, ['south'])
})

test('controller axes follow the same bindings as buttons, including the menu', () => {
  const map = assign(
    assign(bindings, 'buttons', 'jump', 0, 'ls:left'),
    'buttons',
    'menu',
    0,
    'rs:up',
  )
  const pad = { buttons: [], axes: [-1, 0, 0, -1] }
  assert.deepEqual(readPad(pad, map), { actions: new Set(['jump']), menu: true })
  pad.axes = [0, 0, 0, 0]
  pad.buttons.push({ pressed: true })
  assert.deepEqual(readPad(pad, map), { actions: new Set(['left']), menu: false })
})

test('invalid or blocked storage falls back safely', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    const duplicate = structuredClone(bindings)
    duplicate.jump.codes = ['KeyJ']
    for (const contents of ['{', 'null', '{}', JSON.stringify(duplicate)]) {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: () => contents },
      })
      assert.equal(loadBindings(), bindings)
    }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw Error('blocked')
      },
    })
    const bank = { enabled: true, volume: 0.65 }
    loadSound(bank)
    assert.deepEqual(bank, { enabled: true, volume: 0.65 })
    assert.equal(loadBindings(), bindings)
    assert.equal(saveBindings(bindings), false)
    assert.equal(saveSound(false, 0), false)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})
