// Menu_Styles/Hornet_Style, in camera-relative coordinates. The box emitters
// are rotated -90 degrees around X, so local Z is up. See SOURCES.md.
const layers = [
  {
    x: -7.79,
    y: -21.51,
    z: 114.71,
    width: 87.69,
    height: 41.48,
    depth: 10.05,
    max: 150,
    rate: 450,
    life: [2, 10],
    size: [0.9, 0.9],
    drift: [0.87, 5.2],
    spin: -0.087,
    fade: 0.559,
  },
  {
    x: -9.82,
    y: -13.09,
    z: 51.11,
    width: 30.95,
    height: 18.29,
    depth: 39.62,
    max: 220,
    rate: 50,
    life: [2, 8],
    size: [0.6, 0.9],
    drift: [-0.89, 6.77],
    spin: -0.087,
    fade: 0.844,
  },
  {
    x: -5.69,
    y: -3.61,
    z: 14.42,
    width: 13.46,
    height: 6.26,
    depth: 7.25,
    max: 20,
    rate: 50,
    life: [1, 5],
    size: [0.4, 0.7],
    drift: [-0.89, 6.77],
    spin: 0.087,
    fade: 0.844,
  },
] as const

// Unity size over lifetime keys [time, value, tangent].
const keys = [
  [0, 0.919, 0.592],
  [0.122, 1, 0],
  [0.643, 0.905, -0.418],
  [0.996, 0.297, -3.439],
]
function sizeAt(age: number) {
  for (let i = 1; i < keys.length; i++) {
    const [end, b, db] = keys[i]
    if (age > end) continue
    const [start, a, da] = keys[i - 1]
    const span = end - start
    const t = (age - start) / span
    return a + (b - a) * t * t * (3 - 2 * t) + span * t * (1 - t) * (da * (1 - t) - db * t)
  }
  return keys[keys.length - 1][1]
}

const range = (a: number, b: number) => a + Math.random() * (b - a)
const sample = ([a, b]: readonly [number, number]) => range(a, b)
const spread = (width: number) => range(-width / 2, width / 2)
type Layer = (typeof layers)[number]
function spawn(layer: Layer, born: number) {
  return {
    born,
    life: sample(layer.life),
    x: layer.x + spread(layer.width),
    y: layer.y + spread(layer.height),
    z: layer.z + spread(layer.depth),
    vx: sample(layer.drift),
    vy: range(4, 9),
    size: sample(layer.size),
    spin: range(0.028, layer.spin),
  }
}

// Paint the amber halo and hot center once, independent of the player atlas.
function ember() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 96
  const brush = sprite.getContext('2d')!
  brush.translate(48, 48)
  const glow = brush.createRadialGradient(0, 0, 0, 0, 0, 48)
  glow.addColorStop(0, '#ff9c5090')
  glow.addColorStop(0.29, '#fb4d1725')
  glow.addColorStop(0.61, '#ff42000b')
  glow.addColorStop(1, '#e12f0000')
  brush.fillStyle = glow
  brush.fillRect(-48, -48, 96, 96)
  brush.scale(0.115, 0.64)
  const core = brush.createRadialGradient(0, 0, 0, 0, 0, 48)
  core.addColorStop(0, '#fff7c5')
  core.addColorStop(0.35, '#ffb258')
  core.addColorStop(1, '#ff501000')
  brush.fillStyle = core
  brush.fillRect(-48, -48, 96, 96)
  return sprite
}

export function startSparks(
  canvas: HTMLCanvasElement,
  toggle: HTMLButtonElement,
  quiet: boolean,
  speed: number,
) {
  const context = canvas.getContext('2d')
  if (!context) return
  const ctx = context
  const sprite = ember()
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const key = 'hornet.ts.sparks.paused'
  let paused = motion.matches
  const density = quiet ? 0.45 : 1
  const fields = layers.map((layer) => ({
    layer,
    next: 0,
    sparks: [] as ReturnType<typeof spawn>[],
  }))
  let time = 0,
    last = 0,
    frame = 0

  function advance(dt: number) {
    time += dt
    for (const field of fields) {
      const { layer, sparks } = field
      for (let i = sparks.length - 1; i >= 0; i--) {
        if (time - sparks[i].born >= sparks[i].life) sparks.splice(i, 1)
      }
      while (field.next < time) {
        if (sparks.length < Math.round(layer.max * density)) sparks.push(spawn(layer, field.next))
        field.next += 1 / (layer.rate * density)
      }
    }
  }

  function draw() {
    const { width, height } = canvas
    const focal = height / (2 * Math.tan(Math.PI / 15))
    ctx.resetTransform()
    ctx.clearRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'lighter'
    for (const { layer, sparks } of fields) {
      for (const p of sparks) {
        const elapsed = time - p.born
        const age = elapsed / p.life
        const scale = focal / p.z
        const x = width / 2 + (p.x + p.vx * elapsed) * scale
        const y = height / 2 - (p.y + p.vy * elapsed) * scale
        const size = scale * p.size * sizeAt(age)
        if (x < -size || x > width + size || y < -size || y > height + size) continue
        const angle = 0.42 - p.spin * elapsed
        const c = Math.cos(angle),
          s = Math.sin(angle)
        ctx.setTransform(c, s, -s, c, x, y)
        ctx.globalAlpha = Math.max(0, Math.min(1, age / 0.032, (1 - age) / (1 - layer.fade)))
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size)
      }
    }
  }

  function animate(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
    advance(dt * speed)
    last = now
    draw()
    frame = requestAnimationFrame(animate)
  }
  function refresh() {
    cancelAnimationFrame(frame)
    if (document.hidden) return
    const ratio = Math.min(devicePixelRatio, 1.5)
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    draw()
    last = performance.now()
    if (speed > 0 && !paused) frame = requestAnimationFrame(animate)
  }

  function setPaused(value: boolean) {
    paused = value
    toggle.toggleAttribute('data-paused', paused)
    toggle.title = paused ? 'Resume background animation' : 'Pause background animation'
    toggle.setAttribute('aria-label', toggle.title)
    refresh()
  }
  function restorePreference() {
    let saved = false
    try {
      saved = localStorage.getItem(key) === 'true'
    } catch {
      // Storage can be blocked. The button still works for this page.
    }
    setPaused(saved || motion.matches)
  }
  // Prewarm to avoid an empty sky or a synchronized first wave.
  for (let i = 0; i < 360; i++) advance(1 / 30)
  toggle.hidden = speed === 0
  toggle.addEventListener('click', (event) => {
    if (event.detail) toggle.blur()
    setPaused(!paused)
    try {
      if (paused) localStorage.setItem(key, 'true')
      else localStorage.removeItem(key)
    } catch {
      // Keep the in-memory preference.
    }
  })
  motion.addEventListener('change', restorePreference)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restorePreference()
  })
  window.addEventListener('storage', (event) => {
    if (event.key === key) restorePreference()
  })
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('resize', refresh)
  restorePreference()
}
