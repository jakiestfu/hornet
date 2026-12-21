import type { Controller } from '../controller'
import { BindParticles } from './bind-particles'
import { Animator, frame } from '../animation/animator'
import { clips } from '../animation/clips'
import { soarThreadFrame } from '../animation/soar'
import { sheet, data, sprite } from './atlas'

type Ctx = CanvasRenderingContext2D
export class Painter {
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  contact?: { x: number; y: number; frame: number; face: number }
  readonly particles = new BindParticles()
  silkFilter = 'none'
  private readonly animator = new Animator()

  private drawAction(c: Ctx, m: Controller, t: number) {
    const sample = this.animator.sample(m, t)
    if (sample.offsetY) c.translate(0, sample.offsetY)
    sprite(c, sample.body, sample.planted)
    const flash = this.reducedMotion.matches ? 0 : this.particles.flash
    if (flash) {
      // The character is the only layer on the cleared canvas at this point.
      // Mix white into its opaque pixels without brightening the silk or page.
      const [, , w, h, ox, oy] = data[sample.body]
      c.save()
      c.globalCompositeOperation = 'source-atop'
      c.globalAlpha = flash
      c.fillStyle = '#fff'
      c.fillRect(ox - w / 2, -oy - h / 2, w, h)
      c.restore()
    }

    if (sample.effect) sprite(c, sample.effect)
    if (sample.silk) {
      c.save()
      c.filter = this.silkFilter
      sprite(c, sample.silk)
      if (sample.mirrorSilk) {
        c.scale(-1, 1)
        sprite(c, sample.silk)
      }
      c.restore()
    }
  }
  draw(c: Ctx, m: Controller, t: number) {
    if (!sheet) return
    c.save()
    const cast = m.cast
    if (cast?.kind === 'clawline' && cast.age >= 0.15 && cast.age < 0.4) {
      const since = cast.age - 0.15
      const x = cast.tip.x
      const length = Math.abs(x - m.x)
      const rise = cast.tip.y - (m.y - 49.5)
      const needle = frame('needle', since, 20)
      const [, , w, , ox] = data[needle]
      const scale = Math.min(0.5, length / (w / 2 + ox))
      c.save()
      c.translate(m.x, m.y - 49.5)
      c.scale(m.face, 1)
      const end = Math.max(0, length - (w / 2 + ox) * scale)
      if (end > 0) {
        c.save()
        const [sx, sy, sw, sh] = data[frame('thread', since, 30)]
        // Stretch the packed thread between the moving wrist and the base of the needle.
        c.transform(1, rise / end, 0, -1, 0, 0)
        c.filter = this.silkFilter
        c.drawImage(sheet, sx, sy, sw, sh, 0, -sh * 0.2, end + 4, sh * 0.4)
        c.restore()
      }
      c.translate(length, rise)
      c.scale(-scale, scale)
      // The needle's world coordinate is its point, not its center.
      c.translate(w / 2 - ox, 0)
      sprite(c, needle)
      c.restore()
    }
    if (
      sheet &&
      cast?.kind === 'soar' &&
      cast.age >= cast.throwAt &&
      cast.recall?.caught === undefined
    ) {
      const y = cast.tip.y
      const length = Math.max(0, m.y - 50 - y)
      const needleHeight = Math.min(114.5, length)
      const threadHeight = length - needleHeight
      c.save()
      c.translate(m.x, y)
      const thread = soarThreadFrame(cast)
      if (thread && threadHeight > 0) {
        const [sx, sy, w, h] = data[thread]
        c.save()
        c.filter = this.silkFilter
        c.drawImage(sheet, sx, sy, w, h, -w * 0.25, needleHeight - 11, w * 0.5, threadHeight + 14)
        c.restore()
      }
      // Frame 405 has transparent padding. Its first solid tip pixel is
      // (3, 10) and its handle ends on row 210. Anchor that tip at impact.
      const [sx, sy, w] = data[clips.verticalNeedle[0]]
      c.drawImage(sheet, sx, sy + 10, w, 201, -3.5 * 0.54, 0, w * 0.54, needleHeight)
      c.restore()
    }
    // On the supplied wall frames the planted toe sits about 20 atlas pixels
    // inside the collider. Shift only the artwork, keeping the simulation stable.
    // The simulation can run several steps between paints. Show the actual
    // frame at contact once, before drawing the rebound above the target.
    const hit = this.contact
    this.contact = undefined
    if (hit) {
      c.translate(hit.x, hit.y - 49.5)
      c.scale(-hit.face * 0.5, 0.5)
      sprite(c, clips.down[3 + hit.frame])
      sprite(c, clips.downFx[hit.frame])
    } else {
      c.translate(m.x + m.wall * 10, m.y - 49.5)
      c.scale(-m.face * 0.5, 0.5)
      this.drawAction(c, m, t)
    }
    c.restore()
    if (this.particles.count) {
      c.save()
      c.filter = this.silkFilter
      this.particles.draw(c, (i) => sprite(c, clips.bindLight[i]), this.reducedMotion.matches)
      c.restore()
    }
  }
}
