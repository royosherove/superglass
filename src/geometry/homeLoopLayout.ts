import { keptByType } from '../look/brandType'
import { rotateLocal, unrotateLocal } from '../model/geometry'
import { zoneOfNode } from '../model/factory'
import { HOME_LOOP_BENDS, homeLoopBendAngle, homeLoopBends, homeLoopWide, homeLoopsOf, patchedHomeLoop, putHomeLoop, ringOf, whyNoHomeLoop } from '../model/homeLoop'
import type { HomeLoopTrip } from '../model/homeLoop'
import type { ArchDocument, DiagramContent, HomeLoop, HomeLoopBendPoint, ID, NodeItem, Vec2 } from '../model/types'
import { LIMITS } from '../model/validate'
import { intoName, nameOnStage } from '../scene/nodes/labelLayout'
import { nodeFootprint, outlineExit, pointInOutline } from './outline'

/**
 * Where the loops of a diagram lie (`HomeLoop`): each an ellipse from its home to its end, on the layer's plane
 * (x east, z south). The one place for it: whoever draws a loop draws what this file lays.
 *
 * Two shapes of two layers may lie over each other in the flat view, so that nothing of the ellipse between them
 * would show. Their loop goes round the pair instead: one ring that holds both outlines. As the two part it draws
 * in, evenly, until it is the ring between them.
 *
 * Loops that share a shape give way to each other, and a loop only ever gets thinner for it. The longest loop is
 * sized first and each loop is as wide as it may be: no wider than it is by itself, not outside a longer loop it
 * lies inside (less a gap), and not across the line half-way between it and a loop beside it at a shape the two
 * share. One that would have to be thinner than the least width lies at the least width over its neighbour and is
 * `crowded`. So of two loops from one shape in one direction, the one whose end is further away is the bigger,
 * whichever was made first. Loops that share no shape are not held apart: they may cross, and nothing says so.
 *
 * A loop may pass more shapes than its two. It is sized as the same ellipse, and each of its halves is then as
 * wide at every angle as the shapes of its trip say (`HomeLoopBend`): the line goes through the middle of each,
 * wherever it stands. `ringPoint` says where the line is at an angle and `ringRun` which way it runs there; no
 * other place knows how a shape bends a line.
 */
export const HOME_LOOP_RULES = {
  /** Half a loop's width over half its length, where nothing is in its way. */
  aspect: 0.58,
  /** No loop is wider than this (half its width), however long it is, but one that says how wide it is (`homeLoopWide`). */
  maxHalfWidth: 300,
  /** No loop is thinner than this (half its width): its two arrowheads still stand apart. */
  minHalfWidth: 12,
  /** A loop's tips lie under its two shapes, this share of the way from the shape's middle to its outline ... */
  tipInset: 0.6,
  /** ... and never further in than this share of the way from one middle to the other. */
  tipShare: 0.25,
  /**
   * At a zone a loop turns at the frame: its tip lies this far inside the frame, however large the zone is. As far
   * as a tip lies under the long side of a usual box (0.4 of 40), so the two lines meet the frame apart, as they
   * meet a box, and each half has its arrowhead between the shape and the frame.
   */
  zoneTipDepth: 16,
  /** A ring round its pair keeps this far from both outlines: the least that shows it apart from them, so that it takes little room from the shapes about the pair. */
  roundAir: 4,
  /** Half the length of a ring round its pair is never under this: the shortest on which both arrowheads stand. */
  roundLeastHalfLength: 32,
  /** Once the two outlines no longer overlap on the line through their middles, the ring round both draws in to the ring between them over this distance: there that ring is long enough for its arrowheads. */
  drawsInOver: 96,
  /** The least room between a loop and the longer loop it lies inside ... */
  gap: 20,
  /** ... inside a thin loop no more than this share of that loop's half width ... */
  gapShare: 0.4,
  /** ... and none this near a shape the two share (a share of the inner loop's length): there they run in together. */
  clearShare: 0.3,
  /** A loop is held against other loops only outside its shapes, this far from their outlines. */
  bodyMargin: 6,
  /** Two loops side by side at a shape each keep this far (an angle, seen from the shape) from the line between them. */
  sectorMargin: (3 * Math.PI) / 180,
  /** A loop that had to be made thinner to fit is made this much thinner again, so that it does not touch. */
  backOff: 0.95,
  /** How many points a loop's outline is held at, and how often its width is halved to find the widest that fits. */
  samples: 96,
  halvings: 14,
  /**
   * At a shape with more loops than this, only this many, the longest, are sized against each other; the others
   * lie at the least width. Asking every pair at such a shape would make a drag of it stutter, and nearly all of
   * so many loops at one shape have no room by the rules above either.
   */
  sizedAtShape: 128,
  /**
   * Where a loop passes more shapes than its two, a half is as wide as those shapes say from this angle after its
   * first tip to this angle before its second, and goes evenly to its own width at each tip: a half through three
   * shapes in a row is a straight line that leaves and meets its tips close by its two shapes, with no second hump.
   * A shape that stands nearer a tip than this angle, or beyond it, is taken at this angle from that tip.
   */
  bendEase: Math.PI / 4,
  /** A shape bends the line no further from the long side of its loop than this many times half the loop's length. */
  bendReach: 4,
  /** A bent half is walked at this many even steps of its angle to find where its line goes under a shape or into the room of a name: a step is about 3 on a ring 600 long. */
  bendSteps: 240,
} as const

/** A loop that is being drawn out and is in no diagram yet: from a shape of the diagram to one of its shapes, to a new shape or to a place. */
export interface HomeLoopDraft {
  home: ID
  end: { nodeId: ID } | { node: NodeItem } | { at: Vec2 }
}

/** The draft's id among the laid loops, and its end's where the end is a place. No id of a file can hold a star. */
export const HOME_LOOP_DRAFT = '*draft'

/** At this angle of `ringPoint` a ring is this many times as wide as its `ry`. */
export interface BendKnot {
  a: number
  width: number
}

/** A point of a loop that bends its line: on which trip, its place in the list of that trip (`homeLoopBends`, from 0) and the angle of `ringPoint` at which it stands. */
export interface LaidBendPoint {
  trip: HomeLoopTrip
  place: number
  a: number
}

/**
 * How the line of a loop goes to the shapes that it passes between its home and its end, and through the points
 * that bend its sides. Each such shape gives its half one knot: its angle is where the shape stands along the
 * loop, its width where it stands across it at that angle. So the line runs through the middle of the shape, and
 * where every shape stands on the ellipse the line is the ellipse. Each point gives its half one knot more, at
 * its own angle with its own width: the line moves most there and less further away.
 */
export interface HomeLoopBend {
  /** The knots of the whole ring by their angles, from PI to 3 PI. Between two of them the width goes evenly from one to the other and changes at neither: the line has no kink. At the three tips it is 1. */
  knots: readonly BendKnot[]
  /** The shapes that its trip out passes and that are shown, in the order the loop names them, and those of its trip back. The line meets them in the order in which they stand along it. */
  out: readonly NodeItem[]
  back: readonly NodeItem[]
  /** How many times as long as its ellipse the line is as it lies through its shapes. */
  longer: number
  /** The points that bend the line, by their angles: only where the loop has one that is laid. A point that stands too near a knot of a passed shape is not laid and not named. */
  points?: readonly LaidBendPoint[]
}

/** A loop as it lies. An angle `a` of `ringPoint` runs along it. Every number is finite. */
export interface LaidHomeLoop {
  id: ID
  home: ID
  end: ID
  /** The middle between its two tips. */
  centre: Vec2
  /** The unit direction from the home to the end (of a ring round its pair: its long side, the way that is not away from the end), and the one across it: a quarter turn clockwise on the screen. */
  along: Vec2
  across: Vec2
  /** Half its length, tip to tip, and half its width. */
  rx: number
  ry: number
  /** From the middle of its home to the middle of its end; of a ring round its pair, from tip to tip. */
  length: number
  /** Half the width it has where nothing is in its way. */
  natural: number
  /** Its two ends, each under its shape. Of a ring round its pair they are the ends of its long side, outside both shapes, the first on the side of the home. */
  homeTip: Vec2
  endTip: Vec2
  /** True where it could not be thin enough: it lies at the least width over `crowdedBy`, a loop it shares the shape `crowdedAt` with. */
  crowded: boolean
  crowdedBy: ID | null
  crowdedAt: ID | null
  /** True where nothing of it can be drawn: its two shapes stand on one layer with their middles at one place, so it has no direction, or no stretch of it lies outside the two. */
  unseen: boolean
  /** Where it passes more shapes than its two and one of them is shown, or a point bends a side of it: how its line goes. Of a loop with points that passes no shape the two lists of shapes are empty. A loop that passes none and has no point has no such field: its line is its ellipse. */
  bend?: HomeLoopBend
}

/** A stretch of a loop between two angles of `ringPoint`, `from` before `to` on the way the loop runs. */
export interface HomeLoopSpan {
  from: number
  to: number
}

/** A stretch of a trip of a loop between two of its shapes: the shape whose outline it leaves and the shape on whose outline it lands. */
export interface StretchBetween extends HomeLoopSpan {
  leaves: NodeItem
  lands: NodeItem
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

/** What a loop starts or ends at, as the rules ask of it: a shape, or the bare place a draft is drawn out to. */
interface Body {
  id: ID
  middle: Vec2
  /** Whether it is a zone: a loop turns at its frame, not under it. */
  zone: boolean
  /** From the middle to the outline along a direction of the layer's plane. */
  border(direction: Vec2): number
  /** Whether a point of the plane lies within the outline, grown by `margin` on every side. */
  holds(point: Vec2, margin: number): boolean
  /** The corners of the outline, on the plane. */
  corners: readonly Vec2[]
  /** The angles of a ring, from PI on, at which its line crosses the outline. */
  crossings(ring: Ring): number[]
}

/** A shape's body is asked once for each shape object: a shape that changed is another object. */
const bodies = new WeakMap<NodeItem, Body>()

function bodyOf(shape: NodeItem): Body {
  const known = bodies.get(shape)
  if (known) return known
  const outline = nodeFootprint(shape)
  const middle = shape.position
  const { width, depth } = shape.size
  // The plane's east and south in the shape's own frame: whichever way the shape is turned, by the one rule of a turn.
  const east = unrotateLocal(shape, 1, 0)
  const south = unrotateLocal(shape, 0, 1)
  const own = (dx: number, dz: number): Vec2 => ({ x: dx * east.x + dz * south.x, z: dx * east.z + dz * south.z })
  const reach = Math.max(0, ...outline.map((corner) => Math.hypot(corner.x, corner.z)))
  const onPlane = (corner: Vec2): Vec2 => {
    const turned = rotateLocal(shape, corner.x, corner.z)
    return { x: middle.x + turned.x, z: middle.z + turned.z }
  }
  const body: Body = {
    id: shape.id,
    middle,
    zone: shape.kind === 'zone',
    border(direction) {
      const { x, z } = own(direction.x, direction.z)
      const exit = outlineExit(outline, x, z)
      return Math.hypot(exit.x, exit.z)
    },
    holds(point, margin) {
      const dx = point.x - middle.x
      const dz = point.z - middle.z
      const wider = 1 + (2 * margin) / width
      const deeper = 1 + (2 * margin) / depth
      // Most points that are asked lie far from the shape: no outline is walked for them.
      const far = reach * Math.max(wider, deeper)
      if (dx * dx + dz * dz > far * far) return false
      const { x, z } = own(dx, dz)
      return pointInOutline(outline, { x: x / wider, z: z / deeper })
    },
    corners: outline.map(onPlane),
    crossings(ring) {
      const { middle: from, cos, sin } = ringIn(ring, middle, own)
      return outline.flatMap((corner, at) => {
        const next = outline[(at + 1) % outline.length]
        const side = { x: next.x - corner.x, z: next.z - corner.z }
        // How far a point is off the line of this side, and how far along it.
        const off = (point: Vec2) => point.x * side.z - point.z * side.x
        const along = (point: Vec2) => point.x * side.x + point.z * side.z
        const [begin, end] = [along(corner), along(next)]
        return anglesAt(Math.hypot(off(cos), off(sin)), Math.atan2(off(sin), off(cos)), off(corner) - off(from)).filter((a) => {
          const far = along(from) + along(cos) * Math.cos(a) + along(sin) * Math.sin(a)
          return far >= begin && far <= end
        })
      })
    },
  }
  bodies.set(shape, body)
  return body
}

/** A place has no outline: a loop's tip is the place itself, and no point lies under it. */
const placeBody = (at: Vec2): Body => ({ id: HOME_LOOP_DRAFT, middle: at, zone: false, border: () => 0, holds: () => false, corners: [], crossings: () => [] })

/** Everything about a loop that its width does not change. */
type Frame = Pick<LaidHomeLoop, 'centre' | 'along' | 'across' | 'rx' | 'length' | 'natural' | 'homeTip' | 'endTip'>

/**
 * How far from the middle of a body, on the way to the other, the tip of a loop lies. Under a shape: `tipInset`
 * of the way to its outline, and no further than `tipShare` of the way between the two middles. At a zone:
 * `zoneTipDepth` inside its frame. Where the other body lies on the frame or within it the tip of the zone stays
 * under that body, and from there in it lies as under any shape: the two tips never pass each other, and
 * nothing of such a loop is drawn.
 */
function tipFrom(body: Body, toward: Vec2, other: Body, length: number): number {
  const border = body.border(toward)
  const most = HOME_LOOP_RULES.tipShare * length
  if (!body.zone) return Math.min(HOME_LOOP_RULES.tipInset * border, most)
  const underOther = length - other.border({ x: -toward.x, z: -toward.z })
  return Math.max(0, Math.min(border - HOME_LOOP_RULES.zoneTipDepth, Math.max(most, underOther)))
}

/**
 * The frame of a loop between two bodies, or null where it has no direction: their middles are less than 1 apart,
 * or a place or a turn of a shape is no finite number. Nothing that is laid holds NaN.
 */
function frameBetween(home: Body, end: Body): Frame | null {
  const dx = end.middle.x - home.middle.x
  const dz = end.middle.z - home.middle.z
  const length = Math.hypot(dx, dz)
  if (!(length >= 1)) return null
  const along = { x: dx / length, z: dz / length }
  const insetHome = tipFrom(home, along, end, length)
  const insetEnd = tipFrom(end, { x: -along.x, z: -along.z }, home, length)
  const homeTip = { x: home.middle.x + along.x * insetHome, z: home.middle.z + along.z * insetHome }
  const endTip = { x: end.middle.x - along.x * insetEnd, z: end.middle.z - along.z * insetEnd }
  return frameOfTips(along, homeTip, endTip, Math.max(1, (length - insetHome - insetEnd) / 2), length)
}

/** Half the width of a loop this long (half its length) that asks for no width, where nothing is in its way. */
export const homeLoopPlainHalfWidth = (rx: number): number => clamp(HOME_LOOP_RULES.aspect * rx, HOME_LOOP_RULES.minHalfWidth, HOME_LOOP_RULES.maxHalfWidth)

/** The frame of a ring this long (half its length) that runs this way from tip to tip, or null where a number of it is not finite. */
function frameOfTips(along: Vec2, homeTip: Vec2, endTip: Vec2, rx: number, length: number): Frame | null {
  const centre = { x: (homeTip.x + endTip.x) / 2, z: (homeTip.z + endTip.z) / 2 }
  if (![homeTip.x, homeTip.z, endTip.x, endTip.z, centre.x, centre.z, rx].every(Number.isFinite)) return null
  const natural = homeLoopPlainHalfWidth(rx)
  return { centre, along, across: { x: -along.z, z: along.x }, rx, length, natural, homeTip, endTip }
}

/** A frame from its middle, the way of its long side and its two half sizes, the tips at the ends of that side; null where a number of it is not finite. */
function frameOfRing(centre: Vec2, along: Vec2, rx: number, ry: number): Frame | null {
  if (![centre.x, centre.z, along.x, along.z, rx, ry].every(Number.isFinite)) return null
  const tip = (way: number): Vec2 => ({ x: centre.x + way * along.x * rx, z: centre.z + way * along.z * rx })
  return { centre, along, across: { x: -along.z, z: along.x }, rx, length: 2 * rx, natural: ry, homeTip: tip(-1), endTip: tip(1) }
}

/** An ellipse about its middle as three numbers (east by east, east by south, south by south) that are the same whichever way its long side is said to run: two of them can be mixed, and no way has to be chosen first. */
type Spread = readonly [xx: number, xz: number, zz: number]

const spreadOf = (along: Vec2, long: number, short: number): Spread => [
  long * along.x * along.x + short * along.z * along.z,
  (long - short) * along.x * along.z,
  long * along.z * along.z + short * along.x * along.x,
]

/** The long side of a spread, of its two ways the one that is not against `ahead`, with the spread along it and across it. */
function longSide([xx, xz, zz]: Spread, ahead: Vec2): { along: Vec2; long: number; short: number } {
  const turn = Math.atan2(2 * xz, xx - zz) / 2
  const way = Math.cos(turn) * ahead.x + Math.sin(turn) * ahead.z < 0 ? -1 : 1
  const [middle, swing] = [(xx + zz) / 2, Math.hypot((xx - zz) / 2, xz)]
  return { along: { x: way * Math.cos(turn), z: way * Math.sin(turn) }, long: middle + swing, short: Math.max(0, middle - swing) }
}

/**
 * The frame of a ring round two bodies: an ellipse that keeps `roundAir` off both outlines. Its middle is the
 * middle of their corners (each outline counts the same), and its long side is the way the corners are spread
 * furthest: it follows how the pair lies, not the way one of the two was moved. Where they are spread alike
 * every way it is a circle, so it turns without a jump.
 */
function frameRound(home: Body, end: Body): Frame | null {
  const corners = [home, end].flatMap((body) => body.corners.map((at) => ({ at, weight: 0.5 / body.corners.length })))
  const centre = { x: 0, z: 0 }
  for (const { at, weight } of corners) {
    centre.x += weight * at.x
    centre.z += weight * at.z
  }
  const spread = [0, 0, 0]
  for (const { at, weight } of corners) {
    const [dx, dz] = [at.x - centre.x, at.z - centre.z]
    spread[0] += weight * dx * dx
    spread[1] += weight * dx * dz
    spread[2] += weight * dz * dz
  }
  const { along, long, short } = longSide([spread[0], spread[1], spread[2]], { x: end.middle.x - home.middle.x, z: end.middle.z - home.middle.z })
  const air = HOME_LOOP_RULES.roundAir
  const [a, b] = [Math.sqrt(long) + air, Math.sqrt(short) + air]
  // A corner with its air fits a square that stands as the ring does: the ring that holds the far corner of every such square holds every corner with its air.
  const reach = ({ x, z }: Vec2) => Math.hypot((Math.abs((x - centre.x) * along.x + (z - centre.z) * along.z) + air) / a, (Math.abs((z - centre.z) * along.x - (x - centre.x) * along.z) + air) / b)
  const grown = Math.max(HOME_LOOP_RULES.roundLeastHalfLength / a, ...corners.map(({ at }) => reach(at)))
  return frameOfRing(centre, along, grown * a, grown * b)
}

/**
 * The frame of a loop between two bodies that may lie over each other, where they are nearer than `drawsInOver`:
 * the ring round both while their outlines overlap on the line through their middles, and from there, as they
 * part, a ring of which every number goes evenly to the ring between them (`between`). Null where they stand
 * that far apart or a number is not finite: their loop lies between them as any other.
 */
function frameNear(home: Body, end: Body, between: Frame | null): Frame | null {
  const apart = between ? between.length - home.border(between.along) - end.border({ x: -between.along.x, z: -between.along.z }) : 0
  const share = apart / HOME_LOOP_RULES.drawsInOver
  if (share >= 1) return null
  const round = frameRound(home, end)
  if (!round || !between || !(share > 0)) return round
  const mix = (from: number, to: number) => from + (to - from) * share
  const [from, to] = [spreadOf(round.along, round.rx, round.natural), spreadOf(between.along, between.rx, between.natural)]
  const { along, long, short } = longSide([mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2])], between.along)
  return frameOfRing({ x: mix(round.centre.x, between.centre.x), z: mix(round.centre.z, between.centre.z) }, along, long, short)
}

/** The numbers of a loop that has no direction: all at its home's middle, so that whoever reads them reads numbers. */
function frameOfNone(home: Body): Frame {
  const at = Number.isFinite(home.middle.x) && Number.isFinite(home.middle.z) ? home.middle : { x: 0, z: 0 }
  const least = HOME_LOOP_RULES.minHalfWidth
  return { centre: at, along: { x: 1, z: 0 }, across: { x: 0, z: 1 }, rx: 1, length: 0, natural: least, homeTip: at, endTip: at }
}

/** What a loop was last sized against, and the entry that came of it. */
interface Kept {
  id: ID
  beside: readonly (string | null)[]
  inside: readonly LaidHomeLoop[]
  /** The shapes that it passed on each trip, as objects: one that moved, turned or was renamed is another object. */
  out: readonly NodeItem[]
  back: readonly NodeItem[]
  /** The points that bent its two sides, by their numbers: the same points in a new list are the same. */
  bends: Bends
  entry: LaidHomeLoop
}

/** The points that bend the two sides of a loop, as the model hands them on. */
type Bends = Readonly<Record<HomeLoopTrip, readonly HomeLoopBendPoint[]>>

/** What a loop without a point has. */
const NO_BENDS: Bends = { out: [], back: [] }

const samePoints = (a: readonly HomeLoopBendPoint[], b: readonly HomeLoopBendPoint[]) => a === b || (a.length === b.length && a.every((point, at) => point.at === b[at].at && point.by === b[at].by))
const sameBends = (a: Bends, b: Bends) => a === b || (samePoints(a.out, b.out) && samePoints(a.back, b.back))

/** A home and an end with what is known of the loop between them. */
interface Pair {
  home: Body
  end: Body
  frame: Frame | null
  /** True where the loop goes round the two, or is on its way from there to the ring between them (`frameNear`). */
  round: boolean
  kept: Kept | null
}

const newPair = (home: Body, end: Body): Pair => ({ home, end, frame: frameBetween(home, end), round: false, kept: null })

/** The one place that asks it: two shapes of two layers may lie over each other in the flat view. */
const onTwoLayers = (home: NodeItem, end: NodeItem): boolean => home.layerId !== end.layerId

/**
 * What is known of the loop between two shapes is kept by the two shape objects, so whoever lays a diagram again
 * (the view at every move, with whatever shapes are shown) is handed the very entry of a loop that lies as it lay.
 * A shape that moved, turned or was renamed is another object: its loops are laid anew, and nothing has to be cleared.
 * The shapes that a loop passes between the two are kept with its entry as objects (`Kept`): the loop is laid
 * anew when one of them is another object.
 */
const pairs = new WeakMap<NodeItem, WeakMap<NodeItem, Pair>>()

function pairOf(home: NodeItem, end: NodeItem): Pair {
  const ofHome = pairs.get(home) ?? new WeakMap<NodeItem, Pair>()
  pairs.set(home, ofHome)
  const known = ofHome.get(end)
  if (known) return known
  const pair = newPair(bodyOf(home), bodyOf(end))
  // Asked of the two shapes alone: no neighbour changes which form their loop has.
  const near = onTwoLayers(home, end) ? frameNear(pair.home, pair.end, pair.frame) : null
  if (near) {
    pair.frame = near
    pair.round = true
  }
  ofHome.set(end, pair)
  return pair
}

/** True where the loop between these two shapes goes round the two, or is on its way from there to the ring between them. */
export const goesRoundItsPair = (home: NodeItem, end: NodeItem): boolean => pairOf(home, end).round

/**
 * The frame of a loop between this pair that asks for a width: the frame of the pair itself where it asks for none,
 * so that such a loop is laid as it always was. A width that it asks for stands in the place of the usual one, never
 * under the least, and every rule of its neighbours runs on. A ring round its pair is as wide as the two outlines say.
 */
function frameAsked(pair: Pair, frame: Frame, wide: number | undefined): Frame {
  return wide === undefined || pair.round ? frame : { ...frame, natural: Math.max(HOME_LOOP_RULES.minHalfWidth, wide * frame.rx) }
}

/** The points that bend the sides of a loop as it is laid: those that the model hands on. A ring round its pair reads none, as it reads no width. */
function bendsAsked(pair: Pair, loop: HomeLoop): Bends {
  if (pair.round) return NO_BENDS
  const [out, back] = [homeLoopBends(loop, 'out'), homeLoopBends(loop, 'back')]
  return out.length + back.length === 0 ? NO_BENDS : { out, back }
}

/** A loop on its way through one layout. */
interface Sized {
  id: ID
  /** Its place among the loops as they were made. */
  order: number
  pair: Pair
  /** The shapes that it passes on each trip and that are shown. */
  out: readonly NodeItem[]
  back: readonly NodeItem[]
  /** The points that bend its two sides: none on a ring round its pair and on a loop that is being drawn out. */
  bends: Bends
  frame: Frame
  /** The nearest loop beside it at its home, and at its end: the two it may not lean over. */
  beside: [Sector | null, Sector | null]
  /** The longer loops it lies inside. */
  inside: Sized[]
  /** Where it is one of too many loops at a shape (`sizedAtShape`): that shape, and the sized loop there nearest in direction. Where it is a second ring round one pair: its home, and the first. */
  spare: { at: Body; by: Sized } | null
  laid: LaidHomeLoop | null
}

/** The room a loop has beside a neighbour at a shape the two share: it keeps within `half` of its own direction, seen from that shape. */
interface Sector {
  at: Body
  by: Sized
  direction: Vec2
  half: number
}

/** The longer of two loops comes first; of two as long as each other, the one that was made first. */
const longerFirst = (a: Sized, b: Sized) => b.frame.rx - a.frame.rx || a.order - b.order

/** True when the point lies inside a ring at this half width. */
function within(ring: Frame, ry: number, point: Vec2): boolean {
  const dx = point.x - ring.centre.x
  const dz = point.z - ring.centre.z
  const along = (dx * ring.along.x + dz * ring.along.z) / ring.rx
  const across = (dx * ring.across.x + dz * ring.across.z) / Math.max(0.001, ry)
  return along * along + across * across <= 1
}

/** The direction of a loop as one of its shapes sees it: towards its other shape. */
const towards = (loop: Sized, at: Body): Vec2 => (loop.pair.home === at ? loop.frame.along : { x: -loop.frame.along.x, z: -loop.frame.along.z })

/** Says how two loops at the shape `at` stand to each other: the shorter inside the longer, or the two beside each other. */
function meet(a: Sized, b: Sized, at: Body): void {
  const [longer, shorter] = longerFirst(a, b) < 0 ? [a, b] : [b, a]
  const both = (shorter.pair.home === longer.pair.home || shorter.pair.home === longer.pair.end) && (shorter.pair.end === longer.pair.home || shorter.pair.end === longer.pair.end)
  // Two loops between the same two shapes meet at both: once is enough.
  if (both && at !== shorter.pair.home) return
  const other = shorter.pair.home === at ? shorter.pair.end : shorter.pair.home
  // Of two loops between the same two shapes the shorter lies inside the longer.
  if (both || within(longer.frame, longer.frame.natural, other.middle)) {
    shorter.inside.push(longer)
    return
  }
  const [mine, theirs] = [towards(a, at), towards(b, at)]
  const half = Math.acos(clamp(mine.x * theirs.x + mine.z * theirs.z, -1, 1)) / 2 - HOME_LOOP_RULES.sectorMargin
  // Loops that leave a shape nearly opposite each other have the whole side to themselves.
  if (half >= Math.PI / 2 - 0.02) return
  for (const [loop, direction, by] of [[a, mine, b], [b, theirs, a]] as const) {
    const slot = loop.pair.home === at ? 0 : 1
    // Of the loops beside one only the nearest in angle binds: it holds the loop within every wider angle too.
    if (!loop.beside[slot] || half < loop.beside[slot].half) loop.beside[slot] = { at, by, direction, half: Math.max(0, half) }
  }
}

/** Of too many loops at the shape `at`, marks all but the longest as spare, each with the longest loop nearest to it in direction. A home's word holds over an end's. */
function setSpare(all: readonly Sized[], at: Body): void {
  const byLength = [...all].sort(longerFirst)
  const longest = byLength.slice(0, HOME_LOOP_RULES.sizedAtShape)
  for (const loop of byLength.slice(HOME_LOOP_RULES.sizedAtShape)) {
    if (loop.spare && loop.pair.home !== at) continue
    const mine = towards(loop, at)
    const turnedTo = (other: Sized) => mine.x * towards(other, at).x + mine.z * towards(other, at).z
    loop.spare = { at, by: longest.reduce((nearest, other) => (turnedTo(other) > turnedTo(nearest) ? other : nearest)) }
  }
}

/** The points a loop's outline is held at, as the cosine and sine of their angles: from the home's tip round to it. */
const SAMPLES = Array.from({ length: HOME_LOOP_RULES.samples + 1 }, (_, at) => {
  const a = Math.PI + (2 * Math.PI * at) / HOME_LOOP_RULES.samples
  return { cos: Math.cos(a), sin: Math.sin(a) }
})

/** The neighbour that a loop of this half width does not fit beside or inside, with the shape the two share; null when it fits. */
function inTheWay(loop: Sized, ry: number): { by: Sized; at: Body } | null {
  const { home, end } = loop.pair
  const { centre, along, across, rx, length } = loop.frame
  const inside = loop.inside.map((outer) => ({ outer, laid: outer.laid as LaidHomeLoop, shared: [home, end].filter((body) => body === outer.pair.home || body === outer.pair.end) }))
  const sectors = loop.beside.filter((sector) => sector !== null)
  // Whether a point lies under the home or the end is asked only where a neighbour at that shape is.
  const asked = (body: Body) => sectors.some((sector) => sector.at === body) || inside.some(({ shared }) => shared.includes(body))
  const [askHome, askEnd] = [asked(home), asked(end)]
  if (!askHome && !askEnd) return null
  const margin = HOME_LOOP_RULES.bodyMargin
  const points = SAMPLES.map(({ cos, sin }) => {
    const point = { x: centre.x + along.x * rx * cos + across.x * ry * sin, z: centre.z + along.z * rx * cos + across.z * ry * sin }
    return { point, underHome: askHome && home.holds(point, margin), underEnd: askEnd && end.holds(point, margin) }
  })
  for (const sector of sectors) {
    const least = Math.cos(sector.half)
    for (const { point, underHome, underEnd } of points) {
      if (sector.at === home ? underHome : underEnd) continue
      const dx = point.x - sector.at.middle.x
      const dz = point.z - sector.at.middle.z
      const far = Math.hypot(dx, dz)
      if (far > 0 && (dx * sector.direction.x + dz * sector.direction.z) / far < least) return sector
    }
  }
  const clear = HOME_LOOP_RULES.clearShare * length
  for (const { outer, laid, shared } of inside) {
    const gap = Math.min(HOME_LOOP_RULES.gap, HOME_LOOP_RULES.gapShare * laid.ry)
    for (const { point, underHome, underEnd } of points) {
      if (shared.some((body) => (body === home ? underHome : underEnd))) continue
      const away = shared.every((body) => Math.hypot(point.x - body.middle.x, point.z - body.middle.z) > clear)
      if (!within(laid, away ? laid.ry - gap : laid.ry, point)) return { by: outer, at: shared[0] }
    }
  }
  return null
}

/** How wide a loop is among its neighbours, and which of them left it no room. */
function widthOf(loop: Sized): Pick<LaidHomeLoop, 'ry' | 'crowded' | 'crowdedBy' | 'crowdedAt'> {
  const { natural } = loop.frame
  // A ring round its pair cannot be thinner than the two outlines: where it has no room it keeps its width.
  const least = loop.pair.round ? natural : HOME_LOOP_RULES.minHalfWidth
  const free = (ry: number) => ({ ry, crowded: false, crowdedBy: null, crowdedAt: null })
  const crowded = ({ by, at }: { by: Sized; at: Body }) => ({ ry: least, crowded: true, crowdedBy: by.id, crowdedAt: at.id })
  if (loop.spare) return crowded(loop.spare)
  if (!inTheWay(loop, natural)) return free(natural)
  const crowding = inTheWay(loop, least)
  if (crowding) return crowded(crowding)
  let fits: number = least
  let tooWide = natural
  for (let halving = 0; halving < HOME_LOOP_RULES.halvings; halving++) {
    const between = (fits + tooWide) / 2
    if (inTheWay(loop, between)) tooWide = between
    else fits = between
  }
  // The widest that fits just touches what holds it in. A little thinner, and it stands clear.
  return free(Math.max(least, fits * HOME_LOOP_RULES.backOff))
}

/** What a loop is sized against beside it, as text: two layouts that say the same found the same neighbours at the same angles. */
const besideSaid = (loop: Sized): (string | null)[] => [...loop.beside, loop.spare].map((beside) => beside && `${beside.by.id} ${'half' in beside ? beside.half : beside.at.id}`)

const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((one, at) => one === b[at])

/** The entry of a loop among its neighbours: the very entry it had, where it lies as it lay and asks for the width it asked for. */
function entryOf(loop: Sized): LaidHomeLoop {
  const { pair, id } = loop
  const kept = pair.kept?.id === id && pair.kept.entry.natural === loop.frame.natural ? pair.kept : null
  const beside = besideSaid(loop)
  // The longer loops it lies inside from the nearest in length outward: the first that leaves it no room is the one it lies over.
  loop.inside.sort((a, b) => longerFirst(b, a))
  const inside = loop.inside.map((outer) => outer.laid as LaidHomeLoop)
  const passesTheSame = kept !== null && sameList(kept.out, loop.out) && sameList(kept.back, loop.back) && sameBends(kept.bends, loop.bends)
  if (kept && passesTheSame && sameList(kept.beside, beside) && sameList(kept.inside, inside)) return kept.entry
  const width = widthOf(loop)
  const ring = { ...loop.frame, ry: width.ry }
  // Whether anything of it shows is asked of its ellipse, as its size is: a shape that it passes hides no loop.
  const unseen = nothingShows(ring, pair)
  const same = kept && passesTheSame && kept.entry.ry === width.ry && kept.entry.crowdedBy === width.crowdedBy && kept.entry.crowdedAt === width.crowdedAt && kept.entry.unseen === unseen
  const bend = same ? undefined : bendOf(ring, loop, loop.bends)
  const entry = same ? kept.entry : { id, home: pair.home.id, end: pair.end.id, ...ring, ...width, unseen, ...(bend && { bend }) }
  pair.kept = { id, beside, inside, out: loop.out, back: loop.back, bends: loop.bends, entry }
  return entry
}

/** The entry of a loop that has no direction. */
function entryOfNone(id: ID, pair: Pair): LaidHomeLoop {
  if (pair.kept?.id === id) return pair.kept.entry
  const entry = { id, home: pair.home.id, end: pair.end.id, ...frameOfNone(pair.home), ry: HOME_LOOP_RULES.minHalfWidth, crowded: false, crowdedBy: null, crowdedAt: null, unseen: true }
  pair.kept = { id, beside: [], inside: [], out: NONE_PASSED, back: NONE_PASSED, bends: NO_BENDS, entry }
  return entry
}

/** What a loop that passes no shape between its two passes on each trip. */
const NONE_PASSED: readonly NodeItem[] = []

/** The shapes that a loop passes on each of its trips and that are shown, in the order it names them: asked of the model's one function. */
function passedBy(content: Pick<DiagramContent, 'nodes'>, loop: HomeLoop, shown: ReadonlySet<ID> | undefined): Pick<Sized, 'out' | 'back'> {
  const ring = ringOf(loop)
  if (ring.length === 2) return { out: NONE_PASSED, back: NONE_PASSED }
  const turn = ring.indexOf(loop.end)
  const shapes = (ids: ID[]) => ids.filter((id) => !shown || shown.has(id)).map((id) => content.nodes[id])
  return { out: shapes(ring.slice(1, turn)), back: shapes(ring.slice(turn + 1)) }
}

/** No more loops of a diagram are laid than a diagram keeps, however many memory holds: so nobody draws more. */
const { loops: MOST_LOOPS } = LIMITS

/** The home and the end of a draft, where it can be laid: from a shape of the diagram to another shape or to a place. */
function draftPair(content: Pick<DiagramContent, 'nodes'>, draft: HomeLoopDraft, shown: ReadonlySet<ID> | undefined): Pair | null {
  const isShape = (id: ID) => Object.hasOwn(content.nodes, id) && (!shown || shown.has(id))
  if (!isShape(draft.home)) return null
  const home = content.nodes[draft.home]
  if ('at' in draft.end) return newPair(bodyOf(home), placeBody(draft.end.at))
  if ('node' in draft.end) return pairOf(home, draft.end.node)
  return isShape(draft.end.nodeId) && draft.end.nodeId !== draft.home ? pairOf(home, content.nodes[draft.end.nodeId]) : null
}

/**
 * Every loop of the diagram whose two shapes are shown (all shapes, where `shown` is not given), by its id, in the
 * order the loops were made; a draft last, as `HOME_LOOP_DRAFT`. Of more loops than a diagram keeps only the first
 * are laid. A loop of which nothing can be drawn has an entry too, `unseen`. A loop that passes more shapes than
 * its two goes through those of them that are shown (`bend`); one that is not shown bends nothing and cuts nothing.
 */
export function layoutHomeLoops(content: Pick<DiagramContent, 'nodes' | 'loops'>, opts: { shown?: ReadonlySet<ID>; draft?: HomeLoopDraft } = {}): ReadonlyMap<ID, LaidHomeLoop> {
  const { shown, draft } = opts
  const asked: ({ id: ID; pair: Pair; wide: number | undefined } & Pick<Sized, 'out' | 'back' | 'bends'>)[] = []
  for (const loop of homeLoopsOf(content).slice(0, MOST_LOOPS)) {
    if (!shown || (shown.has(loop.home) && shown.has(loop.end))) {
      const pair = pairOf(content.nodes[loop.home], content.nodes[loop.end])
      asked.push({ id: loop.id, pair, wide: homeLoopWide(loop), ...passedBy(content, loop, shown), bends: bendsAsked(pair, loop) })
    }
  }
  const drafted = draft && draftPair(content, draft, shown)
  if (drafted) asked.push({ id: HOME_LOOP_DRAFT, pair: drafted, wide: undefined, out: NONE_PASSED, back: NONE_PASSED, bends: NO_BENDS })

  const sized: Sized[] = []
  const atShape = new Map<Body, Sized[]>()
  const rings = new Map<Body, Sized[]>()
  asked.forEach(({ id, pair, wide, out, back, bends }, order) => {
    if (!pair.frame) return
    const loop: Sized = { id, order, pair, out, back, bends, frame: frameAsked(pair, pair.frame, wide), beside: [null, null], inside: [], spare: null, laid: null }
    sized.push(loop)
    // A ring round its pair meets no loop to a third shape: it cannot be thinner than the two outlines, and it takes no room from a loop that leaves them. A second ring round the same pair would be the same ring: it lies over the first.
    if (pair.round) {
      const first = rings.get(pair.home)?.find((ring) => ring.pair.home === pair.end || ring.pair.end === pair.end)
      if (first) loop.spare = { at: pair.home, by: first }
      else for (const body of [pair.home, pair.end]) rings.set(body, [...(rings.get(body) ?? []), loop])
      return
    }
    for (const body of [pair.home, pair.end]) {
      if (!atShape.has(body)) atShape.set(body, [])
      atShape.get(body)?.push(loop)
    }
  })
  for (const [at, loops] of atShape) {
    if (loops.length > HOME_LOOP_RULES.sizedAtShape) setSpare(loops, at)
  }
  // Loops meet only through a shape they share.
  for (const [at, loops] of atShape) {
    const met = loops.filter((loop) => !loop.spare)
    for (let first = 0; first < met.length; first++) for (let second = first + 1; second < met.length; second++) meet(met[first], met[second], at)
  }
  // The longest first: a loop that lies inside another is sized against that one as it is laid.
  for (const loop of [...sized].sort(longerFirst)) loop.laid = entryOf(loop)

  const withFrame = new Map(sized.map((loop) => [loop.order, loop.laid as LaidHomeLoop]))
  return new Map(asked.map(({ id, pair }, order) => [id, withFrame.get(order) ?? entryOfNone(id, pair)]))
}

/** The loops of a layout that could not be thin enough, by their ids. */
export function crowdedHomeLoops(laid: ReadonlyMap<ID, LaidHomeLoop>): ReadonlySet<ID> {
  return new Set([...laid.values()].flatMap((loop) => (loop.crowded ? [loop.id] : [])))
}

/**
 * Why a hand lays no loop between two shapes: the two have their loop (`taken`), the diagram or its document
 * holds as many loops as a file keeps (`full`), one of the two is a zone and the other stands in it (`inside`: a
 * loop is drawn outside its two outlines, and the inside of a zone is where its shapes stand), the two shapes lie
 * on each other on one layer and nothing of the loop could be seen (`onEachOther`), or the loop would overlap
 * another (`noRoom`).
 */
export type HomeLoopRefused = 'taken' | 'full' | 'inside' | 'onEachOther' | 'noRoom'

/** What a hand that would lay a loop is answered: the loop as it would lie, or why it is not laid. */
export type HomeLoopByHand = { why: null; laid: LaidHomeLoop } | { why: HomeLoopRefused }

/**
 * Whether a shape stands in a zone: in the zone itself or in a zone that stands in it. The one rule of what a
 * zone holds is asked (`zoneOfNode`: on the layer of the zone, the middle of the shape within its frame, a zone
 * only in a larger one).
 */
function standsIn(content: DiagramContent, shape: NodeItem, zone: NodeItem): boolean {
  for (let round = zoneOfNode(content, shape); round; round = zoneOfNode(content, round)) if (round === zone) return true
  return false
}

/**
 * Whether a hand may lay a loop from this shape of the open diagram to that one, among the shapes that are shown,
 * whatever layers the two stand on. Either may be a zone.
 * An agent or a file may lay a loop that overlaps another, or one between a zone and a shape in it; a hand is free to go elsewhere, so by hand none is
 * laid that would: not the new loop, and no loop that had room before it. (A ring round its pair is held against
 * no loop to a third shape: such a loop crosses it once, where it leaves the shape.) `crowdedBefore` is the loops that had no
 * room already, for an asker that asks about many ends (`crowdedHomeLoops`); without it they are worked out here.
 * The first reason that holds is the answer, in the order of `HomeLoopRefused`. Of two ids that are not two shown
 * shapes of the diagram nothing could be seen either.
 */
export function homeLoopByHand(doc: ArchDocument, home: ID, end: ID, shown: ReadonlySet<ID>, crowdedBefore?: ReadonlySet<ID>): HomeLoopByHand {
  const why = whyNoHomeLoop(doc, home, end, undefined, doc)?.why
  if (why === 'taken' || why === 'full') return { why }
  return laidByHand(doc, home, end, HOME_LOOP_DRAFT, () => layoutHomeLoops(doc, { shown, draft: { home, end: { nodeId: end } } }), shown, crowdedBefore)
}

/**
 * What a hand is answered once the model has no reason against the pair: `withIt` lays the loop asked about, as
 * `id`, among the loops that are there. That loop is refused where it has no room itself, whether or not it had
 * room where it lay before, and so is one that takes the room of a loop that had it.
 */
function laidByHand(doc: ArchDocument, home: ID, end: ID, id: ID, withIt: () => ReadonlyMap<ID, LaidHomeLoop>, shown: ReadonlySet<ID>, crowdedBefore?: ReadonlySet<ID>): { why: null; laid: LaidHomeLoop } | { why: 'inside' | 'onEachOther' | 'noRoom' } {
  const [from, to] = [doc.nodes[home], doc.nodes[end]]
  if (from && to && (standsIn(doc, from, to) || standsIn(doc, to, from))) return { why: 'inside' }
  const loops = withIt()
  const laid = loops.get(id)
  if (!laid) return { why: 'onEachOther' }
  // Two shapes of two layers are never refused for lying on each other: their loop goes round both.
  if (laid.unseen) return { why: onTwoLayers(from, to) ? 'noRoom' : 'onEachOther' }
  const before = crowdedBefore ?? crowdedHomeLoops(layoutHomeLoops(doc, { shown }))
  if (takesRoomByHand(loops, id, before)) return { why: 'noRoom' }
  return { why: null, laid }
}

/** Whether a hand may not lay the loops so: the loop `id` that it lays or changes has no room among them, or a loop has none that had room `before`. */
export function takesRoomByHand(loops: ReadonlyMap<ID, LaidHomeLoop>, id: ID, before: ReadonlySet<ID>): boolean {
  for (const crowded of crowdedHomeLoops(loops)) if (crowded === id || !before.has(crowded)) return true
  return false
}

/** One of the two ends of a loop: the shape that it starts at (its home) or the shape that it ends at. */
export type HomeLoopEnd = 'home' | 'end'

/**
 * Why a hand moves no end of a loop to a shape: the shape has the other end of the loop (`otherEnd`), or a reason
 * for which a hand lays no new loop between the two (`HomeLoopRefused`). A loop that moves is never one too many.
 */
export type HomeLoopEndRefused = 'otherEnd' | Exclude<HomeLoopRefused, 'full'>

/** What a hand that would move an end of a loop is answered: the loop as it would lie, or why the end does not move. */
export type HomeLoopEndByHand = { why: null; laid: LaidHomeLoop } | { why: HomeLoopEndRefused }

/**
 * Whether a hand may move one end of a loop of the open diagram to another shape or zone, among the shapes that
 * are shown, and how the loop would lie. The loop is laid moved, in its own place among the loops and through the
 * shapes that it still passes (`patchedHomeLoop`): it never stands in its own way. The first reason that holds is
 * the answer: the shape has the other end of the loop; the two have their loop in that direction already; then
 * the reasons of `homeLoopByHand`, by the same lines. Back on the shape that the end is on, the answer is the loop
 * as it lies. Of a loop or a shape that is not there nothing could be seen.
 */
export function homeLoopEndByHand(doc: ArchDocument, id: ID, which: HomeLoopEnd, to: ID, shown: ReadonlySet<ID>, crowdedBefore?: ReadonlySet<ID>): HomeLoopEndByHand {
  const was = homeLoopsOf(doc).find((loop) => loop.id === id)
  if (!was) return { why: 'onEachOther' }
  const [home, end] = which === 'home' ? [to, was.end] : [was.home, to]
  if (home === end) return { why: 'otherEnd' }
  const moved = patchedHomeLoop(doc, id, which === 'home' ? { home } : { end })
  // The model says no to a pair that has its loop, and to what is no shape of the diagram.
  if (!moved) return { why: whyNoHomeLoop(doc, home, end, id)?.why === 'taken' ? 'taken' : 'onEachOther' }
  const withIt = { ...doc }
  putHomeLoop(withIt, moved)
  return laidByHand(doc, home, end, id, () => layoutHomeLoops(withIt, { shown }), shown, crowdedBefore)
}

/** The two halves of a loop: the angle of the tip each starts at, with the tip it ends at half a turn on. */
const WAY_OUT = Math.PI
const WAY_BACK = 2 * Math.PI

/** What says where the line of a loop is at an angle: its ellipse, and how it is bent where it passes more shapes than its two. */
type Ring = Pick<LaidHomeLoop, 'centre' | 'along' | 'across' | 'rx' | 'ry' | 'bend'>

/**
 * How many times as wide as its `ry` a bent ring is at an angle; with `slope`, how fast that changes there for each
 * unit of the angle. Between two knots the width goes from one to the other as 3t^2 - 2t^3 does from 0 to 1.
 */
function widthAt({ knots }: HomeLoopBend, a: number, slope = false): number {
  const turned = a - 2 * Math.PI * Math.floor((a - WAY_OUT) / (2 * Math.PI))
  let next = 1
  while (next < knots.length - 1 && knots[next].a <= turned) next++
  const [from, to] = [knots[next - 1], knots[next]]
  const span = to.a - from.a
  // Two shapes at one place along the loop: the line goes straight across from one to the other.
  if (!(span > 0)) return slope ? 0 : to.width
  const share = clamp((turned - from.a) / span, 0, 1)
  return slope ? ((to.width - from.width) * 6 * share * (1 - share)) / span : from.width + (to.width - from.width) * share * share * (3 - 2 * share)
}

/**
 * The point of a loop at an angle. PI is the home's tip and 2 PI the end's; from PI to 2 PI is the way out, from
 * 2 PI to 3 PI the way back. Every loop turns clockwise on the screen: one that runs east goes out along the north.
 * A loop that passes more shapes than its two is as wide at the angle as those shapes say (`bend`): one more
 * factor, which is 1 at every angle of a loop that passes none.
 */
export function ringPoint(laid: Ring, a: number): Vec2 {
  const along = Math.cos(a) * laid.rx
  const across = laid.bend ? Math.sin(a) * laid.ry * widthAt(laid.bend, a) : Math.sin(a) * laid.ry
  return { x: laid.centre.x + laid.along.x * along + laid.across.x * across, z: laid.centre.z + laid.along.z * along + laid.across.z * across }
}

/**
 * The way the line of a loop runs at an angle: how far its point (`ringPoint`) moves to the east and to the south
 * for each unit of the angle, written into `run`. Whoever stands something along the line asks here.
 */
export function ringRun(laid: Ring, a: number, run: Vec2 = { x: 0, z: 0 }): Vec2 {
  const turn = laid.bend ? widthAt(laid.bend, a) * Math.cos(a) + widthAt(laid.bend, a, true) * Math.sin(a) : Math.cos(a)
  run.x = -laid.along.x * laid.rx * Math.sin(a) + laid.across.x * laid.ry * turn
  run.z = -laid.along.z * laid.rx * Math.sin(a) + laid.across.z * laid.ry * turn
  return run
}

/**
 * How many times as wide as its `ry` a point holds a ring where it asks for `by`: never under the least width of a
 * loop and never further out than `bendReach` times half its length. The one bound of `by`: the layout lays a point
 * at it, and a hand writes it, so that a file says what is seen.
 */
export const bendWidthHeld = (ring: Pick<LaidHomeLoop, 'rx' | 'ry'>, by: number): number => clamp(by, HOME_LOOP_RULES.minHalfWidth / ring.ry, (HOME_LOOP_RULES.bendReach * ring.rx) / ring.ry)

/** A half of a ring as its knots say it, and the points of its trip that are laid. */
interface HalfBent {
  knots: BendKnot[]
  points: LaidBendPoint[]
}

/**
 * The knots of the half of a ring that starts at the tip `half`: the tip, and where its trip passes shapes, one
 * for each of them, with the first and the last of them once more at `bendEase` from each tip, so that the half is
 * as wide as they say between and goes to its own width at its tips alone. Each point of the trip is one knot
 * more, at its own angle, with no knot of ease of its own: the line moves most at the point. Its width is held
 * between the least width of a loop and `bendReach`, as a passed shape is, so that the line never crosses the
 * straight way between the tips and every number stays finite. A point that stands nearer than
 * `HOME_LOOP_BENDS.apart` to a knot that the passed shapes give is not laid: it bends nothing.
 */
function knotsOfHalf(ring: Frame & Pick<LaidHomeLoop, 'ry'>, trip: HomeLoopTrip, passed: readonly NodeItem[], bends: readonly HomeLoopBendPoint[]): HalfBent {
  const { bendEase, bendReach } = HOME_LOOP_RULES
  const half = trip === 'out' ? WAY_OUT : WAY_BACK
  const edge = Math.cos(bendEase)
  const own: BendKnot[] = []
  for (const { position } of passed) {
    const dx = position.x - ring.centre.x
    const dz = position.z - ring.centre.z
    // A place that is no number bends nothing.
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) continue
    const along = clamp((dx * ring.along.x + dz * ring.along.z) / ring.rx, -edge, edge)
    const across = clamp(dx * ring.across.x + dz * ring.across.z, -bendReach * ring.rx, bendReach * ring.rx)
    // The angle of the half whose cosine is the shape's place along the loop: the way out turns from PI to 2 PI, the way back on to 3 PI.
    const a = half === WAY_OUT ? WAY_BACK - Math.acos(along) : WAY_BACK + Math.acos(along)
    own.push({ a, width: across / (ring.ry * Math.sin(a)) })
  }
  own.sort((one, other) => one.a - other.a)
  const ofShapes: BendKnot[] = own.length === 0 ? [] : [{ a: half + bendEase, width: own[0].width }, ...own, { a: half + Math.PI - bendEase, width: own[own.length - 1].width }]
  const points: LaidBendPoint[] = []
  const ofPoints: BendKnot[] = []
  bends.forEach(({ at, by }, place) => {
    const a = half + homeLoopBendAngle(at)
    if (ofShapes.some((knot) => Math.abs(knot.a - a) < HOME_LOOP_BENDS.apart)) return
    points.push({ trip, place, a })
    ofPoints.push({ a, width: bendWidthHeld(ring, by) })
  })
  const between = ofPoints.length === 0 ? ofShapes : [...ofShapes, ...ofPoints].sort((one, other) => one.a - other.a)
  return { knots: [{ a: half, width: 1 }, ...between], points }
}

/** The length of a ring from tip to tip and back, along the straight pieces between the points that a loop's outline is held at. */
function lengthAlong(ring: Ring): number {
  let length = 0
  let before = ringPoint(ring, WAY_OUT)
  for (let at = 1; at <= HOME_LOOP_RULES.samples; at++) {
    const point = ringPoint(ring, WAY_OUT + (2 * Math.PI * at) / HOME_LOOP_RULES.samples)
    length += Math.hypot(point.x - before.x, point.z - before.z)
    before = point
  }
  return length
}

/** How a ring goes to the shapes that its two trips pass and through the points that bend its sides, or nothing where they pass none and it has no point. */
function bendOf(ring: Frame & Pick<LaidHomeLoop, 'ry'>, { out, back }: Pick<Sized, 'out' | 'back'>, bends: Bends): HomeLoopBend | undefined {
  if (out.length + back.length + bends.out.length + bends.back.length === 0) return undefined
  const [wayOut, wayBack] = [knotsOfHalf(ring, 'out', out, bends.out), knotsOfHalf(ring, 'back', back, bends.back)]
  const points = [...wayOut.points, ...wayBack.points]
  // Points alone, of which none is laid, bend nothing: the line is the ellipse.
  if (out.length + back.length + points.length === 0) return undefined
  const knots = [...wayOut.knots, ...wayBack.knots, { a: WAY_BACK + Math.PI, width: 1 }]
  // Held at the same points, a line that lies on its ellipse is exactly as long as the ellipse.
  const longer = lengthAlong({ ...ring, bend: { knots, out, back, longer: 1 } }) / lengthAlong(ring)
  return { knots, out, back, longer: Number.isFinite(longer) ? longer : 1, ...(points.length > 0 && { points }) }
}

/** How often an angle is halved to find where the line crosses an outline: to a millionth of a half turn. */
const OUTLINE_HALVINGS = 20

/** The angle at which a ring comes out from under a body: between the tip under the body and the ring's other tip. Null when it never does. */
function leaves(ring: Ring, body: Body, tip: number, otherTip: number): number | null {
  if (!body.holds(ringPoint(ring, tip), 0)) return tip
  if (body.holds(ringPoint(ring, otherTip), 0)) return null
  let under = tip
  let out = otherTip
  for (let halving = 0; halving < OUTLINE_HALVINGS; halving++) {
    const between = (under + out) / 2
    if (body.holds(ringPoint(ring, between), 0)) under = between
    else out = between
  }
  return out
}

/** The two bodies of a loop, and whether it goes round them. */
type Ends = Pick<Pair, 'home' | 'end' | 'round'>

/** Of the half of a ring between two bodies that starts at this tip, the stretch outside both; null when the half never leaves them. */
function bodySpan(ring: Ring, ends: Ends, half: number): HomeLoopSpan | null {
  const [first, second] = half === WAY_OUT ? [ends.home, ends.end] : [ends.end, ends.home]
  const from = leaves(ring, first, half, half + Math.PI)
  const to = leaves(ring, second, half + Math.PI, half)
  return from !== null && to !== null && from < to ? { from, to } : null
}

/** The stretches between these stops whose middles are kept, joined where they touch. */
function stretches(stops: readonly number[], kept: (middle: number) => boolean): HomeLoopSpan[] {
  const found: HomeLoopSpan[] = []
  for (let at = 1; at < stops.length; at++) {
    const [from, to] = [stops[at - 1], stops[at]]
    if (from === to || !kept((from + to) / 2)) continue
    const last = found.at(-1)
    if (last?.to === from) last.to = to
    else found.push({ from, to })
  }
  return found
}

/**
 * Of the half of a ring that starts at this tip, the stretches outside both bodies, in the order the loop runs;
 * none when the half never leaves them. A ring between its two bodies has one. A ring round them is cut exactly
 * where it crosses either outline: whole while it holds both, in pieces on its way to the ring between them.
 */
function outsideSpans(ring: Ring, ends: Ends, half: number): HomeLoopSpan[] {
  if (!ends.round) {
    const span = bodySpan(ring, ends, half)
    return span ? [span] : []
  }
  const { home, end } = ends
  const crossed = [...home.crossings(ring), ...end.crossings(ring)].filter((a) => a > half && a < half + Math.PI).sort((a, b) => a - b)
  return stretches([half, ...crossed, half + Math.PI], (a) => {
    const point = ringPoint(ring, a)
    return !home.holds(point, 0) && !end.holds(point, 0)
  })
}

/** True where neither half of a ring has a stretch outside its two bodies. */
const nothingShows = (ring: Ring, ends: Ends): boolean => outsideSpans(ring, ends, WAY_OUT).length === 0 && outsideSpans(ring, ends, WAY_BACK).length === 0

/** The room of the name under a shape with a little air round it, asked once for each shape object. */
const NAME_AIR = 4
const rooms = keptByType<NodeItem, ReturnType<typeof nameOnStage>>()

function roomOf(shape: NodeItem): ReturnType<typeof nameOnStage> {
  const kept = rooms()
  if (!kept.has(shape)) kept.set(shape, nameOnStage(shape, NAME_AIR))
  return kept.get(shape) ?? null
}

/** The angles of a turn, from PI on, at which `swing * cos(a - lead)` is `level`: none, or two. */
function anglesAt(swing: number, lead: number, level: number): number[] {
  if (!(Math.abs(level) < swing)) return []
  const off = Math.acos(level / swing)
  return [lead + off, lead - off].map((a) => a - 2 * Math.PI * Math.floor((a - Math.PI) / (2 * Math.PI)))
}

/** A ring in the frame of a shape, turned from the plane by `turn`: its point at the angle `a` is `middle + cos * cos a + sin * sin a`, each of x and z one swing of the angle. */
function ringIn(ring: Ring, origin: Vec2, turn: (dx: number, dz: number) => Vec2): { middle: Vec2; cos: Vec2; sin: Vec2 } {
  return { middle: turn(ring.centre.x - origin.x, ring.centre.z - origin.z), cos: turn(ring.along.x * ring.rx, ring.along.z * ring.rx), sin: turn(ring.across.x * ring.ry, ring.across.z * ring.ry) }
}

/** A stretch that a walk of a bent half found, with what hides the line before it and after it: the place of a shape in the walk's list, or -1 where the stretch begins or ends in the open at a tip. */
interface WalkedSpan extends HomeLoopSpan {
  before: number
  after: number
}

/**
 * Of the half of a bent ring that starts at this tip, the stretches that lie under none of these shapes and, with
 * `names`, in the room of no name under them, in the order the loop runs. Nothing is known of how often a bent
 * line goes under a shape: the half is walked in even steps, and each place where its line goes under or comes
 * out is found on the line as it lies, as `leaves` finds it. The one place that finds where the line of a loop
 * that passes more shapes than its two goes under a shape and comes out: the line on the floor and the feet of
 * the hops in the air are cut by it.
 */
function walkedSpans(ring: Ring, shapes: readonly NodeItem[], half: number, names: boolean): WalkedSpan[] {
  const bodies = shapes.map(bodyOf)
  /** Which of the shapes hides the line at an angle: -1 where none does. */
  const hider = (a: number): number => {
    const point = ringPoint(ring, a)
    const under = bodies.findIndex((body) => body.holds(point, 0))
    return under >= 0 || !names ? under : shapes.findIndex((shape) => inNameRoom(shape, point))
  }
  const steps = HOME_LOOP_RULES.bendSteps
  const spans: WalkedSpan[] = []
  let from: number | null = hider(half) < 0 ? half : null
  let left = -1
  let before = half
  for (let step = 1; step <= steps; step++) {
    const a = half + (Math.PI * step) / steps
    if (hider(a) >= 0 !== (from === null)) {
      let [shows, hides] = from === null ? [a, before] : [before, a]
      for (let halving = 0; halving < OUTLINE_HALVINGS; halving++) {
        const between = (shows + hides) / 2
        if (hider(between) >= 0) hides = between
        else shows = between
      }
      if (from === null) {
        from = shows
        left = hider(hides)
      } else {
        if (from < shows) spans.push({ from, to: shows, before: left, after: hider(hides) })
        from = null
      }
    }
    before = a
  }
  if (from !== null && from < before) spans.push({ from, to: before, before: left, after: -1 })
  return spans
}

/** The stretches of a bent half that are drawn on the floor: outside these shapes and the rooms of their names (`walkedSpans`). */
const bentSpans = (ring: Ring, shapes: readonly NodeItem[], half: number): HomeLoopSpan[] => walkedSpans(ring, shapes, half, true).map(({ from, to }) => ({ from, to }))

/**
 * The stretches of one trip of a laid loop between its shapes, in the order the loop runs: outside its home, its
 * end and the shown shapes that the trip passes, over the names. Each says the shape whose outline it leaves and
 * the shape on whose outline it lands. They are found by the walk that cuts the line on the floor, so each begins
 * and ends where that line is cut at an outline. A stretch that begins or ends in the open at a tip leaves or
 * lands on the shape of that tip. `wayOut`: the trip out, from the home to the end; else the trip back.
 */
export function stretchesBetween(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, wayOut: boolean): StretchBetween[] {
  const [first, last, passed, half] = wayOut ? [home, end, laid.bend?.out, WAY_OUT] : [end, home, laid.bend?.back, WAY_BACK]
  const shapes = [first, last, ...(passed ?? NONE_PASSED)]
  return walkedSpans(laid, shapes, half, false).map(({ from, to, before, after }) => ({ from, to, leaves: shapes[before] ?? first, lands: shapes[after] ?? last }))
}

/** Whether a point of the plane lies in the room of the name under this shape. */
function inNameRoom(shape: NodeItem, point: Vec2): boolean {
  const room = roomOf(shape)
  if (!room) return false
  const { x, z } = intoName(room, point)
  return Math.abs(x) < room.halfWidth && z > room.top && z < room.bottom
}

/** The spans less where the ring would cross the room of the name under this shape. */
export function withoutName(spans: HomeLoopSpan[], ring: Ring, shape: NodeItem): HomeLoopSpan[] {
  const room = roomOf(shape)
  if (!room || spans.length === 0) return spans
  const { middle, cos, sin } = ringIn(ring, room.middle, (x, z) => ({ x, z }))
  const inRoom = (a: number) => {
    const x = middle.x + cos.x * Math.cos(a) + sin.x * Math.sin(a)
    const z = middle.z + cos.z * Math.cos(a) + sin.z * Math.sin(a)
    return Math.abs(x) < room.halfWidth && z > room.top && z < room.bottom
  }
  // Where the ring crosses the lines of the room's four sides, a stretch of it may enter or leave the room.
  const sides = [
    ...[-room.halfWidth, room.halfWidth].flatMap((x) => anglesAt(Math.hypot(cos.x, sin.x), Math.atan2(sin.x, cos.x), x - middle.x)),
    ...[room.top, room.bottom].flatMap((z) => anglesAt(Math.hypot(cos.z, sin.z), Math.atan2(sin.z, cos.z), z - middle.z)),
  ].sort((a, b) => a - b)
  return spans.flatMap(({ from, to }) => stretches([from, ...sides.filter((a) => a > from && a < to), to], (a) => !inRoom(a)))
}

/**
 * What of a laid loop is drawn, as stretches of each half in the order the loop runs: the line outside its two
 * shapes, from the home's outline to the end's and back, less where it would cross the name under either. So the
 * shapes lie over the line whatever they are made of, and no name is struck through by its own loop. A half that
 * never comes out from under the shapes has no stretch. A loop that is drawn out to a place has no shape at its
 * end (`end` is null): its line runs to its end's tip. A ring round its pair is drawn whole, from tip to tip; on
 * its way to the ring between them each half may have several stretches, wherever it lies outside both shapes.
 * A half that passes more shapes is cut at each of them and at its name as at the two ends (`bentSpans`).
 */
export function shownSpans(laid: LaidHomeLoop, home: NodeItem, end: NodeItem | null): { wayOut: HomeLoopSpan[]; wayBack: HomeLoopSpan[] } {
  const { bend } = laid
  if (bend) {
    const ends = end ? [home, end] : [home]
    return { wayOut: bentSpans(laid, [...ends, ...bend.out], WAY_OUT), wayBack: bentSpans(laid, [...ends, ...bend.back], WAY_BACK) }
  }
  const ends: Ends = end ? pairOf(home, end) : { home: bodyOf(home), end: placeBody(laid.endTip), round: false }
  const [wayOut, wayBack] = [WAY_OUT, WAY_BACK].map((half) => {
    const outside = withoutName(outsideSpans(laid, ends, half), laid, home)
    return end ? withoutName(outside, laid, end) : outside
  })
  return { wayOut, wayBack }
}

/**
 * The way back of a laid loop outside its two shapes, from the end's outline to the home's, whatever name it
 * crosses: one stretch, of a ring round its pair from the first place outside both shapes to the last. Null where
 * it never comes out from under them.
 */
export function wayBackOutside(laid: LaidHomeLoop, home: NodeItem, end: NodeItem): HomeLoopSpan | null {
  return oneStretch(outsideSpans(laid, pairOf(home, end), WAY_BACK))
}

/** The way out of a laid loop outside its two shapes, from the home's outline to the end's: one stretch, as `wayBackOutside` says of the way back. */
export function wayOutOutside(laid: LaidHomeLoop, home: NodeItem, end: NodeItem): HomeLoopSpan | null {
  return oneStretch(outsideSpans(laid, pairOf(home, end), WAY_OUT))
}

/** From where the first of these stretches begins to where the last ends; null where there is none. */
function oneStretch(outside: HomeLoopSpan[]): HomeLoopSpan | null {
  return outside.length > 0 ? { from: outside[0].from, to: outside[outside.length - 1].to } : null
}

/** Where two straight pieces cross, or null. */
function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const turn = r.x * s.z - r.z * s.x
  if (Math.abs(turn) < 1e-12) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / turn
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / turn
  return t < 0 || t > 1 || u < 0 || u > 1 ? null : { x: a.x + t * r.x, z: a.z + t * r.z }
}

/**
 * A check, for tests: the pairs of laid loops that share a shape and cross each other away from the shapes they
 * share. Loops that share a shape all run in under it, so a crossing within 14 of its outline is not counted.
 */
export function homeLoopCrossings(content: Pick<DiagramContent, 'nodes'>, laid: ReadonlyMap<ID, LaidHomeLoop>): { a: ID; b: ID; at: Vec2 }[] {
  const POINTS = 144
  const NEAR = 14
  const loops = [...laid.values()].filter((loop) => !loop.unseen)
  const rings = loops.map((loop) => Array.from({ length: POINTS + 1 }, (_, at) => ringPoint(loop, Math.PI + (2 * Math.PI * at) / POINTS)))
  const found: { a: ID; b: ID; at: Vec2 }[] = []
  for (let first = 0; first < loops.length; first++) {
    for (let second = first + 1; second < loops.length; second++) {
      const [a, b] = [loops[first], loops[second]]
      const shared = [a.home, a.end].filter((id) => id === b.home || id === b.end).map((id) => bodyOf(content.nodes[id]))
      if (shared.length === 0) continue
      const at = rings[first].slice(1).flatMap((to, m) => rings[second].slice(1).flatMap((end, n) => crossing(rings[first][m], to, rings[second][n], end) ?? [])).find((point) => !shared.some((body) => body.holds(point, NEAR)))
      if (at) found.push({ a: a.id, b: b.id, at })
    }
  }
  return found
}
