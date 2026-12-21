import { RUN_LIMITS, colourAt, runAcross } from '../art/run'
import type { Run } from '../art/run'
import type { Color, Vec2 } from '../model/types'

/**
 * The top of a slab whose colour runs along a line, for a painter that blends the colours of a triangle's
 * corners. The triangles of the top are cut along lines of one colour (lines across the run), so a hole needs no
 * cut of its own: each piece lies between two cuts that are neighbours, and each corner bears the colour of the
 * run at its place.
 */

/** A top as triangles: its corners, the colour at each, and the three corners of each triangle. */
export interface RunTop {
  points: Vec2[]
  colors: Color[]
  faces: Array<[number, number, number]>
}

/** Two places along a run that are nearer than this are one place. */
const SAME_PLACE = 1e-9

/** A top that reaches over more lengths of its run than this is cut at the two ends of the run alone. */
const LENGTHS_OF_A_SHORT_RUN = 1000

/**
 * The places along a run where a top is cut, first to last: the two ends and the stops, where the colour changes
 * its pace, and the lines between the bands. Where that is more than a top may have, the band lines nearest to
 * an end or a stop are left out: they add least. `reach` is how far the corners of the top lie apart along the
 * run, in lengths of the run: under a run far shorter than its top, all the cuts between the ends would lie in
 * a strip too thin to see.
 */
function cutPlaces(stops: readonly number[], reach: number): number[] {
  if (reach > LENGTHS_OF_A_SHORT_RUN) return [0, 1]
  const firm: number[] = []
  for (const place of [0, 1, ...stops].sort((a, b) => a - b)) {
    if (firm.length === 0 || place - firm[firm.length - 1] > SAME_PLACE) firm.push(place)
  }
  const apart = (place: number) => Math.min(...firm.map((at) => Math.abs(at - place)))
  const lines = Array.from({ length: RUN_LIMITS.bands - 1 }, (_, k) => (k + 1) / RUN_LIMITS.bands)
    .filter((place) => apart(place) > SAME_PLACE)
    .sort((a, b) => apart(b) - apart(a))
    .slice(0, RUN_LIMITS.cuts - firm.length)
  return [...firm, ...lines].sort((a, b) => a - b)
}

/** Twice the area of a triangle, signed by the way it turns. */
function turn(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
}

/**
 * The triangles of a top (`faces`, three corners of `points` each, as a triangulator gives them) cut along the
 * lines of one colour of `run`, which is in the units of the points. The corners of the top keep their numbers
 * and each triangle keeps the way it turns; a side that two triangles share is cut once for both. Null where the
 * top is one colour: the run is not along a line, or has no length, or a number is none, or the cut top would
 * have more triangles than `most` (they are counted before one is made).
 */
export function runBands(points: readonly Vec2[], faces: readonly (readonly number[])[], run: Run, most: number): RunTop | null {
  const across = runAcross(run)
  if (!across) return null
  const places = points.map((p) => across.along(p.x, p.z))
  let first = Infinity
  let last = -Infinity
  for (const place of places) {
    if (!Number.isFinite(place)) return null
    first = Math.min(first, place)
    last = Math.max(last, place)
  }
  const cuts = cutPlaces(across.stops, last - first)
  const corners = points.slice()
  /** For each corner, how far along the run it lies, and the cut that it lies on (-1 for none). */
  const along: number[] = []
  const onCut: number[] = []
  for (const place of places) {
    const cut = cuts.findIndex((at) => Math.abs(at - place) <= SAME_PLACE)
    along.push(cut < 0 ? place : cuts[cut])
    onCut.push(cut)
  }

  /** The corners of a triangle from the lowest along the run to the highest, and the cuts that cross it. */
  const crossed = (face: readonly number[]): { low: number; mid: number; high: number; inside: number[] } => {
    const [low, mid, high] = [...face].sort((i, j) => along[i] - along[j])
    return { low, mid, high, inside: cuts.flatMap((at, cut) => (at > along[low] && at < along[high] ? [cut] : [])) }
  }
  /** Whether a cut goes through the middle corner of a triangle. */
  const throughMid = (mid: number, inside: readonly number[]): boolean => inside.some((cut) => cuts[cut] === along[mid])

  // A triangle becomes two for each cut across it, and one more where no cut goes through its middle corner.
  let pieceCount = 0
  for (const face of faces) {
    const { mid, inside } = crossed(face)
    pieceCount += inside.length === 0 ? 1 : 2 * inside.length + (throughMid(mid, inside) ? 0 : 1)
    if (pieceCount > most) return null
  }

  const crossings = new Map<string, number>()
  /** The corner where the side between two corners of the top crosses a cut. */
  const crossing = (a: number, b: number, cut: number): number => {
    const [from, to] = a < b ? [a, b] : [b, a]
    const key = `${from} ${to} ${cut}`
    let corner = crossings.get(key)
    if (corner === undefined) {
      const t = (cuts[cut] - along[from]) / (along[to] - along[from])
      corner = corners.length
      corners.push({ x: points[from].x + (points[to].x - points[from].x) * t, z: points[from].z + (points[to].z - points[from].z) * t })
      along.push(cuts[cut])
      onCut.push(cut)
      crossings.set(key, corner)
    }
    return corner
  }

  const pieces: Array<[number, number, number]> = []
  for (const [a, b, c] of faces) {
    const { low, mid, high, inside } = crossed([a, b, c])
    if (inside.length === 0) {
      pieces.push([a, b, c])
      continue
    }
    // Each cut crosses the long side (low to high) and one of the two short sides, or goes through `mid`.
    const long = [low, ...inside.map((cut) => crossing(low, high, cut)), high]
    const short = [
      low,
      ...inside.map((cut) => (cuts[cut] < along[mid] ? crossing(low, mid, cut) : cuts[cut] > along[mid] ? crossing(mid, high, cut) : mid)),
      high,
    ]
    /** The strip that `mid` is a corner of besides the cuts: none where it lies on a cut. */
    const midStrip = throughMid(mid, inside) ? -1 : inside.filter((cut) => cuts[cut] < along[mid]).length
    const turned = turn(points[low], points[high], points[mid]) * turn(points[a], points[b], points[c]) < 0
    for (let strip = 0; strip <= inside.length; strip++) {
      // Round the strip: up the long side, then down the short side.
      const piece = [long[strip], long[strip + 1]]
      for (const corner of [short[strip + 1], ...(strip === midStrip ? [mid] : []), short[strip]]) {
        if (!piece.includes(corner)) piece.push(corner)
      }
      if (turned) piece.reverse()
      for (let k = 1; k + 1 < piece.length; k++) pieces.push([piece[0], piece[k], piece[k + 1]])
    }
  }

  // All corners on one cut bear one colour: where two stops stand on one place, rounding must not part them.
  const ofCut = new Map<number, Color>()
  const colors = corners.map((p, k) => {
    const known = ofCut.get(onCut[k])
    if (known) return known
    const colour = colourAt(run, p.x, p.z)
    if (onCut[k] >= 0) ofCut.set(onCut[k], colour)
    return colour
  })
  return { points: corners, colors, faces: pieces }
}
