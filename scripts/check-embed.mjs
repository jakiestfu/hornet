// Smoke test on a separate origin with no page-side integration code.
import { chromium, firefox, webkit, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const bundle = readFileSync(process.env.HORNET_BUNDLE ?? 'dist/hornet.js')
const server = createServer((req, res) => {
  if (req.url === '/hornet.js') {
    res.setHeader('content-type', 'text/javascript')
    res.end(bundle)
    return
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(`<!doctype html><title>Embed test</title><style>body{font:18px Georgia;color:#373442;background:#faf9f7;margin:0}main{width:80%;margin:10vh auto;min-height:115vh}h1{border-bottom:1px solid silver}button{color:purple!important} p{line-height:1.6}</style>
 <main><h1>Stories from the garden</h1><p>A solitary red thread in the garden.</p><input aria-label="Notes" type=text></main>${req.url === '/embed' ? '<script defer src="/hornet.js" data-hornet="main"></script>' : ''}`)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = 'http://127.0.0.1:' + server.address().port
async function inspect(page, host, extension) {
  page.setDefaultTimeout(6500)
  const char = page.locator(host)
  await expect(char).toHaveCount(1)
  if (extension)
    await expect(page.locator('main p')).toHaveText('A solitary red thread in the garden.')
  else await expect(page.locator('main p span').first()).toBeVisible()
  await page.locator('input[aria-label="Notes"]').fill('We can type')
  await page.waitForFunction((host) => {
    const root = document.querySelector(host)?.shadowRoot
    const c = root?.querySelector('canvas')
    return (
      c &&
      (root.querySelector('#character').getBoundingClientRect().bottom >= innerHeight - 1 ||
        (host === '[data-hornet-extension]' &&
          root.querySelector('#character').getBoundingClientRect().top > 0)) &&
      c
        .getContext('2d')
        .getImageData(0, 0, c.width, c.height)
        .data.some((v, i) => i % 4 === 3 && v > 180)
    )
  }, host)
  await page.locator('#character').click()
  await expect(page.locator('dialog canvas')).toHaveCount(1)
  await expect(page.locator('dialog #title')).toHaveText('hornet.ts v' + version)
  await expect(page.locator('#audio')).toBeChecked()
  const edges = await page.locator('#config').evaluate((config) => {
    const bounds = (el) => {
      const { left, right } = el.getBoundingClientRect()
      return [left, right]
    }
    return {
      row: bounds(config.querySelector('label')),
      tools: Array.from(config.querySelectorAll('#tools label, #anklets-hint'), bounds),
      legend: bounds(config.querySelector('#tools legend')),
    }
  })
  expect(edges.tools).toEqual([edges.row, edges.row, edges.row])
  expect(edges.legend[0]).toBe(edges.row[0])
  await expect(page.locator('dialog input[type=file]')).toHaveCount(0)
  await expect(page.locator('dialog a')).toHaveCount(4)
  const feedback = page.getByRole('link', { name: 'Feedback' })
  await expect(feedback).toHaveAttribute('href', 'https://github.com/jakiestfu/hornet/issues')
  await expect(feedback).toHaveAttribute('target', '_blank')
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\//,
  )
  await expect(page.getByRole('link', { name: 'Buy Silksong' })).toHaveAttribute(
    'href',
    'https://store.steampowered.com/app/1030300/Hollow_Knight_Silksong/',
  )
  await expect(page.getByRole('link', { name: 'Visit Team Cherry' })).toHaveAttribute(
    'href',
    'https://www.teamcherry.com.au/',
  )
  await expect(page.locator('dialog footer')).toContainText('© Team Cherry')
  for (const tab of ['options', 'controls']) {
    await page.locator('#' + tab).click()
    const player = await page.locator('#character').boundingBox(),
      panel = await page.locator('#panel').boundingBox()
    expect(
      panel.x + panel.width <= player.x ||
        panel.x >= player.x + player.width ||
        panel.y + panel.height <= player.y ||
        panel.y >= player.y + player.height,
    ).toBeTruthy()
    if (process.env.HORNET_SHOTS)
      await page.screenshot({
        path:
          '/private/tmp/hornet-' +
          (extension ? 'extension' : page.viewportSize().width) +
          '-' +
          tab +
          '.png',
      })
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).not.toBeVisible()
  await expect(page.locator('input[aria-label="Notes"]')).toHaveValue('We can type')
}
async function extension() {
  const path = resolve('dist/extension/chromium')
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      '--enable-unsafe-extension-debugging',
      '--disable-extensions-except=' + path,
      '--load-extension=' + path,
    ],
    viewport: { width: 930, height: 630 },
  })
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage())
    const browser = await ctx.browser().newBrowserCDPSession()
    const worker =
      ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 7000 }))
    const id = new URL(worker.url()).host
    await worker.evaluate(() => chrome.action.getTitle({}))
    await page.goto(base)
    const { targetInfos } = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] })
    const { targetId } = targetInfos.find((t) => t.url === page.url()) ?? targetInfos[0]
    const toggle = () => browser.send('Extensions.triggerAction', { id, targetId })
    for (let i = 0; i < 2; i++) {
      await toggle()
      await inspect(page, '[data-hornet-extension]', true)
      await toggle()
      await expect(page.locator('[data-hornet-extension]')).toHaveCount(0)
      await expect(page.locator('main span')).toHaveCount(0)
      await expect(page.locator('main p')).toHaveText('A solitary red thread in the garden.')
    }
    console.log('Chromium extension mounted and removed twice via toolbar action')
  } finally {
    await ctx.close()
  }
}
async function embed(engine) {
  const browser = await engine.launch({ timeout: 16000 })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 715 } })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto(base + '/embed')
    await inspect(page, 'hornet-character', false)
    await page.waitForFunction(
      (count) => document.querySelector('hornet-character').sounds.size === count,
      readdirSync('assets/audio').filter((n) => n.endsWith('.wav')).length,
    )
    await page.evaluate(() => document.querySelector('hornet-character').remove())
    await expect(page.locator('main span')).toHaveCount(0)
    console.log(engine.name(), 'embed passed')
  } finally {
    await browser.close()
  }
}
try {
  const checks = {
    chromium: () => embed(chromium),
    firefox: () => embed(firefox),
    webkit: () => embed(webkit),
    extension,
  }
  for (const [name, check] of Object.entries(checks)) {
    if (process.argv[2] && process.argv[2] !== name) continue
    try {
      await check()
    } catch (error) {
      console.error(name, error)
      process.exitCode = 1
    }
  }
} finally {
  server.close()
}
