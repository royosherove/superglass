import { THRESHOLDS } from '../../factory/findings/thresholds'
import type { WaitSign } from '../../factory/stage'
import type { WaitCause } from '../../factory/waits'
import { nodeFootprint, outlineExit } from '../../geometry/outline'
import { rotateLocal } from '../../model/geometry'
import type { ID, NodeItem } from '../../model/types'
import { footprintSouth } from '../nodes/labelLayout'
import { REASON_GLYPHS } from './itemBuffers'
import type { Door } from './itemBuffers'
import type { Box } from './plateLayout'

/**
 * The signs of what work waits for (docs/design/ai-factory-toc.md, T2.2 and T2.7):
 * the pure part. What a sign is made of, where it stands, how it beats, and what gives way. World units in a
 * shape's own frame, pixels of the stage (y down) for everything on screen; no three.js and no DOM.
 *
 * The runtime says what a shape wears (`StationLook.wait`): which of the two signs, why, its text, whether it
 * sets the pace and how far its beat has gone. Nothing here decides what work waits for.
 */

/* ------------------------------------------------------------------ what a sign is made of */

/** A sign's disc across, in pixels of the stage at every zoom: "waits", "holds work up", and the one that sets the pace. */
export const WAITS_PIXELS = 16
export const HOLDS_PIXELS = 20
export const PACE_PIXELS = 24

/**
 * The glyph of each cause, by its id in the glyph set (`marks.ts`). The work's own discs say why work is held
 * with the same drawings (`REASON_GLYPHS`): this is that table by the reader's causes, with the one it has no
 * word for, a hand where every place is taken.
 */
export const CAUSE_GLYPHS: Record<WaitCause, string> = {
  full: 'hand',
  closed: REASON_GLYPHS.hours,
  machine: REASON_GLYPHS.machine,
  answer: REASON_GLYPHS.answer,
  parts: REASON_GLYPHS.parts,
  batch: REASON_GLYPHS.batch,
  timer: REASON_GLYPHS.timer,
  crash: REASON_GLYPHS.crash,
  budget: REASON_GLYPHS.budget,
}
/** The small drawing on the rim of a "waits" sign whose work keeps its place meanwhile. */
export const KEEPS_GLYPH = 'lock'

/** What is painted for a sign: everything but where it stands and how far its beat has gone. */
export interface SignFace {
  /** The disc across, in pixels of the stage. */
  pixels: number
  /** Filled with the glyph knocked out of it: holds work up. Hatched: waits in line. Dotted rim: waits, held. */
  disc: 'filled' | 'hatched' | 'dotted'
  /** The glyph id of its cause; null on a hatched disc. */
  glyph: string | null
  /** The lock on its rim. */
  lock: boolean
  /** The second rim of the one that sets the pace. */
  rim: boolean
  /** The whole sign in the tone of a wait that never ends. */
  never: boolean
}

/** T2.2's table: the face of a sign as the runtime gives it. */
export function signFace(sign: Pick<WaitSign, 'sign' | 'cause' | 'line' | 'keeps' | 'never' | 'pace'>): SignFace {
  if (sign.sign === 'holds') {
    return { pixels: sign.pace ? PACE_PIXELS : HOLDS_PIXELS, disc: 'filled', glyph: CAUSE_GLYPHS[sign.cause], lock: false, rim: sign.pace, never: sign.never }
  }
  return {
    pixels: WAITS_PIXELS,
    disc: sign.line ? 'hatched' : 'dotted',
    glyph: sign.line ? null : CAUSE_GLYPHS[sign.cause],
    lock: sign.keeps,
    rim: false,
    never: sign.never,
  }
}

/** A length of time as the product writes one (`formatSpan`: "45 s", "20 min", "24 h", "2.6 days"): a number that counts no work. */
const LENGTH_OF_TIME = /\d[\d.,]*\s?(?:s|min|h|days?)\b/g

/**
 * True for a sign whose text says a count of work: how many wait or are held up ("83 wait", "closed · holds up
 * 403"), or how far a batch has filled ("batch · 12 of 20"). The rows of work at its shape then say no count of
 * the rest (one number at a shape). A sign with no text (where the line of the lens
 * Waiting under its shape says it), one that says its cause alone ("in line") and one that says
 * how long, not how many ("waits 2.6 days", "24 h", "closed · 2.6 days": the lead alone) leave the rows their
 * counts.
 */
export function saysCount(sign: Pick<WaitSign, 'text'> | undefined): boolean {
  return !!sign && sign.text !== null && /\d/.test(sign.text.replace(LENGTH_OF_TIME, ''))
}

/**
 * True where the rows of work at a shape say no count of the rest, because the shape's sign says how many stand
 * there and is in the drawing. A sign that gave way, or that the scene did not draw at all,
 * leaves the rows their counts: then theirs is the one number. So does a sign that stood outside the frame of
 * the last drawing, on the stage; a picture is framed its own way, so there the stage's frame says nothing,
 * and a sign that only now came into the drawing has not been left out of any.
 */
export function rowsCounted(sign: Pick<WaitSign, 'text'> | undefined, drawing: { gaveWay: boolean; outOfFrame: boolean; picture: boolean }): boolean {
  return saysCount(sign) && !drawing.gaveWay && (drawing.picture || !drawing.outOfFrame)
}

/** How far the paper under a disc reaches past it, so that it stands off whatever it lies on. */
export const SIGN_PAPER = 1.5
/** The second rim: its line's middle this far outside the disc, and the paper under it this far. */
export const RIM_AT = 3
export const RIM_PAPER = 4.5
/** The lock's own little disc of paper, across. */
export const LOCK_PIXELS = 12

/**
 * How far a sign reaches from its middle at rest, in pixels of the stage: its disc, the paper round it, the
 * second rim, and the lock that hangs on the rim of a "waits" sign.
 */
export function signReach(face: SignFace): number {
  const radius = face.pixels / 2
  if (face.rim) return radius + RIM_PAPER
  if (face.lock) return radius * 0.95 + LOCK_PIXELS / 2
  return radius + SIGN_PAPER
}

/* ------------------------------------------------------------------ where a sign stands */

/**
 * Where a shape's sign stands, in the shape's own frame (it turns with the shape, as `markSpot` does): the south
 * corner on the side away from the way in. The north-east corner is the triangle's, the chip's and the held
 * work's; the north-west is where the line of work stands when work comes in from the west; the name and the
 * lens's line are under the middle. `side` says which corner it is: the sign's text stands on that side of it,
 * away from the shape.
 *
 * `door`: the shape's door (`doorOf`), in the diagram's own frame. Work that comes in from the west leaves the
 * east corner free, and the other way round; where the way in comes from the north or the south, the corner
 * across from where the door lies. A door in the very middle, and no door: the east corner.
 *
 * A shape that is a picture is fitted into its box, not stretched, and its picture need not reach the corner
 * of the box (a speech bubble's is round, and its tail hangs on the other side): the sign stands where the
 * picture itself ends on the way from the shape's middle to that corner of what is drawn, so that it is half
 * on the shape there too.
 */
export function waitSpot(
  node: NodeItem,
  door: Pick<Door, 'x' | 'z' | 'outX' | 'outZ'> | null,
): { x: number; z: number; side: 'east' | 'west' } {
  let side: 'east' | 'west' = 'east'
  if (door) {
    const east = rotateLocal(node, 1, 0)
    // How far the way back out of the shape points to the shape's own east.
    const out = door.outX * east.x + door.outZ * east.z
    if (Math.abs(out) > 0.3) side = out < 0 ? 'east' : 'west'
    else side = (door.x - node.position.x) * east.x + (door.z - node.position.z) * east.z <= 0 ? 'east' : 'west'
  }
  return waitSpotOn(node, side)
}

/**
 * A shape's south corner on one side, in the shape's own frame, as `waitSpot` gives the one a sign stands at.
 * The other of the two is where a sign stands when a tie runs by its own corner (`signOffTies`).
 */
export function waitSpotOn(node: NodeItem, side: 'east' | 'west'): { x: number; z: number; side: 'east' | 'west' } {
  const corner = { x: (side === 'east' ? 1 : -1) * (node.size.width / 2), z: footprintSouth(node), side }
  if (node.kind !== 'art') return corner
  const drawn = drawnBounds(node)
  const toX = side === 'east' ? drawn.east : drawn.west
  if (!(Math.abs(toX) > 1e-6) || !(drawn.south > 1e-6)) return corner
  const ends = outlineExit(nodeFootprint(node), toX, drawn.south)
  // A picture whose middle is not inside it has no way out from there: the corner of its box, as every other shape.
  if (!(Math.hypot(ends.x, ends.z) > 1e-6)) return corner
  return { x: ends.x, z: ends.z, side }
}

/**
 * The box of what is drawn of a shape, in its own frame (x to its east, z to its south, from its middle): its
 * whole box for every basic shape; for a picture the bounds of what the picture draws, which is what a sign
 * may cover no more than half of.
 */
export function drawnBounds(node: Pick<NodeItem, 'kind' | 'size' | 'art' | 'artSvg'>): { west: number; east: number; north: number; south: number } {
  const east = node.size.width / 2
  const south = node.size.depth / 2
  const box = { west: -east, east, north: -south, south }
  if (node.kind !== 'art') return box
  const drawn = { west: Infinity, east: -Infinity, north: Infinity, south: -Infinity }
  for (const p of nodeFootprint(node)) {
    drawn.west = Math.min(drawn.west, p.x)
    drawn.east = Math.max(drawn.east, p.x)
    drawn.north = Math.min(drawn.north, p.z)
    drawn.south = Math.max(drawn.south, p.z)
  }
  if (!(drawn.east > drawn.west) || !(drawn.south > drawn.north)) return box
  return { west: Math.max(drawn.west, box.west), east: Math.min(drawn.east, box.east), north: Math.max(drawn.north, box.north), south: Math.min(drawn.south, box.south) }
}

/** The share of a shape's picture on screen that its sign may cover at the most. */
export const SIGN_COVERS_MOST = 0.5

function overlap(a: Box, b: Box): number {
  const wide = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const high = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return wide > 0 && high > 0 ? wide * high : 0
}

/**
 * True when a sign with its middle on (x, y) would cover more of a shape's picture than it may. The sign is
 * taken for the square round its disc, so what it covers is never more than is reckoned here. A shape that
 * cannot be seen whole (null) is covered by nothing.
 */
export function coversTooMuch(x: number, y: number, radius: number, shape: Box | null | undefined): boolean {
  if (!shape || !(shape.width > 0) || !(shape.height > 0)) return false
  return overlap({ x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 }, shape) > shape.width * shape.height * SIGN_COVERS_MOST + 1e-9
}

/**
 * Where a sign's middle stands on the stage, on whole pixels as a mark does: on the corner as it is seen, half
 * on the shape, unless it would then cover more than half of the shape's picture. At the zoom the reference
 * opens at a sign is as large as its shape: it then stands off the corner, away from the shape's middle (toward
 * the camera, where the corner is the near one), as far as it must and no further.
 *
 * `corner`: where the spot is seen. `shape`: the box of the shape's picture on screen; null when it cannot be
 * seen whole (the corner is then the answer). `from`: where the shape's middle is seen.
 */
export function signStands(
  corner: { x: number; y: number },
  radius: number,
  shape: Box | null,
  from: { x: number; y: number } | null,
): { x: number; y: number } {
  const on = { x: Math.round(corner.x), y: Math.round(corner.y) }
  if (!coversTooMuch(on.x, on.y, radius, shape) || !shape) return on
  // Away from the shape's middle; straight down where the corner is seen on the middle itself.
  let dx = from ? corner.x - from.x : 0
  let dy = from ? corner.y - from.y : 1
  const length = Math.hypot(dx, dy)
  if (length < 1e-3) {
    dx = 0
    dy = 1
  } else {
    dx /= length
    dy /= length
  }
  // A pixel at a time: past the shape's own diagonal and the sign's there is nothing left to cover.
  const far = Math.ceil(Math.hypot(shape.width, shape.height) + radius * 2)
  for (let step = 1; step <= far; step++) {
    const x = Math.round(corner.x + dx * step)
    const y = Math.round(corner.y + dy * step)
    if (!coversTooMuch(x, y, radius, shape)) return { x, y }
  }
  return { x: Math.round(corner.x + dx * far), y: Math.round(corner.y + dy * far) }
}

/* ------------------------------------------------------------------ off the ties */

/**
 * A leg of a tie as it is drawn, in pixels of the stage: what the module that draws the ties says of each
 * (`tieLegs()` of scene/edges/run.ts), as far as a sign reads it. `half` is half the
 * width the tie is drawn at; `mark` is the room of what stands at the end of a tie's last leg (its bar or its
 * dot, with the arrowhead against it), null where nothing does.
 */
export interface TieLegAt {
  ax: number
  ay: number
  bx: number
  by: number
  half: number
  last: boolean
  mark: Box | null
}

/** How far a sign and its words keep from the edge of a tie and from the room of its end mark: pixels of the stage. */
export const TIE_KEEP = 1
/** How far from its corner a sign looks for a place that is clear of every tie: pixels of the stage. */
export const TIE_FAR = 48

/**
 * True for the one leg of a stub: the tie toward an end that is not on the stage. A stub ends in its own last
 * chevron, with no mark, and it begins clear of its shape's sign and words by itself (it reads `signPlace`): a
 * sign does not move for it in turn, or the two would give way to each other and never stand still.
 */
export function isStubLeg(leg: Pick<TieLegAt, 'last' | 'mark'>): boolean {
  return leg.last && leg.mark === null
}

function farFromLeg(x: number, y: number, leg: Pick<TieLegAt, 'ax' | 'ay' | 'bx' | 'by'>): number {
  const dx = leg.bx - leg.ax
  const dy = leg.by - leg.ay
  const long = dx * dx + dy * dy
  const along = long > 0 ? Math.max(0, Math.min(1, ((x - leg.ax) * dx + (y - leg.ay) * dy) / long)) : 0
  return Math.hypot(x - (leg.ax + dx * along), y - (leg.ay + dy * along))
}

/**
 * True where a sign with its middle on (x, y), reaching `reach` from there, lies on a tie: nearer than
 * `TIE_KEEP` to a leg as wide as it is drawn, or to the room of the mark at a tie's end (a sign
 * stands off every leg of a tie, and the end of a tie is kept clear).
 */
export function signOnTie(x: number, y: number, reach: number, legs: readonly TieLegAt[]): boolean {
  for (const leg of legs) {
    if (farFromLeg(x, y, leg) < reach + leg.half + TIE_KEEP - 1e-6) return true
    if (leg.mark && boxOnDisc(leg.mark, { x, y, reach: reach + TIE_KEEP - 1e-6 })) return true
  }
  return false
}

/** How long the stretch of a leg's middle line inside a box is; null where it does not pass through it. */
function legInBox(leg: Pick<TieLegAt, 'ax' | 'ay' | 'bx' | 'by'>, box: Box): number | null {
  const dx = leg.bx - leg.ax
  const dy = leg.by - leg.ay
  let from = 0
  let to = 1
  // Each side of the box in turn cuts the part of the leg that is kept.
  for (const [way, room] of [
    [-dx, leg.ax - box.x],
    [dx, box.x + box.width - leg.ax],
    [-dy, leg.ay - box.y],
    [dy, box.y + box.height - leg.ay],
  ]) {
    if (way === 0) {
      if (room <= 0) return null
      continue
    }
    const at = room / way
    if (way < 0) from = Math.max(from, at)
    else to = Math.min(to, at)
    if (from >= to) return null
  }
  return (to - from) * Math.hypot(dx, dy)
}

/**
 * How much of a box of words lies on the ties, in square pixels of tie: 0 where it is clear of every leg, as
 * wide as it is drawn, and of the room of every end mark by `TIE_KEEP`; else the more, the more of a tie runs
 * under it.
 */
export function wordsOnTie(box: Box, legs: readonly TieLegAt[]): number {
  let lies = 0
  for (const leg of legs) {
    const keep = leg.half + TIE_KEEP - 1e-6
    const under = legInBox(leg, { x: box.x - keep, y: box.y - keep, width: box.width + keep * 2, height: box.height + keep * 2 })
    if (under !== null) lies += Math.max(1, under) * leg.half * 2
    if (leg.mark) {
      const room = TIE_KEEP - 1e-6
      lies += overlap(box, { x: leg.mark.x - room, y: leg.mark.y - room, width: leg.mark.width + room * 2, height: leg.mark.height + room * 2 })
    }
  }
  return lies
}

/**
 * Where a sign stands so that it lies on no tie. `spots`: where it would
 * stand by each of its shape's two south corners (`signStands`), the corner away from the way in first. It
 * stands by the first of them that is clear of every leg and of every end mark: where a tie runs by its own
 * corner it takes its shape's other side. Where a tie runs by both, it takes the nearest place round one of the
 * two that is clear of every tie and covers no more than half of its shape, away from the shape's middle before
 * any other way (`SIGN_TURNS`, a step of `SIGN_STEP` at a time, no further than `TIE_FAR`), round its own corner
 * before the other at one distance. With no such place it stands by its own corner: a sign is never left out.
 *
 * The answer names the spot it stands by, so that its words stand on that side of it.
 */
export function signOffTies(
  spots: ReadonlyArray<{ x: number; y: number }>,
  reach: number,
  shape: Box | null,
  from: { x: number; y: number } | null,
  legs: readonly TieLegAt[],
): { x: number; y: number; spot: number } {
  const own = { x: spots[0].x, y: spots[0].y, spot: 0 }
  if (legs.length === 0) return own
  for (let spot = 0; spot < spots.length; spot++) {
    if (!signOnTie(spots[spot].x, spots[spot].y, reach, legs)) return { x: spots[spot].x, y: spots[spot].y, spot }
  }
  const ways = spots.map((spot) => {
    const dx = from ? spot.x - from.x : 0
    const dy = from ? spot.y - from.y : 1
    const length = Math.hypot(dx, dy)
    return length < 1e-3 ? { dx: 0, dy: 1 } : { dx: dx / length, dy: dy / length }
  })
  for (let far = SIGN_STEP; far <= TIE_FAR; far += SIGN_STEP) {
    for (let spot = 0; spot < spots.length; spot++) {
      const { dx, dy } = ways[spot]
      for (const turn of SIGN_TURNS) {
        const x = Math.round(spots[spot].x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * far)
        const y = Math.round(spots[spot].y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * far)
        if (!signOnTie(x, y, reach, legs) && !coversTooMuch(x, y, reach, shape)) return { x, y, spot }
      }
    }
  }
  return own
}

/** How the frame of a drawing differs from the frame the ties said their legs in: a point (x, y) of that frame is seen at (kx · x + ox, ky · y + oy), and what is one pixel wide there is `wide` pixels wide (a tie's width is a length of the diagram: it is drawn as the picture's zoom makes it). */
export interface FrameChange {
  kx: number
  ox: number
  ky: number
  oy: number
  wide: number
  /** Nothing differs: the stage, always. */
  same: boolean
}

/** No change of frame: what the ties say is what the drawing sees. */
export const SAME_FRAME: FrameChange = Object.freeze({ kx: 1, ox: 0, ky: 1, oy: 0, wide: 1, same: true })

/** A frame as a camera sees it: its projection (the sixteen numbers of a three.js matrix, column by column) and the frame's size in pixels of the stage. */
export interface FrameSeen {
  projection: ArrayLike<number>
  width: number
  height: number
}

/**
 * How the legs of the ties, said in the frame of the stage's camera (`said`), are seen in the frame of the
 * drawing in hand (`drawn`). On the stage the two are one. A picture is framed its own way after every tie has
 * said its legs: the exporter squeezes the camera's projection for the picture's shape and, for a picture of
 * the whole diagram, zooms and centres it, which moves every point of the frame by one scale and one shift.
 * Read from the two projections; null where they differ in any other way (the legs are then of no use to the
 * drawing, and its signs stand as they would with no tie).
 */
export function frameChange(said: FrameSeen, drawn: FrameSeen): FrameChange | null {
  const p = said.projection
  const q = drawn.projection
  // The row of a projection that holds the depth a point is divided by: its third column for a camera with perspective, its fourth for one without.
  const by = Math.abs(p[11]) >= Math.abs(p[15]) ? 2 : 3
  const depth = p[by * 4 + 3]
  const sx = q[0] / p[0]
  const sy = q[5] / p[5]
  const tx = (q[by * 4] - sx * p[by * 4]) / depth
  const ty = (q[by * 4 + 1] - sy * p[by * 4 + 1]) / depth
  if (!(sx > 0) || !(sy > 0) || !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(tx) || !Number.isFinite(ty)) return null
  if (!(said.width > 0) || !(said.height > 0) || !(drawn.width > 0) || !(drawn.height > 0)) return null
  // Nothing else may differ: the same camera, squeezed and shifted in its frame.
  for (let column = 0; column < 4; column++) {
    const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
    if (!near(q[column * 4], sx * p[column * 4] + tx * p[column * 4 + 3])) return null
    if (!near(q[column * 4 + 1], sy * p[column * 4 + 1] + ty * p[column * 4 + 3])) return null
    if (!near(q[column * 4 + 2], p[column * 4 + 2]) || !near(q[column * 4 + 3], p[column * 4 + 3])) return null
  }
  const kx = (sx * drawn.width) / said.width
  const ky = (sy * drawn.height) / said.height
  const ox = 0.5 * drawn.width * (1 + tx - sx)
  const oy = 0.5 * drawn.height * (1 - sy - ty)
  const same = Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9 && Math.abs(ox) < 1e-6 && Math.abs(oy) < 1e-6
  return { kx, ox, ky, oy, wide: Math.max(kx, ky), same }
}

/** The legs a sign keeps off, as the drawing in hand sees them: every leg but a stub's (`isStubLeg`), through the change of frame. */
export function legsSeen(legs: readonly TieLegAt[], through: FrameChange): TieLegAt[] {
  const seen: TieLegAt[] = []
  for (const leg of legs) {
    if (isStubLeg(leg)) continue
    if (through.same) {
      seen.push(leg)
      continue
    }
    const { kx, ox, ky, oy, wide } = through
    let mark: Box | null = null
    if (leg.mark) {
      const width = leg.mark.width * wide
      const height = leg.mark.height * wide
      mark = { x: kx * (leg.mark.x + leg.mark.width / 2) + ox - width / 2, y: ky * (leg.mark.y + leg.mark.height / 2) + oy - height / 2, width, height }
    }
    seen.push({ ax: kx * leg.ax + ox, ay: ky * leg.ay + oy, bx: kx * leg.bx + ox, by: ky * leg.by + oy, half: leg.half * wide, last: leg.last, mark })
  }
  return seen
}

/**
 * True where the runtime names a tie of which no leg is said. A tie's line is made in the drawing in which the
 * stage first hands the tie over, and says where it runs from the next one: a sign that comes in that same
 * drawing would stand for it where the tie is about to be drawn, and move in the next (a sign keeps off the
 * ties in every drawing a person sees; T2.2: a sign does not move). Such a sign is not drawn in
 * that one drawing. `named`: the connectors that carry a tie and the ties no connector carries, by the name a
 * leg says them with (`TieLeg.edge`). `said`: the legs of the drawing, as the ties' seat says them.
 */
export function tiesAwaited(named: readonly ID[], said: ReadonlyArray<{ edge: ID }>): boolean {
  if (named.length === 0) return false
  const drawn = new Set<ID>()
  for (const leg of said) drawn.add(leg.edge)
  return named.some((id) => !drawn.has(id))
}

/** The side of its sign a text stands on, as the sign is seen: away from the shape's middle. */
export function textSide(stands: { x: number }, from: { x: number } | null, corner: 'east' | 'west'): 'east' | 'west' {
  if (!from || Math.abs(stands.x - from.x) < 1) return corner
  return stands.x >= from.x ? 'east' : 'west'
}

/* ------------------------------------------------------------------ what gives way */

/** A sign as the stage would draw it. */
export interface SignAsk {
  id: ID
  /** "Holds work up": it never gives way, and it keeps its place where two would overlap. */
  holds: boolean
  /** The one that sets the pace keeps its place before every other. */
  pace: boolean
  /** Pieces of work (`WaitSign.count`): the more, the sooner it keeps its place. */
  count: number
  /** Its distance from the camera. */
  depth: number
  /** Where its middle would stand, and how far it reaches from there. */
  x: number
  y: number
  reach: number
  /** The box of its shape's picture on screen, where it can be seen whole: a sign that is moved still covers no more than half of it. */
  shape?: Box | null
}

/** Two signs that are nearer than this, rim to rim, read as one place: pixels of the stage. */
export const SIGNS_APART = 2
/** Where a sign that is moved off another looks for room: a step at a time, this far at the most, these ways round (radians, from straight away). */
export const SIGN_STEP = 2
export const SIGN_FAR = 96
export const SIGN_TURNS: readonly number[] = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4, Math.PI]

/**
 * Which signs are drawn (T2.7). A "holds work up" sign never gives way. Of the "waits" signs on screen the
 * nearest `most` stay (`THRESHOLDS.signs`) and those farthest from the camera go; two at the same distance (the
 * flat view) are told apart by how much work waits there, then by the order they were given in.
 */
export function signsToDraw(signs: readonly SignAsk[], most: number = THRESHOLDS.signs): Set<ID> {
  const drawn = new Set<ID>()
  const waits: Array<{ sign: SignAsk; index: number }> = []
  signs.forEach((sign, index) => {
    if (sign.holds) drawn.add(sign.id)
    else waits.push({ sign, index })
  })
  waits.sort((a, b) => Math.round(a.sign.depth * 1000) - Math.round(b.sign.depth * 1000) || b.sign.count - a.sign.count || a.index - b.index)
  for (const { sign } of waits.slice(0, Math.max(0, most))) drawn.add(sign.id)
  return drawn
}

/**
 * Where the signs stand among themselves: no two overlap (two neighbours' signs read as one
 * place). Each keeps its place before those that come after it: the one that sets the pace, then what holds
 * work up, then what waits, the more work first. One that would lie on a sign that stands is moved away from
 * it, along the line between their middles (straight down where they are on one spot), just far enough to be
 * clear of it. Where that puts it on another sign, or over more than half of its own shape, it takes the
 * nearest place round its own spot that is clear of both (`SIGN_TURNS`, a step of `SIGN_STEP` at a time, no
 * further than `SIGN_FAR`); with none it stays clear of the first. The answer is the middles that moved, on
 * whole pixels.
 *
 * `legs`: the ties of the drawing (`legsSeen`). A sign that is moved off another is moved to no place on a tie.
 */
export function signsApart(signs: readonly SignAsk[], legs: readonly TieLegAt[] = []): Map<ID, { x: number; y: number }> {
  const moved = new Map<ID, { x: number; y: number }>()
  const ranked = signs
    .map((sign, index) => ({ sign, index }))
    .sort(
      (a, b) =>
        Number(b.sign.pace) - Number(a.sign.pace) || Number(b.sign.holds) - Number(a.sign.holds) || b.sign.count - a.sign.count || a.index - b.index,
    )
  const standing: Array<{ x: number; y: number; reach: number }> = []
  for (const { sign } of ranked) {
    const lies = (x: number, y: number): { x: number; y: number; reach: number } | undefined =>
      standing.find((other) => Math.hypot(x - other.x, y - other.y) < sign.reach + other.reach + SIGNS_APART - 1e-6)
    const free = (x: number, y: number): boolean => !lies(x, y) && !coversTooMuch(x, y, sign.reach, sign.shape) && !signOnTie(x, y, sign.reach, legs)
    let { x, y } = sign
    const on = lies(x, y)
    if (on) {
      let dx = x - on.x
      let dy = y - on.y
      const length = Math.hypot(dx, dy)
      if (length < 1e-3) {
        dx = 0
        dy = 1
      } else {
        dx /= length
        dy /= length
      }
      const clear = sign.reach + on.reach + SIGNS_APART
      x = Math.round(on.x + dx * clear)
      y = Math.round(on.y + dy * clear)
      if (lies(x, y) === on) {
        // A whole pixel may be a part of a pixel short: one further.
        x = Math.round(on.x + dx * (clear + 0.71))
        y = Math.round(on.y + dy * (clear + 0.71))
      }
      if (!free(x, y)) {
        search: for (let far = SIGN_STEP; far <= SIGN_FAR; far += SIGN_STEP) {
          for (const turn of SIGN_TURNS) {
            const tx = Math.round(sign.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * far)
            const ty = Math.round(sign.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * far)
            if (!free(tx, ty)) continue
            x = tx
            y = ty
            break search
          }
        }
      }
      moved.set(sign.id, { x, y })
    }
    standing.push({ x, y, reach: sign.reach })
  }
  return moved
}

/** A text beside a sign, as the stage would draw it. */
export interface SignTextAsk {
  id: ID
  /** Where its sign's middle stands, and how far the sign reaches from there. */
  x: number
  y: number
  reach: number
  /** The size of its words' plate. */
  width: number
  height: number
  /** The height of its first line, where it has a second under it: beside its sign the FIRST line stands at the height of the sign's middle. Absent: one line. */
  first?: number
  /** The side it would stand on: away from its shape. */
  side: 'east' | 'west'
}

/**
 * Where a sign's text stands by it: beside it on the east or the west, under it or over it, or a row further
 * under ('lower') or over ('higher'), past what a neighbour beside the sign reaches.
 */
export type TextPlace = 'east' | 'west' | 'under' | 'over' | 'lower' | 'higher'

/** The places a text is tried at, after the side away from its shape and the other side, in this order. */
export const TEXT_ROWS: readonly TextPlace[] = ['under', 'over', 'lower', 'higher']
/**
 * The place a text may take to be clear of another shape's picture, after its two sides: under its sign. Not
 * over it: there the name of its own shape stands (a sign is at a south corner, so the name is over the shape),
 * and the name would move onto a neighbour; and never a row away from its sign.
 */
export const TEXT_NEAR: readonly TextPlace[] = ['under']

/**
 * The box a sign's text takes at a place by its sign: beside it at the height of its middle, or centred under
 * or over it, against the sign or one row of the text further.
 */
export function signTextBox(ask: Pick<SignTextAsk, 'x' | 'y' | 'reach' | 'width' | 'height' | 'first'>, place: TextPlace): Box {
  if (place === 'east' || place === 'west') {
    const x = place === 'east' ? ask.x + ask.reach + 1 : ask.x - ask.reach - 1 - ask.width
    return { x: Math.round(x), y: Math.round(ask.y - (ask.first ?? ask.height) / 2), width: ask.width, height: ask.height }
  }
  const row = place === 'lower' || place === 'higher' ? ask.height + 1 : 0
  const y = place === 'under' || place === 'lower' ? ask.y + ask.reach + 1 + row : ask.y - ask.reach - 1 - row - ask.height
  return { x: Math.round(ask.x - ask.width / 2), y: Math.round(y), width: ask.width, height: ask.height }
}

/** True where the first box holds the whole of the second. */
function boxHolds(outer: Box, inner: Box): boolean {
  return outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height
}

function boxOnDisc(box: Box, disc: { x: number; y: number; reach: number }): boolean {
  const nearX = Math.max(box.x, Math.min(disc.x, box.x + box.width))
  const nearY = Math.max(box.y, Math.min(disc.y, box.y + box.height))
  return Math.hypot(nearX - disc.x, nearY - disc.y) < disc.reach
}

/**
 * Where each sign's text stands, so that a text lies on no other sign and on no text placed before it (given
 * in the order the signs keep their places: the one that sets the pace first). On the side away from its shape;
 * where another sign or its text stands there, on the other side; then under its own sign, over it, and a row
 * further under and over (`TEXT_ROWS`: two neighbours in a row leave neither side free, and one of them that
 * stands a little lower reaches into the row under the sign). Where there is no room at all it takes, of all
 * those places, the one where it lies on least, the earlier of equals: a text is never left out, it says the
 * cause.
 *
 * `legs`: the ties of the drawing (`legsSeen`). A tie is one thing more a text does not lie on (a sign's
 * words stand off every leg of a tie), weighed with the signs and the texts where no
 * place is clear of everything.
 *
 * `shapes`: the pictures of the shapes on screen, each the box round its shape as it is seen. A sign's words
 * stand at their own shape. Once every text has its place as above, each in turn may leave it
 * its other side or the place under its sign (`TEXT_NEAR`) where that covers less of ANOTHER shape's picture, so
 * that "waits 2.6 days" is not read as its neighbour's: only for a place that lies on no more of a sign, a tie
 * or a text, the other texts taken where they stand by then, so that no text takes the place of another. Its
 * own shape is not weighed, nor one whose picture holds its own shape's whole (a shape drawn round others). With
 * no shapes given, and where no text covers another shape, every text stands where it stood.
 *
 * `plates`: where the plates of the stage stand that a sign's words keep off (Story's own
 * tag lay over "closed · holds up 1"), as the last drawing laid them. A plate is one thing more a text does
 * not lie on, weighed as a text placed before it is.
 */
export function signTexts(
  texts: readonly SignTextAsk[],
  signs: ReadonlyArray<{ id: ID; x: number; y: number; reach: number }>,
  legs: readonly TieLegAt[] = [],
  shapes: ReadonlyArray<{ id: ID; box: Box }> = [],
  plates: readonly Box[] = [],
): Map<ID, TextPlace> {
  const places = new Map<ID, TextPlace>()
  const taken: Box[] = []
  /** How much of a text's box lies on other signs (each taken for the square round its disc), on the texts given, on the plates and on the ties. */
  const liesOn = (box: Box, id: ID, others: readonly Box[]): number => {
    let lies = 0
    for (const sign of signs) {
      if (sign.id === id || !boxOnDisc(box, sign)) continue
      lies += Math.max(1e-6, overlap(box, { x: sign.x - sign.reach, y: sign.y - sign.reach, width: sign.reach * 2, height: sign.reach * 2 }))
    }
    for (const other of others) lies += overlap(box, other)
    for (const plate of plates) lies += overlap(box, plate)
    if (legs.length > 0) lies += wordsOnTie(box, legs)
    return lies
  }
  for (const text of texts) {
    const other: TextPlace = text.side === 'east' ? 'west' : 'east'
    let place: TextPlace = text.side
    let stands = signTextBox(text, place)
    let least = Infinity
    for (const tried of [text.side, other, ...TEXT_ROWS]) {
      const box = signTextBox(text, tried)
      const lies = liesOn(box, text.id, taken)
      if (lies >= least) continue
      least = lies
      place = tried
      stands = box
      if (lies === 0) break
    }
    places.set(text.id, place)
    taken.push(stands)
  }
  if (shapes.length === 0) return places
  texts.forEach((text, index) => {
    const own = shapes.find((shape) => shape.id === text.id)?.box
    const others = shapes.filter((shape) => shape.id !== text.id && !(own && boxHolds(shape.box, own)))
    const covers = (box: Box): number => {
      let over = 0
      for (const shape of others) over += overlap(box, shape.box)
      return over
    }
    let leastOver = covers(taken[index])
    if (leastOver === 0) return
    // The other texts where they stand by now: those before it may have moved, those after it have not yet.
    const around = taken.filter((_, at) => at !== index)
    const stood = places.get(text.id)
    let least = liesOn(taken[index], text.id, around)
    for (const tried of [text.side, text.side === 'east' ? 'west' : 'east', ...TEXT_NEAR] as const) {
      if (tried === stood) continue
      const box = signTextBox(text, tried)
      const lies = liesOn(box, text.id, around)
      if (lies > least) continue
      const over = covers(box)
      if (lies === least && over >= leastOver) continue
      least = lies
      leastOver = over
      places.set(text.id, tried)
      taken[index] = box
    }
  })
  return places
}

/* ------------------------------------------------------------------ the beat */

/** How much larger the sign that beats is at its fullest. */
export const BEAT_GROWS = 0.2
/** The share of a beat in which it grows and comes back: 0.4 s of 1.6. */
export const BEAT_SWELL = 0.25
/** One beat at rest, by the wall clock, in milliseconds, and how many of them a sign plays there. */
export const REST_BEAT_MS = 1600
export const REST_BEATS = 3
/** The ring that leaves the disc: from this many times the disc across to this many, fading from this strength. */
export const RING_FROM = 1.2
export const RING_TO = 1.5
export const RING_STRENGTH = 0.75
/** Where the one still ring of a sign at rest stands on its way. */
export const RING_AT_REST = 0.5

/** What the graphics card is given for the sign that beats: how much larger its disc is, and its ring. */
export interface BeatLook {
  /** The disc's size, times this: 1 to 1.2. */
  grows: number
  /** The ring across, in discs, and how strongly it is drawn; null: none in the air. */
  ring: { across: number; strength: number } | null
}

/** A sign that does not beat: its own size, no ring. */
export const STILL: BeatLook = Object.freeze({ grows: 1, ring: null })
/** The one that beats, at rest and in every picture: at its fullest, with one still ring. */
export const FULLEST: BeatLook = Object.freeze({
  grows: 1 + BEAT_GROWS,
  ring: Object.freeze({ across: RING_FROM + (RING_TO - RING_FROM) * RING_AT_REST, strength: RING_STRENGTH * (1 - RING_AT_REST) }),
})

/**
 * One beat (T2.2), `beat` from 0 to 1: in its first quarter the disc grows by a fifth and comes back; at its
 * fullest a ring leaves it, widening to one and a half times the disc and fading until the beat is over.
 */
export function beatLook(beat: number): BeatLook {
  const at = Math.max(0, Math.min(1, beat))
  const grows = at < BEAT_SWELL ? 1 + BEAT_GROWS * Math.sin((Math.PI * at) / BEAT_SWELL) : 1
  const left = BEAT_SWELL / 2
  if (at < left) return { grows, ring: null }
  const way = (at - left) / (1 - left)
  return { grows, ring: { across: RING_FROM + (RING_TO - RING_FROM) * way, strength: RING_STRENGTH * (1 - way) } }
}

/**
 * What the sign that beats shows at rest, `now` and `from` on the wall clock in milliseconds
 * (`performance.now()`, as the runtime's `restBeatsFrom()` gives it): three beats, then null (it stands, as
 * before they began and when none is asked for).
 *
 * A beat at rest begins and ends at the sign's fullest, which is how the stage stands before and after: a ring
 * leaves, the disc comes back to its own size and grows again. So nothing jumps when the beats begin, and when
 * they end the sign is where it stays. The third ring stops half way and is the one still ring.
 */
export function restLook(now: number, from: number | null): BeatLook | null {
  if (from === null || !Number.isFinite(from)) return null
  const gone = now - from
  if (gone < 0 || gone >= REST_BEAT_MS * REST_BEATS) return null
  // 0 at the fullest; the runtime's beat begins half a swell earlier.
  const at = (gone % REST_BEAT_MS) / REST_BEAT_MS
  const look = beatLook((at + BEAT_SWELL / 2) % 1)
  const last = gone >= REST_BEAT_MS * (REST_BEATS - 1)
  if (!last || !FULLEST.ring) return look
  const way = at / (1 - BEAT_SWELL / 2)
  return way >= RING_AT_REST ? { grows: look.grows, ring: FULLEST.ring } : look
}

/** What of a sign says whether it is the one that beats. */
export type BeatSign = Pick<WaitSign, 'sign' | 'pace' | 'count' | 'beat' | 'past'>

/**
 * The one sign that beats, of those on the stage, or null. While the scenario plays the runtime says so itself:
 * it is the sign whose `beat` is under way (a beat once begun is finished where it began, so that is what is
 * drawn). At rest every `beat` is 1 and the look has no word for it: the scene reads
 * the rule the runtime chooses by, which is T2.2's: the one that sets the pace; with none, the one that holds
 * most work up (`count`, which the runtime gives for ranking), the first of them in the order given. A sign the
 * lead has passed never beats, nor does a "waits" sign.
 */
export function whichBeats(signs: ReadonlyArray<{ id: ID; sign: BeatSign }>): ID | null {
  let best: { id: ID; sign: BeatSign } | null = null
  for (const entry of signs) {
    const { sign } = entry
    if (sign.sign !== 'holds' || sign.past) continue
    if (sign.beat < 1) return entry.id
    if (!best || (sign.pace && !best.sign.pace) || (sign.pace === best.sign.pace && sign.count > best.sign.count)) best = entry
  }
  return best ? best.id : null
}

/**
 * What the sign that beats shows at this moment. `beat`: the runtime's, under way while the scenario plays.
 * `rest`: what the beat at rest shows (`restLook`), null when none is played. With neither it stands at its
 * fullest.
 */
export function beatNow(beat: number, rest: BeatLook | null): BeatLook {
  if (beat < 1) return beatLook(beat)
  return rest ?? FULLEST
}

/** How long the sign that beats takes from the look it had to the look it gets when the playback stops or starts in the middle of a beat: the half of a swell, by the wall clock, in milliseconds. */
export const BEAT_EASE_MS = 200

/**
 * Between two looks of the sign that beats, `way` from 0 (the first) to 1 (the second), eased at both ends.
 * A pause in the middle of a beat would put the sign at its fullest in one frame, a fifth larger, and a start
 * would take it back as suddenly: it goes there over `BEAT_EASE_MS` instead (T2.2: nothing jumps). A ring that
 * only one of the two has stays where that one has it and fades in or out.
 */
export function easedLook(from: BeatLook, to: BeatLook, way: number): BeatLook {
  const at = Math.max(0, Math.min(1, way))
  const eased = at * at * (3 - 2 * at)
  const between = (a: number, b: number): number => a + (b - a) * eased
  const grows = between(from.grows, to.grows)
  if (from.ring && to.ring) return { grows, ring: { across: between(from.ring.across, to.ring.across), strength: between(from.ring.strength, to.ring.strength) } }
  if (from.ring) return { grows, ring: at < 1 ? { across: from.ring.across, strength: between(from.ring.strength, 0) } : null }
  if (to.ring) return { grows, ring: { across: to.ring.across, strength: between(0, to.ring.strength) } }
  return { grows, ring: null }
}

/* ------------------------------------------------------------------ the card */

/** How long the pointer rests on a shape or a connector before the card of its wait shows, in seconds: the interface's own tooltips wait as long. */
export const CARD_DWELL = 0.45
/** The most rows the card's sentences take: a title, then three sentences of a row or three each. */
export const CARD_ROWS = 9
/** The most rows the card's title takes: a title that does not fit one row takes a second and keeps its words. */
export const CARD_TITLE_ROWS = 2

/** What is pointed at, as the card is asked for it. */
export type CardAt = { node: ID } | { edge: ID }

/** True when two cards are asked for the same thing. */
export function sameCard(a: CardAt | null, b: CardAt | null): boolean {
  if (a === null || b === null) return a === b
  if ('node' in a) return 'node' in b && a.node === b.node
  return 'edge' in b && a.edge === b.edge
}

/**
 * What a card of a wait could show for, or null: the sign, the shape or the connector the pointer is on. Never
 * during a press, a drag or another gesture, never with the Connect tool in hand and never in a capture.
 *
 * `onDisc`: the shape whose sign's disc the pointer is on (`signPartUnder`). A disc is drawn over everything,
 * so it is what a person points at, whatever lies under it: it answers first, also over a piece of work, over
 * another shape and over a connector (T1: "pointing at any of the three"; a sign stands off a
 * shape that is smaller than the sign, on top of its neighbours). Beside a disc, over a piece of work the
 * work's own card speaks. `has`: true for what has a card at all, a shape that wears a sign and a connector
 * that carries a tie; with none given, everything. `onSign`: the shape whose sign the pointer is on, its disc
 * or the words beside it; the words answer last, only where the shape or the connector under the pointer has
 * no card of its own.
 */
export function cardWanted(state: {
  hoveredNodeId: ID | null
  hoveredEdgeId: ID | null
  tool: string
  exporting: boolean
  busy: boolean
  onWork: boolean
  onSign?: ID | null
  onDisc?: ID | null
  has?: (at: CardAt) => boolean
}): CardAt | null {
  if (state.exporting || state.busy || state.tool === 'connect') return null
  if (state.onDisc !== undefined && state.onDisc !== null) return { node: state.onDisc }
  if (state.onWork) return null
  let at: CardAt | null = state.hoveredNodeId !== null ? { node: state.hoveredNodeId } : state.hoveredEdgeId !== null ? { edge: state.hoveredEdgeId } : null
  if (at && state.has && !state.has(at)) at = null
  if (!at && state.onSign !== undefined && state.onSign !== null) at = { node: state.onSign }
  return at
}

/** The sign a point of the stage is on, and which part of it: its disc, or the words beside it. */
export interface SignPart {
  id: ID
  part: 'disc' | 'words'
}

/**
 * The sign a point of the stage is on, of the signs as a drawing laid them out (`SignPlace`), and the part of
 * it: the disc whose middle is nearest of those that hold the point, else the words that do; null for none.
 */
export function signPartUnder(
  x: number,
  y: number,
  laid: Iterable<readonly [ID, { x: number; y: number; reach: number; text: Box | null }]>,
): SignPart | null {
  let disc: ID | null = null
  let nearest = Infinity
  let words: ID | null = null
  for (const [id, place] of laid) {
    const far = Math.hypot(x - place.x, y - place.y)
    if (far <= place.reach && far < nearest) {
      disc = id
      nearest = far
    }
    const box = place.text
    if (words === null && box && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) words = id
  }
  if (disc !== null) return { id: disc, part: 'disc' }
  return words !== null ? { id: words, part: 'words' } : null
}

/** The shape whose sign a point of the stage is on, its disc before any words (`signPartUnder`); null for none. */
export function signUnder(
  x: number,
  y: number,
  laid: Iterable<readonly [ID, { x: number; y: number; reach: number; text: Box | null }]>,
): ID | null {
  return signPartUnder(x, y, laid)?.id ?? null
}

/**
 * True where a press on a sign's disc is the sign's: let go where it went down, it selects the sign's shape
 * (T2.5: "A tap selects"). Where the disc lies on its own shape the press is the shape's, which selects it
 * and can be dragged as ever: a sign needs no pointer test of its own while its shape is under it. Where it
 * stands off its shape or lies over a piece of work, what is under it is another shape, a
 * connector, work or nothing, and none of those is what the person pressed on.
 */
export function pressIsSigns(on: SignPart | null, hoveredNodeId: ID | null): on is SignPart {
  return on !== null && on.part === 'disc' && on.id !== hoveredNodeId
}
