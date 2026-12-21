import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
})

async function expectLanding(page) {
  await page.waitForFunction(() => document.querySelector('hornet-character')?.player.grounded)
  const ledge = await page.locator('.landing .start').boundingBox()
  const [x, y] = await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    return [game.player.x * game.scale, game.player.y * game.scale - scrollY]
  })
  expect(x).toBeCloseTo(ledge.x + ledge.width / 2, 1)
  expect(y).toBeCloseTo(ledge.y, 1)
  expect(y).toBeLessThan(page.viewportSize().height)
}

test('Docs opens a playable guide, lets Hornet slash the title and repairs it on reset', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Docs' }).click()
  await expect(page).toHaveURL(/\/docs\/$/)
  await expect(page.locator('h1')).toHaveText('Documentation.')
  await expectLanding(page)
  await page.keyboard.down('a')
  await page.waitForFunction(
    () => {
      const game = document.querySelector('hornet-character')
      return (
        game.player.x * game.scale <
        document.querySelector('h1 .dot').getBoundingClientRect().right + 42
      )
    },
    undefined,
    { timeout: 3500 },
  )
  await page.keyboard.up('a')
  await page.keyboard.press('j')
  const removed = page.locator('h1 span[style*="visibility: hidden"]')
  await expect(removed.first()).toBeAttached()
  await page.locator('#reset').click()
  await expect(removed).toHaveCount(0)
  await expectLanding(page)
  await page.getByRole('button', { name: 'Open controls' }).click()
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('hornet-character')).toHaveJSProperty('paused', false)
  await page.keyboard.down('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(
    () => {
      const game = document.querySelector('hornet-character')
      return (
        game.player.y * game.scale - scrollY >
        document.querySelector('.landing').getBoundingClientRect().bottom + 10
      )
    },
    undefined,
    { timeout: 3000 },
  )
  await page.keyboard.up('s')
})

test('direct section links land on the requested chapter and code copies intact', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/docs/#embed')
  await expect(page.locator('.chapters [aria-current]')).toHaveText('Embed')
  const heading = page.locator('#embed')
  await expect(heading).toBeInViewport()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const game = document.querySelector('hornet-character')
        return Math.abs(
          game.player.y * game.scale -
            scrollY -
            document.getElementById('embed').getBoundingClientRect().top,
        )
      }),
    )
    .toBeLessThan(1)
  const example = page.locator('.example').first()
  await example.getByRole('button', { name: 'Copy' }).click()
  await expect(example.getByRole('button')).toHaveText('Copied')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(await example.locator('pre').textContent())
  expect(copied).toContain('data-hornet="main"')
  await page.locator('.chapters a[href="#sound"]').click()
  await expect(page.locator('#sound')).toBeInViewport()
  await page.locator('#reset').click()
  await expect(page).toHaveURL(/\/docs\/$/)
  await expectLanding(page)
})

test('mobile docs fit the viewport with an accessible chapter selector', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 730 })
  await page.goto('/docs/')
  await expectLanding(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.getByRole('combobox', { name: 'Jump to section' }).selectOption('development')
  await expect(page.locator('#development')).toBeInViewport()
  await expect(page.locator('#character')).toBeInViewport()
})
