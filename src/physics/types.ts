export type Point = { x: number; y: number }
export type Surface = {
  left: number
  right: number
  top: number
  bottom?: number
  section?: 'top' | 'bottom'
  imageEdge?: 'top' | 'bottom'
  border?: 'top' | 'bottom'
}
export type ImageWall = { x: number; top: number; bottom: number; side: 1 | -1; rail?: boolean }
export type World = {
  walls?: ImageWall[]
  width: number
  height: number
  platforms: Surface[]
  ceilings?: Surface[]
  entryToFloor?: boolean
  viewHeight?: number
  viewTop?: number
}
export type Action =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'walk'
  | 'dash'
  | 'attack'
  | 'clawline'
  | 'bind'
  | 'taunt'
export type Impact = 'tink' | 'break' | 'letter'
export type Effect =
  | 'bind'
  | 'bindBurst'
  | 'bindCancel'
  | 'jump'
  | 'double'
  | 'wallGrip'
  | 'land'
  | 'hardLand'
  | Impact
  | 'dash'
  | 'attack'
  | 'clawline'
  | 'soar'
  | 'taunt'
  | 'pogo'
  | 'needleHit'
  | 'soarCharge'
  | 'soarReady'
  | 'soarCancel'
  | 'soarCatch'
  | 'soarThrow'
  | 'soarLaunch'
  | 'soarHit'
  | 'soarApex'

export type Cast =
  | {
      kind: 'clawline'
      age: number
      startX: number
      tip: Point
      blocked: boolean
      corner?: boolean
    }
  | {
      kind: 'soar'
      age: number
      startY: number
      tip: Point
      ceiling: number
      throwAt: number
      cancelAt: number
      hitAt: number
      reelAt: number
      recall?: { started: number; caught?: number }
      distant: boolean
      wait: number
    }
