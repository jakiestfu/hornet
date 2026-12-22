import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const { description, version } = JSON.parse(await readFile('package.json', 'utf8'))

// These scenarios drive keyboard input. Keep live hardware from steering the actor.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
})

test('the homepage, README and browser extensions share the package description', async ({
  page,
}) => {
  expect(await readFile('README.md', 'utf8')).toContain(description)
  for (const browser of ['chromium', 'firefox']) {
    const manifest = JSON.parse(await readFile(`dist/extension/${browser}/manifest.json`, 'utf8'))
    expect(manifest.description).toBe(description)
  }
  await page.goto('/')
  await expect(page).toHaveTitle('hornet.ts | ' + description)
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', description)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    'content',
    description,
  )
  await expect(page.locator('h1')).toHaveText(description + '.')
})

test('full-page sparks stay behind the site, dim on docs and respect reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const url of ['/', '/docs/#embed']) {
    await page.goto(url)
    const sky = page.locator('canvas.sparks')
    await expect(sky).toHaveAttribute('data-speed', '0.5')
    await expect(sky).toHaveCSS('pointer-events', 'none')
    await expect(sky).toHaveCSS('opacity', url === '/' ? '1' : '0.24')
    expect(await sky.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() })
    const sample = () =>
      sky.evaluate((canvas) => {
        const ctx = canvas.getContext('2d')
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        let sum = 0
        for (let i = 3; i < data.length; i += 4) sum += data[i]
        return sum
      })
    const first = await sample()
    expect(first).toBeGreaterThan(0)
    expect(await sample()).toBe(first)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(sample).not.toBe(first)
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  await page.goto('/article.html')
  await expect(page.locator('canvas.sparks')).toHaveCount(0)
})

test('the spark toggle stays in view and remembers pause without stopping Hornet', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const pause = page.getByRole('button', { name: 'Pause background animation' })
  const resume = page.getByRole('button', { name: 'Resume background animation' })
  const sample = () => page.locator('canvas.sparks').evaluate((canvas) => canvas.toDataURL())
  await pause.click()
  const frozen = await sample()
  await page.keyboard.down('d')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.vx > 0)
  await page.keyboard.up('d')
  expect((await sample()) === frozen).toBe(true)
  await page.reload()
  await expect(resume).toBeVisible()
  await page.getByRole('link', { name: 'Docs', exact: true }).click()
  await expect(page).toHaveURL(/\/docs\/$/)
  await expect(resume).toBeInViewport()
  const position = await resume.boundingBox()
  await page.locator('body > footer').scrollIntoViewIfNeeded()
  expect(await resume.boundingBox()).toEqual(position)
  await resume.click()
  const active = await sample()
  await expect.poll(async () => (await sample()) !== active).toBe(true)
  await page.reload()
  await expect(pause).toBeVisible()
})

test('Hornet floats onto the centered platform without a click, and restarts there', async ({
  page,
}) => {
  await page.goto('/')
  const state = () =>
    page.evaluate(() => {
      const game = document.querySelector('hornet-character')
      return {
        x: game.player.x * game.scale,
        y: game.player.y * game.scale,
        floating: game.player.floating,
      }
    })
  expect((await state()).floating).toBe(true)
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  const ledge = await page.locator('.start').boundingBox()
  const landed = await state()
  expect(landed.y).toBeCloseTo(ledge.y, 1)
  expect(landed.x).toBeCloseTo(ledge.x + ledge.width / 2, 1)
  await page.keyboard.down('d')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.vx > 0)
  await page.keyboard.up('d')
  await page.locator('#reset').click()
  expect((await state()).floating).toBe(true)
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  expect(await state()).toEqual(landed)
})

test('dropping through the landing platform reaches the bottom of the page, including the footer', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await page.keyboard.down('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => {
    const game = document.querySelector('hornet-character')
    return game.player.grounded && game.player.y === game.world.height
  })
  await page.keyboard.up('s')
  const feet = () =>
    page.evaluate(() => {
      const game = document.querySelector('hornet-character')
      return game.player.y * game.scale - scrollY
    })
  expect(await feet()).toBeCloseTo(page.viewportSize().height, 1)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(feet).toBeCloseTo(844, 1)
})

test('the footer credit and link text break and reset on both site pages', async ({ page }) => {
  for (const path of ['/', '/docs/']) {
    await page.goto(path)
    await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
    const footer = page.locator('body > footer')
    await footer.scrollIntoViewIfNeeded()
    const credit = footer.locator(':scope > span')
    const link = footer.locator('a:last-child')
    // Glyph spans can round individual advances to a fraction of a CSS pixel.
    const width = (el) => el.offsetWidth
    const originalWidth = await link.evaluate(width)
    for (const target of [credit, link]) {
      await target.evaluate((el) => {
        const game = document.querySelector('hornet-character')
        game.shake.mode = 'off'
        const r = el.getBoundingClientRect()
        Object.assign(game.player, {
          x: (r.left + r.width / 2) / game.scale - 53,
          y: game.world.height,
          face: 1,
          grounded: true,
        })
      })
      await expect(target).toBeInViewport()
      await page.keyboard.press('j')
      await expect(target.locator('span[style*="visibility: hidden"]').first()).toBeAttached()
      await page.waitForFunction(
        () => document.querySelector('hornet-character').player.attackCooldown <= 0,
      )
    }
    expect(await link.evaluate(width)).toBe(originalWidth)
    await page.keyboard.press('r')
    await expect(footer.locator('span[style*="visibility: hidden"]')).toHaveCount(0)
    await expect(footer.getByRole('link', { name: 'Buy Silksong' })).toHaveAttribute(
      'href',
      /store\.steampowered\.com/,
    )
    await expect(page.locator('header nav a:first-child span')).toHaveCount(0)
  }
})

test('Silk Soar latches to the underside from below, then clears the ledge on an open path', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await page.evaluate(() => {
    window.game = document.querySelector('hornet-character')
    window.tips = []
    window.audioAtContact = []
    const bank = game.sounds
    window.cueName = (node) => [...bank.buffers].find(([, buffer]) => buffer === node.buffer)?.[0]
    window.stopped = []
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (...args) {
      stopped.push(cueName(this))
      return stop.apply(this, args)
    }
    game.addEventListener('silk-action', ({ detail }) => {
      if (detail.action === 'soarHit') {
        tips.push(game.player.cast.tip.y * game.scale)
        audioAtContact.push(
          [...bank.active].map(cueName).filter((k) => k?.startsWith('hornet_superjump')),
        )
      }
    })
  })
  const ledge = await page.locator('.start').boundingBox()
  await page.keyboard.down('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => game.player.grounded && game.player.y === game.world.height)
  await page.keyboard.down('e')
  await page.waitForFunction(() => game.player.cast?.age >= 0.65)
  expect(await page.evaluate(() => tips.length)).toBe(0)
  await page.waitForFunction(() => tips.length === 1, null, { timeout: 2500 })
  await page.keyboard.up('e')
  await page.keyboard.up('s')
  expect(await page.evaluate(() => tips[0])).toBeCloseTo(ledge.y + ledge.height, 1)
  await page.waitForFunction(() => game.player.grounded)
  await page.evaluate(() => {
    game.player.x = 30
  })
  await page.keyboard.down('s')
  await page.keyboard.down('e')
  await page.waitForFunction(() => game.player.cast?.age >= 1)
  await page.keyboard.up('e')
  await page.keyboard.up('s')
  await page.waitForFunction(() => tips.length === 2)
  expect(await page.evaluate(() => tips[1])).toBe(0)
  expect(await page.evaluate(() => audioAtContact)).toEqual([
    ['hornet_superjump_pt_5_needle_impact_2d'],
    ['hornet_superjump_pt_5_needle_impact_2d_distant'],
  ])
  expect(await page.evaluate(() => stopped)).toContain('hornet_superjump_pt_4_throw')
})

test('a dive stops at the first letter, plays one tink and bounces once', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await document.fonts.ready
    const game = document.querySelector('hornet-character')
    game.shake.mode = 'off'
    const word = document.querySelector('#headline > span')
    const rect = word.getBoundingClientRect()
    window.events = []
    game.addEventListener('silk-action', ({ detail }) => {
      events.push(detail.action)
      if (detail.action === 'pogo') {
        const contact = game.runtime.paint.contact
        window.hitY = (contact.y + [35.5, 21.5, 14.5, 14.75][contact.frame]) * game.scale
      }
    })
    Object.assign(game.player, {
      entering: false,
      floating: false,
      grounded: false,
      x: (rect.left + rect.width * 0.5) / game.scale - 70,
      y: rect.top / game.scale - 60,
      vy: 0,
      face: 1,
    })
    game.input('down', true)
    game.input('attack', true)
  })
  const hidden = page.locator('#headline span[style*="visibility: hidden"]')
  await page.waitForFunction(() => events.includes('pogo'), null, { timeout: 3000 })
  await expect(hidden).toHaveCount(1)
  expect(
    await page.evaluate(() => events.filter((e) => ['letter', 'break', 'pogo'].includes(e))),
  ).toEqual(['letter', 'pogo'])
  expect(await page.evaluate(() => hitY)).toBeCloseTo(
    await hidden.evaluate((el) => el.getBoundingClientRect().top),
    1,
  )
  await page.keyboard.press('r')
  await expect(hidden).toHaveCount(0)
})

test('guide dialogs pause the game, support deep links and resume on close', async ({ page }) => {
  await page.goto('/#install')
  await expect(page.locator('#install')).toBeVisible()
  for (const id of ['install', 'embed']) {
    if (id !== 'install') await page.locator('[data-dialog="' + id + '"]').click()
    await expect(page.locator('#' + id)).toBeVisible()
    await expect(page.locator('hornet-character')).toHaveJSProperty('paused', true)
    await page.keyboard.press('Escape')
    await expect(page.locator('hornet-character')).toHaveJSProperty('paused', false)
  }
})

test('the navbar opens the Controls tab in Hornet’s modal and returns input to the game', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  const hero = page.locator('hornet-character')
  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(hero.locator('dialog #controls')).toBeFocused()
  await expect(hero.locator('#controls')).toHaveAttribute('aria-selected', 'true')
  await expect(hero.locator('#diagram')).toBeVisible()
  await expect(hero).toHaveJSProperty('paused', true)
  await page.keyboard.press('ArrowLeft')
  await expect(hero.locator('#config')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(hero).toHaveJSProperty('paused', false)
  await page.keyboard.down('d')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.vx > 0)
  await page.keyboard.up('d')
  await hero.locator('#character').click()
  await expect(hero.locator('#options')).toHaveAttribute('aria-selected', 'true')
})

test('Controls can widen for a diagram and switch to a complete list on a phone', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await page.locator('[data-dialog=moves]').click()
  const diagram = page.locator('#diagram')
  const surface = page.locator('#surface')
  await expect(diagram).toBeVisible()
  const moves = page.locator('#move-list')
  await expect(moves).toBeHidden()
  await expect(moves.locator('svg')).toHaveCount(0)
  const wide = await surface.boundingBox()
  expect(wide.width).toBeGreaterThan(500)
  const actor = await page.locator('#character').boundingBox()
  expect(wide.x >= actor.x + actor.width || wide.x + wide.width <= actor.x).toBe(true)
  await page.getByRole('button', { name: 'Move list' }).click()
  await expect(diagram).toBeHidden()
  await expect(moves).toBeVisible()
  await expect(moves).toContainText('Silk Soar')
  await page.getByRole('button', { name: 'Diagram' }).click()
  await expect(diagram).toBeVisible()
  await expect(moves).toBeHidden()
  await page.locator('#options').click()
  expect((await surface.boundingBox()).width).toBeLessThan(wide.width)
  await page.locator('#controls').click()
  await page.setViewportSize({ width: 375, height: 710 })
  await expect(diagram).toBeHidden()
  await expect(page.locator('#switch-view')).toBeHidden()
  await expect(page.locator('#bindings dl [data-input=ShiftLeft]')).toBeVisible()
  await expect(page.locator('#bindings dl [data-input=KeyT]')).toBeVisible()
  expect(await page.locator('#panel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.setViewportSize({ width: 1350, height: 800 })
  await expect(diagram).toBeVisible()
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
      body: '<main style="margin-top:150px"><h1>Title</h1><p>Hello Hornet</p><input value="test"></main>',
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
  // Live sites keep their own text nodes until the first hit.
  expect(await page.locator('main').innerHTML()).toEqual(original)
  await expect
    .poll(() => page.locator('hornet-character').evaluate((g) => g.world.platforms.length))
    .toBeGreaterThan(0)
  await launch()
  await expect(page.locator('hornet-character')).toHaveCount(0)
  expect(await page.locator('main').innerHTML()).toEqual(original)
  await launch()
  await expect(page.locator('hornet-character')).toHaveCount(1)
})

test('the footer mirrors the header blur on the homepage and docs', async ({ page }) => {
  for (const path of ['/', '/docs/']) {
    await page.goto(path)
    const footer = page.locator('body > footer')
    await footer.scrollIntoViewIfNeeded()
    await expect(footer).toHaveCSS('border-top-width', '0px')
    await expect(footer).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    const layers = footer.locator('.nav-blur > div')
    await expect(layers).toHaveCount(6)
    const radii = (nodes) => nodes.map((node) => getComputedStyle(node).backdropFilter)
    expect(await layers.evaluateAll(radii)).toEqual(
      await page.locator('header .nav-blur > div').evaluateAll(radii),
    )
    await expect(layers.first()).toHaveCSS('pointer-events', 'none')
    // The camera can scroll during the entrance. Read both boxes in the same frame.
    const { blur, bar } = await footer.evaluate((el) => ({
      blur: el.querySelector('.nav-blur > div').getBoundingClientRect().toJSON(),
      bar: el.getBoundingClientRect().toJSON(),
    }))
    expect(blur.y).toBeLessThan(bar.y)
    expect(blur.y + blur.height).toBeCloseTo(bar.y + bar.height, 1)
  }
})

test('the fixed navbar blurs the hero as it scrolls underneath', async ({ page }) => {
  await page.goto('/')
  const header = page.locator('header')
  await expect(header).toHaveCSS('position', 'fixed')
  await expect(header).toHaveCSS('border-bottom-width', '0px')
  await expect(header.locator('.brand')).toHaveText('hornet.ts v' + version)
  await expect(header.locator('img')).toHaveCount(0)
  const layers = header.locator('.nav-blur > div')
  await expect(layers).toHaveCount(6)
  expect(
    await layers.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backdropFilter)),
  ).toEqual(['blur(0.75px)', 'blur(1.5px)', 'blur(3px)', 'blur(6px)', 'blur(12px)', 'blur(24px)'])
  await expect(layers.first()).toHaveCSS('mask-image', /linear-gradient/)
  await expect(layers.first()).toHaveCSS('pointer-events', 'none')
  await expect(header).toHaveCSS('background-image', 'none')
  expect(
    await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage),
  ).toBe('none')
  // The demo normally fits one screen. Give the hero room to scroll.
  await page.evaluate(() => {
    document.querySelector('hornet-character').paused = true
    document.body.style.overflow = 'visible'
    document.body.style.height = '200vh'
    window.scrollTo(0, 180)
  })
  expect((await header.boundingBox()).y).toBe(0)
  expect(await page.evaluate(() => scrollY)).toBe(180)
})

test('settings keep the six blur levels with the tint disabled', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    game.style.setProperty('--hornet-dialog-tint', 'transparent')
    game.panel.open()
  })
  const surface = page.locator('hornet-character #surface')
  await expect(surface.locator('#title')).toHaveText('hornet.ts v' + version)
  const glass = surface.locator('.blur-stack > div')
  await expect(glass).toHaveCount(6)
  expect(await surface.evaluate((el) => getComputedStyle(el, '::before').backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  )
  await expect(glass.last()).toHaveCSS('backdrop-filter', 'blur(24px)')
  await expect(glass.first()).toHaveCSS('backdrop-filter', 'blur(0.75px)')
  await page.keyboard.press('Escape')
  await expect(surface).toBeHidden()
})

test('desktop, phone and tablet layouts fit the viewport', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [768, 520],
    [760, 600],
    [820, 1000],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1280, 720],
    [1600, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    expect(
      await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
      ]),
    ).toEqual([width, height])
    const headline = await page.locator('h1').boundingBox()
    expect(headline.width).toBeLessThan(width)
    const header = await page.locator('header').boundingBox()
    expect(headline.y).toBeGreaterThan(header.height)
    const logo = await page.locator('.brand small').boundingBox()
    const docs = await page.getByRole('link', { name: 'Docs', exact: true }).boundingBox()
    expect(logo.x + logo.width + 8).toBeLessThanOrEqual(docs.x)
    await expect(page.locator('.keys, .hint, .out, #arrow, main kbd')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeVisible()
    const ledge = await page.locator('.start').boundingBox()
    const buttons = await page.locator('.hero .actions').boundingBox()
    const clearance = await page.evaluate(() => {
      const game = document.querySelector('hornet-character')
      game.refresh()
      return game.scale
    })
    const toggle = await page.locator('.spark-toggle').boundingBox()
    const buy = await page.locator('body > footer a:last-child').boundingBox()
    expect(buy.x + buy.width).toBeLessThan(toggle.x)
    expect(ledge.width).toBeGreaterThanOrEqual(Math.min(0.45 * width, 620))
    const center = ledge.x + ledge.width / 2
    expect(center).toBeCloseTo(width / 2, 1)
    expect(headline.x + headline.width / 2).toBeCloseTo(center, 1)
    expect(headline.y + headline.height).toBeLessThan(ledge.y - 115 * clearance)
    expect(buttons.x + buttons.width / 2).toBeCloseTo(center, 1)
    expect(buttons.y).toBeGreaterThan(ledge.y)
    expect(buttons.y + buttons.height).toBeLessThan(
      (await page.locator('body > footer').boundingBox()).y,
    )
  }
})
test('touch controls can launch a jump and a slash after the automatic landing', async ({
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
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
    )
    await page.goto('/')
    await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
    await page.evaluate(() => {
      window.events = []
      document
        .querySelector('hornet-character')
        .addEventListener('silk-action', (e) => events.push(e.detail.action))
    })
    await expect(page.locator('#touch')).toBeHidden()
    await page.locator('[data-dialog="moves"]').tap()
    await page.getByRole('button', { name: 'Show touch controls' }).tap()
    await expect(page.locator('hornet-character')).toHaveJSProperty('paused', false)
    await page.locator('[data-action="jump"]').tap()
    await page.locator('[data-action="attack"]').tap()
    await page.waitForFunction(() => events.includes('jump') && events.includes('attack'), null, {
      timeout: 2000,
    })
    await page.reload()
    await expect(page.locator('#touch')).toBeVisible()
    await page.locator('[data-dialog="moves"]').tap()
    await page.getByRole('button', { name: 'Hide touch controls' }).tap()
    await page.reload()
    await expect(page.locator('#toggle-touch')).toBeAttached()
    await expect(page.locator('#touch')).toBeHidden()
  } finally {
    await context.close()
  }
})

test('a pogo rebounds from the center divider with the tip at its upper edge', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    game.shake.mode = 'off'
    window.bounces = []
    game.addEventListener('silk-action', ({ detail }) => {
      if (detail.action !== 'pogo') return
      const contact = game.runtime.paint.contact
      bounces.push((contact.y + [35.5, 21.5, 14.5, 14.75][contact.frame]) * game.scale)
    })
  })
  await page.keyboard.down('Space')
  await page.waitForFunction(
    () =>
      document.querySelector('hornet-character').player.jumpAge > 0.08 &&
      !document.querySelector('hornet-character').player.grounded,
  )
  await page.keyboard.up('Space')
  await page.keyboard.down('s')
  await page.keyboard.press('j')
  await page.waitForFunction(() => bounces.length === 1, null, { timeout: 2000 })
  expect(await page.evaluate(() => bounces[0])).toBeCloseTo(
    (await page.locator('.start').boundingBox()).y,
    1,
  )
  await page.keyboard.up('s')
})
test('the homepage centers the playable character without a separate illustration', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('hornet-character').player.grounded)
  await expect(page.locator('main img, main [role="img"]')).toHaveCount(0)
  const ledge = await page.locator('.start').boundingBox()
  const { width, height } = page.viewportSize()
  expect(ledge.x + ledge.width / 2).toBeCloseTo(width / 2, 1)
  expect(Math.abs(ledge.y - height / 2)).toBeLessThan(height * 0.1)
  await expect(page.locator('main p')).toBeVisible()
})
