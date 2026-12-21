// The charge silk is an atlas clip. The release scatters independent motes
// in document coordinates, so moving Hornet never drags the burst along.
type Mote = {
  x: number
  y: number
  vx: number
  vy: number
  drag: number
  gravity: number
  width: number
  life: number
  age: number
  streak: boolean
}

export class BindParticles {
  private motes: Mote[] = []
  private center = { x: 0, y: 0 }
  get count() {
    return this.motes.length
  }
  clear() {
    this.motes.length = 0
  }
  emit(x: number, y: number, random = Math.random) {
    this.clear()
    this.center = { x, y }
    const count = 30 + Math.floor(random() * 13)
    for (let i = 0; i < count; i++) {
      const streak = i < 12
      const angle = random() * Math.PI * 2
      const speed = streak ? 480 + random() * 530 : 95 + random() * 320
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      this.motes.push({
        x: x + dx * random() * 14,
        y: y + dy * random() * 21,
        vx: speed * dx,
        vy: speed * dy * (streak ? 0.46 : 0.76) - 48,
        drag: streak ? 6 : 2 + random() * 3,
        gravity: 65 + random() * 125,
        width: 0.65 + random() * 1.55,
        life: streak ? 0.11 + random() * 0.14 : 0.27 + random() * 0.41,
        age: 0,
        streak,
      })
    }
  }
  update(dt: number) {
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const p = this.motes[i]
      p.age += dt
      if (p.age >= p.life) {
        this.motes.splice(i, 1)
        continue
      }
      const damping = Math.exp(-p.drag * dt)
      p.vx *= damping
      p.vy = p.vy * damping + p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
  }
  draw(c: CanvasRenderingContext2D, light: () => void) {
    if (!this.count) return
    const age = this.motes[0].age
    if (age < 0.12) {
      c.save()
      c.translate(this.center.x, this.center.y)
      c.scale(0.5, 0.5)
      c.globalAlpha = 1 - age / 0.12
      light()
      c.restore()
    }
    c.lineCap = 'round'
    c.strokeStyle = '#fff'
    c.shadowColor = 'rgba(213,248,255,0.88)'
    c.shadowBlur = 4
    for (const p of this.motes) {
      const remaining = 1 - p.age / p.life
      const trail = Math.min(p.age, p.streak ? 0.036 : 0.009)
      c.globalAlpha = Math.sqrt(remaining)
      c.lineWidth = p.width * (p.streak ? 1 : 1.65) * Math.sqrt(remaining)
      c.beginPath()
      c.moveTo(p.x - p.vx * trail, p.y - p.vy * trail)
      c.lineTo(p.x, p.y)
      c.stroke()
    }
  }
}
