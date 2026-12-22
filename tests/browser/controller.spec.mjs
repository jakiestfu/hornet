import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.pad = {
      index: 0,
      connected: false,
      mapping: 'standard',
      id: 'Test pad',
      axes: [0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] })
    window.actions = []
    window.impacts = []
    window.poses = new Set()
    window.played = []
    window.offsets = []
    window.apexFrames = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const bank = document.querySelector('hornet-character').sounds
      const key = [...bank.buffers].find(([, clip]) => clip === this.buffer)?.[0]
      if (key) played.push({ key, pitch: this.playbackRate.value, state: this.context.state })
      return start.apply(this, args)
    }
    addEventListener('DOMContentLoaded', () => {
      const game = document.querySelector('hornet-character')
      window.player = game.player
      game.addEventListener('silk-action', ({ detail }) => {
        actions.push(detail.action)
        if (detail.action === 'soarHit') impacts.push(player.cast.tip.y * game.scale)
      })
      const sample = () => {
        poses.add(player.pose)
        const layer = document.querySelector('main')
        if (layer.getAnimations().length) {
          const r = layer.getBoundingClientRect()
          offsets.push({ x: r.left, y: r.top + scrollY })
        }
        if (player.holdingApex) {
          window.apex = { scroll: scrollY, velocity: player.vy }
          const { width } = game.runtime.canvas
          const pixels = game.runtime.ctx.getImageData(0, 0, width, 4).data
          apexFrames.push({
            top: pixels.some((v, i) => i % 4 === 3 && v > 100),
            offset: Math.hypot(game.runtime.shiftX, game.runtime.shiftY),
          })
        }
        requestAnimationFrame(sample)
      }
      sample()
    })
  })
})

test('the page follows the entrance and soar, and the title border supports a pogo', async ({
  page,
}) => {
  await page.goto('/article.html')
  expect(await page.evaluate(() => document.querySelector('hornet-character').sounds.enabled)).toBe(
    true,
  )
  await page.waitForFunction(() => player.grounded)
  expect(
    await page.evaluate(
      () => scrollY > 0 && scrollY + innerHeight === document.documentElement.scrollHeight,
    ),
  ).toBe(true)
  await page.locator('#character').click()
  await page.locator('#controls').click()
  await expect(page.locator('#device')).toHaveText('Keyboard')
  await page.evaluate(() => (pad.connected = true))
  await expect(page.locator('#device')).toContainText('Test pad')
  await page.locator('#close').click()
  await page.waitForFunction(() => !document.querySelector('hornet-character').paused)
  // Cast in the clear margin to exercise the document-top fallback.
  await page.evaluate(() => {
    player.x = 20
  })
  await page.keyboard.down('s')
  await page.keyboard.down('e')
  await page.waitForFunction(() => actions.includes('soarReady'))
  await page.keyboard.up('e')
  await page.keyboard.up('s')
  await page.waitForFunction(() => actions.includes('soarHit') && player.grounded)
  expect(await page.evaluate(() => impacts)).toEqual([0])
  expect(await page.evaluate(() => window.apex)).toEqual({ scroll: 0, velocity: 0 })
  expect(await page.evaluate(() => apexFrames.filter((f) => f.top).length)).toBeGreaterThan(1)
  expect(await page.evaluate(() => apexFrames.some((f) => f.offset > 1))).toBe(true)
  expect(await page.evaluate(() => actions.filter((a) => a === 'soarApex'))).toHaveLength(1)
  // Re-enter over the title and pogo its thin underline.
  await page.evaluate(() => {
    document.querySelector('hornet-character').reset()
    player.entering = false
  })
  await page.waitForFunction(() => player.grounded)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => player.grounded === false && player.jumpAge >= 0.08)
  await page.keyboard.up('Space')
  await page.keyboard.down('s')
  await page.keyboard.press('j')
  await page.waitForFunction(() => actions.includes('pogo'))
  expect(
    await page.evaluate(
      () => played.filter((s) => s.key === 'coral_wall_damage_2' && s.state === 'running').length,
    ),
  ).toBe(1)
  expect(await page.evaluate(() => actions.filter((e) => e === 'break').length)).toBe(1)
  await page.keyboard.up('s')
  expect(await page.evaluate(() => player.extraJump && player.canDash && player.vy < 0)).toBe(true)
  expect(
    await page.locator('h1 span[aria-hidden=true][style*="visibility: hidden"]').count(),
  ).toBeGreaterThan(0)
})

test('a pogo reaches the image edge, breaks it once and restores the original node', async ({
  page,
}) => {
  await page.goto('/article.html')
  await page.locator('figure img').evaluate((img) => img.decode())
  await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    game.reset()
    window.moth = document.querySelector('figure img')
    const rect = moth.getBoundingClientRect()
    window.originalHeight = rect.height
    Object.assign(player, {
      entering: false,
      floating: false,
      grounded: false,
      // Aim beside the caption above the image, where the needle has a clear path.
      x: (rect.left + 46) / game.scale - 70,
      y: rect.top / game.scale - 60,
      vy: 0,
    })
    game.addEventListener('silk-action', ({ detail }) => {
      if (detail.action === 'pogo') {
        const hit = game.runtime.paint.contact
        window.gap =
          moth.getBoundingClientRect().top +
          scrollY -
          game.runtime.shiftY -
          (hit.y + [35.5, 21.5, 14.5, 14.75][hit.frame]) * game.scale
      }
    })
    game.input('down', true)
    game.input('attack', true)
  })
  await page.waitForFunction(() => window.gap !== undefined, undefined, { timeout: 3000 })
  expect(await page.evaluate(() => Math.abs(window.gap))).toBeLessThan(0.1)
  await expect(page.locator('figure img')).toBeVisible()
  expect(await page.evaluate(() => moth.style.clipPath)).toContain('polygon(')
  expect(await page.locator('body > img[aria-hidden=true]').count()).toBeGreaterThan(1)
  expect(await page.evaluate(() => actions.filter((a) => a === 'break'))).toHaveLength(1)
  await page.keyboard.press('r')
  await expect(page.locator('figure img')).toBeVisible()
  expect(
    await page.evaluate(
      () =>
        moth === document.querySelector('figure img') &&
        !moth.style.clipPath &&
        moth.getBoundingClientRect().height === originalHeight,
    ),
  ).toBe(true)
  await expect(page.locator('body > img[aria-hidden=true]')).toHaveCount(0)
})

test('slashing title letters resumes suspended audio with a clear tink over the smash', async ({
  page,
}) => {
  await page.goto('/article.html')
  // End the cinematic entrance above the title even on slow page loads.
  await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    game.reset()
    player.entering = false
  })
  await page.waitForFunction(() => player.grounded)
  await page.keyboard.down('a')
  await page.waitForFunction(() => {
    const words = document.querySelectorAll('h1 > span:not([aria-hidden])')
    const right = words[words.length - 1].getBoundingClientRect().right
    return player.x * document.querySelector('hornet-character').scale <= right + 25
  })
  await page.keyboard.up('a')
  await page.waitForFunction(
    () => document.querySelector('hornet-character').sounds.context.state === 'running',
  )
  await page.evaluate(async () => {
    const bank = document.querySelector('hornet-character').sounds
    await bank.context.suspend()
    window.layers = []
    // Inspect both impact layers without counting voices and footsteps.
    const connect = AudioBufferSourceNode.prototype.connect
    AudioBufferSourceNode.prototype.connect = function (gain, ...args) {
      const result = connect.call(this, gain, ...args)
      const key = [...bank.buffers].find(([, buf]) => this.buffer === buf)?.[0]
      if (key === 'coral_wall_damage_2' || key?.startsWith('tink_')) layers.push({ key, gain })
      if (key === 'coral_wall_damage_2') {
        window.meter = this.context.createAnalyser()
        meter.fftSize = 8192
        return gain.connect(meter)
      }
      return result
    }
  })
  await page.keyboard.press('j')
  await page.waitForFunction(() => actions.includes('letter'), undefined, { timeout: 2000 })
  await page.waitForFunction(
    () => {
      if (!window.meter) return false
      const samples = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(samples)
      return samples.some((v) => Math.abs(v) > 0.01)
    },
    undefined,
    { timeout: 3000 },
  )
  await page.waitForFunction(() => player.attackTime === 0)
  expect(
    await page.locator('h1 > span > span[style*="visibility: hidden"]').count(),
  ).toBeGreaterThan(1)
  const hits = await page.evaluate(() => played.filter(({ key }) => key === 'coral_wall_damage_2'))
  expect(hits).toHaveLength(1)
  expect(hits[0].state).toBe('running')
  const layers = await page.evaluate(() =>
    window.layers.map(({ key, gain }) => [key, gain.gain.value]),
  )
  const tinks = layers.filter(([key]) => key.startsWith('tink_option_'))
  expect(tinks.length).toBeGreaterThanOrEqual(2)
  expect(tinks.length).toBeLessThanOrEqual(3)
  expect(tinks[0][1]).toBeCloseTo(0.65 * 0.42, 5)
  expect(tinks[1][0]).not.toBe(tinks[0][0])
  const [, gain] = layers.find(([key]) => key === 'coral_wall_damage_2')
  expect(gain).toBeLessThanOrEqual(0.65 * 0.56 + 1e-6)
})

test('a held Silk Soar keeps drawing different cloak silhouettes until the throw', async ({
  page,
}) => {
  // Ignore colour changes and the silk layers. A flashing frozen body must fail.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    const context = game.shadowRoot.querySelector('canvas').getContext('2d')
    const draw = context.drawImage.bind(context)
    // The body is the first draw of the held pose. Ignore the two silk
    // overlays, which can also come from the renderer's canvas cache.
    const clear = context.clearRect.bind(context)
    let first = false
    context.clearRect = (...args) => {
      first = true
      clear(...args)
    }
    window.posesWhileHeld = new Set()
    context.drawImage = (image, ...args) => {
      draw(image, ...args)
      if (!first || player.cast?.kind !== 'soar') return
      first = false
      if (player.cast.age < 0.3 || player.cast.age >= 0.95) return
      // Compare the source bitmap or atlas rectangle before any flash tint.
      posesWhileHeld.add(args.length === 2 ? image : args.slice(0, 4).join(','))
    }
    // Dash Start also plays the hard landing clip. Observe only later audio.
    document.querySelector('hornet-character').addEventListener('silk-action', ({ detail }) => {
      if (detail.action === 'soarLaunch') played.length = 0
    })
  })
  await page.keyboard.down('s')
  await page.keyboard.down('e')
  await page.waitForFunction(() => actions.includes('soarApex'))
  expect(await page.evaluate(() => posesWhileHeld.size)).toBeGreaterThanOrEqual(2)
  await page.keyboard.up('e')
  await page.keyboard.up('s')
  expect(await page.evaluate(() => actions.filter((a) => a === 'soarThrow'))).toHaveLength(1)
  expect(await page.evaluate(() => played.filter((s) => s.key.startsWith('hornet_land_')))).toEqual(
    [{ key: 'hornet_land_hard_new', pitch: 1, state: 'running' }],
  )
})

test('jump during a long Silk Soar recalls the needle before roof contact', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.goto('/article.html')
  await page.waitForFunction(() => player.grounded)
  await page.evaluate(() => {
    player.x = 20
  })
  await page.keyboard.down('s')
  await page.keyboard.down('e')
  await page.waitForFunction(() => player.cast?.age >= player.cast?.reelAt + 0.25)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => actions.includes('soarCatch'))
  await page.waitForFunction(() => !player.cast)
  expect(await page.evaluate(() => actions.filter((a) => a.startsWith('soar')).slice(-3))).toEqual([
    'soarLaunch',
    'soarCancel',
    'soarCatch',
  ])
  expect(await page.evaluate(() => player.extraJump && player.vy < 0)).toBe(true)
  await page.keyboard.up('e')
  await page.keyboard.up('s')
})

test('a gamepad cast from below the fold reaches a marked ceiling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.goto('/article.html')
  await page.waitForFunction(() => player.grounded)
  const bottom = await page.evaluate(() => {
    const header = document.querySelector('.mast')
    header.setAttribute('data-silk-ceiling', '')
    player.x = 20
    document.querySelector('hornet-character').refresh()
    pad.connected = true
    pad.buttons[13].pressed = pad.buttons[4].pressed = true
    return header.getBoundingClientRect().bottom + scrollY
  })
  await page.waitForFunction(() => actions.includes('soarReady'))
  await page.evaluate(() => (pad.buttons[13].pressed = pad.buttons[4].pressed = false))
  await page.waitForFunction(() => window.apex)
  expect(await page.evaluate(() => impacts)).toEqual([bottom])
  expect(await page.evaluate(() => window.apex.scroll)).toBe(0)
})

test('holding takeoff never glides, fresh Down + jump opens the cloak on keyboard and pad', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  for (const gamepad of [false, true]) {
    const jump = async (down) => {
      if (gamepad)
        await page.evaluate((value) => {
          pad.connected = true
          pad.buttons[0].pressed = value
        }, down)
      else if (down) await page.keyboard.down('Space')
      else await page.keyboard.up('Space')
    }
    await jump(true)
    await page.waitForFunction(() => !player.grounded && player.vy > 0)
    expect(await page.evaluate(() => player.floating)).toBe(false)
    await jump(false)
    await page.waitForFunction(() => !player.held.has('jump'))
    if (gamepad) await page.evaluate(() => (pad.buttons[13].pressed = true))
    else await page.keyboard.down('s')
    await jump(true)
    await page.waitForFunction(() => player.pose === 'glide', undefined, { timeout: 2000 })
    expect(await page.evaluate(() => player.extraJump)).toBe(true)
    await jump(false)
    if (gamepad) await page.evaluate(() => (pad.buttons[13].pressed = false))
    else await page.keyboard.up('s')
    await page.waitForFunction(() => !player.floating && player.grounded)
  }
})

test('RT rolls in midair, then repeated wall input preserves double jump', async ({ page }) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => !player.grounded && player.jumpAge >= 0.15)
  await page.evaluate(() => (pad.connected = pad.buttons[7].pressed = true))
  await page.waitForFunction(() => actions.includes('dash'))
  await page.evaluate(() => (pad.buttons[7].pressed = false))
  await page.keyboard.up('Space')
  await page.waitForFunction(() => player.grounded)
  expect(await page.evaluate(() => poses.has('roll'))).toBe(true)
  await page.keyboard.down('d')
  await page.waitForFunction(() => player.pose === 'climb')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => actions.filter((a) => a === 'jump').length === 2)
  await page.keyboard.press('Space')
  await page.keyboard.up('d')
  await page.waitForFunction(() => player.grounded)
  expect(await page.evaluate(() => actions.includes('double'))).toBe(false)
})

test('a solid target rings once, scenery shakes and settles, and Off retains hit audio', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  const bank = await page.evaluate(() => [
    ...document.querySelector('hornet-character').sounds.buffers.keys(),
  ])
  expect(bank.filter((k) => k.startsWith('tink_option_')).length).toBeGreaterThan(0)
  expect(bank).toContain('coral_wall_damage_2')
  await page.keyboard.press('j')
  await page.waitForFunction(() => player.attackTime === 0 && actions.includes('attack'))
  expect(await page.evaluate(() => actions.includes('tink'))).toBe(false)
  await page.keyboard.down('d')
  await page.waitForFunction(
    () => player.x * document.querySelector('hornet-character').scale > innerWidth * 0.75,
  )
  await page.keyboard.up('d')
  await page.waitForFunction(() => player.grounded)
  await page.keyboard.press('j')
  await page.waitForFunction(() => actions.includes('tink') && player.attackTime === 0)
  const result = await page.evaluate(() => ({
    played: played.filter((s) => s.key === 'coral_wall_damage_2'),
    offsets,
    box: document.querySelector('main').getBoundingClientRect().toJSON(),
  }))
  expect(result.played).toHaveLength(1)
  expect(result.played[0].state).toBe('running')
  expect(result.played[0].pitch).toBeGreaterThanOrEqual(0.85)
  expect(result.played[0].pitch).toBeLessThanOrEqual(1.15)
  expect(result.offsets.some((p) => Math.hypot(p.x, p.y) > 0.1)).toBe(true)
  expect(result.box.x).toBe(0)
  expect(result.box.y).toBe(0)
  await page.locator('#character').click()
  await page.locator('#shake').selectOption('off')
  await page.locator('#close').click()
  await page.waitForFunction(() => !document.querySelector('hornet-character').paused)
  await page.evaluate(() => {
    offsets.length = 0
  })
  await page.waitForFunction(() => document.querySelector('.target').style.opacity === '')
  await page.keyboard.press('j')
  await page.waitForFunction(
    () => actions.filter((e) => e === 'tink').length === 2 && player.attackTime === 0,
  )
  expect(await page.evaluate(() => offsets.length)).toBe(0)
  const sounds = await page.evaluate(() =>
    played.filter((s) => s.key === 'coral_wall_damage_2' || s.key.startsWith('tink_')),
  )
  expect(sounds.map((s) => s.key)).toEqual(['coral_wall_damage_2', 'coral_wall_damage_2'])
  expect(Math.abs(sounds[0].pitch - sounds[1].pitch)).toBeGreaterThan(0.034)
})

test('Fast Bind uses ground and air poses, real sounds and a single physical burst', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  await page.evaluate(() => {
    const ctx = document.querySelector('hornet-character').runtime.ctx
    const fill = ctx.fillRect.bind(ctx)
    window.healTints = []
    ctx.fillRect = (...args) => {
      if (ctx.globalCompositeOperation === 'source-atop')
        healTints.push({ alpha: ctx.globalAlpha, binding: !!player.binding })
      fill(...args)
    }
  })
  await page.keyboard.press('b')
  await page.waitForFunction(() => player.binding && !player.binding.air)
  await page.waitForFunction(() => actions.includes('bindBurst'))
  expect(
    await page.evaluate(
      () => document.querySelector('hornet-character').runtime.paint.particles.count,
    ),
  ).toBeGreaterThan(0)
  await page.waitForFunction(
    () =>
      !player.binding && !document.querySelector('hornet-character').runtime.paint.particles.count,
  )
  const tints = await page.evaluate(() => healTints)
  expect(tints.some((t) => t.binding && t.alpha > 0.5)).toBe(true)
  expect(tints.some((t) => !t.binding && t.alpha < 0.4)).toBe(true)
  const samples = await page.evaluate(() =>
    played.filter((s) => s.state === 'running').map((s) => s.key),
  )
  expect(samples).toContain('hornet_tool_quickbind_needles')
  expect(samples).toContain('hornet_bind')
  expect(samples.some((s) => /^bind[134]$/.test(s))).toBe(true)
  await page.goto('/article.html')
  await page.evaluate(() => {
    pad.connected = true
    pad.buttons[1].pressed = true
  })
  await page.waitForFunction(() => player.binding?.air)
  await page.waitForFunction(() => actions.includes('bindBurst') && !player.binding)
  await page.waitForFunction(
    () => !document.querySelector('hornet-character').runtime.paint.particles.count,
  )
  expect(await page.evaluate(() => actions.filter((a) => a.startsWith('bind')))).toEqual([
    'bind',
    'bindBurst',
  ])
})

test('forward, alternate, upward and diving swings all start a real needle sound', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(
    () =>
      player.grounded &&
      document.querySelector('hornet-character').sounds.buffers.has('hornet_sword_4'),
  )
  for (const [i, aim] of ['', '', 'w', 's'].entries()) {
    if (aim === 's') {
      await page.keyboard.down('Space')
      await page.waitForFunction(() => !player.grounded)
    }
    if (aim) await page.keyboard.down(aim)
    await page.keyboard.press('j')
    await page.waitForFunction(
      (n) =>
        actions.filter((a) => a === 'attack').length === n &&
        player.attackCooldown <= 0 &&
        !player.attackTime,
      i + 1,
      { timeout: 3000 },
    )
    if (aim) await page.keyboard.up(aim)
    if (aim === 's') await page.keyboard.up('Space')
    const result = await page.evaluate(() => ({
      direction: player.attackDir.y,
      alt: player.alt,
      sounds: played.filter((s) => s.key.startsWith('hornet_sword_')).map((s) => s.state),
    }))
    expect(result.direction).toBe([0, 0, -1, 1][i])
    expect(result.alt).toBe(i === 1)
    expect(result.sounds).toEqual(Array(i + 1).fill('running'))
  }
})

test('gamepad resumes a suspended context before the first sword sound', async ({ page }) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() =>
    document.querySelector('hornet-character').sounds.buffers.has('hornet_sword_4'),
  )
  await page.evaluate(async () => {
    const bank = document.querySelector('hornet-character').sounds
    await bank.context.suspend()
    pad.connected = pad.buttons[2].pressed = true
  })
  await page.waitForFunction(
    () => played.some((s) => s.key.startsWith('hornet_sword') && s.state === 'running'),
    undefined,
    { timeout: 3000 },
  )
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeHidden()
})
test('holding the stick retries a failed audio resume and restores the moss landing', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(
    () =>
      player.grounded &&
      document.querySelector('hornet-character').sounds.buffers.has('hornet_land_moss'),
  )
  await page.evaluate(async () => {
    const ctx = document.querySelector('hornet-character').sounds.context
    await ctx.suspend()
    const resume = ctx.resume.bind(ctx)
    window.attempts = 0
    ctx.resume = () => (++attempts === 1 ? Promise.reject(new Error('interrupted')) : resume())
    played.length = 0
    pad.connected = true
    pad.axes[0] = 0.85
  })
  await page.waitForFunction(
    () =>
      attempts >= 2 &&
      document.querySelector('hornet-character').sounds.context.state === 'running',
    null,
    { timeout: 3500 },
  )
  await page.evaluate(() => {
    pad.axes[0] = 0
  })
  await page.waitForFunction(() => player.grounded)
  await page.evaluate(() => {
    played.length = 0
    pad.buttons[0].pressed = true
  })
  await page.waitForFunction(() => !player.grounded)
  await page.evaluate(() => {
    pad.buttons[0].pressed = false
  })
  await page.waitForFunction(
    () => played.some((clip) => clip.key === 'hornet_land_moss' && clip.state === 'running'),
    null,
    { timeout: 3000 },
  )
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeHidden()
})

test('gamepad gives a one-click fallback when resume is blocked and respects mute', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => document.querySelector('hornet-character').sounds.size > 0)
  await page.evaluate(async () => {
    const ctx = document.querySelector('hornet-character').sounds.context
    await ctx.suspend()
    ctx.resume = () => new Promise(() => {})
    pad.connected = pad.buttons[15].pressed = true
  })
  await page.waitForFunction(() => player.wall === 1 || (player.grounded && player.x > 1000))
  const prompt = page.getByRole('button', { name: 'Enable sound' })
  await expect(prompt).toBeVisible()
  await page.evaluate(() => {
    delete document.querySelector('hornet-character').sounds.context.resume
  })
  await prompt.click()
  await expect(prompt).toBeHidden()
  await page.evaluate(async () => {
    const game = document.querySelector('hornet-character')
    game.setSound(false)
    await game.sounds.context.suspend()
    pad.buttons[2].pressed = true
  })
  await page.waitForFunction(() => actions.includes('attack') && !player.attackTime)
  await expect(prompt).toBeVisible()
  expect(
    await page.evaluate(() => document.querySelector('hornet-character').sounds.context.state),
  ).toBe('suspended')
})
test('five separate swings chip an image, finish it and allow a clean repair', async ({ page }) => {
  await page.goto('/article.html')
  await page.locator('figure img').evaluate((img) => img.decode())
  await page.evaluate(() => {
    window.game = document.querySelector('hornet-character')
    game.shake.mode = 'off'
    window.img = document.querySelector('figure img')
    Object.assign(img.style, {
      width: '55px',
      height: '42px',
      position: 'fixed',
      left: '48%',
      bottom: '35px',
      zIndex: '10',
    })
    game.refresh()
  })
  const masks = new Set()
  for (let n = 1; n <= 5; n++) {
    await page.evaluate(() => {
      const r = img.getBoundingClientRect()
      Object.assign(player, {
        x: (r.left + r.width / 2) / game.scale - 53,
        y: game.world.height,
        grounded: true,
        face: 1,
        entering: false,
        floating: false,
        vy: 0,
      })
      game.input('attack', true)
      game.input('attack', false)
    })
    await page.waitForFunction(
      (n) =>
        actions.filter((a) => a === 'attack').length === n &&
        player.attackTime === 0 &&
        player.attackCooldown <= 0,
      n,
      { timeout: 2500 },
    )
    const state = await page.evaluate(() => [img.style.visibility, img.style.clipPath])
    if (n < 5) {
      expect(state[0]).not.toBe('hidden')
      expect(state[1]).toContain('polygon(')
      masks.add(state[1])
    } else expect(state[0]).toBe('hidden')
  }
  expect(masks.size).toBe(4)
  await page.keyboard.press('r')
  expect(await page.evaluate(() => [img.style.clipPath, img.style.visibility])).toEqual(['', ''])
})

test('pad Clawline catches the left corner of the center ledge and vaults onto it', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  const edge = await page.evaluate(() => {
    const game = document.querySelector('hornet-character')
    const rect = document.querySelector('#center').getBoundingClientRect()
    const x = rect.left / game.scale,
      y = rect.top / game.scale
    Object.assign(player, { x: x - 200, y: y + 40, face: 1, grounded: false, vy: 0 })
    pad.connected = pad.buttons[4].pressed = true
    game.addEventListener('silk-action', ({ detail }) => {
      if (detail.action === 'needleHit') window.tip = { ...player.cast.tip }
    })
    return { x, y }
  })
  await page.waitForFunction(() => poses.has('mantle') && player.grounded, undefined, {
    timeout: 2500,
  })
  expect(await page.evaluate(() => window.tip)).toEqual(edge)
  expect(await page.evaluate(() => player.y)).toBeCloseTo(edge.y)
  expect(await page.evaluate(() => player.x)).toBeGreaterThan(edge.x)
})

test('real text counts drive the impact gains for one, two and full hits', async ({ page }) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  await page.evaluate(() => {
    window.game = document.querySelector('hornet-character')
    game.shake.mode = 'off'
    window.textTarget = document.createElement('p')
    const tip = player.strike()
    textTarget.style.cssText =
      'position:fixed;transform:translate(-50%,-50%);font:10px monospace;margin:0;left:' +
      tip.x * game.scale +
      'px;top:' +
      tip.y * game.scale +
      'px'
    document.body.append(textTarget)
    const connect = AudioBufferSourceNode.prototype.connect
    AudioBufferSourceNode.prototype.connect = function (gain, ...args) {
      const key = [...game.sounds.buffers].find(([, buf]) => this.buffer === buf)?.[0]
      if (key === 'coral_wall_damage_2' || key?.startsWith('tink_'))
        window.impactNodes.push({ key, gain })
      return connect.call(this, gain, ...args)
    }
  })
  for (const count of [1, 2, 4, 8, 12]) {
    await page.evaluate((n) => {
      window.adapter?.dispose()
      textTarget.textContent = 'A'.repeat(n)
      window.adapter = game.playground(textTarget)
      window.impactNodes = []
      actions.length = 0
    }, count)
    await page.keyboard.press('j')
    await page.waitForFunction(() => actions.includes('attack') && player.attackCooldown <= 0)
    const result = await page.evaluate(() => ({
      letters: player.lettersHit,
      metal: impactNodes.filter((s) => s.key.startsWith('tink_')).map((s) => s.gain.gain.value),
      coral: impactNodes
        .filter((s) => s.key === 'coral_wall_damage_2')
        .map((s) => s.gain.gain.value),
    }))
    expect(result.letters).toBe(count)
    expect(result.metal).toHaveLength(Math.min(3, count))
    expect(result.metal[0]).toBeCloseTo(0.65 * 0.42, 5)
    expect(result.coral).toHaveLength(count === 1 ? 0 : 1)
    if (count > 1)
      expect(result.coral[0]).toBeCloseTo(0.65 * 0.56 * Math.min(1, (count - 1) / 7), 5)
  }
})

test('Tools keep grip and anklets together, and enhanced sprint plays silk footsteps', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/motion.html')
  await page.waitForFunction(() => player.grounded)
  await page.locator('#character').click()
  const tools = page.getByRole('group', { name: 'Tools' })
  await expect(tools.getByLabel('Silkspeed Anklets')).toBeChecked()
  await expect(tools.getByLabel('Cling Grip')).not.toBeChecked()
  await tools.getByLabel('Silkspeed Anklets').uncheck()
  await page.locator('#close').click()
  expect(await page.evaluate(() => player.silkspeedAnklets)).toBe(false)
  await page.locator('#character').click()
  await tools.getByLabel('Silkspeed Anklets').check()
  await page.locator('#close').click()
  await page.keyboard.down('d')
  await page.keyboard.down('k')
  await page.waitForFunction(() => player.silkspeedActive)
  await page.waitForFunction(
    () => played.some((s) => s.key.startsWith('hornet_silk_sprint_overlay_')),
    null,
    { timeout: 2000 },
  )
  await page.keyboard.up('k')
  await page.keyboard.up('d')
  expect(
    await page.evaluate(
      () => played.filter((s) => s.key === 'hornet_silk_sprint_start_burst').length,
    ),
  ).toBe(1)
})

test('the live diagram swaps fitted keyboard for full gamepad without triggering gameplay', async ({
  page,
}) => {
  await page.goto('/#moves')
  const diagram = page.locator('#diagram > svg')
  const fitted = diagram.locator('radialGradient[id^="fit-"]')
  await expect(diagram).toBeVisible()
  await expect(fitted.first()).toBeAttached()
  const slash = diagram.locator('[data-input=KeyJ]')
  await page.keyboard.down('j')
  await expect(slash).toHaveAttribute('data-pressed', '')
  await page.keyboard.up('j')
  await expect(slash).not.toHaveAttribute('data-pressed', '')

  await page.evaluate(() => {
    pad.connected = true
    pad.id = 'Xbox Wireless Controller'
    pad.buttons[0] = { pressed: true, value: 1 }
  })
  await expect(diagram).toHaveAccessibleName(/Jump, A button/)
  await expect(fitted).toHaveCount(0)
  const jump = diagram.locator('[data-input=south]').first()
  await expect(jump).toHaveAttribute('data-pressed', '')
  await page.evaluate(() => (pad.buttons[0] = { pressed: false, value: 0 }))
  await expect(jump).not.toHaveAttribute('data-pressed', '')
  await page.keyboard.press('j')
  await expect(diagram).toHaveAccessibleName(/Jump, A button/)
  await page.evaluate(() => (pad.connected = false))
  await expect(fitted.first()).toBeAttached()
  await expect(diagram).toHaveAccessibleName(/Jump, Space/)
  expect(await page.evaluate(() => actions.filter((a) => a === 'jump' || a === 'attack'))).toEqual(
    [],
  )
  await page.keyboard.press('Escape')
  await expect(diagram).toHaveCount(0)
})

test('the diagram and combinations follow the connected pad while paused', async ({ page }) => {
  await page.goto('/#moves')
  const list = page.locator('hornet-character #bindings')
  await expect(list).toBeVisible()
  await expect(page.locator('#moves, .keys, main kbd')).toHaveCount(0)
  await expect(list.locator('#device')).toHaveText('Keyboard')
  const diagram = list.locator('#diagram > svg')
  await expect(diagram).toBeVisible()
  await expect(diagram).toHaveAccessibleName(/Walk, Left Shift/)
  await expect(diagram).toHaveAccessibleName(/Move, W, A, S, D/)
  await expect(diagram).toHaveAccessibleName(/Jump, Space/)
  await list.getByRole('button', { name: 'Move list' }).click()
  await expect(list.getByRole('img', { name: 'Space', exact: true }).first()).toBeVisible()
  const soar = list.locator('dl > div').filter({ hasText: 'Silk Soar' })
  const inputs = () =>
    soar.locator('[data-input]').evaluateAll((nodes) => nodes.map((node) => node.dataset.input))
  expect(await inputs()).toEqual(['KeyS', 'ArrowDown', 'KeyE'])
  await page.evaluate(() => {
    pad.id = 'DualSense Wireless Controller'
    pad.connected = true
  })
  await expect(list.locator('#device')).toContainText('DualSense')
  await expect(list).toContainText('R2')
  await expect(list.getByRole('img', { name: 'Square button' }).first()).toBeVisible()
  await expect(list.locator('[data-input=Space]')).toHaveCount(0)
  expect(await inputs()).toEqual(['down', 'lt', 'lb'])
  await page.keyboard.press('j')
  await expect(list.locator('dl [data-input=west]:visible').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('hornet-character')).toHaveJSProperty('paused', false)
  await page.evaluate(() => (pad.buttons[9].pressed = true))
  await expect(page.locator('#panel')).toBeVisible()
  await page.evaluate(() => {
    pad.buttons[9].pressed = false
    pad.buttons[15].pressed = true
  })
  await expect(list).toBeVisible()
  await expect(list.locator('#device')).toContainText('DualSense')
  await expect(soar).toBeVisible()
  await list.getByRole('button', { name: 'Diagram' }).click()
  await expect(diagram).toBeVisible()
  await expect(diagram).toHaveAccessibleName(/Jump, Cross button/)
  await expect(diagram).not.toHaveAccessibleName(/Walk/)
  await page.evaluate(() => (pad.id = 'Xbox Wireless Controller'))
  await expect(list).toContainText('RT')
  await expect(diagram).toHaveAccessibleName(/Slash, X button/)
  await expect(list.locator('dl')).toBeHidden()
  await page.evaluate(() => (pad.connected = false))
  await expect(list.locator('#device')).toHaveText('Keyboard')
  await expect(diagram).toHaveAccessibleName(/Jump, Space/)
  await list.getByRole('button', { name: 'Move list' }).click()
  await expect(list.locator('dl [data-input=Space]').first()).toBeVisible()
  await expect(list.locator('[data-input=rt]')).toHaveCount(0)
  await expect(page).not.toHaveURL(/#moves/)
})
