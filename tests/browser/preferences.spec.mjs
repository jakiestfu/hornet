import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.pad = {
      connected: false,
      mapping: 'standard',
      id: 'Xbox Wireless Controller',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    window.hornet = () => document.querySelector('hornet-character')
  })
})
const slot = (page, action, i = 0) =>
  page.locator('[data-control=' + action + '][data-slot="' + i + '"]')
const button = (page, name) => page.locator('dialog').getByRole('button', { name, exact: true })
const held = (page, action) => page.evaluate((key) => hornet().player.held.has(key), action)

test('new keys drive the diagram, hint and gameplay after reload, reset requires confirmation', async ({
  page,
}) => {
  await page.goto('/#moves')
  await button(page, 'Rebind').click()
  await slot(page, 'attack').click()
  await page.keyboard.press('f')
  await expect(slot(page, 'attack')).toHaveText('F')
  await slot(page, 'jump').click()
  await page.keyboard.press('f')
  await button(page, 'Swap').click()
  await expect(slot(page, 'attack')).toHaveText('Space')
  await expect(slot(page, 'jump')).toHaveText('F')
  await slot(page, 'jump', 1).click()
  await page.keyboard.press('r')
  await button(page, 'Done').click()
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
  await button(page, 'Rebind').click()
  await button(page, 'Reset controls').click()
  await button(page, 'Cancel').click()
  await expect(slot(page, 'jump')).toHaveText('F')
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await expect(slot(page, 'jump')).toHaveText('Space')
  await expect(slot(page, 'attack')).toHaveText('J')
  expect(await page.evaluate(() => localStorage.getItem('hornet.ts.controls.v1'))).toBeNull()
})

test('gamepad captures buttons and stick directions without activating settings or gameplay', async ({
  page,
}) => {
  await page.goto('/#moves')
  await page.evaluate(() => (pad.connected = true))
  await expect(page.locator('#device')).toContainText('Xbox')
  await button(page, 'Rebind').click()
  await slot(page, 'jump').click()
  await page.evaluate(() => (pad.buttons[9].pressed = true))
  await button(page, 'Swap').click()
  await expect(slot(page, 'jump')).toHaveText(/Menu/)
  await page.evaluate(() => (pad.buttons[9].pressed = false))
  await slot(page, 'attack').click()
  await page.evaluate(() => (pad.axes[2] = 1))
  await expect(slot(page, 'attack')).toHaveText('R stick right')
  await button(page, 'Done').click()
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
  await button(page, 'Rebind').click()
  await expect(slot(page, 'jump')).toHaveText('Space')
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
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
  await button(page, 'Rebind').click()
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
  await button(page, 'Rebind').click()
  await slot(page, 'attack').click()
  await page.keyboard.press('Escape')
  await expect(slot(page, 'attack')).toHaveText('J')
  await slot(page, 'attack').click()
  await button(page, 'Clear').click()
  await expect(page.locator('#edit-actions')).toContainText('Storage blocked')
  await slot(page, 'attack').click()
  await page.keyboard.press('Space')
  await button(page, 'Move').click()
  await expect(slot(page, 'jump')).toHaveText('+')
  await button(page, 'Done').click()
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
  await button(page, 'Rebind').click()
  await button(page, 'Reset controls').click()
  await button(page, 'Reset').click()
  await button(page, 'Done').click()
  await expect(page.locator('#diagram > svg')).toHaveAccessibleName(/Slash, J/)
})
