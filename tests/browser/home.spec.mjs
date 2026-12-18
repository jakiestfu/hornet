import { test, expect } from '@playwright/test'

test('play from the homepage, strike the title, restore and exit', async ({ page }) => {
  await page.goto('/')
  await page.locator('nav [data-controls]').click()
  await expect(page.locator('#moves')).toContainText('Silk Soar')
  await page.keyboard.press('Escape')
  await page.locator('#play').click()
  await page.waitForFunction(() => document.querySelector('hornet-character')?.player.grounded)
  await page.keyboard.press('j')
  const hidden = page.locator('#headline span[style*="visibility: hidden"]')
  await expect(hidden.first()).toBeAttached()
  await page.keyboard.press('r')
  await expect(hidden).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('hornet-character')).toHaveCount(0)
  await expect(page.locator('#play')).toHaveText('Play on this page')
  await expect(page.locator('#headline')).toContainText('websites.')
})
test('saved bookmark runs across origins, toggles off and restores original markup', async ({
  page,
}) => {
  await page.goto('/')
  const bookmark = await page.locator('#bookmark').getAttribute('href')
  expect(bookmark.startsWith('javascript:')).toBe(true)
  await page.route('https://jakiestfu.github.io/hornet/dist/hornet.js', (route) =>
    route.fulfill({ path: 'dist/hornet.js', contentType: 'text/javascript' }),
  )
  await page.route('http://another.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<main><h1>Title</h1><p>Hello Hornet</p><input value="test"></main>',
    }),
  )
  await page.goto('http://another.test/')
  const original = await page.locator('main').innerHTML()
  const launch = () =>
    page.evaluate((url) => {
      location.href = url
    }, bookmark)
  await launch()
  await expect(page.locator('hornet-character[data-hornet-bookmark]')).toHaveCount(1)
  await expect(page.locator('main p span')).toHaveCount(2)
  await launch()
  await expect(page.locator('hornet-character')).toHaveCount(0)
  expect(await page.locator('main').innerHTML()).toEqual(original)
  await launch()
  await expect(page.locator('hornet-character')).toHaveCount(1)
})
test('phone and tablet layouts keep the title and artwork apart', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const width of [320, 390, 480, 640, 768, 900, 1024]) {
    await page.setViewportSize({ width, height: 820 })
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
    const title = await page.locator('#target').boundingBox()
    const art = await page.locator('.art').boundingBox()
    expect(title.x + title.width <= art.x || title.y + title.height <= art.y).toBe(true)
  }
})

test('touch controls move and attack, then exit removes the overlay', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await page.locator('#play').tap()
    await page.waitForFunction(() => document.querySelector('hornet-character')?.player.grounded)
    await page.locator('[data-action="attack"]').tap()
    await expect(page.locator('#headline span[style*="visibility: hidden"]').first()).toBeAttached()
    await page.locator('#exit').tap()
    await expect(page.locator('#touch')).toBeHidden()
  } finally {
    await context.close()
  }
})
