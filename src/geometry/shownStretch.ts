import type { EdgeEnd } from '../model/halfShown'
import type { MeasuredPath } from './path'
import { ROUTE_METRICS } from './routing'

/**
 * How much of a connector is drawn when only one of its ends is seen (src/model/halfShown.ts), and how strong:
 * it leaves the shape that is seen as the connector it is, is fainter the further it runs from that shape, and
 * goes out in the air where it leaves its sheet toward the layer that is not shown. Nothing is drawn at the
 * level of that layer. One rule for the stage and for a flat drawing; pure, over the path as it is drawn.
 */

/** The strength of the line where it leaves its sheet: from there it goes out. */
export const HALF_AT_FOOT = 0.45
/** How much of its climb toward the layer that is not shown the line is drawn for. */
export const HALF_CLIMB = 0.75
/** Seen from above, or with nothing to climb, no line runs further than this from its shape. */
export const HALF_MOST = 240
/** The least LENGTH of a stretch that is drawn, along the path: a shorter one would be all arrowhead. */
export const HALF_LEAST_LENGTH = 12

/** A head that belongs at the end that is not shown flies on the line at this share of the connector's strength: it reads as leaving. */
export const HEAD_IN_FLIGHT = 0.6

/** A path has left the level of its shown end once it stands this far off it. */
const OFF_LEVEL = 1
/** A path that is off the level by this much is not lying level: the stretches of a route that lie level do so exactly. */
const NOT_LEVEL = 1e-6
/** The HEIGHT the line keeps off the next sheet's level where it goes out, so that nothing of it is drawn on that sheet. */
const HEIGHT_OFF_NEXT_SHEET = 12

/** Four places on the path, each a distance along it from the end that is shown. */
export interface ShownStretch {
  /** Full strength as far as here. */
  full: number
  /** Where the line leaves its sheet; `gone` where it never runs level on it. */
  foot: number
  /** Nothing from here on. */
  gone: number
  /** Where an arrowhead that belongs at the other end stands instead. */
  mark: number
}

/** How the path is seen and where its shown end's layer lies. `spread` and `sheet` are read in 3D alone. */
export interface StretchView {
  /** The flat view: seen from above no climb has a length. */
  flat: boolean
  /** The distance between two layers. */
  spread: number
  /** The level of the sheet of the shown end's layer. */
  sheet: number
}

/** The path as it is walked from its shown end: how far along each sample stands, and how far above the level of that end. */
interface Walk {
  along: number[]
  above: number[]
}

function walkFrom(path: MeasuredPath, shown: EdgeEnd): Walk {
  const { samples, stations, length } = path
  const forward = shown === 'source'
  const level = samples[forward ? 0 : samples.length - 1].y
  const along: number[] = []
  const above: number[] = []
  for (let k = 0; k < samples.length; k++) {
    const i = forward ? k : samples.length - 1 - k
    along.push(forward ? stations[i] : length - stations[i])
    above.push(samples[i].y - level)
  }
  return { along, above }
}

/** How far along the walk the path first stands more than `off` from the level of its shown end; null where it never does. */
function firstOff({ along, above }: Walk, off: number): number | null {
  for (let i = 1; i < along.length; i++) {
    const here = Math.abs(above[i])
    if (!(here > off)) continue
    const before = Math.abs(above[i - 1])
    return along[i - 1] + ((off - before) / (here - before)) * (along[i] - along[i - 1])
  }
  return null
}

/** True for a path with no length seen from above: one shape standing over the other. */
function upright(path: MeasuredPath): boolean {
  const [first] = path.samples
  return path.samples.every((p) => Math.abs(p.x - first.x) < NOT_LEVEL && Math.abs(p.z - first.z) < NOT_LEVEL)
}

/**
 * With nothing of a climb to be seen: the line fades evenly from its lead to where it is gone, and a head in
 * flight stands at its very end. On the way there it would point at whatever the line runs toward, and two such
 * lines that run toward one riser from either side would stand nose to nose, as if joined to each other; at
 * the end both point down the stretch they share, at what is not shown.
 */
function evenFall(gone: number): ShownStretch | null {
  if (gone < HALF_LEAST_LENGTH) return null
  return { full: Math.min(ROUTE_METRICS.stub, gone / 3), foot: gone, gone, mark: gone }
}

/**
 * The stretch of `path` that is drawn from its `shown` end, or null where nothing of it is: a stretch too
 * short to be a line, and seen from above one shape standing over the other.
 */
export function shownStretch(path: MeasuredPath, shown: EdgeEnd, view: StretchView): ShownStretch | null {
  const walk = walkFrom(path, shown)
  const leaves = firstOff(walk, OFF_LEVEL)
  const most = Math.min(path.length / 2, HALF_MOST)
  // Level all the way (the layers lie in one plane): there is no climb to fade along.
  if (leaves === null) return evenFall(most)

  if (view.flat) {
    if (upright(path)) return null
    // A route that climbs from its first unit has no place where it leaves its level: half of it is drawn.
    const climbs = firstOff(walk, NOT_LEVEL)
    return evenFall(Math.min(climbs !== null && climbs <= 1 ? path.length / 2 : leaves, HALF_MOST))
  }

  const rise = walk.above[walk.above.length - 1]
  const nextSheet = view.sheet + Math.sign(rise) * view.spread
  const level = path.samples[shown === 'source' ? 0 : path.samples.length - 1].y
  const reach = Math.min(HALF_CLIMB * Math.min(Math.abs(rise), view.spread), Math.abs(nextSheet - level) - HEIGHT_OFF_NEXT_SHEET)
  const gone = (reach > OFF_LEVEL ? firstOff(walk, reach) : null) ?? leaves
  const even = evenFall(gone)
  if (even === null) return null
  // A route that runs level and then climbs is at `HALF_AT_FOOT` where it leaves its sheet; one that climbs
  // within its lead (straight, curved, one shape over the other) fades evenly all the way. The climb is seen:
  // a head in flight stands half way up what is drawn of it.
  const foot = leaves > even.full ? leaves : gone
  return { ...even, foot, mark: ((foot < gone ? foot : even.full) + gone) / 2 }
}

/** The strength of the line where it leaves its sheet: nothing where that is where it is gone. */
export function strengthAtFoot(stretch: ShownStretch): number {
  return stretch.foot < stretch.gone ? HALF_AT_FOOT : 0
}

/** The strength of the line `distance` along the path from its shown end: 1 as far as `full`, falling evenly to what it has at `foot`, and from there evenly to nothing at `gone`. */
export function strengthAt(stretch: ShownStretch, distance: number): number {
  const { full, foot, gone } = stretch
  if (distance <= full) return 1
  if (distance >= gone) return 0
  const atFoot = strengthAtFoot(stretch)
  if (distance <= foot) return 1 - ((1 - atFoot) * (distance - full)) / (foot - full)
  return (atFoot * (gone - distance)) / (gone - foot)
}
