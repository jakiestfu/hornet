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
  await page.keyboard.down('e')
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
  await page.evaluate(() => {
    const tops = g.world.platforms.filter((s) => s.imageEdge === 'top')
    const hole = Array.from({ length: 360 }, (_, i) => 100.5 + i).filter(
      (x) => !tops.some((s) => s.left * g.scale <= x && x <= s.right * g.scale),
    )
    if (!hole.length) throw Error('strike did not chip the top')
    place(hole[Math.floor(hole.length / 2)], 250)
  })
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(540)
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

test('drop from the top to the bottom, keep the bottom on reflow, then drop out', async ({
  page,
}) => {
  await page.evaluate(() => place(265, 250))
  await page.waitForFunction(() => m.grounded)
  await page.keyboard.down('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => m.grounded && Math.abs(m.y * g.scale - 540) < 0.1)
  await page.evaluate(() => {
    document.querySelector('main img').style.height = '249.5px'
    g.refresh()
  })
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(569.5)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => m.grounded && Math.abs(m.y * g.scale - 980) < 0.1)
})

for (const side of [-1, 1]) {
  test('climb the image and step onto its top, side ' + side, async ({ page }) => {
    const key = side === 1 ? 'd' : 'a'
    await page.evaluate((side) => place(side === 1 ? 56 : 504, 420), side)
    await page.keyboard.down(key)
    await page.waitForFunction((side) => m.wall === side, side)
    const x = await page.evaluate(() => {
      g.refresh()
      return (m.x + m.wall * 21) * g.scale
    })
    expect(x).toBeCloseTo(side === 1 ? 100 : 460)
    await page.keyboard.down('w')
    await page.keyboard.up(key)
    await page.waitForFunction(() => m.grounded && !m.wall)
    expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(320)
    const end = await page.evaluate(() => m.x * g.scale)
    expect(end).toBeGreaterThan(100)
    expect(end).toBeLessThan(460)
  })
}
test('the feet follow the painted crop and ignore padding and letterboxing', async ({ page }) => {
  const top = await page.evaluate(() => {
    const img = document.querySelector('main img')
    const crop = document.createElement('div')
    crop.style.cssText =
      'position:absolute;top:352.5px;left:115px;width:285px;height:160px;overflow:hidden'
    img.replaceWith(crop)
    crop.append(img)
    img.style.cssText = 'top:-32px;left:-15px'
    g.refresh()
    place(200, 240)
    return crop.getBoundingClientRect().top + scrollY
  })
  await page.waitForFunction(() => m.grounded)
  expect(await page.evaluate(() => m.y * g.scale)).toBeCloseTo(top)
  const bounds = await page.evaluate(() => {
    const img = document.querySelector('main img')
    img.parentElement.style.overflow = 'visible'
    img.style.cssText =
      'top:0;left:0;border:4px solid;padding:6px;object-fit:contain;width:120px;height:220px'
    g.refresh()
    const h = (120 * img.naturalHeight) / img.naturalWidth
    return [m.y * g.scale, img.getBoundingClientRect().top + scrollY + 10 + (220 - h) / 2]
  })
  expect(bounds[0]).toBeCloseTo(bounds[1])
})

for (const [kind, markup] of [
  ['letter', '<span id="edge">i</span>'],
  ['border', '<div id="edge" style="border-top:1px solid"></div>'],
  ['ledge', '<div id="edge" data-silk-platform></div>'],
  ['image', '<img id="edge" src="/demo/luna.svg">'],
]) {
  test(
    'a grazing pogo hits the isolated ' + kind + ' before the lower platform',
    async ({ page }) => {
      await page.route('**/graze.html', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><style>
      body{margin:0}#edge{position:absolute;left:450px;top:320px;font:16px/1 serif;width:7px;height:20px}
      #lower{position:absolute;left:300px;top:350px;width:350px;height:1px}
      </style><main>${markup}<div id="lower" data-silk-platform></div></main>
      <script defer src="/dist/hornet.js" data-hornet="main"></script>`,
        }),
      )
      await page.goto('/graze.html')
      await page.evaluate(async () => {
        const g = document.querySelector('hornet-character')
        const target = document.querySelector('#edge')
        if (target instanceof HTMLImageElement) await target.decode()
        g.shake.mode = 'off'
        g.refresh()
        const rect = (target.firstElementChild || target).getBoundingClientRect()
        window.events = []
        g.addEventListener('silk-action', ({ detail }) => {
          events.push(detail.action)
          if (detail.action !== 'pogo') return
          const hit = g.runtime.paint.contact
          window.gap = (hit.y + [35.5, 21.5, 14.5, 14.75][hit.frame]) * g.scale - rect.top
        })
        // At +60 vertically, the tip has traveled +75.5 horizontally. Put
        // the right edge 14 logical pixels behind that path.
        Object.assign(g.player, {
          grounded: false,
          entering: false,
          floating: false,
          x: rect.right / g.scale - 61.5,
          y: rect.top / g.scale - 60,
          vy: 0,
          face: 1,
        })
        g.input('down', true)
        g.input('attack', true)
      })
      await page.waitForFunction(() => window.gap !== undefined, null, { timeout: 3000 })
      expect(await page.evaluate(() => window.gap)).toBeCloseTo(0, 1)
      if (kind !== 'ledge')
        expect(await page.evaluate(() => events)).toContain(kind === 'letter' ? 'letter' : 'break')
    },
  )
}

test('performance mode clears flying debris and keeps inline and background damage', async ({
  page,
}) => {
  await page.waitForFunction(() => m.grounded)
  await page.locator('#character').click()
  const mode = page.getByRole('checkbox', { name: 'Performance mode' })
  await expect(mode).not.toBeChecked()
  const chips = page.locator('body > [data-silk-fragment]')
  const strike = (x, y) =>
    page.evaluate(
      ([x, y]) => {
        g.dispatchEvent(new CustomEvent('silk-action', { detail: { action: 'attack' } }))
        g.dispatchEvent(
          new CustomEvent('silk-strike', {
            detail: { x, y, dx: 1, dy: 0, radius: 40, impact() {} },
          }),
        )
      },
      [x, y],
    )
  await page.evaluate(() => scrollTo(0, 0))
  await strike(150, 450)
  await expect(chips.first()).toBeAttached()
  await mode.check()
  await expect(chips).toHaveCount(0)
  await strike(300, 321)
  await strike(950, 440)
  await expect(page.locator('main img')).toHaveCSS('clip-path', /^polygon/)
  expect(
    await page.evaluate(() => g.world.platforms.filter((p) => p.imageEdge === 'top').length),
  ).toBe(2)
  await expect(page.locator('.photo > span')).toHaveCSS('clip-path', /^polygon/)
  await expect(chips).toHaveCount(0)
  await mode.uncheck()
  await strike(390, 470)
  await expect(chips.first()).toBeAttached()
})

test('image strikes patch only the cut edges and debris loads leave the terrain cached', async ({
  page,
}) => {
  await page.evaluate(async () => {
    // The bookmarklet listens for image loads on the whole body, including shards.
    g.remove()
    window.g = document.createElement('hornet-character')
    g.setAttribute('data-hornet-bookmark', '')
    g.setAttribute('playground', 'body')
    document.body.append(g)
    g.paused = true
    scrollTo(0, 0)
    // Let the initial image load and ResizeObserver deliveries settle.
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
    g.refresh()
    window.before = g.world
    const strike = (x, y) => {
      g.dispatchEvent(new CustomEvent('silk-action', { detail: { action: 'attack' } }))
      g.dispatchEvent(
        new CustomEvent('silk-strike', { detail: { x, y, dx: 1, dy: 0, radius: 40, impact() {} } }),
      )
    }
    const random = Math.random
    Math.random = () => 0.5
    strike(240, 321)
    strike(102, 450)
    Math.random = random
  })
  await page.evaluate(async () => {
    const chips = [...document.querySelectorAll('img[data-silk-fragment]')]
    if (!chips.length) throw Error('Expected textured shards')
    await Promise.all(chips.map((chip) => chip.decode()))
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
  })
  const result = await page.evaluate(() => {
    const cached = g.world
    const tops = cached.platforms.filter((p) => p.imageEdge === 'top')
    const sides = cached.walls.filter((w) => w.side === 1)
    g.refresh()
    return {
      reused: before === cached,
      platforms: tops.length,
      sides: sides.length,
      edges: [cached.platforms, cached.walls],
      measured: [g.world.platforms, g.world.walls],
    }
  })
  expect(result.reused).toBe(true)
  expect(result.platforms).toBe(2)
  expect(result.sides).toBe(2)
  expect(result.edges).toEqual(result.measured)
  await page.evaluate(() => g.restore())
  await expect(page.locator('img[data-silk-fragment]')).toHaveCount(0)
})
