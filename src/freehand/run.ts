import type { CableOfStrand } from '../geometry/bundles'
import type { Vec3 } from '../model/types'
import { FREEHAND } from './line'
import { chance, seedOf, wave } from './seed'

/** The most knots of one pass over a way: beyond them the step widens. A bound, not a number of the look. */
const MOST_KNOTS = 64

/**
 * The most pieces that a way is cut into beyond its samples: six for each of the most knots, which is what every
 * shorter line has, so beyond them the piece widens and the look stays. A bound too.
 */
export const MOST_PIECES = MOST_KNOTS * 6

/** A stretch that is shorter than this as seen from above stands on end. */
const ON_END = 1e-6

/** What a count of pieces may lack of a whole number: the last bits of a division. */
const HAIR = 1e-9

/** Two stations that are nearer than this are one: who hands a station in may have summed the lengths of the way another way. */
const SAME_STATION = 1e-9

/** A strand comes from its own push to that of its cable over this far before its trunk, and back over as far after it. */
const JOIN = 40

/**
 * The most the second pass stands off the first on the trunk of a cable, as a share of `FREEHAND.runAmp`: half
 * a unit. Two lanes leave 1.5 beside the width of a strand, so a gap of a unit shows between two neighbours.
 */
const TRUNK_APART = 1 / 6

/** A way as a line by hand needs it: no sample twice, and of every stretch its place along the way and its side. */
interface MeasuredWay {
  samples: Vec3[]
  /** From the first sample to each sample, along the way in space. */
  stations: number[]
  /** The same as seen from above: a stretch on end adds nothing. */
  above: number[]
  /** Of each stretch, the unit direction across it as seen from above; a stretch on end has that of its foot. */
  acrossX: number[]
  acrossZ: number[]
  onEnd: boolean[]
}

/** How a push goes from nought to whole, and from one knot to the next: t x t x (3 - 2t), held from 0 to 1. */
function eased(t: number): number {
  const held = Math.min(1, Math.max(0, t))
  return held * held * (3 - 2 * held)
}

/** Gives every stretch on end the side of the level stretch before it, or after it where none is before. */
function sidesOfFeet(way: MeasuredWay): void {
  const stretches = way.onEnd.length
  const take = (to: number, from: number): void => {
    way.acrossX[to] = way.acrossX[from]
    way.acrossZ[to] = way.acrossZ[from]
  }
  for (let i = 1; i < stretches; i++) if (way.onEnd[i]) take(i, i - 1)
  for (let i = stretches - 2; i >= 0; i--) if (way.onEnd[i] && way.acrossX[i] === 0 && way.acrossZ[i] === 0) take(i, i + 1)
}

function measure(points: readonly Vec3[]): MeasuredWay {
  const way: MeasuredWay = { samples: [points[0]], stations: [0], above: [0], acrossX: [], acrossZ: [], onEnd: [] }
  for (const point of points) {
    const last = way.samples.length - 1
    const [dx, dy, dz] = [point.x - way.samples[last].x, point.y - way.samples[last].y, point.z - way.samples[last].z]
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (length === 0) continue
    const level = Math.sqrt(dx * dx + dz * dz)
    const onEnd = level < ON_END
    way.samples.push(point)
    way.stations.push(way.stations[last] + length)
    way.above.push(way.above[last] + (onEnd ? 0 : level))
    way.acrossX.push(onEnd ? 0 : -dz / level)
    way.acrossZ.push(onEnd ? 0 : dx / level)
    way.onEnd.push(onEnd)
  }
  sidesOfFeet(way)
  return way
}

/**
 * The push of a knot, by the one number of its seed. The second pass goes over the first: its knot stands off
 * the knot of the first by what the same number says once more, `apart` of the push at the most and less on a
 * way shorter than a step, and to the other side where it would leave the reach of the push.
 */
function pushOfKnot(number: number, pass: 1 | 2, wayAbove: number, apart: number): number {
  const first = (number * 2 - 1) * FREEHAND.runAmp
  if (pass === 1) return first
  const short = Math.min(1, wayAbove / FREEHAND.runStep)
  const off = FREEHAND.runAmp * apart * wave(number * 4 * FREEHAND.runApartTurns) * short
  return Math.abs(first + off) > FREEHAND.runAmp ? first - off : first + off
}

/**
 * The push of the knots of a seed at a place along a way as seen from above, before anything calms it. A knot
 * stands at every step and has a push of its own, by the seed of its number alone, so a place has the same push
 * whoever asks; a knot is made when a place between it and its neighbour is asked, and once. Both passes have
 * their knots at the same places, the second off the first by `apart` of the push at the most. Before the way
 * the push of its first knot holds.
 */
function knotsAlong(id: string, pass: 1 | 2, wayAbove: number, apart: number): (above: number) => number {
  const step = Math.max(FREEHAND.runStep, wayAbove / MOST_KNOTS)
  const made = new Map<number, number>()
  const knot = (k: number): number => {
    let push = made.get(k)
    if (push === undefined) {
      push = pushOfKnot(chance(seedOf(`${id}|run|${k}`))(), pass, wayAbove, apart)
      made.set(k, push)
    }
    return push
  }
  return (above) => {
    const steps = above / step
    const k = Math.min(MOST_KNOTS - 1, Math.max(0, Math.floor(steps)))
    const share = eased(steps - k)
    const held = share === 0 || k === MOST_KNOTS - 1
    return held ? knot(k) : knot(k) + (knot(k + 1) - knot(k)) * share
  }
}

/**
 * The push of a strand at a place along it: on the trunk that of the knots of its cable, which are counted along
 * the trunk from the first area and are one line's for every strand, its two passes `TRUNK_APART` apart at the
 * most; beside the trunk the strand's `own`. The two meet over `JOIN` before the trunk and after it, as two
 * knots do. A strand that runs against the trunk has the other side at its left hand, so the number is turned
 * for it and every strand is pushed to one side.
 */
function pushOnCable(cable: CableOfStrand, pass: 1 | 2, own: (above: number) => number): (above: number) => number {
  const trunk = knotsAlong(cable.seed, pass, cable.to - cable.from, TRUNK_APART)
  return (above) => {
    const joined = eased(1 + Math.min(above - cable.from, cable.to - above) / JOIN)
    if (joined === 0) return own(above)
    const shared = cable.turned ? -trunk(cable.to - above) : trunk(above - cable.from)
    return joined === 1 ? shared : own(above) + (shared - own(above)) * joined
  }
}

/**
 * The push at a place along a way as seen from above: that of the knots of the connector, and for a strand of
 * a cable with a trunk that of its cable there. It rises from nought at `calmFrom` and is nought again at
 * `calmTo`, two places along the way as seen from above.
 */
function pushAlong(id: string, pass: 1 | 2, wayAbove: number, calmFrom: number, calmTo: number, cable: CableOfStrand | undefined): (above: number) => number {
  const own = knotsAlong(id, pass, wayAbove, FREEHAND.runApart)
  const trunk = cable ? cable.to - cable.from : 0
  const push = cable && trunk > 0 && Number.isFinite(trunk) ? pushOnCable(cable, pass, own) : own
  return (above) => {
    const rise = eased(Math.min(above - calmFrom, calmTo - above) / FREEHAND.runRise)
    return rise === 0 ? 0 : push(above) * rise
  }
}

/** How far along the way as seen from above a station of it in space lies. */
function aboveAt({ stations, above }: MeasuredWay, station: number): number {
  const last = stations.length - 1
  if (!(station > 0)) return 0
  if (!(station < stations[last])) return above[last]
  let stretch = 0
  while (stations[stretch + 1] < station) stretch++
  return above[stretch] + (above[stretch + 1] - above[stretch]) * ((station - stations[stretch]) / (stations[stretch + 1] - stations[stretch]))
}

/** The side to which a sample of a way is pushed: between two level stretches the middle of their two sides, beside a stretch on end the side of that stretch. */
function sideAtSample(way: MeasuredWay, sample: number): [number, number] {
  const before = Math.max(0, sample - 1)
  const after = Math.min(way.onEnd.length - 1, sample)
  if (way.onEnd[after] || before === after) return [way.acrossX[after], way.acrossZ[after]]
  const [x, z] = [way.acrossX[before] + way.acrossX[after], way.acrossZ[before] + way.acrossZ[after]]
  const length = Math.sqrt(x * x + z * z)
  return way.onEnd[before] || length < ON_END ? [way.acrossX[before], way.acrossZ[before]] : [x / length, z / length]
}

/** How far from the first and from the last sample of a way its line by hand has no push. */
export type StillEnds = readonly [first: number, last: number]

const NO_STILL_END: StillEnds = [0, 0]

/**
 * The line of a connector as a hand draws it. The route stays exact: `way` is its line from its first sample,
 * `from` and `to` are stations along it in space, and what comes back is the way between them, each point moved
 * across the way as seen from above (its height stays) by the push at its place, never further than
 * `FREEHAND.runAmp`, and in the second pass never further than `FREEHAND.runApart` of that from the first. The push is nought at the two ends of the whole way. A stretch on end stays straight.
 *
 * `still` is how far from its first and from its last sample the line has no push at all: as far as a head
 * reaches there that the pen does not draw, so that the line meets such a head on its axis. The push rises from
 * nought where that ends; the knots and their pushes stay, so every point further along is the same point.
 *
 * Every stretch is cut into equal pieces, none longer than `FREEHAND.runPiece`, counted from its own first
 * sample: so the points between `from` and `to` are the same points whatever `from` and `to` are, and a line
 * that is trimmed or that grows keeps its wobble.
 *
 * `most` is how many pieces the whole way may be cut into beyond its samples, where the drawing allows fewer
 * than the pen's own most (src/freehand/on.ts): the piece then widens, and the knots and their pushes stay.
 *
 * `cable` is what its cable says of a way that is a strand (src/geometry/bundles.ts): on the trunk the push is
 * the cable's, the same for every strand, so that the strands lie side by side as the route lays them; further
 * than `JOIN` from the trunk every point is the point of the connector alone.
 *
 * A way of under two points, or a number that is not finite: the way as it was handed in, whole. `to` at or
 * before `from`: no point. A station that is a hair off a sample is read as that sample. A length of `still`
 * that is no number or under nought is nought. A trunk without a length, or with a number that is not finite:
 * the line of the connector alone.
 */
export function freehandRun(id: string, way: readonly Vec3[], from: number, to: number, pass: 1 | 2, most = MOST_PIECES, still: StillEnds = NO_STILL_END, cable?: CableOfStrand): Vec3[] {
  const clean = (): Vec3[] => way.map((point) => ({ x: point.x, y: point.y, z: point.z }))
  const finite = [from, to].every(Number.isFinite) && way.every((point) => [point.x, point.y, point.z].every(Number.isFinite))
  if (way.length < 2 || !finite) return clean()
  const measured = measure(way)
  const { samples, stations, above } = measured
  const length = stations[stations.length - 1]
  if (!Number.isFinite(length)) return clean()
  const [lo, hi] = [Math.max(0, from), Math.min(length, to)]
  if (!(hi - lo > SAME_STATION)) return []

  const [stillFirst, stillLast] = still.map((reach) => (reach > 0 ? reach : 0))
  const pushAt = pushAlong(id, pass, above[above.length - 1], aboveAt(measured, stillFirst), aboveAt(measured, length - stillLast), cable)
  const piece = Math.max(FREEHAND.runPiece, length / (most >= 1 ? Math.min(most, MOST_PIECES) : MOST_PIECES))
  const atSample = (sample: number): Vec3 => {
    const [sideX, sideZ] = sideAtSample(measured, sample)
    const push = pushAt(above[sample])
    return { x: samples[sample].x + sideX * push, y: samples[sample].y, z: samples[sample].z + sideZ * push }
  }
  const inStretch = (stretch: number, share: number): Vec3 => {
    const [a, b] = [samples[stretch], samples[stretch + 1]]
    const push = pushAt(above[stretch] + (above[stretch + 1] - above[stretch]) * share)
    return {
      x: a.x + (b.x - a.x) * share + measured.acrossX[stretch] * push,
      y: a.y + (b.y - a.y) * share,
      z: a.z + (b.z - a.z) * share + measured.acrossZ[stretch] * push,
    }
  }

  const line: Vec3[] = []
  for (let stretch = 0; stretch + 1 < samples.length; stretch++) {
    const [begin, end] = [stations[stretch], stations[stretch + 1]]
    if (end - lo <= SAME_STATION) continue
    if (line.length === 0) line.push(lo - begin <= SAME_STATION ? atSample(stretch) : inStretch(stretch, (lo - begin) / (end - begin)))
    const pieces = Math.max(1, Math.ceil((end - begin) / piece - HAIR))
    for (let cut = 1; cut < pieces; cut++) {
      const station = begin + (end - begin) * (cut / pieces)
      if (station - lo > SAME_STATION && hi - station > SAME_STATION) line.push(inStretch(stretch, cut / pieces))
    }
    if (hi - end <= SAME_STATION) {
      line.push(end - hi <= SAME_STATION ? atSample(stretch + 1) : inStretch(stretch, (hi - begin) / (end - begin)))
      break
    }
    line.push(atSample(stretch + 1))
  }
  return line
}
