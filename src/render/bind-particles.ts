// Charge and release leave independent motes in document coordinates.
type Mote = {
  x: number
  y: number
  vx: number
  vy: number
  drag: number
  radius: number
  life: number
  age: number
}

export class BindParticles {
  private motes: Mote[] = []
  private center = { x: 0, y: 0 }
  private burstAge = Infinity

  get count() {
    return this.motes.length
  }
  clear() {
    this.motes.length = 0
    this.burstAge = Infinity
  }
  // SpriteFlash.flashFocusHeal and FlashRoutine. The fade outlives BindBurst.
  get flash() {
    const t = this.burstAge
    return 0.85 * Math.max(0, Math.min(t / 0.01, 1, (0.37 - t) / 0.35))
  }
  get lightFrame() {
    return Math.floor(this.burstAge * 20 + 1e-8)
  }
  charge(x: number, y: number, random = Math.random) {
    this.clear()
    this.scatter(x, y, true, random)
  }
  emit(x: number, y: number, random = Math.random) {
    this.clear()
    this.center = { x, y }
    this.burstAge = 0
    this.scatter(x, y, false, random)
  }
  private scatter(x: number, y: number, charging: boolean, random: () => number) {
    const count = (charging ? 11 : 16) + Math.floor(random() * 7)
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2
      const speed = charging ? 150 + random() * 210 : 380 + random() * 530
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      this.motes.push({
        x: x + dx * random() * 14,
        y: y + dy * random() * 28,
        vx: speed * dx,
        vy: speed * dy * 0.68 - (charging ? 225 : 120),
        drag: charging ? 2.6 : 4 + random() * 2,
        radius: 2.1 + random() * 3,
        life: (charging ? 0.24 : 0.4) + random() * 0.29,
        age: charging ? -random() * 0.12 : -0.04,
      })
    }
  }
  update(dt: number) {
    this.burstAge += dt
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const p = this.motes[i]
      p.age += dt
      if (p.age < 0) continue
      if (p.age >= p.life) {
        this.motes.splice(i, 1)
        continue
      }
      const damping = Math.exp(-p.drag * dt)
      p.vx *= damping
      p.vy *= damping
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
  }
  draw(c: CanvasRenderingContext2D, light: (frame: number) => void, reduced: boolean) {
    if (!this.count) return
    const { x, y } = this.center
    const t = this.burstAge
    if (t < 0.37 && !reduced) {
      // Keep the warm spill local so the rest of the page remains readable.
      const glow = c.createRadialGradient(x, y, 0, x, y, 255)
      glow.addColorStop(0, 'rgba(255,243,222,0.7)')
      glow.addColorStop(0.38, 'rgba(255,222,180,0.32)')
      glow.addColorStop(1, 'rgba(255,222,180,0)')
      c.fillStyle = glow
      c.globalAlpha = 1 - t / 0.37
      c.fillRect(x - 255, y - 255, 510, 510)
    }
    if (this.lightFrame < 4) {
      c.save()
      c.translate(x, y)
      c.scale(1.845 / 2, 1.845 / 2)
      c.globalAlpha = reduced ? 0.28 : 1
      light(this.lightFrame)
      c.restore()
    }
    c.fillStyle = '#fff'
    c.shadowColor = '#fff2db'
    c.shadowBlur = 5
    for (const p of this.motes) {
      if (p.age <= 0) continue
      const fade = Math.min(1, p.age / 0.04, (p.life - p.age) / 0.2)
      c.globalAlpha = reduced ? fade * 0.35 : fade
      c.beginPath()
      c.arc(p.x, p.y, p.radius * Math.sqrt(fade), 0, 2 * Math.PI)
      c.fill()
    }
  }
}
