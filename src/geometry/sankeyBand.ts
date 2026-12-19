import { SANKEY_LIMITS } from '../model/sankey'
import { SANKEY_PICTURE, type SankeyStyle } from '../model/sankeyStyle'
import type { Vec2, Vec3 } from '../model/types'

/**
 * The band of a Sankey in space: its middle line, its two edges and any point on it. One pure place that says
 * where a band lies, for whoever draws it, points at it, moves a dot along it or writes it into a file.
 *
 * A band runs from the middle of its slot on one bar to the middle of its slot on another. The flow runs toward
 * +x, the slots lie across it (z), and each end has a height of its own (y), so a band can step down from a
 * higher bar to a lower one.
 *
 * THE MIDDLE LINE is one S: a cubic curve whose two control points stand halfway along the run, one at each
 * end's place across and at each end's height. So it leaves its bar level and lands level, and its height goes
 * from one end to the other by the same S as its place across.
 *
 * ITS WAY IS MEASURED AS SEEN FROM ABOVE: `length`, and the share that `pointAt`, `tangentAt` and `headingAt`
 * take, are of the line on the ground. A band between two heights is then, from above, point for point the
 * band between the same two slots on one height: the flat picture is the tilted one seen from above.
 *
 * THE BAND KEEPS ITS TRUE WIDTH: each edge is the middle line moved by half the width, square to the line as
 * seen from above, at the height of the middle line there. Where the line turns tighter than half the width,
 * such an edge would fold over itself; that band is drawn the simple way: each edge is the middle line moved
 * across the flow by half the width. It gets thinner where it is steep and never folds.
 *
 * A BEND pulls the middle of the line across the flow by so many units, toward +z above nought. Both ends stay
 * on their slots, the line still leaves and lands level, and every place of it keeps its place along the flow
 * and its height. A band takes a bend as it is set or not at all: with a bend that would make an edge fold it
 * is the straight band. So a bent band always has its true width. A bend smaller than the least is none.
 *
 * A BAND OF THE COURSE `slant` RUNS LEVEL, SLANT, LEVEL: its middle line leaves its slot along the flow, runs
 * straight on a slant and lands along the flow, with two corners. Its edges are that line moved by half the
 * width with a mitre at each corner: both long sides are level at both ends, and the band is as wide on the
 * slant as at its ends. Each level stretch is a share of the run, and longer where a wide band on a steep
 * slant needs it at its inner corner; where even half the run is too short the band is drawn the simple way.
 * Its height goes by the S of every band, by where it stands along the flow. Such a band takes no bend.
 */

/** The course of a band, as the table of the styles says it. */
export type BandCourse = SankeyStyle['course']

/** How many pieces the mesh of a band has along its way: one for every so many units of its length, between the fewest (a short band is still a smooth S) and the most. */
const MESH = SANKEY_PICTURE.mesh

/** At how many even steps of the curve its way is measured and its tightest turn is looked for: twice the most pieces of a mesh. */
const STEPS = MESH.most * 2

/** How many times a stretch is cut smaller while a place in it is looked for (the tightest turn by a third, the largest bend by half): after them it is told to the last digits. */
const ROUNDS = 40

/** The least that each level stretch of a band that runs level, slant, level is, as a share of its run. */
const LEVEL = SANKEY_PICTURE.levelShare

/** The least bend that is one, and the farthest a bend goes, each way: as far as the longest frame reaches. */
const LEAST = SANKEY_LIMITS.bowLeast
const FARTHEST = SANKEY_LIMITS.frameMost

/** The middle line of a band. A share is a part of its way from 0 (the start) to 1 (the end); past them it is the nearer of the two. */
export interface BandMiddle {
  /** The middle of the slot the band leaves. */
  from: Vec3
  /** The middle of the slot the band reaches. */
  to: Vec3
  /** The length of the line as seen from above, in world units. */
  length: number
  /** The tightest turn of the line as seen from above, as 1 over the radius of the turn: 0 for a straight line, without bound where the line turns on the spot. */
  turn: number
  /** The point at a share of the way. */
  pointAt: (share: number) => Vec3
  /** The unit direction of travel in space at a share of the way. */
  tangentAt: (share: number) => Vec3
  /** The unit direction of travel as seen from above at a share of the way; where the line has none, the flow's own. */
  headingAt: (share: number) => Vec2
}

/** A band: its middle line, how wide it is, and which way its edges are made. */
export interface Band {
  middle: BandMiddle
  /** The width in world units: nought or more. */
  width: number
  /** The bend the band takes, in world units: the one it was given, or nought where it has none or cannot keep its width with it. */
  bow: number
  /** Whether the band is drawn the simple way, because its true edges would fold. */
  simple: boolean
}

/** The two edges of a band, each from the start to the end, with as many points as the mesh has pieces and one more. */
export interface BandOutline {
  /** The edge toward -z at both ends. */
  minus: Vec3[]
  /** The edge toward +z at both ends. */
  plus: Vec3[]
}

/** The S that takes a band across and up or down: 0 at the start, 1 at the end, level at both. */
const ease = (u: number): number => u * u * (3 - 2 * u)
const easeSlope = (u: number): number => 6 * u * (1 - u)
const easeBend = (u: number): number => 6 - 12 * u

/** How much of the run lies behind at `u`, with both control points halfway along the run: 0 at the start, 1 at the end. */
const reach = (u: number): number => u * (1.5 - 1.5 * u + u * u)
const reachSlope = (u: number): number => 1.5 - 3 * u + 3 * u * u
const reachBend = (u: number): number => 6 * u - 3

/** The hump that a bend lays on the line: 0 and level at both ends, 1 at the middle of the curve. */
const hump = (u: number): number => 16 * u * u * (1 - u) * (1 - u)
const humpSlope = (u: number): number => 32 * u * (1 - u) * (1 - 2 * u)
const humpBend = (u: number): number => 32 * (1 - 6 * u + 6 * u * u)

/** `value` and `more` together; `value` itself, to the last bit, where there is nothing to add. */
const plus = (value: number, more: number): number => (more === 0 ? value : value + more)

/** A bend as a line takes it: nought where it is no number or smaller than the least, and no farther than the farthest. */
const bendOf = (bow: number): number => (Number.isFinite(bow) && Math.abs(bow) >= LEAST ? Math.max(-FARTHEST, Math.min(FARTHEST, bow)) : 0)

/** A width as a band takes it: nought where it is no number above nought. */
const widthOf = (width: number): number => (Number.isFinite(width) && width > 0 ? width : 0)

/** The value at a share of the way from `a` to `b`: the two ends to the last digit, and `a` all the way where both are one. */
const between = (a: number, b: number, share: number): number => (share <= 0 || a === b ? a : share >= 1 ? b : a + (b - a) * share)

/** A share of a way: from 0 to 1, and 0 where it is no number. */
const shareOf = (value: number): number => (value > 0 ? Math.min(value, 1) : 0)

/** The middle line of the band between two ends, each the middle of its slot as a point in space, with the bend it is given: none unless one is said. */
export function bandMiddle(from: Vec3, to: Vec3, bow = 0): BandMiddle {
  const run = to.x - from.x
  const over = to.z - from.z
  const rise = to.y - from.y
  const bent = bendOf(bow)
  /** Where the line stands still it has no direction of its own: there it goes as the flow does (+x), or against it. */
  const flow = run < 0 ? -1 : 1

  const pointOn = (u: number): Vec3 => ({ x: between(from.x, to.x, reach(u)), y: between(from.y, to.y, ease(u)), z: plus(between(from.z, to.z, ease(u)), bent * hump(u)) })

  /** How fast the line goes across the flow at `u`. */
  const acrossSlope = (u: number): number => plus(over * easeSlope(u), bent * humpSlope(u))

  /** The turn of the line at `u` as seen from above, as 1 over its radius: without bound where the line stands still though its ends are apart. */
  const turnOn = (u: number): number => {
    const dx = run * reachSlope(u)
    const dz = acrossSlope(u)
    const cube = Math.hypot(dx, dz) ** 3
    if (cube > 0) return Math.abs(plus(dx * over * easeBend(u), dx * bent * humpBend(u)) - dz * run * reachBend(u)) / cube
    return run !== 0 || over !== 0 || bent !== 0 ? Infinity : 0
  }

  /** The way behind at each even step of the curve, as seen from above; and the step at which the line turns tightest. */
  const ways = [0]
  let tightest = 0
  let most = turnOn(0)
  let last = from
  for (let step = 1; step <= STEPS; step++) {
    const here = pointOn(step / STEPS)
    ways.push(ways[step - 1] + Math.hypot(here.x - last.x, here.z - last.z))
    last = here
    const turns = turnOn(step / STEPS)
    if (turns > most) {
      most = turns
      tightest = step
    }
  }
  const length = ways[STEPS]

  /** The tightest turn lies between the two steps beside that step: the stretch is cut by a third, on the side that turns less, until it is one place. */
  let low = Math.max(0, tightest - 1) / STEPS
  let high = Math.min(STEPS, tightest + 1) / STEPS
  for (let round = 0; round < ROUNDS; round++) {
    const third = (high - low) / 3
    if (turnOn(low + third) < turnOn(high - third)) low += third
    else high -= third
  }
  const turn = Math.max(most, turnOn((low + high) / 2))

  /** Where on the curve a share of the way lies. */
  const curveAt = (share: number): number => {
    const part = shareOf(share)
    if (!(length > 0)) return part
    const way = part * length
    let step = 0
    let end = STEPS
    while (end - step > 1) {
      const half = (step + end) >> 1
      if (ways[half] <= way) step = half
      else end = half
    }
    const span = ways[step + 1] - ways[step]
    return (step + (span > 0 ? (way - ways[step]) / span : 0)) / STEPS
  }

  const headingOn = (u: number): Vec2 => {
    const dx = run * reachSlope(u)
    const dz = acrossSlope(u)
    const speed = Math.hypot(dx, dz)
    return speed > 0 ? { x: dx / speed, z: dz / speed } : { x: flow, z: 0 }
  }

  const tangentOn = (u: number): Vec3 => {
    const dx = run * reachSlope(u)
    const dy = rise * easeSlope(u)
    const dz = acrossSlope(u)
    const speed = Math.hypot(dx, dy, dz)
    return speed > 0 ? { x: dx / speed, y: dy / speed, z: dz / speed } : { x: flow, y: 0, z: 0 }
  }

  return {
    from,
    to,
    length,
    turn,
    pointAt: (share) => pointOn(curveAt(share)),
    tangentAt: (share) => tangentOn(curveAt(share)),
    headingAt: (share) => headingOn(curveAt(share)),
  }
}

/** A line of two corners as seen from above: its four places, the way behind at each, the direction of each of its three stretches, and how far an edge stands from each corner for each unit of half the width. */
interface SlantLine {
  places: readonly Vec2[]
  ways: readonly number[]
  headings: readonly Vec2[]
  mitre: Vec2
}

/** The lines of the middles that run level, slant, level; a middle that has none is one S. */
const slants = new WeakMap<BandMiddle, SlantLine>()

/** Across the flow, toward +z: where an edge stands from a level stretch for each unit of half the width. */
const ACROSS: Vec2 = { x: 0, z: 1 }

/** The stretch of a line of two corners on which a way along it lies, and the share of that stretch that lies behind. A corner is of the slant. */
function stretchAt(line: SlantLine, way: number): { stretch: number; behind: number } {
  const stretch = way < line.ways[1] ? 0 : way <= line.ways[2] ? 1 : 2
  const span = line.ways[stretch + 1] - line.ways[stretch]
  return { stretch, behind: span > 0 ? (way - line.ways[stretch]) / span : 0 }
}

/** How far an edge stands from a line of two corners at a way along it, for each unit of half the width: across the flow at both ends, on the mitre from corner to corner. */
function asideAt(line: SlantLine, way: number): Vec2 {
  const { stretch, behind } = stretchAt(line, way)
  const [a, b] = stretch === 0 ? [ACROSS, line.mitre] : stretch === 1 ? [line.mitre, line.mitre] : [line.mitre, ACROSS]
  return { x: between(a.x, b.x, behind), z: between(a.z, b.z, behind) }
}

/** The middle line of a band that runs level, slant, level, each level stretch this long. */
function slantMiddle(from: Vec3, to: Vec3, level: number): BandMiddle {
  const run = to.x - from.x
  const flow = run < 0 ? -1 : 1
  const places: Vec2[] = [
    { x: from.x, z: from.z },
    { x: from.x + flow * level, z: from.z },
    { x: to.x - flow * level, z: to.z },
    { x: to.x, z: to.z },
  ]
  const [ahead, over] = [places[2].x - places[1].x, places[2].z - places[1].z]
  const sloped = Math.hypot(ahead, over)
  const along: Vec2 = { x: flow, z: 0 }
  const slant: Vec2 = sloped > 0 ? { x: ahead / sloped, z: over / sloped } : along
  /** The slant's own edge stands square to it; the mitre is where it meets the edge of a level stretch. */
  const square: Vec2 = { x: -slant.z * flow, z: slant.x * flow }
  const line: SlantLine = { places, ways: [0, level, level + sloped, level + sloped + level], headings: [along, slant, along], mitre: { x: square.x / (1 + square.z), z: 1 } }
  const length = line.ways[3]
  /** The height of every band between these two heights, by where it stands along the flow. */
  const rise = from.y === to.y ? null : bandMiddle({ x: from.x, y: from.y, z: 0 }, { x: to.x, y: to.y, z: 0 })
  const alongFlow = (x: number, share: number): number => (run !== 0 ? (x - from.x) / run : share)

  const pointAt = (share: number): Vec3 => {
    const part = shareOf(share)
    const { stretch, behind } = stretchAt(line, part * length)
    const x = between(places[stretch].x, places[stretch + 1].x, behind)
    return { x, y: rise ? rise.pointAt(alongFlow(x, part)).y : from.y, z: between(places[stretch].z, places[stretch + 1].z, behind) }
  }
  const headingAt = (share: number): Vec2 => line.headings[stretchAt(line, shareOf(share) * length).stretch]
  const tangentAt = (share: number): Vec3 => {
    const heading = headingAt(share)
    const climb = rise?.tangentAt(alongFlow(pointAt(share).x, shareOf(share)))
    const up = climb && climb.x !== 0 && climb.y !== 0 ? (climb.y / climb.x) * heading.x : 0
    const speed = Math.hypot(heading.x, up, heading.z)
    return { x: heading.x / speed, y: up / speed, z: heading.z / speed }
  }

  const middle: BandMiddle = { from, to, length, turn: over === 0 ? 0 : Infinity, pointAt, tangentAt, headingAt }
  slants.set(middle, line)
  return middle
}

/** The tangent of half the turn at a corner of a line whose slant goes this far ahead along the flow and this far over across it. */
const halfTurn = (ahead: number, over: number): number => (over === 0 ? 0 : Math.abs(over) / (Math.hypot(ahead, over) + ahead))

/**
 * How long each level stretch of a band that runs level, slant, level is: the least share of its run, and
 * where a band of this width would fold at its inner corner with that, the shortest that it does not fold
 * with. Null where it folds with every stretch: its run is shorter than it is wide.
 */
function levelHeld(run: number, over: number, wide: number): number | null {
  const room = Math.abs(run)
  /** The inner corner takes half the width times the tangent of half its turn from the level stretch beside it. */
  const keeps = (level: number): boolean => level >= (wide / 2) * halfTurn(room - 2 * level, over)
  let short = room * LEVEL
  if (keeps(short)) return short
  let held = room / 2
  if (!keeps(held)) return null
  for (let round = 0; round < ROUNDS; round++) {
    const half = (short + held) / 2
    if (keeps(half)) held = half
    else short = half
  }
  return held
}

/** The band that runs level, slant, level between two ends: drawn the simple way where no level stretch keeps its width. */
function slantBand(from: Vec3, to: Vec3, wide: number): Band {
  const level = levelHeld(to.x - from.x, to.z - from.z, wide)
  return { middle: slantMiddle(from, to, level ?? Math.abs(to.x - from.x) * LEVEL), width: wide, bow: 0, simple: level === null }
}

/** Whether the true edges of a band of this width would fold: its middle line turns tighter than half the width. */
const folds = (middle: BandMiddle, wide: number): boolean => wide > 0 && (middle.turn * wide) / 2 > 1

/**
 * The band between two ends with its width and the bend it is given: none unless one is said. A width that is
 * no number above nought is nought. A bend is taken as it is set where the band keeps its true width with it;
 * else the band is the straight one, drawn the simple way where its own line turns tighter than half the width.
 * The course is one S unless another is said; a band that runs level, slant, level takes no bend.
 */
export function bandBetween(from: Vec3, to: Vec3, width: number, bow = 0, course: BandCourse = 'curve'): Band {
  const wide = widthOf(width)
  if (course === 'slant') return slantBand(from, to, wide)
  const bend = bendOf(bow)
  if (bend !== 0) {
    const bent = bandMiddle(from, to, bend)
    if (!folds(bent, wide)) return { middle: bent, width: wide, bow: bend, simple: false }
  }
  const middle = bandMiddle(from, to)
  return { middle, width: wide, bow: 0, simple: folds(middle, wide) }
}

/** How much room across a band that is drawn as a line takes: the line with the outline of a picked band beside it. */
export const THIN_ROOM = SANKEY_PICTURE.thinBand + SANKEY_PICTURE.pickedOutline * 3

/**
 * The bend that a band drawn as a line takes of the one it is given: the bend itself where a band as wide as
 * the room of the line keeps its true width with it, else nought. So the line, the outline beside it and its
 * route are bent together or not at all.
 */
export function thinBandBow(from: Vec3, to: Vec3, bow = 0): number {
  return bendOf(bow) === 0 ? 0 : bandBetween(from, to, THIN_ROOM, bow).bow
}

/**
 * The bend that a band takes of the one asked for: the bend itself where the band keeps its true width with it,
 * else the largest toward it that does, found by halving. Nought where the straight band is drawn the simple
 * way, where the bend asked for is no number, and where the largest is smaller than the least bend. Each halving
 * measures a line: this is for a hand that pulls a band and for an operation that sets a bend, not for drawing.
 */
export function bandBowHeld(from: Vec3, to: Vec3, width: number, asked: number): number {
  const wide = widthOf(width)
  const keeps = (bow: number): boolean => !folds(bandMiddle(from, to, bow), wide)
  const bend = bendOf(asked)
  if (bend === 0 || !keeps(0)) return 0
  if (keeps(bend)) return bend
  let held = 0
  let past = bend
  for (let round = 0; round < ROUNDS; round++) {
    const half = (held + past) / 2
    if (keeps(half)) held = half
    else past = half
  }
  return bendOf(held)
}

/** How many pieces the mesh of a band of this length has. */
export function bandPieces(length: number): number {
  return length > 0 ? Math.min(MESH.most, Math.max(MESH.least, Math.ceil(length / MESH.every))) : MESH.least
}

/**
 * The point of a band at a share of its way (0 the start, 1 the end) and a share of its width (-1 the edge
 * toward -z at the ends, 0 the middle line, 1 the edge toward +z), at the height of the middle line there.
 * Past an end or an edge it is the end or the edge; a share of the width that is no number is the middle.
 */
export function bandPoint(band: Band, along: number, across: number): Vec3 {
  const { middle } = band
  const aside = ((Number.isNaN(across) ? 0 : Math.max(-1, Math.min(1, across))) * band.width) / 2
  const on = middle.pointAt(along)
  if (band.simple) return { x: on.x, y: on.y, z: on.z + aside }
  const line = slants.get(middle)
  if (line) {
    const by = asideAt(line, shareOf(along) * middle.length)
    return { x: on.x + by.x * aside, y: on.y, z: on.z + by.z * aside }
  }
  const heading = middle.headingAt(along)
  /** The edge toward +z lies to the right of the travel, and to its left on a band that runs against the flow: a band keeps its sides. */
  const right = middle.to.x < middle.from.x ? -aside : aside
  return { x: on.x - heading.z * right, y: on.y, z: on.z + heading.x * right }
}

/**
 * The shares of the way at which the mesh of a band is cut, over a part of the band (the whole unless one is
 * said): even steps, as many as the pieces of a band as long as the part and one more. On a band with two
 * corners the cut nearest each corner inside the part stands on the corner, so every stretch is drawn straight.
 */
export function bandCuts(band: Band, from = 0, to = 1): number[] {
  const { length } = band.middle
  const pieces = bandPieces(length * (to - from))
  const cuts = Array.from({ length: pieces + 1 }, (_, cut) => from + ((to - from) * cut) / pieces)
  const line = slants.get(band.middle)
  if (!line || !(length > 0)) return cuts
  let free = 1
  for (const corner of [line.ways[1] / length, line.ways[2] / length]) {
    if (!(corner > from && corner < to) || free > pieces - 1) continue
    const nearest = Math.min(pieces - 1, Math.max(free, Math.round(((corner - from) / (to - from)) * pieces)))
    cuts[nearest] = corner
    free = nearest + 1
  }
  return cuts
}

/** The two edges of a band as the mesh takes them: a point on each at every cut. */
export function bandOutline(band: Band): BandOutline {
  const outline: BandOutline = { minus: [], plus: [] }
  for (const cut of bandCuts(band)) {
    outline.minus.push(bandPoint(band, cut, -1))
    outline.plus.push(bandPoint(band, cut, 1))
  }
  return outline
}
