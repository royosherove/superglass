import { leastAndMost } from '../model/geometry'
import { startViewOf } from '../model/startView'
import type { ArchDocument, CameraPose, Projection, Vec3 } from '../model/types'

/** THE EYE THAT A 3D PICTURE IS SEEN WITH, by reckoning alone: from the usual view, a saved one or any other, on a stage of a given size. */

/** Seen from lower than this, in degrees over the ground, the names of a drawing stand up. */
const LOWEST = 26
/** The lens of the stage, in degrees from the top of the picture to its foot. */
export const LENS = 35
/** The part of the picture that the stage leaves free of a drawing: its `FIT_PADDING.sheets` on each side (src/scene/stage/constants.ts). */
const MARGIN = 1 - 1 / (1 + 2 * 0.03)
/** A camera without perspective stands this many times the size of the drawing away from it: past all of it. */
const FAR = 2
/** How often the camera is turned to the middle of what it sees. */
const TURNS = 8
const degrees = (angle: number): number => (angle * Math.PI) / 180
export const less = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1
  return { x: a.x / length, y: a.y / length, z: a.z / length }
}

/** The eye that a diagram is looked at with: where a place lands in the picture, and the way from a place to the eye. */
export interface Eye {
  /** A place in the picture, y down, and how many pixels a unit is there; null behind the eye. */
  seen: (at: Vec3) => { x: number; y: number; scale: number } | null
  /** The whole way from a place to the eye. */
  toward: (at: Vec3) => Vec3
}

/** The size of the stage, in pixels. */
export interface Frame {
  width: number
  height: number
}

/** Whether that is straight down or up, where no side is ahead: the picture stands then as from the front. */
export const straight = ({ x, z }: Vec3): boolean => Math.hypot(x, z) < 1e-6

/** The frame of an eye that looks along `ahead`: what is right of it and what is up. */
export function turned(ahead: Vec3): { right: Vec3; up: Vec3 } {
  const right = straight(ahead) ? { x: 1, y: 0, z: 0 } : unit({ x: -ahead.z, y: 0, z: ahead.x })
  return { right, up: { x: right.y * ahead.z - right.z * ahead.y, y: right.z * ahead.x - right.x * ahead.z, z: right.x * ahead.y - right.y * ahead.x } }
}

/** A direction that a picture looks from: degrees round from the south, degrees over the ground, and whether what is far is drawn smaller. */
export interface Look {
  round: number
  up: number
  projection: Projection
}

/** The usual view. */
export const USUAL: Look = { round: 35, up: 35, projection: 'perspective' }

/** The camera that looks from there with every one of `places` in the picture, as large as it has room for. */
export function poseOf({ round, up: over, projection }: Look, places: readonly Vec3[], frame: Frame): CameraPose {
  const away = { x: Math.sin(degrees(round)) * Math.cos(degrees(over)), y: Math.sin(degrees(over)), z: Math.cos(degrees(round)) * Math.cos(degrees(over)) }
  const ahead = { x: -away.x, y: -away.y, z: -away.z }
  const { right, up } = turned(ahead)
  const depth = leastAndMost(places.map((at) => dot(at, ahead)))
  const middle = (depth.least + depth.most) / 2
  const place = (across: number, high: number, far: number): CameraPose['position'] => [right.x * across + up.x * high + ahead.x * far, right.y * across + up.y * high + ahead.y * far, right.z * across + up.z * high + ahead.z * far]
  if (projection === 'orthographic') {
    const [across, high] = [right, up].map((along) => leastAndMost(places.map((at) => dot(at, along))))
    const [wide, tall] = [across, high].map(({ least, most }) => Math.max(most - least, 1))
    const at = [(across.least + across.most) / 2, (high.least + high.most) / 2] as const
    return { position: place(...at, middle - FAR * Math.max(wide, tall, depth.most - depth.least)), target: place(...at, middle), projection, zoom: (1 - MARGIN) * Math.min(frame.width / wide, frame.height / tall) }
  }
  // As near as every place is in the picture, looking where its middle is: the stage's own steps (`lensFit` of src/scene/stage/math.ts).
  const tall = Math.tan(degrees(LENS / 2)) * (1 - MARGIN)
  const wide = tall * (frame.width / frame.height)
  const points = places.map((at) => ({ x: dot(at, right), y: dot(at, up), z: dot(at, ahead) - middle }))
  const [across, high] = [leastAndMost(points.map(({ x }) => x)), leastAndMost(points.map(({ y }) => y))]
  let [x, y] = [(across.least + across.most) / 2, (high.least + high.most) / 2]
  const awayAt = (): number => points.reduce((most, at) => Math.max(most, Math.max(Math.abs(at.x - x) / wide, Math.abs(at.y - y) / tall) - at.z), 1e-3)
  let distance = awayAt()
  for (let turn = 0; turn < TURNS; turn++) {
    const seen = points.map((at) => ({ x: (at.x - x) / (distance + at.z), y: (at.y - y) / (distance + at.z) }))
    const [sides, ends] = [leastAndMost(seen.map((at) => at.x)), leastAndMost(seen.map((at) => at.y))]
    x += ((sides.least + sides.most) / 2) * distance
    y += ((ends.least + ends.most) / 2) * distance
    distance = awayAt()
  }
  return { position: place(x, y, middle - distance), target: place(x, y, middle), projection, zoom: 1 }
}

/** The way from what a camera looks at to the camera. */
export const awayFrom = ({ position, target }: Pick<CameraPose, 'position' | 'target'>): Vec3 => {
  const [x, y, z] = position.map((at, axis) => at - target[axis])
  return unit({ x, y, z })
}
export const isLow = (away: Vec3): boolean => !(away.y > Math.sin(degrees(LOWEST)))

/** The eye of a camera. Null where it looks from so low, or so straight down, that no lying name is hidden. */
export function eyeFrom(pose: CameraPose, frame: Frame): Eye | null {
  const away = awayFrom(pose)
  return isLow(away) || away.y > 0.999 ? null : eyeAnywhere(pose, frame)
}

/** The eye of a camera wherever it stands: level and straight above as well. */
export function eyeAnywhere({ position: from, target: to, projection, zoom }: CameraPose, frame: Frame): Eye {
  const [position, target] = [from, to].map(([x, y, z]) => ({ x, y, z }))
  const away = unit(less(position, target))
  const ahead = { x: -away.x, y: -away.y, z: -away.z }
  const { right, up } = turned(ahead)
  if (projection === 'orthographic') {
    const far = 1e6
    return {
      seen: (at) => ({ x: frame.width / 2 + dot(less(at, target), right) * zoom, y: frame.height / 2 - dot(less(at, target), up) * zoom, scale: zoom }),
      toward: () => ({ x: away.x * far, y: away.y * far, z: away.z * far }),
    }
  }
  const pixels = frame.height / 2 / Math.tan(degrees(LENS / 2))
  return {
    seen: (at) => {
      const way = less(at, position)
      const depth = dot(way, ahead)
      if (depth < 1) return null
      const scale = pixels / depth
      return { x: frame.width / 2 + dot(way, right) * scale, y: frame.height / 2 - dot(way, up) * scale, scale }
    },
    toward: (at) => less(position, at),
  }
}

/** The camera that a diagram is looked at with: `look`, else its start view, else the usual one with every one of `places` in the picture. */
const cameraOf = (view: ArchDocument, places: readonly Vec3[], frame: Frame, look?: Look): CameraPose | null =>
  places.length === 0 ? null : look ? poseOf(look, places, frame) : (startViewOf(view.views)?.pose ?? poseOf(USUAL, places, frame))

/** The eye of a diagram: of its start view, else the usual one. */
export function eyeOf(view: ArchDocument, places: readonly Vec3[], frame: Frame): Eye | null {
  const pose = cameraOf(view, places, frame)
  return pose && eyeFrom(pose, frame)
}
