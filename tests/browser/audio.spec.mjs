import { test, expect } from '@playwright/test'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

// Live controllers can move Hornet during the entrance and change the starting position.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
})

test('the entrance plays without interaction when the browser permits autoplay', async ({
  page,
}) => {
  await page.goto('/article.html')
  await page.waitForFunction(
    () => {
      const bank = document.querySelector('hornet-character').sounds
      return bank.glide?.buffer && bank.glide.context.state === 'running' && bank.glide.loop
    },
    undefined,
    { timeout: 5000 },
  )
  await expect(page.locator('#audio')).toBeChecked()
  await page.evaluate(() => document.querySelector('hornet-character').setSound(false))
  await page.keyboard.press('j')
  const muted = await page.evaluate(() => {
    const bank = document.querySelector('hornet-character').sounds
    return !bank.enabled && !bank.active.size
  })
  expect(muted).toBe(true)
})

test('the mute icon tracks the top right of Hornet, re-enables sound, and then hides', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await page.evaluate(() => document.querySelector('hornet-character').setSound(false))
  const icon = page.getByRole('button', { name: 'Enable sound' })
  await expect(icon).toBeVisible()
  const first = await icon.boundingBox()
  await page.keyboard.down('d')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.x > 700)
  await page.keyboard.up('d')
  const actor = await page.locator('#character').boundingBox(),
    button = await icon.boundingBox()
  expect(button.x).toBeGreaterThan(first.x + 80)
  expect(button.x).toBeGreaterThan(actor.x + actor.width * 0.7)
  expect(Math.abs(button.y + button.height / 2 - actor.y)).toBeLessThan(16)
  await icon.click()
  await expect(icon).toBeHidden()
  await expect(page.locator('dialog')).toBeHidden()
  expect(await page.evaluate(() => document.querySelector('hornet-character').sounds.enabled)).toBe(
    true,
  )
})
