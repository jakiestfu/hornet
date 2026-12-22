// Use the real bookmarklet and controller. All requests are fulfilled locally.
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'

const bundle = await readFile(process.argv[2] ?? 'dist/hornet.js')
const photo = await readFile('docs/hornet.png')
const avatar = await readFile('extension/icon.png')
const runs = Number(process.env.RUNS ?? 3)
const performanceMode = process.env.PERFORMANCE_MODE === '1'
assert(Number.isInteger(runs) && runs > 0, 'RUNS must be a positive integer')
const swings = 10
const browser = await chromium.launch()
const viewport = { width: 1280, height: 720 }

function fixture(posts) {
  const entry =
    '<article><img src="/avatar.png" width="32" height="32"><a href="#">Author</a><p>A sample comment with a <a href="#">link</a> to the post.</p></article>'
  return `<!doctype html><style>
    body{margin:0;background:#18161a;color:white;font:16px/1.5 system-ui}
    main{width:900px;margin:120px auto}a{color:lightblue}
    nav{position:fixed;top:64px;bottom:0;width:160px;border-right:1px solid gray}
    #photo{display:block;width:900px;height:480px;object-fit:cover}
    #rail{position:absolute;top:405px;left:190px;width:900px;height:0}
    article{padding:8px;border-bottom:1px solid gray}
    article img{float:left;margin-right:12px}
  </style>
  <nav><a href="#">Home</a></nav><main><img id="photo" src="/photo.png">
  <div id="rail" data-silk-platform></div>${entry.repeat(posts)}</main>
  <script defer src="/hornet.js" data-hornet-bookmark></script>`
}

async function sample(posts, cpu) {
  const page = await browser.newPage({ viewport })
  try {
    if (performanceMode) {
      await page.addInitScript(() =>
        localStorage.setItem('hornet.ts.settings.v1', JSON.stringify({ performanceMode: true })),
      )
    }
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    const responses = {
      '/': ['text/html', fixture(posts)],
      '/photo.png': ['image/png', photo],
      '/avatar.png': ['image/png', avatar],
      '/hornet.js': ['text/javascript', bundle],
    }
    await page.route('**/*', (route) => {
      const file = responses[new URL(route.request().url()).pathname]
      return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.abort()
    })
    await page.goto('http://hornet.test/')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await cdp.send('Performance.enable')
    await page.evaluate(async () => {
      const el = document.querySelector('hornet-character')
      await document.querySelector('#photo').decode()
      el.setSound(false)
      el.shake.mode = 'off'
      el.paused = true
      scrollTo(0, 0)
      await new Promise((done) => setTimeout(done, 600))
    })
    const read = async () =>
      Object.fromEntries(
        (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]),
      )
    const before = await read()
    const stats = await page.evaluate(async (swings) => {
      const el = document.querySelector('hornet-character')
      const photo = document.querySelector('#photo')
      const runtime = el.runtime
      const hero = el.player
      el.paused = false
      const hits = [],
        frames = []
      let refreshMs = 0,
        refreshes = 0,
        chips = 0,
        active = 0,
        peak = 0
      const refresh = runtime.refresh.bind(runtime)
      runtime.refresh = () => {
        const t = performance.now()
        refresh()
        refreshes++
        refreshMs += performance.now() - t
      }
      const observer = new MutationObserver((records) => {
        for (const r of records) {
          for (const n of r.addedNodes)
            if (n instanceof HTMLImageElement) {
              chips++
              active++
            }
          for (const n of r.removedNodes) if (n instanceof HTMLImageElement) active--
        }
        peak = Math.max(peak, active)
      })
      observer.observe(document.body, { childList: true })
      const dispatch = el.dispatchEvent.bind(el)
      el.dispatchEvent = (event) => {
        if (event.type !== 'silk-strike') return dispatch(event)
        // Timing every strike by reading clipPath would serialize an ever larger
        // polygon on each simulation tick. Only sample the tick that does damage.
        let damaged = false
        const impact = event.detail.impact
        event.detail.impact = (kind, count) => {
          if (kind === 'break') damaged = true
          return impact(kind, count)
        }
        // Seeding here keeps the fracture independent of render cadence.
        let seed = 42 + hits.length
        const random = Math.random
        Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
        const t = performance.now()
        const result = dispatch(event)
        const ms = performance.now() - t
        Math.random = random
        if (damaged) hits.push(ms)
        return result
      }
      const start = performance.now()
      let last = start,
        count = 0,
        next = start
      await new Promise((resolve, reject) => {
        function step() {
          const now = performance.now()
          frames.push(now - last)
          last = now
          if (now - start > 30000) return reject(Error('Timed out waiting for swings'))
          if (count < swings && now >= next && !hero.attackTime && hero.attackCooldown <= 0) {
            // Start each horizontal swing on the same rail, over unbroken pixels.
            Object.assign(hero, {
              x: (252 + count * 85) / el.scale - 53,
              y: 405 / el.scale,
              vx: 0,
              vy: 0,
              face: 1,
              entering: false,
              floating: false,
              grounded: true,
            })
            el.input('attack', true)
            el.input('attack', false)
            count++
            next = now + 320
          }
          if (count === swings && now > next + 800 && !active) resolve()
          else requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      })
      observer.disconnect()
      frames.shift()
      if (!photo.style.clipPath) throw Error('Photo was not damaged')
      return {
        hits,
        frames,
        chips,
        peak,
        refreshes,
        refreshMs,
        platforms: el.world.platforms.length,
      }
    }, swings)
    const after = await read()
    assert.deepEqual(errors, [])
    assert.equal(stats.hits.length, swings, 'Expected a fresh cut on every swing')
    if (performanceMode) assert.equal(stats.chips, 0, 'Performance mode emitted debris')
    assert(stats.frames.length && stats.platforms >= posts * 5, 'Incomplete benchmark page')
    return {
      ...stats,
      layouts: after.LayoutCount - before.LayoutCount,
      taskMs: 1000 * (after.TaskDuration - before.TaskDuration),
    }
  } finally {
    await page.close()
  }
}

function percentile(values, fraction) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
}
try {
  console.log('Chromium', browser.version(), viewport, swings, 'strikes per run')
  for (const cpu of (process.env.CPU ?? '1,4').split(',').map(Number)) {
    for (const posts of (process.env.POSTS ?? '0,600').split(',').map(Number)) {
      const samples = []
      for (let i = 0; i < runs; i++) samples.push(await sample(posts, cpu))
      const frames = samples.flatMap((s) => s.frames)
      const hits = samples.flatMap((s) => s.hits)
      const median = (key) =>
        percentile(
          samples.map((s) => s[key]),
          0.5,
        )
      const result = {
        cpu,
        posts,
        performanceMode,
        runs,
        platforms: median('platforms'),
        chips: median('chips'),
        peak: median('peak'),
        hitMedian: percentile(hits, 0.5),
        hitP95: percentile(hits, 0.95),
        frameP95: percentile(frames, 0.95),
        frameP99: percentile(frames, 0.99),
        over33pct: (100 * frames.filter((t) => t > 33.34).length) / frames.length,
        over50: frames.filter((t) => t > 50).length / runs,
        refreshes: median('refreshes'),
        refreshMs: median('refreshMs'),
        layouts: median('layouts'),
        taskMs: median('taskMs'),
      }
      console.log(
        JSON.stringify(result, (_, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v)),
      )
    }
  }
} finally {
  await browser.close()
}
