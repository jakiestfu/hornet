import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const publicURL = 'https://jakiestfu.github.io/hornet/dist/hornet.js'
const live = process.env.HORNET_LIVE === '1'

// Frozen from demo/home.ts at a255892 (v0.1.0). Existing browser bookmarks
// never receive installer changes. Keep this independent of site/scripts/home.ts.
const originalLoader = `(()=>{
  const toy=document.querySelector('hornet-character[data-hornet-bookmark]');
  if(toy){toy.remove();return}
  if(document.querySelector('hornet-character,script[data-hornet-bookmark]'))return;
  const s=document.createElement('script');
  s.dataset.hornetBookmark='';
  s.src="https://jakiestfu.github.io/hornet/dist/hornet.js";
  s.onload=()=>s.remove();
  s.onerror=()=>{s.remove();alert('Hornet could not load here. Try another page or the browser extension.')};
  document.head.append(s)
})()`
const saved = 'javascript:' + encodeURIComponent(originalLoader.replace(/\n\s*/g, ''))

test.beforeEach(async ({ page }) => {
  if (!live)
    await page.route(publicURL, (route) =>
      route.fulfill({ path: 'dist/site/dist/hornet.js', contentType: 'text/javascript' }),
    )
})

test('the saved bookmark leaves an existing site embed alone', async ({ page }) => {
  await page.route('https://embed.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><main>Embedded</main><script defer src="${publicURL}" data-hornet="main"></script>`,
    }),
  )
  await page.goto('https://embed.test/')
  const embed = page.locator('hornet-character')
  await expect(embed).toHaveAttribute('playground', 'main')
  await page.evaluate((url) => {
    location.href = url
  }, saved)
  await expect(embed).toHaveCount(1)
  await expect(page.locator('[data-hornet-bookmark]')).toHaveCount(0)
  await expect(embed).toHaveAttribute('playground', 'main')
})

for (const source of ['saved v0.1.0', 'current']) {
  test(
    source + ' bookmarklet launches, restores and relaunches on another site',
    async ({ page, baseURL }) => {
      let bookmark = saved
      if (source === 'current') {
        // The Pages build uses /hornet/ while the local server serves dist/site at /.
        if (!live)
          await page.route(baseURL + '/hornet/**', (route) =>
            route.continue({ url: route.request().url().replace('/hornet/', '/') }),
          )
        await page.goto(live ? 'https://jakiestfu.github.io/hornet/' : '/')
        const link = page.locator('#bookmark')
        await expect(link).toHaveAttribute('href', /^javascript:/)
        bookmark = await link.getAttribute('href')
        expect(decodeURIComponent(bookmark)).toContain(publicURL)
      }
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
      const toy = page.locator('hornet-character[data-hornet-bookmark]')
      await expect(toy).toHaveCount(1)
      await expect(toy.locator('#title')).toHaveText('hornet.ts v' + version)
      await expect(page.locator('script[data-hornet-bookmark]')).toHaveCount(0)
      // Live sites keep their own text nodes until the first hit.
      expect(await page.locator('main').innerHTML()).toEqual(original)
      await expect
        .poll(() => page.locator('hornet-character').evaluate((g) => g.world.platforms.length))
        .toBeGreaterThan(0)
      await launch()
      await expect(page.locator('hornet-character')).toHaveCount(0)
      expect(await page.locator('main').innerHTML()).toEqual(original)
      await launch()
      await expect(toy).toHaveCount(1)
    },
  )
}

test('saved controls travel with the bookmark without replacing settings on other sites', async ({
  page,
  baseURL,
}) => {
  if (!live)
    await page.route(baseURL + '/hornet/**', (route) =>
      route.continue({ url: route.request().url().replace('/hornet/', '/') }),
    )
  await page.goto(live ? 'https://jakiestfu.github.io/hornet/#moves' : '/#moves')
  const toy = page.locator('hornet-character')
  const original = await toy.evaluate((g) => g.runtime.inputs.bindings)
  await expect(toy.locator('#save-controls')).toBeDisabled()
  await toy.locator('[data-rebind="jump:0"]').click()
  await page.keyboard.press('z')
  await expect(toy.locator('#save-controls')).toBeEnabled()
  // Change devices before saving. Both sets of edits belong to one bookmark.
  await page.evaluate(() => {
    const pad = {
      connected: true,
      id: 'Xbox Wireless Controller',
      index: 0,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
  })
  await expect(toy.locator('#device')).toContainText('Xbox')
  await toy.locator('[data-rebind="clawline:1"]').click()
  await page.evaluate(() => (navigator.getGamepads()[0].buttons[3] = { pressed: true, value: 1 }))
  await expect(toy.locator('#diagram > svg')).toHaveAccessibleName(/Clawline, Y button/)
  await toy.locator('#save-controls').click()
  const bookmark = await toy.locator('#bindings #bookmark-step a').getAttribute('href')
  await expect(page.locator('#bookmark')).toHaveAttribute('href', bookmark)
  await toy.getByRole('button', { name: 'Copy code' }).click()
  expect(await page.evaluate(() => window.copied)).toEqual(bookmark)
  await expect(toy.locator('#bookmark-step [role=status]')).toContainText('save the bookmark')
  await toy.locator('#options').click()
  await expect(toy.locator('#bookmark-step')).toBeHidden()
  await toy.locator('#controls').click()
  await expect(toy.locator('#diagram > svg')).toHaveAccessibleName(/Clawline, Y button/)
  expect(decodeURIComponent(bookmark)).toContain(publicURL)
  expect(bookmark.length).toBeLessThan(2048)
  const launch = (url) =>
    page.evaluate((url) => {
      location.href = url
    }, url)
  for (const origin of ['https://first.test/', 'https://second.test/']) {
    await page.route(origin, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<main>Hello</main>' }),
    )
    await page.goto(origin)
    await page.evaluate(
      (map) => localStorage.setItem('hornet.ts.controls.v1', JSON.stringify(map)),
      original,
    )
    await launch(bookmark)
    await expect(toy).toHaveCount(1)
    expect(await toy.evaluate((g) => g.runtime.inputs.bindings.clawline.buttons)).toEqual([
      'lt',
      'north',
    ])
    await page.keyboard.down('z')
    expect(await toy.evaluate((g) => g.player.held.has('jump'))).toBe(true)
    await page.keyboard.up('z')
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('hornet.ts.controls.v1'))),
    ).toEqual(original)
    await launch(bookmark)
    await expect(toy).toHaveCount(0)
    await launch(saved)
    await expect(toy).toHaveCount(1)
    expect(await toy.evaluate((g) => g.runtime.inputs.bindings)).toEqual(original)
  }
})

test('an invalid controls snapshot falls back to local bindings', async ({ page }) => {
  await page.route('https://example.test/', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<main>Test</main>' }),
  )
  await page.goto('https://example.test/')
  for (const payload of ['v1.???', 'v1.' + btoa('{"jump":{"codes":["KeyZ"]}}'), 'v99.abc']) {
    await page.evaluate(
      ({ url, payload }) => {
        const loader = document.createElement('script')
        loader.dataset.hornetBookmark = ''
        loader.dataset.hornetControls = payload
        loader.src = url
        document.head.append(loader)
      },
      { url: publicURL, payload },
    )
    const toy = page.locator('hornet-character')
    await expect(toy).toHaveCount(1)
    expect(await toy.evaluate((g) => g.runtime.inputs.bindings.jump.codes)).toEqual(['Space'])
    await toy.evaluate((g) => g.remove())
  }
})
