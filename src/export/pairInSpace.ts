import type { Vec3 } from '../model/types'
import { pairOfLines } from './flat/connectors'

/*
 * The two lines of a connector that is drawn as a pair, in the places of a 3D model: a run of its line moved to
 * either side. A run that lies at one height is laid in its plane as the flat files lay it (`pairOfLines`); a run
 * that rises is moved level, across its way as seen from above, so its two lines stay side by side all the way up.
 * No drawing library and no canvas: numbers in, numbers out.
 */

/** Heights that differ by less than this are one height: such a run lies in the plane of one layer. */
export const ONE_HEIGHT = 1e-6
/** Two points nearer than this are one point. */
const SAME_PLACE = 1e-4
/** A stretch whose way as seen from above is less than this share of its length stands on end. */
const ON_END = 1e-4
/** At a corner as seen from above the two lines reach out to meet, as far as this many half distances from the corner (a turn of 120 degrees). */
const MOST_REACH = 2

const finite = (points: readonly Vec3[]): boolean => points.every(({ x, y, z }) => Number.isFinite(x + y + z))
const between = (a: Vec3, b: Vec3): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)

/** How long a run is along its points. */
export function runLength(run: readonly Vec3[]): number {
  let total = 0
  for (let i = 0; i + 1 < run.length; i++) total += between(run[i], run[i + 1])
  return total
}

/** Whether every point of a run lies at the height of its first. */
export function atOneHeight(run: readonly Vec3[]): boolean {
  return run.every((point) => Math.abs(point.y - run[0].y) < ONE_HEIGHT)
}

/**
 * How far from the tip of an arrowhead the two lines of a pair end, so that both end inside it: where the head, as
 * it is placed, is as wide as the whole pair, and never past its base. `share`: how much of its width the built
 * head has seen from above (a cone of few sides is a little narrower than its measure).
 */
export function pairReach(head: { length: number; width: number }, whole: number, share = 1): number {
  const across = head.width * share
  if (!(across > 0) || !(head.length > 0)) return 0
  return Math.min(head.length, (whole * head.length) / across)
}

/** A run without its first `by` along it: null where nothing of it is left. */
function withoutBeginning(run: readonly Vec3[], by: number): Vec3[] | null {
  let travelled = 0
  for (let i = 0; i + 1 < run.length; i++) {
    const step = between(run[i], run[i + 1])
    if (travelled + step > by + SAME_PLACE) {
      const share = Math.max(0, (by - travelled) / step)
      const a = run[i]
      const b = run[i + 1]
      return [{ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, z: a.z + (b.z - a.z) * share }, ...run.slice(i + 1)]
    }
    travelled += step
  }
  return null
}

/** The runs of a line without what lies nearer than `reach` to `tip`, counted along the line from its beginning. */
function withoutNear(runs: readonly (readonly Vec3[])[], tip: Vec3, reach: number): Vec3[][] {
  const out: Vec3[][] = []
  // How far along the line the place at hand lies from the tip.
  let station = 0
  let last = tip
  for (const run of runs) {
    if (run.length === 0) continue
    station += between(last, run[0])
    const kept = station < reach ? withoutBeginning(run, reach - station) : [...run]
    if (kept) out.push(kept)
    station += runLength(run)
    last = run[run.length - 1]
  }
  return out
}

const turned = (runs: readonly (readonly Vec3[])[]): Vec3[][] => [...runs].reverse().map((run) => [...run].reverse())

/** An end of a line that wears a head which the two lines of a pair end inside: its tip, and how far from it they end. */
export interface PairEnd {
  tip: Vec3
  reach: number
}

/**
 * The runs of a line with both ends pulled back as far as the two lines of its pair end inside its heads. A run
 * that already ends farther from the tip is left as it is; a run of which nothing is left is left out.
 */
export function pulledBack(runs: readonly (readonly Vec3[])[], start: PairEnd | null, end: PairEnd | null): Vec3[][] {
  const begun = start ? withoutNear(runs, start.tip, start.reach) : runs.map((run) => [...run])
  return end ? turned(withoutNear(turned(begun), end.tip, end.reach)) : begun
}

interface Side {
  x: number
  z: number
}

/**
 * The side of each stretch of a run: level, across its way as seen from above, to its left. A stretch that stands
 * on end keeps the side of the last stretch before it that has one, else of the first after it, else the x axis.
 */
function sidesOf(points: readonly Vec3[]): Side[] {
  const own: (Side | null)[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const x = points[i + 1].x - points[i].x
    const z = points[i + 1].z - points[i].z
    const plan = Math.hypot(x, z)
    own.push(plan > ON_END * between(points[i], points[i + 1]) ? { x: -z / plan, z: x / plan } : null)
  }
  const first = own.find((side) => side !== null) ?? { x: 1, z: 0 }
  let last: Side | null = null
  return own.map((side) => (last = side ?? last ?? first))
}

/** A rising run moved to either side, point by point: each point level, by half of `apart` across the line. */
function risingPair(points: readonly Vec3[], apart: number): [Vec3[], Vec3[]] {
  const sides = sidesOf(points)
  const left: Vec3[] = []
  const right: Vec3[] = []
  points.forEach((point, i) => {
    const before = sides[Math.max(0, i - 1)]
    const after = sides[Math.min(sides.length - 1, i)]
    // At a corner as seen from above the two lines meet on the line that halves it.
    const sum = { x: before.x + after.x, z: before.z + after.z }
    const size = Math.hypot(sum.x, sum.z)
    const halves = size > 1e-9 ? { x: sum.x / size, z: sum.z / size } : before
    const out = (apart / 2) * Math.min(MOST_REACH, 1 / Math.max(1e-9, halves.x * before.x + halves.z * before.z))
    left.push({ x: point.x + halves.x * out, y: point.y, z: point.z + halves.z * out })
    right.push({ x: point.x - halves.x * out, y: point.y, z: point.z - halves.z * out })
  })
  return [left, right]
}

/**
 * The two lines of a pair along one run of a line, their middles `apart` across the line: the run moved to its
 * left and to its right. Null where the run has no length or a number of it is not finite: no pair is laid there.
 */
export function pairInSpace(run: readonly Vec3[], apart: number): [Vec3[], Vec3[]] | null {
  if (!Number.isFinite(apart) || !finite(run)) return null
  const points = run.filter((point, i) => i === 0 || between(run[i - 1], point) > SAME_PLACE)
  if (points.length < 2) return null
  if (!atOneHeight(points)) {
    const risen = risingPair(points, apart)
    return finite(risen[0]) && finite(risen[1]) ? risen : null
  }
  const y = points[0].y
  const [left, right] = pairOfLines(
    points.map(({ x, z }) => ({ x, y: z })),
    apart,
  )
  if (left.length < 2 || right.length < 2) return null
  const inSpace = (line: readonly { x: number; y: number }[]): Vec3[] => line.map((point) => ({ x: point.x, y, z: point.y }))
  return finite(inSpace(left)) && finite(inSpace(right)) ? [inSpace(left), inSpace(right)] : null
}
