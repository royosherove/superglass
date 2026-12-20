import type { Rect2 } from '../../model/geometry'
import type { Vec2 } from '../../model/types'

/**
 * The four sides of the sheet of a layer, each by the edge of the sheet's box that it is: what a side is called,
 * which way it moves and where it runs. On a sheet with an outline of its own a side runs along the part of the rim
 * that lies nearest to it (`sideRun`). Pure.
 */

/** A side of a sheet. */
export type Side = keyof Rect2

/** The four sides. */
export const SIDES: readonly Side[] = ['minX', 'maxX', 'minZ', 'maxZ']

/** The axis of the plane along which a side moves: square to the way it runs. */
export function sideAxis(side: Side): 'x' | 'z' {
  return side === 'minX' || side === 'maxX' ? 'x' : 'z'
}

/** Which way along its axis a side moves away from the middle of its sheet: 1 or -1. */
export function outward(side: Side): 1 | -1 {
  return side === 'maxX' || side === 'maxZ' ? 1 : -1
}

/** The side that lies across the sheet from a side. */
export function across(side: Side): Side {
  return { minX: 'maxX', maxX: 'minX', minZ: 'maxZ', maxZ: 'minZ' }[side] as Side
}

/** The two corners of the box of a sheet between which a side of the box runs. */
function sideEnds(rect: Rect2, side: Side): [Vec2, Vec2] {
  if (sideAxis(side) === 'x') return [{ x: rect[side], z: rect.minZ }, { x: rect[side], z: rect.maxZ }]
  return [{ x: rect.minX, z: rect[side] }, { x: rect.maxX, z: rect[side] }]
}

/** How near to a diagonal of the box a point of a rim counts as lying on it, in halves of the box. */
const ON_DIAGONAL = 1e-9

/**
 * Where a side of a sheet runs, as the points of one line. On the square (`rim` null) it is the edge of the box.
 * On a sheet with an outline of its own it is the part of the rim that lies nearest to that side of the box, each
 * way counted in halves of the box: the two diagonals of the box part the rim among the four sides, so every point
 * of the rim goes with one of them.
 */
export function sideRun(rect: Rect2, rim: readonly Vec2[] | null, side: Side): Vec2[] {
  if (!rim) return sideEnds(rect, side)
  const x = (rect.minX + rect.maxX) / 2
  const z = (rect.minZ + rect.maxZ) / 2
  const across = (point: Vec2) => (point.x - x) / Math.max(rect.maxX - x, 1e-9)
  const down = (point: Vec2) => (point.z - z) / Math.max(rect.maxZ - z, 1e-9)
  // Each diagonal as a number that is nought on it and above nought on the side of maxX.
  const diagonals = [(point: Vec2) => across(point) - down(point), (point: Vec2) => across(point) + down(point)]
  const nearest = (point: Vec2): Side => {
    const [rising, falling] = diagonals.map((diagonal) => diagonal(point) > 0)
    return rising ? (falling ? 'maxX' : 'minZ') : falling ? 'maxZ' : 'minX'
  }
  // The rim as stretches that each lie nearest to one side: a stretch that crosses a diagonal is cut there.
  const stretches: { to: Vec2; from: Vec2; side: Side }[] = []
  rim.forEach((from, i) => {
    const to = rim[(i + 1) % rim.length]
    const cuts = diagonals
      .map((diagonal) => ({ here: diagonal(from), there: diagonal(to) }))
      .filter(({ here, there }) => here * there < 0 && Math.abs(here) > ON_DIAGONAL && Math.abs(there) > ON_DIAGONAL)
      .map(({ here, there }) => here / (here - there))
      .sort((a, b) => a - b)
    const points = [from, ...cuts.map((part) => ({ x: from.x + (to.x - from.x) * part, z: from.z + (to.z - from.z) * part })), to]
    for (let n = 1; n < points.length; n++) {
      const [start, end] = [points[n - 1], points[n]]
      if (start.x === end.x && start.z === end.z) continue
      stretches.push({ from: start, to: end, side: nearest({ x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 }) })
    }
  })
  // The stretches of one side follow each other round the rim: the run begins where the side before it ends.
  const first = stretches.findIndex((stretch, i) => stretch.side === side && stretches[(i + stretches.length - 1) % stretches.length].side !== side)
  if (first < 0) return sideEnds(rect, side)
  const run = [stretches[first].from]
  for (let i = 0; i < stretches.length && stretches[(first + i) % stretches.length].side === side; i++) run.push(stretches[(first + i) % stretches.length].to)
  return run
}
