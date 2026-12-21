import { Controller, apexHold, soarReach, fastBind, hunter } from './controller'
import { BindParticles } from './bind-particles'
import { ReboundPicker, reboundClips, reboundPlaying } from './rebound'
import { clips } from './clips'
import { soarBodyFrame, soarChargeFrame, soarFlash, soarThreadFrame } from './soar'
import texture from '../assets/hornet.webp'
import frames from '../assets/frames.json'
type Ctx = CanvasRenderingContext2D
// Decode the bundled bytes without a URL request or a page img-src exception.
let sheet: ImageBitmap | undefined
void createImageBitmap(new Blob([texture], { type: 'image/webp' })).then((bitmap) => {
  sheet = bitmap
})
const data: Record<number, number[]> = frames
type Clip = keyof typeof clips

function frame(name: Clip, time: number, fps: number, loop?: number) {
  const ids = clips[name]
  const i = Math.max(0, Math.floor(time * fps))
  if (i < ids.length) return ids[i]
  return loop === undefined ? ids[ids.length - 1] : ids[loop + ((i - loop) % (ids.length - loop))]
}
// The exported cloak is a muted wine red (#79404b in idle0000). Give
// just the red pigment a brighter stage light. Keep neutrals and alpha intact.
// Cache by frame so an idle character does no repeated pixel readback.
const lit = new Map<number, HTMLCanvasElement | null>()
const plantedOffset = new Map<number, number>()
function litFrame(id: number, atlas: ImageBitmap) {
  if (lit.has(id)) return lit.get(id)
  const [x, y, w, h] = data[id]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(atlas, x, y, w, h, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const bytes = pixels.data
  // The feet pivot is 99 atlas pixels below the actor center. Measure once
  // from the opaque silhouette, ignoring antialiasing and transparent padding.
  for (let a = bytes.length - 1; a >= 3; a -= 4) {
    if (bytes[a] < 110) continue
    const sole = Math.floor(a / (4 * w)) + 1 - h / 2 - data[id][5]
    plantedOffset.set(id, 99 - sole)
    break
  }
  let changed = false
  for (let i = 0; i < bytes.length; i += 4) {
    const pigment = bytes[i] - Math.max(bytes[i + 1], bytes[i + 2]) - 6
    if (pigment <= 0 || !bytes[i + 3]) continue
    bytes[i] += 2.35 * pigment
    bytes[i + 1] -= 0.75 * pigment
    bytes[i + 2] -= 0.45 * pigment
    changed = true
  }
  if (changed) ctx.putImageData(pixels, 0, 0)
  const result = changed ? canvas : null
  lit.set(id, result)
  return result
}

function sprite(c: Ctx, id: number, planted = false) {
  if (!id || !sheet) return
  const [x, y, w, h, ox, oy] = data[id]
  // Sprite pivots are relative to the actor center. Atlas Y offsets point up.
  const tinted = litFrame(id, sheet)
  const top = -oy - h / 2 + (planted ? (plantedOffset.get(id) ?? 0) : 0)
  if (tinted) c.drawImage(tinted, ox - w / 2, top)
  else c.drawImage(sheet, x, y, w, h, ox - w / 2, top, w, h)
}

export class Painter {
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  contact?: { x: number; y: number; frame: number; face: number }
  readonly particles = new BindParticles()
  silkFilter = 'none'
  private rebounds = new ReboundPicker()
  private rebound: ReturnType<ReboundPicker['next']> = 'DownSpikeBounce 1'
  private last = ''
  private changed = 0
  private transition: Clip | null = null
  private drawAction(c: Ctx, m: Controller, t: number) {
    const action = m.pose
    const pose =
      (action === 'jump' || action === 'fall') && reboundPlaying(this.rebound, m.bounceAge)
        ? 'bounce'
        : action
    if (this.last !== pose) {
      this.transition =
        pose !== 'idle'
          ? null
          : ['walk', 'run', 'sprint', 'dash'].includes(this.last)
            ? 'stop'
            : ['fall', 'jump', 'glide', 'double', 'bounce'].includes(this.last)
              ? 'land'
              : null
      if (pose === 'run' && this.last === 'attack' && !m.attackDir.y && !m.wallStrike)
        this.transition = 'slashRun'
      if (pose === 'bounce') this.rebound = this.rebounds.next()
      this.last = pose
      this.changed = t
    }
    const age = t - this.changed
    const play = (name: Clip, fps: number, loop?: number, time = age) =>
      sprite(
        c,
        frame(name, time, fps, loop),
        m.grounded && (pose === 'idle' || pose === 'walk' || pose === 'mantleLand'),
      )
    switch (pose) {
      case 'idle':
        if (this.transition === 'land' && age < 14 / 24) play('land', 24)
        else if (this.transition === 'stop' && age < 6 / 15) play('stop', 15)
        else play('idle', 12, 0)
        break
      case 'walk':
        play('walk', 12, 0)
        break
      case 'run':
        if (this.transition === 'slashRun' && age < 0.21) play('slashRun', 1 / 0.07)
        else play('run', 15, 0, this.transition === 'slashRun' ? age - 0.21 : age)
        break
      case 'sprint':
        play('sprint', m.sprintFps, 1)
        break
      case 'taunt':
        play('taunt', 24, undefined, 23 / 24 - m.tauntTime)
        break
      case 'bind': {
        const { air, age } = m.binding!
        if (age < fastBind.charge) {
          const sample = Math.floor(age * 50 + 1e-8)
          sprite(c, (air ? clips.bindAir : clips.bindGround)[sample])
          c.filter = this.silkFilter
          sprite(c, clips.bindSilk[sample])
        } else {
          play(air ? 'bindBurstAir' : 'bindBurstGround', 12, undefined, age - fastBind.charge)
        }
        break
      }
      case 'dash':
        play(m.airDash ? 'airDash' : 'dash', m.airDash ? 36 : 16)
        break
      case 'roll':
        play('sprintAir', 17, 4, m.rollAge)
        break
      case 'jump':
        play('airborne', 18)
        break
      case 'fall':
        if (m.holdingApex) {
          const id = frame('soarRoof', m.soarFallAge, clips.soarRoof.length / apexHold)
          // Crown offsets measured from the first opaque row of each supplied frame.
          const reach: Record<number, number> = {
            413: 79.25,
            379: 84,
            415: 87,
            395: 87.25,
            403: 84.75,
          }
          c.translate(0, 2 * (reach[id] - soarReach))
          sprite(c, id)
        } else if (m.soarFallAge < apexHold + clips.soarFall.length / 18)
          play('soarFall', 18, undefined, m.soarFallAge - apexHold)
        else if (m.airSprinting) play('sprintAir', 17, 4, m.sprintAirAge)
        else play('airborne', 15, 12, age + 7 / 15)
        break
      case 'double':
        play('double', 22, undefined, m.doubleAge)
        break
      case 'glide':
        play('glide', 18, 5)
        break
      case 'bounce': {
        const { clip, fps } = reboundClips[this.rebound]
        play(clip, fps, undefined, m.bounceAge)
        break
      }
      case 'diveEnd':
        play('downRecovery', 15, undefined, m.recoveryAge)
        break
      case 'diveLand':
        play('downLand', 15, undefined, m.recoveryAge)
        break
      case 'climb':
        play('climb', 12, 7)
        break
      case 'slide':
        play('slide', 12, 6)
        break
      case 'mantle': {
        const a = m.mantle!.age
        const index = a < 0.2 ? Math.floor(a * 25) : 5 + Math.floor((a - 0.2) * 30)
        sprite(c, clips.mantle[Math.min(7, index)])
        break
      }
      case 'mantleLand':
        play('mantleLand', 25, undefined, m.mantleLandAge)
        break
      case 'cling':
        play('cling', 14, 3)
        break
      case 'soar': {
        const cast = m.cast
        if (cast?.kind !== 'soar') break
        const body = soarBodyFrame(cast)
        sprite(c, body)
        const white = soarFlash(cast, this.reducedMotion.matches)
        if (white) {
          // The character is the only layer on the cleared canvas at this point.
          // Mix white into its opaque pixels without brightening the silk or page.
          const [, , w, h, ox, oy] = data[body]
          c.save()
          c.globalCompositeOperation = 'source-atop'
          c.globalAlpha = white
          c.fillStyle = '#fff'
          c.fillRect(ox - w / 2, -oy - h / 2, w, h)
          c.restore()
        }
        const silk = soarChargeFrame(cast)
        if (silk) {
          // The FSM starts Antic Effect L and R together.
          c.save()
          c.filter = this.silkFilter
          sprite(c, silk)
          c.scale(-1, 1)
          sprite(c, silk)
          c.restore()
        }
        break
      }
      case 'clawline':
        play('clawline', 20, undefined, m.cast?.age)
        break
      case 'attack': {
        const a = m.attackAge
        if (m.wallStrike) {
          play('wall', 16, undefined, a)
          play('wallFx', 16, undefined, a)
        } else if (m.attackDir.y === 1) {
          if (a + 1e-8 < hunter.antic) sprite(c, clips.down[Math.min(2, Math.floor(a / 0.023333))])
          else {
            sprite(c, clips.down[3 + m.diveFrame])
            play('downFx', 1 / 0.03, undefined, Math.max(0, a - hunter.antic))
          }
        } else if (m.attackDir.y === -1) {
          sprite(c, clips.up[m.slashFrame])
          sprite(c, clips.upFx[m.slashFrame])
        } else {
          const idx = m.slashFrame
          sprite(c, (m.alt ? clips.alt : clips.slash)[idx])
          sprite(c, (m.alt ? clips.altFx : clips.slashFx)[idx])
        }
        break
      }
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
    if (sheet && cast?.kind === 'soar' && cast.age >= cast.throwAt) {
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
      this.particles.draw(c, () => sprite(c, clips.bindLight[0]))
      c.restore()
    }
  }
}
