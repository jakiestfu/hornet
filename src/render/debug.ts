import type { Controller, World } from '../controller'
import { body, radius } from '../physics/motion'

export const debugColors = {
  Hornet: '#32e9ff',
  Attack: '#ff4163',
  Platform: '#35e892',
  Wall: '#b47aff',
  Breakable: '#ffba3b',
}
type Ctx = CanvasRenderingContext2D

// The page adapter supplies viewport-space outlines. World and attack geometry
// come straight from the simulation, so the overlay never adds collision nodes.
export class DebugOverlay {
  enabled = false
  readonly outlines = new Set<(path: Path2D) => void>()
  private targets = new Path2D()
  private measured = -Infinity
  private left = 0
  private top = 0
  invalidate() {
    this.measured = -Infinity
  }
  draw(
    c: Ctx,
    hero: Controller,
    world: World,
    scale: number,
    ratio: number,
    dx: number,
    dy: number,
  ) {
    const now = performance.now()
    if (now - this.measured > 150 || this.left !== scrollX || this.top !== scrollY) {
      this.left = scrollX
      this.top = scrollY
      this.measured = now
      this.targets = new Path2D()
      for (const outline of this.outlines) outline(this.targets)
    }
    c.save()
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.lineWidth = 1
    c.fillStyle = debugColors.Breakable + '16'
    c.strokeStyle = debugColors.Breakable
    c.fill(this.targets, 'evenodd')
    c.stroke(this.targets)
    c.translate(dx - scrollX, dy - scrollY)
    c.scale(scale, scale)
    c.lineWidth = 2 / scale
    const line = (a: number, b: number, x: number, y: number) => {
      c.moveTo(a, b)
      c.lineTo(x, y)
    }
    c.strokeStyle = debugColors.Platform
    c.beginPath()
    line(0, world.height - 1 / scale, world.width, world.height - 1 / scale)
    for (const p of world.platforms) line(p.left, p.top, p.right, p.top)
    c.stroke()
    c.beginPath()
    c.setLineDash([5 / scale, 3 / scale])
    line(0, 1 / scale, world.width, 1 / scale)
    for (const p of world.ceilings ?? []) line(p.left, p.top, p.right, p.top)
    for (const p of world.platforms)
      if (p.bottom && p.bottom > p.top + 2) line(p.left, p.bottom, p.right, p.bottom)
    c.stroke()
    c.setLineDash([])
    c.strokeStyle = debugColors.Wall
    c.beginPath()
    for (const x of [1 / scale, world.width - 1 / scale]) line(x, 0, x, world.height)
    for (const wall of world.walls ?? []) line(wall.x, wall.top, wall.x, wall.bottom)
    c.stroke()
    c.strokeStyle = debugColors.Hornet
    c.fillStyle = debugColors.Hornet + '20'
    c.fillRect(hero.x - radius, hero.y - body, radius * 2, body)
    c.strokeRect(hero.x - radius, hero.y - body, radius * 2, body)
    c.strokeStyle = debugColors.Attack
    c.fillStyle = debugColors.Attack + '38'
    c.beginPath()
    if (hero.strikeActive) {
      const { x, y, radius, from, halfWidth = 0 } = hero.strike()
      if (from) {
        c.moveTo(from.x - halfWidth, from.y)
        c.lineTo(from.x + halfWidth, from.y)
        c.lineTo(x + halfWidth, y)
        c.lineTo(x - halfWidth, y)
        c.closePath()
      } else c.arc(x, y, radius, 0, Math.PI * 2)
    }
    if (hero.cast) {
      const cast = hero.cast
      const x = cast.tip.x,
        y = cast.kind === 'soar' ? cast.ceiling : cast.tip.y
      line(hero.x, hero.y - 49.5, x, y)
      line(x - 5, y, x + 5, y)
      line(x, y - 5, x, y + 5)
    }
    c.fill()
    c.stroke()
    c.restore()
  }
}
