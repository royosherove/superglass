import { HOME_LOOP_BENDS, homeLoopBendAngle, homeLoopBends, homeLoopBendsKey, homeLoopTripShown, homeLoopWide, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { HomeLoopTrip } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint, ID, Vec2 } from '../model/types'
import { LIMITS } from '../model/validate'
import { HOME_LOOP_RULES, bendWidthHeld, crowdedHomeLoops, goesRoundItsPair, homeLoopPlainHalfWidth, layoutHomeLoops, ringPoint, takesRoomByHand } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'

/**
 * What a hand asks before it changes the shape of a loop. Nothing here writes: an answer says what to write, and
 * whoever asked writes it as one change of the loop.
 */

/** A loop that is dragged to within this many pixels of the screen of its plain width is plain again. The asker turns them into units of the plane. */
export const HOME_LOOP_SNAP_PIXELS = 4

/**
 * A neighbour that holds a loop is found anew at every ask, by halving, and leaves it a width that differs by
 * hundredths of a unit from ask to ask. Half a unit is far over that and is one unit of the whole width, the
 * least that a plate of whole numbers shows: a loop that would lie less than this thinner lies at the same hold.
 */
const SAME_HOLD = 0.5

/** What kept a loop from the width that was asked for: it is as thin as a loop gets, it is a full circle, or another loop would lose its room. */
export type HomeLoopWidthStop = 'thinnest' | 'circle' | 'neighbour'

/**
 * Why a hand gives a loop no width: the open diagram has no such loop (`noLoop`), nothing of it shows or one of its
 * ends is not shown (`unseen`), it goes round its two shapes and is as wide as their outlines say (`round`), or
 * it has no room as it stands and lies at the least width whatever it asks for (`crowded`).
 */
export type HomeLoopNoWidth = 'noLoop' | 'unseen' | 'round' | 'crowded'

/** Why a hand gives this loop no width as it lies, which is why it lays no point on it either; null where it takes one. */
function whyNoWidth(doc: ArchDocument, loop: HomeLoop, lies: LaidHomeLoop | undefined): HomeLoopNoWidth | null {
  if (!lies) return 'unseen'
  if (goesRoundItsPair(doc.nodes[loop.home], doc.nodes[loop.end])) return 'round'
  if (lies.unseen) return 'unseen'
  return lies.crowded ? 'crowded' : null
}

/** Whether a hand shapes this loop of the diagram as it lies there: it takes a width by hand, and so points on its sides. */
export function homeLoopShapedByHand(doc: ArchDocument, laid: LaidHomeLoop): boolean {
  const loop = homeLoopsOf(doc).find((one) => one.id === laid.id)
  return loop !== undefined && whyNoWidth(doc, loop, laid) === null
}

/** What a hand that would make a loop wider or thinner is answered: the loop as it would lie, the width to write for it (null: none, the loop is plain) and what stopped it short of the width asked for; or why it takes no width. */
export type HomeLoopWidthByHand = { why: null; laid: LaidHomeLoop; wide: number | null; stopped: HomeLoopWidthStop | null } | { why: HomeLoopNoWidth }

/**
 * How a loop of the open diagram would lie at this half width, in units of the plane, among the loops that are
 * there and the shapes that are shown, and which width says so in the file.
 *
 * No hand makes a loop thinner than the least or wider than a full circle. Within `reach` of the width that a loop
 * has when it says none, the answer is that plain loop and no width, where the plain loop lies at that width: one
 * that a neighbour holds thinner is answered as any other ask. A loop never takes the room of a loop that had
 * room, and is never laid thinner than the hand asked: it waits at a width between the one it has and the one asked
 * for (found by halving, so where the widths that fit are several stretches it may not be the nearest to the ask).
 * A loop that a neighbour holds thinner than asked is answered at the width it lies at; where that is thinner than
 * the loop lies now, by `SAME_HOLD` or more, while the hand asks for more, it is answered as it stands. The width
 * to write is always the one the loop is laid with here, so what the file says is what is seen. A half width that
 * is no finite number is answered with the loop as it lies. `crowdedBefore` is the loops that had no room already,
 * for an asker that asks at every move of a drag (`crowdedHomeLoops`); without it they are those of the diagram as
 * it stands.
 *
 * One answer lays the loops twice where nothing stops the hand, and at most `halvings` times more.
 */
export function homeLoopWidthByHand(doc: ArchDocument, id: ID, halfWidth: number, shown: ReadonlySet<ID>, reach = 0, crowdedBefore?: ReadonlySet<ID>): HomeLoopWidthByHand {
  const was = homeLoopsOf(doc).find((loop) => loop.id === id)
  if (!was) return { why: 'noLoop' }
  const asItStands = layoutHomeLoops(doc, { shown })
  const now = asItStands.get(id)
  const why = whyNoWidth(doc, was, now)
  if (!now || why !== null) return { why: why ?? 'unseen' }
  if (!Number.isFinite(halfWidth)) return { why: null, laid: now, wide: homeLoopWide(was) ?? null, stopped: null }

  const { rx } = now
  const least = HOME_LOOP_RULES.minHalfWidth
  const before = crowdedBefore ?? crowdedHomeLoops(asItStands)
  const laidWith = (wide: number | null): ReadonlyMap<ID, LaidHomeLoop> => {
    const loop = patchedHomeLoop(doc, id, { wide })
    if (!loop || loop === was) return asItStands
    const withIt = { ...doc }
    putHomeLoop(withIt, loop)
    return layoutHomeLoops(withIt, { shown })
  }
  const mine = (loops: ReadonlyMap<ID, LaidHomeLoop>): LaidHomeLoop => loops.get(id) ?? now
  const keepsRoom = (loops: ReadonlyMap<ID, LaidHomeLoop>): boolean => !takesRoomByHand(loops, id, before)
  /** True where nobody lost its room and the loop lies as wide as it asks: no neighbour holds it thinner. */
  const settled = (loops: ReadonlyMap<ID, LaidHomeLoop>): boolean => keepsRoom(loops) && mine(loops).ry === mine(loops).natural
  const answer = (loops: ReadonlyMap<ID, LaidHomeLoop>, half: number, stopped: HomeLoopWidthStop | null): HomeLoopWidthByHand => ({ why: null, laid: mine(loops), wide: half / rx, stopped })

  /** The loop as it stands, held by a neighbour: the answer where no other width is found. */
  const stands: HomeLoopWidthByHand = { why: null, laid: now, wide: homeLoopWide(was) ?? null, stopped: 'neighbour' }

  const asked = Math.max(least, Math.min(rx, halfWidth))
  let left: number = HOME_LOOP_RULES.halvings
  if (Math.abs(asked - homeLoopPlainHalfWidth(rx)) <= reach) {
    const plain = laidWith(null)
    if (settled(plain)) return { why: null, laid: mine(plain), wide: null, stopped: null }
    left--
  }
  let tooFar = asked
  const asAsked = laidWith(asked / rx)
  if (settled(asAsked)) return answer(asAsked, asked, halfWidth >= rx ? 'circle' : halfWidth <= least ? 'thinnest' : null)
  if (keepsRoom(asAsked) && asked > now.ry) {
    // Asked to be wider, a neighbour holds it thinner. The width that lies is the one to write: no wider one waits unseen for the neighbour to go.
    tooFar = mine(asAsked).ry
    // With the width asked for it would lie thinner than it lies: a hand that asks for more is not answered with less.
    if (tooFar < now.ry - SAME_HOLD) return stands
    const asLies = laidWith(tooFar / rx)
    if (settled(asLies)) return answer(asLies, tooFar, 'neighbour')
    left--
  }
  let fits = now.ry
  let stop: HomeLoopWidthByHand = stands
  for (; left > 0; left--) {
    const between = (fits + tooFar) / 2
    const loops = laidWith(between / rx)
    if (settled(loops)) {
      fits = between
      stop = answer(loops, between, 'neighbour')
    } else tooFar = between
  }
  return stop
}

/** The angle of `ringPoint` at the tip where each trip begins, and whether `across` points out of the loop on that side. */
const SIDE: Record<HomeLoopTrip, { tip: number; out: 1 | -1 }> = { out: { tip: Math.PI, out: -1 }, back: { tip: 2 * Math.PI, out: 1 } }

/** An angle is held this much further than `HOME_LOOP_BENDS.apart` from its neighbours, so that the point read again from its `at` still stands clear of them. */
const CLEAR = 1e-9

/** How many straight pieces say a side of a loop where the nearest place of its line is asked for. */
const SIDE_PIECES = 96

/**
 * Why a hand lays no point on a side of a loop: the loop takes no width by hand, and so no point
 * (`HomeLoopNoWidth`); that trip is hidden (`hidden`); the side holds as many points as a side may (`full`); the
 * place lies before the first or after the last place of a side that takes a point (`offSide`); it lies nearer
 * than `HOME_LOOP_BENDS.apart` to another point of the side or to where a shape that the side passes holds the
 * line (`near`); the place is no number, or the side has no such point to move (`noPlace`).
 */
export type HomeLoopNoPoint = HomeLoopNoWidth | 'hidden' | 'full' | 'offSide' | 'near' | 'noPlace'

/** A side of a loop as a hand that bends it finds it, without the point that the hand moves. */
export interface HomeLoopSideByHand {
  why: null
  trip: HomeLoopTrip
  /** The loop as it lies without the point that is moved; as it lies, where none is. */
  laid: LaidHomeLoop
  /** The points of this side that are laid, without the one that is moved, in the order of `at`. A point of the file that is not laid is not among them: it goes with the next change by hand of its side. */
  others: readonly HomeLoopBendPoint[]
  /** Where something holds the line of this side already, as the angle that the line has turned through from the tip where the trip begins: each of `others`, and each knot that a passed shape gives. */
  held: readonly number[]
  /** The angle at which the point that is moved stood; null where the hand lays a new one. */
  from: number | null
}

/** What a hand that puts a point at a place is answered: the point, the points of its side to write with it among them, in the order of `at`, and its place in that list; or why none stands there. */
export type HomeLoopPointByHand = { why: null; point: HomeLoopBendPoint; place: number; bends: HomeLoopBendPoint[] } | { why: Extract<HomeLoopNoPoint, 'full' | 'offSide' | 'near' | 'noPlace'> }

/**
 * The side of a loop of the open diagram that a hand is about to bend, or why it takes no point. `moved` is the
 * place, in the list of the points of that trip (`homeLoopBends`), of a point that the hand moves or takes away:
 * the side is then answered without it. Asked once for a drag of a point: it lays the loops once, and every place
 * of the pointer is then asked of the answer (`homeLoopPointByHand`), which lays nothing.
 */
export function homeLoopSideByHand(doc: ArchDocument, id: ID, trip: HomeLoopTrip, shown: ReadonlySet<ID>, moved?: number): HomeLoopSideByHand | { why: Exclude<HomeLoopNoPoint, 'full' | 'offSide' | 'near'> } {
  const was = homeLoopsOf(doc).find((loop) => loop.id === id)
  if (!was) return { why: 'noLoop' }
  const points = homeLoopBends(was, trip)
  const rest = moved === undefined ? points : points.filter((_, place) => place !== moved)
  if (rest.length === points.length && moved !== undefined) return { why: 'noPlace' }
  const without = { ...doc }
  const loop = moved === undefined ? was : patchedHomeLoop(doc, id, { [homeLoopBendsKey(trip)]: rest })
  if (!loop) return { why: 'noLoop' }
  if (loop !== was) putHomeLoop(without, loop)
  return homeLoopSideAsLaid(without, layoutHomeLoops(without, { shown }).get(id), id, trip, moved === undefined ? null : homeLoopBendAngle(points[moved].at))
}

/**
 * The side of a loop of this diagram as it lies there (`laid`: its entry among the laid loops, of whoever laid
 * them), or why it takes no point. Nothing is laid here: a pointer over the line of a loop asks at every rest.
 * `from` is the angle at which a point stood that the diagram no longer holds because a hand moves it.
 */
export function homeLoopSideAsLaid(doc: ArchDocument, laid: LaidHomeLoop | undefined, id: ID, trip: HomeLoopTrip, from: number | null = null): HomeLoopSideByHand | { why: Exclude<HomeLoopNoPoint, 'full' | 'offSide' | 'near' | 'noPlace'> } {
  const loop = homeLoopsOf(doc).find((one) => one.id === id)
  if (!loop) return { why: 'noLoop' }
  if (!homeLoopTripShown(loop, trip)) return { why: 'hidden' }
  const why = whyNoWidth(doc, loop, laid)
  if (!laid || why !== null) return { why: why ?? 'unseen' }
  const { tip } = SIDE[trip]
  const points = homeLoopBends(loop, trip)
  const others = (laid.bend?.points ?? []).filter((point) => point.trip === trip).map((point) => points[point.place])
  const held = (laid.bend?.knots ?? []).map((knot) => knot.a - tip).filter((angle) => angle > 0 && angle < Math.PI)
  return { why: null, trip, laid, others, held, from }
}

/**
 * The point that stands at a place of the plane on a side of a loop (`homeLoopSideByHand`). `at` is the share of
 * the straight way between the two tips at which the place lies, measured along the trip; `by` is how many times
 * as far from that straight way the place lies as the plain side does there, held as the layout holds it
 * (`bendWidthHeld`): a place on the far side of the straight way gives the least, so the line never crosses.
 *
 * A new point stands only where the side takes one. A point that is moved stops at the two ends of the stretch
 * that takes it and `HOME_LOOP_BENDS.apart` short of its neighbours: it never changes its place among the points
 * of its side. Nothing is laid here and nothing is written: whoever asked writes `bends` as the points of the side.
 */
export function homeLoopPointByHand({ laid, trip, others, held, from }: HomeLoopSideByHand, place: Vec2): HomeLoopPointByHand {
  const [dx, dz] = [place.x - laid.centre.x, place.z - laid.centre.z]
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return { why: 'noPlace' }
  const { out } = SIDE[trip]
  const { least, last, apart, ease } = HOME_LOOP_BENDS
  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
  const share = (1 - (out * (dx * laid.along.x + dz * laid.along.z)) / laid.rx) / 2
  let angle: number
  if (from === null) {
    if (!(share >= least && share <= last)) return { why: 'offSide' }
    if (others.length >= LIMITS.loopBends) return { why: 'full' }
    angle = homeLoopBendAngle(share)
    if (held.some((other) => Math.abs(other - angle) < apart + CLEAR)) return { why: 'near' }
  } else {
    const first = Math.max(ease, ...held.filter((other) => other < from).map((other) => other + apart + CLEAR))
    const end = Math.min(Math.PI - ease, ...held.filter((other) => other > from).map((other) => other - apart - CLEAR))
    angle = clamp(homeLoopBendAngle(clamp(share, 0, 1)), first, Math.max(first, end))
  }
  const across = out * (dx * laid.across.x + dz * laid.across.z)
  const point = { at: from === null ? share : clamp((1 - Math.cos(angle)) / 2, least, last), by: bendWidthHeld(laid, across / (laid.ry * Math.sin(angle))) }
  const bends = [...others, point].sort((one, other) => one.at - other.at)
  return { why: null, point, place: bends.indexOf(point), bends }
}

/**
 * The place on the line of a side of a loop at the middle of its widest stretch that takes a new point: between
 * the first and the last place of a side that takes one, `HOME_LOOP_BENDS.apart` clear of whatever holds the line
 * already. Null where the side holds as many points as a side may, or has no such stretch. Where a hand that has
 * no pointer lays a point: whoever asks puts the place to `homeLoopPointByHand`, as a place of the pointer.
 */
export function homeLoopFreeMiddle({ laid, trip, others, held }: HomeLoopSideByHand): Vec2 | null {
  if (others.length >= LIMITS.loopBends) return null
  const { least, last, apart } = HOME_LOOP_BENDS
  const [first, end] = [homeLoopBendAngle(least), homeLoopBendAngle(last)]
  const stops = [first - apart, ...[...held].sort((one, other) => one - other), end + apart]
  let widest: { from: number; to: number } | null = null
  for (let stop = 0; stop + 1 < stops.length; stop++) {
    const [from, to] = [Math.max(first, stops[stop] + apart), Math.min(end, stops[stop + 1] - apart)]
    if (to > from && (!widest || to - from > widest.to - widest.from)) widest = { from, to }
  }
  return widest && ringPoint(laid, SIDE[trip].tip + (widest.from + widest.to) / 2)
}

/** The place on the line of a side of a loop, as it lies without the point that a hand moves, that is nearest to a place of the plane. */
export function nearestOnSide({ laid, trip }: HomeLoopSideByHand, place: Vec2): Vec2 {
  const { tip } = SIDE[trip]
  let [nearest, least] = [ringPoint(laid, tip), Number.POSITIVE_INFINITY]
  let from = nearest
  for (let piece = 1; piece <= SIDE_PIECES; piece++) {
    const to = ringPoint(laid, tip + (Math.PI * piece) / SIDE_PIECES)
    const [run, rise] = [to.x - from.x, to.z - from.z]
    const along = Math.max(0, Math.min(1, ((place.x - from.x) * run + (place.z - from.z) * rise) / (run * run + rise * rise || 1)))
    const on = { x: from.x + run * along, z: from.z + rise * along }
    const away = Math.hypot(place.x - on.x, place.z - on.z)
    if (away < least) [nearest, least] = [on, away]
    from = to
  }
  return nearest
}
