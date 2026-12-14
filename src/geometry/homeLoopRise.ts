import type { Vec2, Vec3 } from '../model/types'
import { archAngles, archAt, landsTop, leavesTop } from './homeLoopArch'
import type { ArchHeights, ArchSpan } from './homeLoopArch'
import { ringPoint, ringRun } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'

/**
 * The trip of a loop that stands as its arch (the way back, or the way out where the stretch `outside` says so)
 * while the view switches between the flat view and the 3D view. In the flat view it lies
 * on the floor, half the ring of its loop; in the 3D view it stands as an arch over the straight line between its
 * two feet (homeLoopArch.ts). Between the two it turns about that line, by as much of a quarter turn as the
 * switch has come. The two are not one curve turned, so everything else goes from the one to the other by the
 * same share: the line that it turns about rises from the floor to the two tops, each point goes from as far
 * beside that line as the flat half lies to as far over it as the arch stands, and from its place along the line
 * in the one to its place in the other. No point is ever higher than both where it lies and where it stands, or
 * lower than both: where the flat half is wider than the arch is high, a point reaches its height early and then
 * only comes in toward the line. An arch that winds round its pair turns about no line: each point rises straight
 * up from where it lies.
 *
 * A trip that passes more shapes stands as a chain of hops, each an arch of its own (homeLoopArch.ts, `archHops`):
 * each hop is such a line by itself and turns about the line between its own two feet, from the stretch of the
 * flat half between its two shapes.
 *
 * `flat` says how far the switch has come: 1 in the flat view, 0 in the 3D view. The one place for the line
 * between the two views: what draws it and what stands on it read it here.
 */
export interface RisingWayBack {
  laid: LaidHomeLoop
  outside: ArchSpan
  heights: ArchHeights
  /** The height at which it lies in the flat view. */
  floor: number
  /** Seen from above: the foot that it leaves, the run from there to the foot that it lands on, that run times itself, and one unit across it toward the flat half. */
  foot: Vec2
  run: Vec2
  reach: number
  side: Vec2
  /** Where it is cut, as the arch is: for each cut where it lies and where it stands (`CUT_NUMBERS`). */
  cuts: Float64Array
  /** How far the switch had come when its pieces were last written: a place asked of it is the place of that moment. */
  flat: number
}

/**
 * The numbers of a cut: where it lies seen from above (x, z), where it stands on the arch (x, y, z), and how high
 * the straight line between the two tops is there. What is seen from above is measured from the foot that it leaves.
 */
const CUT_NUMBERS = 6

/** How high the straight line between the two tops of an arch is over an angle of its trip, and what it gains for a unit of the angle. */
const topsGain = (outside: ArchSpan, heights: ArchHeights): number => (landsTop(outside, heights) - leavesTop(outside, heights)) / (outside.to - outside.from)
const topsAt = (outside: ArchSpan, heights: ArchHeights, angle: number): number => leavesTop(outside, heights) + (angle - outside.from) * topsGain(outside, heights)

/** Written over for every place that is asked: a frame makes nothing. */
const stands: Vec3 = { x: 0, y: 0, z: 0 }
const archRuns: Vec3 = { x: 0, y: 0, z: 0 }
const begins: Vec3 = { x: 0, y: 0, z: 0 }
const ends: Vec3 = { x: 0, y: 0, z: 0 }
const liesRun: Vec2 = { x: 0, z: 0 }

/**
 * The trip of a laid loop that stands, for a switch, worked out once: its arch stands over `outside` at these heights, its
 * flat half lies at the height `floor`, and it is cut at even steps of the angle from the loop's tip (`step`).
 */
export function risingWayBack(laid: LaidHomeLoop, outside: ArchSpan, heights: ArchHeights, floor: number, step: number): RisingWayBack {
  const [foot, lands] = [ringPoint(laid, outside.from), ringPoint(laid, outside.to)]
  const run = { x: lands.x - foot.x, z: lands.z - foot.z }
  const reach = run.x * run.x + run.z * run.z || 1
  const length = Math.sqrt(reach)
  // Of the two ways across the run, the one on which the flat half lies: where the middle of the stretch is.
  const middle = ringPoint(laid, (outside.from + outside.to) / 2)
  const toward = (middle.x - foot.x) * -run.z + (middle.z - foot.z) * run.x < 0 ? -1 : 1
  const side = { x: (toward * -run.z) / length, z: (toward * run.x) / length }
  const angles = archAngles(outside, step)
  const cuts = new Float64Array(angles.length * CUT_NUMBERS)
  angles.forEach((angle, cut) => {
    const lies = ringPoint(laid, angle)
    archAt(laid, outside, heights, angle, stands, archRuns)
    cuts.set([lies.x - foot.x, lies.z - foot.z, stands.x - foot.x, stands.y, stands.z - foot.z, topsAt(outside, heights, angle)], cut * CUT_NUMBERS)
  })
  return { laid, outside, heights, floor, foot, run, reach, side, cuts, flat: 0 }
}

/** A moment of the switch: how far the trip has stood up (0 lying, 1 upright), and how far out and how far up a point is then for each unit that it is off the line. */
const moment = { stood: 0, out: 1, up: 0 }

function turnTo(flat: number): void {
  moment.stood = 1 - flat
  // At the two ends the quarter turn is whole: no part of a sine is left over.
  moment.out = flat === 0 ? 0 : Math.cos((moment.stood * Math.PI) / 2)
  moment.up = flat === 0 ? 1 : Math.sin((moment.stood * Math.PI) / 2)
}

/**
 * The sum of the turn at the moment that `turnTo` set, which is one sum for a place and for what a place gains
 * for a unit of the angle: from where it lies (x, z) and where it stands (x, y, z), with the height of the line
 * between the two tops, to where it is now. For a place the foot and the floor are still to be added.
 */
function turned(rising: RisingWayBack, liesX: number, liesZ: number, standsX: number, standsY: number, standsZ: number, tops: number, into: Vec3): void {
  const { stood, out, up } = moment
  if (rising.outside.winds) {
    into.x = liesX
    into.y = stood * standsY
    into.z = liesZ
    return
  }
  const { run, reach, side } = rising
  const along = ((1 - stood) * (liesX * run.x + liesZ * run.z) + stood * (standsX * run.x + standsZ * run.z)) / reach
  const off = (1 - stood) * (liesX * side.x + liesZ * side.z) + stood * (standsY - tops)
  into.x = run.x * along + side.x * off * out
  into.y = stood * tops + off * up
  into.z = run.z * along + side.z * off * out
}

/** A place of the trip at the moment that `turnTo` set. Returns its height before it was held between where it lies and where it stands. */
function placed(rising: RisingWayBack, liesX: number, liesZ: number, standsX: number, standsY: number, standsZ: number, tops: number, into: Vec3): number {
  const { foot, floor } = rising
  turned(rising, liesX, liesZ, standsX, standsY, standsZ, tops, into)
  into.x += foot.x
  into.z += foot.z
  const free = into.y + (1 - moment.stood) * floor
  into.y = Math.min(Math.max(free, Math.min(floor, standsY)), Math.max(floor, standsY))
  return free
}

/**
 * Writes the pieces of the trip as it is at `flat` of the switch into `pieces` from the number `first` on: six
 * numbers a piece, where it begins and where it ends, from the foot that it leaves to the foot that it lands on. Returns
 * its highest point. Only numbers are written: nothing is made.
 */
export function writeRisen(rising: RisingWayBack, flat: number, pieces: Float32Array, first: number): number {
  const { cuts } = rising
  turnTo(flat)
  rising.flat = flat
  placed(rising, cuts[0], cuts[1], cuts[2], cuts[3], cuts[4], cuts[5], begins)
  let top = begins.y
  for (let cut = CUT_NUMBERS, at = first; cut < cuts.length; cut += CUT_NUMBERS, at += 6) {
    placed(rising, cuts[cut], cuts[cut + 1], cuts[cut + 2], cuts[cut + 3], cuts[cut + 4], cuts[cut + 5], ends)
    pieces[at] = begins.x
    pieces[at + 1] = begins.y
    pieces[at + 2] = begins.z
    pieces[at + 3] = ends.x
    pieces[at + 4] = ends.y
    pieces[at + 5] = ends.z
    top = Math.max(top, ends.y)
    begins.x = ends.x
    begins.y = ends.y
    begins.z = ends.z
  }
  return top
}

/** How many pieces `writeRisen` writes. */
export const risenPieces = (rising: RisingWayBack): number => rising.cuts.length / CUT_NUMBERS - 1

/**
 * Where the trip is over the angle `angle` of its ring, at the moment its pieces were last written for. The
 * place is written into `at`, and the way the line runs there into `runs`, one unit long. Returns how far the line
 * runs there for each unit of the angle.
 */
export function risenAt(rising: RisingWayBack, angle: number, at: Vec3, runs: Vec3): number {
  const { laid, outside, heights, foot } = rising
  turnTo(rising.flat)
  const lies = ringPoint(laid, angle)
  const archRun = archAt(laid, outside, heights, angle, stands, archRuns)
  const free = placed(rising, lies.x - foot.x, lies.z - foot.z, stands.x - foot.x, stands.y, stands.z - foot.z, topsAt(outside, heights, angle), at)
  // What the ring gains for a unit of the angle, and what the arch does: the line gains the same sum of the two.
  ringRun(laid, angle, liesRun)
  turned(rising, liesRun.x, liesRun.z, archRuns.x * archRun, archRuns.y * archRun, archRuns.z * archRun, topsGain(outside, heights), runs)
  // Held at the height of its place on the arch it runs as high as the arch does there; held on the floor it runs level.
  if (at.y !== free) runs.y = at.y === stands.y ? archRuns.y * archRun : 0
  const run = Math.hypot(runs.x, runs.y, runs.z)
  runs.x /= run
  runs.y /= run
  runs.z /= run
  return run
}
