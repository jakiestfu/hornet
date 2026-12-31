import { test, expect } from '@playwright/test'

// The post, late comments and related links occupy separate component trees.
// A fixed left rail and the right side rule use different coordinate systems.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'getGamepads', { value: () => [] }),
  )
  await page.route('**/thread.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <style>
    body{background:#121719;color:white;font:18px/1.5 system-ui;margin:0;height:2400px}
    main{width:560px;margin:150px auto}
    a{color:#87c5ff}
    nav{position:fixed;top:56px;left:0;width:270px;bottom:0;border-right:2px solid #858585;overflow:auto}
    nav a{display:block;margin:130px 20px}
    aside{position:absolute;top:180px;right:0;width:300px;height:1200px;border-left:2px solid gray}
    aside a {display:block;margin:25px}
    hr{border:0;border-bottom:1px solid gray;overflow:hidden}
    </style>
    <nav><a href="#home">Home feed</a><a href="#popular">Popular</a></nav>
    <main><article><h1>Hornet on the web</h1><p>Try climbing up the edge of a sidebar.</p></article>
    <thread-comments></thread-comments>
    <p data-silk-protect>Protected text</p><div contenteditable>Leave my draft alone</div></main>
    <aside><hr><a id="related" href="#related">Related posts</a><hr></aside>
    <script>
    window.comments=document.querySelector('thread-comments').attachShadow({mode:'open'})
    comments.innerHTML='<p>First comment</p>'
    window.savedLink=document.querySelector('#related').firstChild
    window.original=document.body.innerHTML
    </script>
    <script defer src="/dist/hornet.js" data-hornet-bookmark></script>`,
    }),
  )
  await page.goto('/thread.html')
  await page.evaluate(() => {
    const g = (window.game = document.querySelector('hornet-character'))
    const p = (window.hero = g.player)
    g.shake.mode = 'off'
    window.events = []
    g.addEventListener('silk-action', ({ detail }) => events.push(detail.action))
    window.place = (x, y, face = 1) => {
      p.reset(g.world)
      Object.assign(p, {
        x: x / g.scale,
        y: y / g.scale,
        face,
        entering: false,
        floating: false,
        grounded: false,
        vy: 0,
      })
    }
    window.strike = (x, y) => {
      place(x - 53 * g.scale, y + 49 * g.scale)
      g.input('attack', true)
      g.input('attack', false)
    }
  })
})

test('debug outlines report real surfaces and targets without mutating the page', async ({
  page,
}) => {
  await page.waitForFunction(() => hero.grounded)
  await page.locator('#character').click()
  const debug = page.getByRole('checkbox', { name: 'Debug hitboxes' })
  await expect(debug).not.toBeChecked()
  await debug.check()
  await expect(page.locator('#debug-legend')).toContainText('Breakable')
  await page.keyboard.press('Escape')
  const colors = () =>
    page.evaluate(() => {
      const c = game.runtime.canvas
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      const colors = new Set()
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 3] > 100) colors.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])
      return [0xb47aff, 0x35e892, 0x32e9ff, 0xffba3b].map((n) =>
        [...colors].some((c) =>
          [0, 8, 16].every((k) => Math.abs(((c >> k) & 255) - ((n >> k) & 255)) < 3),
        ),
      )
    })
  await expect.poll(colors).toEqual([true, true, true, true])
  await expect(page.locator('aside a span')).toHaveCount(0)
  await page.locator('#character').click()
  await debug.uncheck()
  await page.keyboard.press('Escape')
  await expect.poll(colors).toEqual([false, false, false, false])
})
test('striking a sidebar link removes support and preserves the link and original text node on toggle', async ({
  page,
}) => {
  const link = page.locator('#related')
  const supported = () =>
    link.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const r = range.getBoundingClientRect()
      const x = (r.left + r.width / 2) / game.scale
      return game.world.platforms.some(
        (p) => p.left <= x && x <= p.right && Math.abs(p.top * game.scale - r.top) < 2,
      )
    })
  expect(await supported()).toBe(true)
  await link.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const r = range.getBoundingClientRect()
    strike(r.left + r.width / 2, r.top + r.height / 2)
  })
  await expect(link.locator('span[style*="visibility: hidden"]').first()).toBeAttached()
  await expect.poll(supported).toBe(false)
  await expect(link).toHaveAttribute('href', '#related')
  await expect(page.locator('main [contenteditable] span, [data-silk-protect] span')).toHaveCount(0)
  await page.evaluate(() => game.remove())
  expect(
    await page.evaluate(() => savedLink === document.querySelector('#related').firstChild),
  ).toBe(true)
  await expect(link).toHaveText('Related posts')
})
test('late comments in open shadow roots can be hit, restored and removed', async ({ page }) => {
  await page.evaluate(() => {
    const p = document.createElement('p')
    p.id = 'reply'
    p.textContent = 'New reply'
    comments.append(p)
  })
  await page.waitForFunction(() =>
    game.world.platforms.some(
      (p) =>
        Math.abs(
          p.top * game.scale - comments.querySelector('#reply').getBoundingClientRect().top,
        ) < 6,
    ),
  )
  await page.locator('#reply').evaluate((el) => {
    const r = el.getBoundingClientRect()
    strike(r.left + 30, r.top + 8)
  })
  await expect(page.locator('#reply span[style*="visibility: hidden"]').first()).toBeAttached()
  await page.waitForFunction(() => !hero.attackTime)
  await page.evaluate(() => game.restore())
  await expect(page.locator('#reply span[style*="visibility: hidden"]')).toHaveCount(0)
  await page.evaluate(() => game.remove())
  await expect(page.locator('#reply span')).toHaveCount(0)
})
test('fixed sidebar supports climbing after scrolling and a slash cuts through its collision and paint', async ({
  page,
}) => {
  await page.evaluate(() => {
    game.paused = true
    scrollTo(0, 900)
  })
  await page.waitForFunction(() =>
    game.world.walls.some((w) => w.top * game.scale > 900 && w.side === -1),
  )
  await page.evaluate(() => {
    place(300, scrollY + 400, -1)
    game.paused = false
    game.input('left', true)
    game.input('up', true)
  })
  await page.waitForFunction(() => hero.wall === -1 && hero.vy < 0, null, { timeout: 2000 })
  await page.evaluate(() => {
    game.input('left', false)
    game.input('up', false)
    strike(271, scrollY + 330)
  })
  await page.waitForFunction(() => events.includes('break'), null, { timeout: 2000 })
  await expect(page.locator('body > nav')).toHaveCSS('mask-image', /linear-gradient/)
  expect(await page.evaluate(() => game.world.walls.filter((w) => w.side === -1).length)).toBe(2)
  await page.evaluate(() => game.remove())
  await expect(page.locator('body > nav')).not.toHaveAttribute('style')
})
test('a clipped horizontal rule catches a landing and can be chipped and repaired', async ({
  page,
}) => {
  const hr = page.locator('hr').last()
  await hr.evaluate((el) => {
    const r = el.getBoundingClientRect()
    place(r.left + 150, r.top - 15)
  })
  await page.waitForFunction(() => hero.grounded)
  const top = (await hr.boundingBox()).y
  expect(await page.evaluate(() => hero.y * game.scale)).toBeCloseTo(top, 1)
  await hr.evaluate((el) => {
    const r = el.getBoundingClientRect()
    strike(r.left + 150, r.top)
  })
  await expect(hr).toHaveCSS('mask-image', /linear-gradient/)
  // The swing can still hit newly repaired tiles until its active frames end.
  await page.waitForFunction(() => !hero.attackTime)
  await page.evaluate(() => game.restore())
  await expect(hr).toHaveCSS('mask-image', 'none')
})

// Both rules of one box belong to the same element, so a remeasure must not
// move Hornet from the rule she stands on to the other one.
test('striking a word keeps Hornet on the top rule of a bordered box', async ({ page }) => {
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.id = 'box'
    box.style.cssText =
      'position:absolute;left:400px;top:400px;width:400px;height:45px;' +
      'border-top:1px solid gray;border-bottom:1px solid gray'
    document.querySelector('main').append(box)
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    game.refresh()
    place(600, 395)
  })
  await page.waitForFunction(() => hero.grounded)
  const feet = () => page.evaluate(() => hero.y * game.scale)
  expect(await feet()).toBeCloseTo(400, 0)
  // Cutting a word above the box remeasures the page, as any live break does.
  await page.evaluate(() => {
    const word = document.createElement('b')
    word.id = 'word'
    word.textContent = 'Insights'
    word.style.cssText = `position:absolute;left:${600 + 40 * game.scale}px;top:${400 - 60 * game.scale}px`
    document.querySelector('main').append(word)
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    hero.face = 1
    game.input('attack', true)
    game.input('attack', false)
  })
  await expect
    .poll(() => page.locator('#word span span[style*="hidden"]').count())
    .toBeGreaterThan(0)
  await page.waitForTimeout(500)
  expect(await feet()).toBeCloseTo(400, 0)
  await expect(page.locator('#box')).not.toHaveAttribute('style', /mask/)
})
