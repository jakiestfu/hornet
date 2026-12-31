import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
  await page.route('**/drag.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
      <style>
        body{margin:0;height:3000px}
        main{position:absolute;top:420px;left:0;width:100%;height:2px;background:#ccc}
        a{position:absolute;top:145px;left:200px;width:200px;height:100px}
      </style>
      <a href="#clicked">A link</a><main data-silk-platform></main>
      <script defer src="/dist/hornet.js" data-hornet-bookmark></script>`,
    }),
  )
  await page.goto('/drag.html')
  await page.evaluate(() => {
    window.g = document.querySelector('hornet-character')
    window.hero = g.player
  })
  await page.waitForFunction(() => hero.grounded)
})

async function grab(page) {
  const box = await page.locator('#character').boundingBox()
  const x = Math.round(box.x + box.width * 0.6)
  const y = Math.round(box.y + box.height * 0.4)
  await page.mouse.move(x, y)
  await page.mouse.down()
  return { x, y }
}

test('a small movement still opens settings and keyboard activation works', async ({ page }) => {
  const { x, y } = await grab(page)
  await page.mouse.move(x + 2, y - 2)
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('#character').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('drag preserves the grip, drops onto a platform and releases gameplay input', async ({
  page,
}) => {
  const start = await page.locator('#character').boundingBox()
  const { x, y } = await grab(page)
  await page.mouse.move(300, 200)
  const trigger = page.locator('#character')
  await expect(trigger).toHaveCSS('cursor', 'grabbing')
  await page.waitForFunction(() => hero.carry && hero.x * g.scale < 310)
  const held = await trigger.boundingBox()
  expect(held.x - start.x).toBeCloseTo(300 - x, 1)
  expect(held.y - start.y).toBeCloseTo(200 - y, 1)
  await page.keyboard.press('Space')
  await page.mouse.up()
  await page.waitForFunction(() => !hero.carry && hero.grounded)
  await expect(page.getByRole('dialog')).not.toBeVisible()
  expect(page.url()).not.toContain('#clicked')
  expect(await page.evaluate(() => hero.y * g.scale)).toBeCloseTo(420)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => hero.vy < 0)
  await page.waitForFunction(() => hero.grounded)
  await trigger.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('holding near a page edge scrolls until the pointer moves back', async ({ page }) => {
  const { y } = await grab(page)
  await page.mouse.move(700, 755)
  await page.waitForFunction(() => scrollY > 350)
  await page.mouse.move(700, 355)
  await page.waitForFunction(() => hero.y * g.scale - scrollY < 500)
  const top = await page.evaluate(() => scrollY)
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
  expect(await page.evaluate(() => scrollY)).toBe(top)
  expect(await page.evaluate(() => hero.y * g.scale - scrollY)).toBeCloseTo(420 + 355 - y)
  await page.mouse.move(700, 5)
  await page.waitForFunction(() => scrollY === 0)
  await page.mouse.up()
  await page.waitForFunction(() => hero.grounded)
  expect(await page.evaluate(() => hero.y * g.scale)).toBeCloseTo(420)
})

test('losing focus or resetting cancels capture and movement', async ({ page }) => {
  for (const action of ['blur', 'reset']) {
    await grab(page)
    await page.mouse.move(850, 220)
    await page.waitForFunction(() => hero.carry)
    await page.evaluate((action) => {
      if (action === 'blur') window.dispatchEvent(new Event('blur'))
      else g.reset()
    }, action)
    await page.mouse.move(80, 110)
    await page.mouse.up()
    await page.waitForFunction(() => !hero.carry && hero.grounded)
    expect(await page.evaluate(() => hero.x * g.scale)).toBeGreaterThan(500)
    await expect(page.getByRole('dialog')).not.toBeVisible()
  }
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('moving a finger on Hornet drags, tapping after the drop opens settings', async ({
    page,
  }) => {
    const trigger = page.locator('#character')
    const box = await trigger.boundingBox()
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...touchPoints) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', { x: box.x + box.width / 2, y: box.y + box.height / 2 })
    await touch('touchMove', { x: 850, y: 220 })
    await page.waitForFunction(() => hero.pose === 'hang' && hero.x * g.scale > 840)
    await touch('touchEnd')
    await page.waitForFunction(() => hero.grounded)
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await trigger.tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})
