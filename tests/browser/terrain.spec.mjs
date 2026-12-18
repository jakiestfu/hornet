import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
  await page.route('**/terrain.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <style>
      body{margin:0;background:white}
      main{height:980px}
      img,.photo{width:360px;height:220px;position:absolute;top:320px}
      img{left:100px}
      .photo{right:100px;background:url('/demo/luna.svg') center/cover no-repeat}
      .tint{position:absolute;width:100%;height:60px;top:600px;background:#fafafa}
      footer{height:220px;position:relative}
      footer div{position:absolute;inset:0;background:rgb(232,48,70)}
    </style>
    <main><img src="/demo/luna.svg"><div class="photo"><a href="#test">Link</a></div><div class="tint"></div></main>
    <footer><div></div></footer>
    <script defer src="/dist/hornet.js" data-hornet="main"></script>`,
    }),
  )
  await page.goto('/terrain.html')
  await page.evaluate(async () => {
    await document.querySelector('img').decode()
    window.g = document.querySelector('hornet-character')
    window.m = g.player
    g.shake.mode = 'off'
    g.refresh()
    window.place = (x, y) =>
      Object.assign(m, {
        x: x / g.scale,
        y: y / g.scale,
        entering: false,
        floating: false,
        grounded: false,
        vy: 0,
        face: 1,
      })
  })
})

test('the automatic entrance lands at a contrasting footer outside main and can drop through', async ({
  page,
}) => {
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(980)
  await page.keyboard.down('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => m.grounded && m.y === g.world.height)
  await page.keyboard.press('e')
  await page.waitForFunction(() => m.cast?.kind === 'soar')
  expect(await page.evaluate(() => m.cast.ceiling * g.scale)).toBeCloseTo(980)
})

test('an inline image supports jumping, loses chipped edges and restores its platform', async ({
  page,
}) => {
  await page.evaluate(() => place(240, 250))
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(320)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => m.vy < 0)
  await page.keyboard.up('Space')
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(320)
  await page.evaluate(() => {
    place(130, 365)
    g.input('attack', true)
    g.input('attack', false)
  })
  await expect(page.locator('main img')).toHaveCSS('clip-path', /^polygon/)
  await page.evaluate(() => place(190, 250))
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(980)
  await page.evaluate(() => {
    g.restore()
    place(190, 250)
  })
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(320)
})

test('a CSS image breaks separately from its contents and never catches a dive', async ({
  page,
}) => {
  await page.evaluate(() => {
    place(880, 280)
    window.actions = []
    g.addEventListener('silk-action', ({ detail }) => actions.push(detail.action))
    g.input('down', true)
    g.input('attack', true)
    g.input('attack', false)
  })
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(980)
  expect(await page.evaluate(() => actions)).not.toContain('pogo')
  const photo = page.locator('.photo')
  await expect(photo).toHaveCSS('background-image', 'none')
  await expect(photo.locator('span[aria-hidden]')).toHaveCSS('clip-path', /^polygon/)
  await expect(photo.locator('a')).toBeVisible()
  await page.evaluate(() => g.restore())
  await expect(photo).toHaveCSS('background-image', /luna.svg/)
  await expect(photo.locator('span[aria-hidden]')).toHaveCount(0)
})
