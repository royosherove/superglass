import { archAt } from '../../geometry/homeLoopArch'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { footprintBounds } from '../../model/geometry'
import { homeLoopLabel, homeLoopTripShown, HOME_LOOP_TRIPS } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { connectorTextSize } from '../../model/textSize'
import type { DocSettings, HomeLoop, NodeItem, Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { piecesOfHalf } from './drawn'
import type { ArchedWayBack } from './drawn'

/**
 * Where the text of a trip of a loop stands: the one place that says it, for the stage, for the field that types
 * the text and for the flat exports. And which trip a place of the drawn line is of.
 */

/**
 * A loop as it is drawn: how it lies between its two shapes, the height of its line on the floor, its arrowheads
 * and, in the 3D view, its trip that stands. `facing`: its texts face the camera, as the 3D view draws them; left
 * out where they lie flat, in the flat view and on a page.
 */
export interface LoopForLabel {
  laid: LaidHomeLoop
  home: NodeItem
  end: NodeItem
  height: number
  heads: readonly HeadPlacement[]
  arch?: ArchedWayBack
  facing?: true
}

/** Half the width and half the height of the plate of a text, in world units. */
export interface LabelPlate {
  halfWidth: number
  halfHeight: number
}

/** How a text of a loop keeps clear of what it must not cover, in world units. */
export const HOME_LOOP_TEXT = {
  /** The plate of a text ends this far before the arrowhead of its trip begins, and comes no nearer to anything that it keeps clear of. */
  gap: 4,
  /** A text that is moved back along its trip stands no farther back than it must by more than this. */
  step: 2,
  /** A text is tried at this many places of its trip at the most, however long the trip is. */
  mostSteps: 256,
} as const

/** The size of the text of a loop, in world units: the size of the text on a connector that says none of its own. The one place that asks it. */
export function homeLoopTextSize(settings: Pick<DocSettings, 'connectorFontSize'>): number {
  return connectorTextSize(undefined, settings)
}

/** The half of the ring that each trip is: its name in the layout, and its angles (`ringPoint`). */
const HALF: Record<HomeLoopTrip, { way: LoopTrip; span: HomeLoopSpan }> = {
  out: { way: 'wayOut', span: { from: Math.PI, to: 2 * Math.PI } },
  back: { way: 'wayBack', span: { from: 2 * Math.PI, to: 3 * Math.PI } },
}

/** How many steps a stretch is walked in to find its length and its middle. */
const STEPS = 32

/** A box that a text keeps clear of: its least and its most on each axis. */
interface Room {
  min: Vec3
  max: Vec3
}

/** The box round an arrowhead, from its tip to the round base behind it. */
function headRoom({ at, direction, length, width }: HeadPlacement): Room {
  const side = (tip: number, way: number): [number, number] => {
    const base = tip - way * length
    const reach = (width / 2) * Math.sqrt(Math.max(0, 1 - way * way))
    return [Math.min(tip, base - reach), Math.max(tip, base + reach)]
  }
  const [x, y, z] = [side(at.x, direction.x), side(at.y, direction.y), side(at.z, direction.z)]
  return { min: { x: x[0], y: y[0], z: z[0] }, max: { x: x[1], y: y[1], z: z[1] } }
}

/** The box over the footprint of a shape, at every height: a text that lies flat is seen from above. */
function shapeRoom(shape: NodeItem): Room {
  const { minX, maxX, minZ, maxZ } = footprintBounds(shape)
  return { min: { x: minX, y: -Infinity, z: minZ }, max: { x: maxX, y: Infinity, z: maxZ } }
}

/**
 * What the text of a drawn loop keeps clear of: every arrowhead of the loop and, where the text lies flat, the
 * shapes of the loop. A text that faces the camera stands before a shape or behind it as the camera has it.
 */
function roomsToClear({ laid, home, end, heads, facing }: LoopForLabel): Room[] {
  const shapes = facing ? [] : [home, end, ...(laid.bend?.out ?? []), ...(laid.bend?.back ?? [])]
  return [...heads.map(headRoom), ...shapes.map(shapeRoom)]
}

/**
 * How far the plate of a text reaches from its middle on each axis, with the gap that it keeps. Lying flat it is
 * as wide as the plate to the east and as tall to the south, at every height. Facing the camera it turns with
 * the camera: it reaches no farther than its diagonal on the floor and no farther than its height up and down.
 */
function reachOf({ halfWidth, halfHeight }: LabelPlate, facing: boolean): Vec3 {
  const { gap } = HOME_LOOP_TEXT
  if (!facing) return { x: halfWidth + gap, y: Infinity, z: halfHeight + gap }
  const round = Math.hypot(halfWidth, halfHeight) + gap
  return { x: round, y: halfHeight + gap, z: round }
}

const AXES = ['x', 'y', 'z'] as const

/** Whether a plate of this reach about a place comes into a box. */
const meets = (at: Vec3, reach: Vec3, room: Room): boolean => AXES.every((axis) => at[axis] + reach[axis] > room.min[axis] && at[axis] - reach[axis] < room.max[axis])

/**
 * How far a plate of this reach goes from a place along a way before it is clear of every box: nought where it
 * is clear at the place. It goes past each box that it is in, one after another.
 */
function farToClear(from: Vec3, way: Vec3, reach: Vec3, rooms: readonly Room[]): number {
  /** Between which two distances along the way the plate is in a box; none where it never is. */
  const within = (room: Room): [number, number] | null => {
    let [enters, leaves] = [-Infinity, Infinity]
    for (const axis of AXES) {
      if (way[axis] === 0) {
        if (!(from[axis] + reach[axis] > room.min[axis] && from[axis] - reach[axis] < room.max[axis])) return null
        continue
      }
      const [one, other] = [(room.min[axis] - reach[axis] - from[axis]) / way[axis], (room.max[axis] + reach[axis] - from[axis]) / way[axis]]
      enters = Math.max(enters, Math.min(one, other))
      leaves = Math.min(leaves, Math.max(one, other))
    }
    return enters < leaves ? [enters, leaves] : null
  }
  const spans = rooms.flatMap((room) => {
    const span = within(room)
    return span ? [span] : []
  })
  let far = 0
  // Each pass goes past one box at the least: after as many passes as boxes none is left to be in.
  for (let pass = 0; pass < spans.length; pass++) {
    const inside = spans.find(([enters, leaves]) => enters <= far && far < leaves)
    if (!inside) break
    far = inside[1]
  }
  return far
}

/** The length of a stretch of the ring, and the angle at which half of it is walked. */
function measured(laid: LaidHomeLoop, { from, to }: HomeLoopSpan): { length: number; middle: number } {
  const walked: number[] = []
  let before = ringPoint(laid, from)
  let length = 0
  for (let step = 1; step <= STEPS; step++) {
    const at = ringPoint(laid, from + ((to - from) * step) / STEPS)
    length += Math.hypot(at.x - before.x, at.z - before.z)
    walked.push(length)
    before = at
  }
  const half = walked.findIndex((so) => so >= length / 2)
  const start = half > 0 ? walked[half - 1] : 0
  const share = walked[half] > start ? (length / 2 - start) / (walked[half] - start) : 0
  return { length, middle: from + ((to - from) * (half + share)) / STEPS }
}

/** The longest of these by its stretch of the ring, the first of equals, with its length and the angle of the middle of that stretch; null of none. */
function longest<T>(laid: LaidHomeLoop, items: readonly T[], stretch: (item: T) => HomeLoopSpan): { item: T; length: number; middle: number } | null {
  let best: { item: T; length: number; middle: number } | null = null
  for (const item of items) {
    const { length, middle } = measured(laid, stretch(item))
    if (!best || length > best.length) best = { item, length, middle }
  }
  return best
}

/** The trip that stands as the arch of a drawn loop; none in the flat view, of a loop with no arch and of one that hides its arch. */
export function standingTrip(arch: ArchedWayBack | undefined): HomeLoopTrip | undefined {
  if (!arch || arch.away) return undefined
  return arch.outside.wayOut ? 'out' : 'back'
}

/** Whether something of this trip of a drawn loop is drawn: its arch, or a stretch of it on the floor. */
function tripIsDrawn({ laid, home, end, arch }: LoopForLabel, trip: HomeLoopTrip): boolean {
  return standingTrip(arch) === trip || shownSpans(laid, home, end)[HALF[trip].way].length > 0
}

/**
 * The middle of a trip of a drawn loop as it is drawn, where its text stands unless something is in its way. On
 * the floor that is the middle of its longest drawn stretch, the first of equals: a stretch is drawn outside
 * every shape that the trip touches and outside the room of a name, so the middle of a text never lies under a
 * shape or on a name. Of the trip that stands it is the top of its arch, or of the hop over its longest stretch:
 * never the foot of a hop. A trip of which nothing is drawn has the middle of its half of the ring, on the floor.
 */
function middleOfTrip({ laid, home, end, height, arch }: LoopForLabel, trip: HomeLoopTrip): { at: Vec3; stretch?: { span: HomeLoopSpan; length: number; middle: number } } {
  if (arch && standingTrip(arch) === trip) {
    const over = longest<Pick<ArchedWayBack, 'outside' | 'heights'>>(laid, arch.hops ?? [arch], (hop) => hop.outside)?.item ?? arch
    const top = { x: 0, y: 0, z: 0 }
    archAt(laid, over.outside, over.heights, (over.outside.from + over.outside.to) / 2, top, { x: 0, y: 0, z: 0 })
    return { at: top }
  }
  const { way, span } = HALF[trip]
  const drawn = longest(laid, shownSpans(laid, home, end)[way], (stretch) => stretch)
  const { x, z } = ringPoint(laid, drawn?.middle ?? (span.from + span.to) / 2)
  return { at: { x, y: height, z }, ...(drawn && { stretch: { span: drawn.item, length: drawn.length, middle: drawn.middle } }) }
}

/**
 * The place of the text of a trip of a drawn loop: the middle of the trip as it is drawn (`middleOfTrip`), or as
 * near to it as its plate (`plate`) is clear of every arrowhead of the loop, which says which way a trip runs,
 * and, where it lies flat, of the shapes of the loop. A text in whose way something is stands before the middle
 * as its trip runs, on its line: its plate ends a gap before the arrowhead begins (`HOME_LOOP_TEXT`). Where its
 * stretch is too short for that, the arrowhead wins and the text leaves the line, as little as makes it clear:
 * lying flat it stands across the line, outside its loop; facing the camera it stands straight over its place,
 * as the text of a trip that stands does over the top of its arch.
 * Without a plate: the middle of the trip.
 */
export function homeLoopLabelPlace(loop: LoopForLabel, trip: HomeLoopTrip, plate?: LabelPlate): Vec3 {
  const { at, stretch } = middleOfTrip(loop, trip)
  if (!plate) return at
  const rooms = roomsToClear(loop)
  const reach = reachOf(plate, loop.facing === true)
  const clear = (place: Vec3): boolean => !rooms.some((room) => meets(place, reach, room))
  if (clear(at)) return at
  const { laid, height } = loop
  if (stretch) {
    const { step, mostSteps } = HOME_LOOP_TEXT
    /** The place of the stretch this share of the way back from its middle to where it begins. */
    const back = (share: number): Vec3 => {
      const { x, z } = ringPoint(laid, stretch.middle - (stretch.middle - stretch.span.from) * share)
      return { x, y: height, z }
    }
    const steps = Math.min(mostSteps, Math.ceil(stretch.length / 2 / step))
    for (let tried = 1; tried <= steps; tried++) {
      if (!clear(back(tried / steps))) continue
      // On a long stretch the places tried lie far apart: the nearest clear one is found between the last two.
      let [inTheWay, free] = [(tried - 1) / steps, tried / steps]
      for (let halved = 0; halved < 16 && ((free - inTheWay) * stretch.length) / 2 > step; halved++) {
        const between = (inTheWay + free) / 2
        if (clear(back(between))) free = between
        else inTheWay = between
      }
      return back(free)
    }
  }
  const [dx, dz] = [at.x - laid.centre.x, at.z - laid.centre.z]
  const off = Math.hypot(dx, dz)
  const way = loop.facing ? { x: 0, y: 1, z: 0 } : off > 0 ? { x: dx / off, y: 0, z: dz / off } : { x: laid.across.x, y: 0, z: laid.across.z }
  const far = farToClear(at, way, reach, rooms)
  return { x: at.x + way.x * far, y: at.y + way.y * far, z: at.z + way.z * far }
}

/** The trip on whose half of the ring a place lies nearest, seen from above: asked for a piece of the line on the floor. */
export function tripAtPlace(laid: LaidHomeLoop, x: number, z: number): HomeLoopTrip {
  const steps = 2 * piecesOfHalf(laid)
  let nearest = Infinity
  let found: HomeLoopTrip = 'out'
  for (const trip of HOME_LOOP_TRIPS) {
    const { from, to } = HALF[trip].span
    // The two tips are of both halves: neither is asked, so a place beside a tip is of the half it lies on.
    for (let step = 1; step < steps; step++) {
      const at = ringPoint(laid, from + ((to - from) * step) / steps)
      const gap = Math.hypot(at.x - x, at.z - z)
      if (gap < nearest) {
        nearest = gap
        found = trip
      }
    }
  }
  return found
}

/**
 * The texts that a loop says and that are drawn of it as it is drawn (`drawn`), each with its trip. A text is
 * drawn with its trip: none for a trip that the loop hides, and none where nothing of the trip is drawn.
 */
export function homeLoopTextsSaid(loop: HomeLoop, drawn: LoopForLabel): { trip: HomeLoopTrip; text: string }[] {
  return HOME_LOOP_TRIPS.flatMap((trip) => {
    const text = homeLoopLabel(loop, trip)
    return text === undefined || !homeLoopTripShown(loop, trip) || !tripIsDrawn(drawn, trip) ? [] : [{ trip, text }]
  })
}

/**
 * The texts that are drawn of a loop as it is drawn (`homeLoopTextsSaid`), each with its trip, its plate as the
 * one who draws it measures it (`plateOf`) and its place (`homeLoopLabelPlace`). The stage and the pages of a
 * file both ask here.
 */
export function homeLoopTextsDrawn<Plate extends LabelPlate>(loop: HomeLoop, drawn: LoopForLabel, plateOf: (text: string) => Plate): { trip: HomeLoopTrip; text: string; plate: Plate; at: Vec3 }[] {
  return homeLoopTextsSaid(loop, drawn).map(({ trip, text }) => {
    const plate = plateOf(text)
    return { trip, text, plate, at: homeLoopLabelPlace(drawn, trip, plate) }
  })
}
