import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.pad = {
      index: 0,
      connected: false,
      mapping: 'standard',
      id: 'Xbox Wireless Controller',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({
        pressed: false,
        get value() {
          return Number(this.pressed)
        },
      })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    window.hornet = () => document.querySelector('hornet-character')
  })
})
const slot = (page, action, i = 0) =>
  page.locator('[data-control=' + action + '][data-slot="' + i + '"]')
const button = (page, name) => page.locator('dialog').getByRole('button', { name, exact: true })
async function save(page) {
  await button(page, 'Save').click()
  await expect(page.locator('hornet-character dialog')).toHaveCount(1)
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#control-editor')).toBeHidden()
  await expect(page.locator('#bindings #bookmark-step')).toContainText('on this site only')
  await button(page, 'Back to controls').click()
  await expect(button(page, 'Save')).toBeDisabled()
}
const held = (page, action) => page.evaluate((key) => hornet().player.held.has(key), action)

test('Save requires a real change from the last saved bindings', async ({ page }) => {
  await page.goto('/#moves')
  const saveButton = button(page, 'Save')
  const jump = page.locator('[data-rebind="jump:0"]')
  await expect(saveButton).toBeDisabled()
  await jump.click()
  await page.keyboard.press('Space')
  await expect(saveButton).toBeDisabled()
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await expect(saveButton).toBeDisabled()
  await button(page, 'Move list').click()
  await slot(page, 'jump', 1).click()
  await page.keyboard.press('z')
  await expect(saveButton).toBeEnabled()
  await button(page, 'Clear Jump alternate').click()
  await expect(saveButton).toBeDisabled()
  await slot(page, 'jump').click()
  await page.keyboard.press('z')
  await save(page)
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await expect(saveButton).toBeEnabled()
  await slot(page, 'jump').click()
  await page.keyboard.press('z')
  await expect(saveButton).toBeDisabled()
})

test('new keys drive the diagram, hint and gameplay after reload, reset requires confirmation', async ({
  page,
}) => {
  await page.goto('/#moves')
  await button(page, 'Move list').click()
  await slot(page, 'attack').click()
  await page.keyboard.press('f')
  await expect(slot(page, 'attack')).toHaveText('F')
  await slot(page, 'jump').click()
  await page.keyboard.press('f')
  await button(page, 'Swap').click()
  await expect(slot(page, 'attack')).toHaveAttribute('title', 'Space')
  await expect(slot(page, 'jump')).toHaveText('F')
  await slot(page, 'jump', 1).click()
  await page.keyboard.press('r')
  await save(page)
  await button(page, 'Diagram').click()
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash, Space/)
  await expect(page.locator('#slash-key')).toHaveText('Space')
  await page.goto('/docs/')
  await page.waitForFunction(() => hornet()?.player.grounded)
  await page.keyboard.down('j')
  expect(await held(page, 'attack')).toBe(false)
  await page.keyboard.up('j')
  await page.keyboard.down('f')
  await page.keyboard.down('r')
  await page.keyboard.up('f')
  expect(await held(page, 'jump')).toBe(true)
  await page.keyboard.up('r')
  expect(await held(page, 'jump')).toBe(false)
  await page.goto('/#moves')
  await button(page, 'Move list').click()
  await button(page, 'Reset controls').click()
  await button(page, 'Cancel').click()
  await expect(slot(page, 'jump')).toHaveText('F')
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await expect(slot(page, 'jump')).toHaveAttribute('title', 'Space')
  await expect(slot(page, 'attack')).toHaveText('J')
  await save(page)
  expect(await page.evaluate(() => localStorage.getItem('hornet.ts.controls.v1'))).toBeNull()
})

test('gamepad captures buttons and stick directions without activating settings or gameplay', async ({
  page,
}) => {
  await page.goto('/#moves')
  await page.evaluate(() => (pad.connected = true))
  await expect(page.locator('#device')).toContainText('Xbox')
  await button(page, 'Move list').click()
  await slot(page, 'jump').click()
  await page.evaluate(() => (pad.buttons[9].pressed = true))
  await button(page, 'Swap').click()
  await expect(slot(page, 'jump')).toHaveAttribute('title', /Menu/)
  await page.evaluate(() => (pad.buttons[9].pressed = false))
  await slot(page, 'attack').click()
  await page.evaluate(() => (pad.axes[2] = 1))
  await expect(slot(page, 'attack')).toHaveText('R stick right')
  await save(page)
  await page.keyboard.press('Escape')
  expect(await held(page, 'attack')).toBe(false)
  await page.goto('/docs/')
  await page.waitForFunction(() => hornet()?.player.grounded)
  await page.evaluate(() => {
    pad.connected = true
    pad.axes[2] = 1
  })
  await expect.poll(() => held(page, 'attack')).toBe(true)
  await page.evaluate(() => {
    pad.axes[2] = 0
    pad.buttons[9].pressed = true
  })
  await expect.poll(() => held(page, 'jump')).toBe(true)
  await page.evaluate(() => {
    pad.buttons[9].pressed = false
    pad.buttons[0].pressed = true
  })
  await expect(page.locator('dialog')).toBeVisible()
  await page.evaluate(() => (pad.connected = false))
  await page.locator('dialog #controls').click()
  await expect(slot(page, 'jump')).toHaveAttribute('title', 'Space')
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await save(page)
  await button(page, 'Diagram').click()
  await page.evaluate(() => (pad.connected = true))
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Jump, A button/)
})

test('only user sound changes persist, and resetting controls leaves them alone', async ({
  page,
}) => {
  await page.goto('/#moves')
  await page.locator('#options').click()
  await page.locator('#volume').press('Home')
  await page.locator('#volume').press('ArrowRight')
  await page.locator('#audio').uncheck()
  await page.locator('dialog #controls').click()
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await page.reload()
  await page.locator('#options').click()
  await expect(page.locator('#audio')).not.toBeChecked()
  await expect(page.locator('#volume')).toHaveValue('1')
  await page.keyboard.press('Escape')
  await page.locator('#unlock').click()
  await page.evaluate(() => hornet().setSound(false))
  await page.goto('/#moves')
  await page.reload()
  await page.locator('#options').click()
  await expect(page.locator('#audio')).toBeChecked()
  await expect(page.locator('#volume')).toHaveValue('1')
})

test('compact editor handles escape, clear, move and storage denial', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked')
      },
    })
  })
  await page.goto('/#moves')
  await slot(page, 'attack').click()
  await page.keyboard.press('Escape')
  await expect(slot(page, 'attack')).toHaveText('J')
  await slot(page, 'attack').click()
  await button(page, 'Clear Slash primary').click()
  await expect(button(page, 'Save')).toBeEnabled()
  await slot(page, 'attack').click()
  await page.keyboard.press('Space')
  await button(page, 'Move').click()
  await expect(slot(page, 'jump')).toHaveText('Unassigned')
  await button(page, 'Save').click()
  await expect(page.locator('#bindings #bookmark-step')).toContainText('Storage blocked')
  await page.keyboard.press('Escape')
  await expect(page.locator('#move-list')).toContainText('Unassigned')
  expect(await page.locator('#panel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('an empty saved layout can always be reset from the move list', async ({ page }) => {
  await page.goto('/#moves')
  await page.evaluate(() => {
    const map = structuredClone(hornet().runtime.inputs.bindings)
    for (const action of Object.values(map)) action.codes = []
    localStorage.setItem('hornet.ts.controls.v1', JSON.stringify(map))
  })
  await page.reload()
  await expect(page.locator('#move-list')).toContainText('Unassigned')
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await save(page)
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash, J/)
})

test('Keyline diagram labels capture, cancel and swap keys without replacing alternate slots', async ({
  page,
}) => {
  await page.goto('/#moves')
  const slash = page.locator('#diagram [data-rebind="attack:0"]')
  await slash.click()
  await expect(slash).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(slash).toHaveAttribute('aria-pressed', 'false')
  await slash.press('Enter')
  await page.keyboard.press('f')
  await expect(page.locator('#slash-key')).toHaveText('J')
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash, F/)
  await page.locator('#diagram [data-rebind="jump:0"]').click()
  await page.keyboard.press('f')
  await button(page, 'Swap').click()
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash, Space/)
  await page.locator('#diagram [data-rebind="move:1"]').click()
  await expect(slot(page, 'left', 1)).toBeFocused()
  await slot(page, 'left', 1).click()
  await page.keyboard.press('h')
  await save(page)
  await page.reload()
  const map = await page.evaluate(() => hornet().runtime.inputs.bindings)
  expect(map.left.codes).toEqual(['KeyA', 'KeyH'])
  expect(map.jump.codes).toEqual(['KeyF'])
  expect(map.attack.codes).toEqual(['Space'])
  expect(map.attack.buttons).toEqual(['west'])
})

test('gamepad diagram edits a single slot and releases the captured button before resuming', async ({
  page,
}) => {
  await page.goto('/#moves')
  await page.evaluate(() => (pad.connected = true))
  await expect(page.locator('#device')).toContainText('Xbox')
  const alternate = page.locator('#diagram [data-rebind="clawline:1"]')
  await alternate.click()
  await page.evaluate(() => (pad.buttons[3].pressed = true))
  await expect(button(page, 'Save')).toBeEnabled()
  await page.locator('#diagram [data-rebind="attack:0"]').click()
  await page.evaluate(() => (pad.axes[2] = -1))
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash .left./)
  await save(page)
  const map = await page.evaluate(() => hornet().runtime.inputs.bindings)
  expect(map.clawline.buttons).toEqual(['lt', 'north'])
  expect(map.attack.buttons).toEqual(['rs:left'])
  await page.keyboard.press('Escape')
  await expect(page.locator('hornet-character dialog')).not.toBeVisible()
  expect(await held(page, 'attack')).toBe(false)
})

test('all dialog settings survive navigation, reload and a controls reset', async ({ page }) => {
  await page.goto('/#moves')
  await button(page, 'Move list').click()
  await page.locator('#options').click()
  await page.locator('#size').press('End')
  await page.locator('input#pad').uncheck()
  await page.locator('#shake').selectOption('reduced')
  await page.locator('#performance-mode').check()
  await page.locator('#debug').check()
  await page.locator('#grip').check()
  await page.locator('#anklets').uncheck()
  await page.locator('dialog #controls').click()
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await page.reload()
  await expect(page.locator('#move-list')).toBeVisible()
  await button(page, 'Diagram').click()
  await page.goto('/docs/')
  await page.waitForFunction(() => hornet()?.player.grounded)
  await page.evaluate(() => (pad.connected = true))
  await page.locator('#character').click()
  await expect(page.locator('#size')).toHaveValue('145')
  await expect(page.locator('input#pad')).not.toBeChecked()
  await expect(page.locator('#shake')).toHaveValue('reduced')
  await expect(page.locator('#performance-mode')).toBeChecked()
  await expect(page.locator('#debug')).toBeChecked()
  await expect(page.locator('#debug-legend')).toBeVisible()
  await expect(page.locator('#grip')).toBeChecked()
  await expect(page.locator('#anklets')).not.toBeChecked()
  await page.locator('dialog #controls').click()
  await expect(page.locator('#device')).toHaveText('Keyboard')
  await page.goto('/article.html')
  await page.waitForFunction(() => hornet()?.scale > 0)
  expect(
    await page.evaluate(() => {
      const g = hornet()
      return [
        g.size,
        g.gamepad,
        g.shake.mode,
        g.runtime.debug.enabled,
        g.player.clingGrip,
        g.silkspeedAnklets,
      ]
    }),
  ).toEqual([1.45, false, 'reduced', true, true, false])
  await page.goto('/#moves')
  await expect(page.locator('#diagram')).toBeVisible()
})

test('only changed settings override page defaults and system motion preferences', async ({
  page,
}) => {
  await page.goto('/#moves')
  await page.locator('#options').click()
  await page.locator('#grip').check()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/docs/')
  await page.waitForFunction(() => hornet()?.player.grounded)
  expect(await page.evaluate(() => [hornet().size, hornet().shake.mode])).toEqual([0.85, 'off'])
  await page.getByRole('button', { name: 'Resume background animation' }).click()
  await page.locator('#character').click()
  await page.locator('#shake').selectOption('on')
  await page.locator('#grip').uncheck()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Pause background animation' })).toBeVisible()
  expect(await page.evaluate(() => [hornet().shake.mode, hornet().player.clingGrip])).toEqual([
    'on',
    false,
  ])
})

test('undo, closing without saving and manual copying all respect the draft', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined }),
  )
  await page.goto('/#moves')
  const jump = page.locator('[data-rebind="jump:0"]')
  const saveButton = button(page, 'Save')
  await expect(button(page, 'Rebind')).toHaveCount(0)
  await expect(saveButton).toBeDisabled()
  await jump.click()
  await page.keyboard.press('z')
  await expect(saveButton).toBeEnabled()
  await jump.click()
  await page.keyboard.press('Space')
  await expect(saveButton).toBeDisabled()
  await jump.click()
  await page.keyboard.press('z')
  await page.keyboard.press('Escape')
  await page.locator('[data-dialog=moves]').click()
  await expect(saveButton).toBeDisabled()
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Jump, Space/)
  await jump.click()
  await page.keyboard.press('z')
  await saveButton.click()
  const step = page.locator('#bindings #bookmark-step')
  await expect(step).toContainText('until you update it')
  await expect(step.getByRole('heading')).toBeFocused()
  await expect(page.locator('#diagram > svg')).toHaveCount(0)
  const href = await step.locator('a').getAttribute('href')
  await step.getByText('Copy code').click()
  await expect(step.locator('textarea')).toHaveValue(href)
  await page.keyboard.press('Escape')
  await expect(saveButton).toBeDisabled()
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Jump, Z/)
  await expect(page.getByRole('tab', { name: 'Controls' })).toBeFocused()
})
