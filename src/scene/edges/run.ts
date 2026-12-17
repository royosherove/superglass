import { connectorLook, stagePicture } from '../../factory'
import { isHexColor } from '../../model/colors'
import type { Color, ID } from '../../model/types'

/**
 * A connector's part in a run of the AI factory interface (docs/design/ai-factory-core.md 5.2): it steps back
 * while something else is lit, and it glows where work has just travelled. Both are the run's to say
 * (`connectorLook`, the stage contract of `src/factory`) and are read every frame, never through React. So is
 * the colour of its group in the lens (docs/design/ai-factory-spec.md 6.1, 6.2), which needs no run, and the tie
 * of what work waits for along it (`edgeTie`). Every reading of `connectorLook` by the parts of a connector in
 * this folder is in this file. And where the ties that are drawn run on the stage is said here (`tieLegs`).
 *
 * The contract always answers: in Basic, and with no run on the stage, it says "as usual" (emphasis 1, no
 * glow, no colour of a lens), and a connector is then drawn exactly as it always was. An answer that is not a
 * number (or, for the lens, not a colour), or a contract that fails, reads as "as usual" too: the drawing
 * stays whole whatever becomes of the run.
 */

/** A share of 0 … 1 as the run gives it, or `otherwise` when what it gave is not one. */
function share(value: unknown, otherwise: number): number {
  return typeof value === 'number' && value >= 0 ? Math.min(1, value) : otherwise
}

/** How strongly the connector is drawn this frame: 1 as usual, down to a quarter while something else is lit. */
export function edgeEmphasis(id: ID): number {
  try {
    return share(connectorLook(id).emphasis, 1)
  } catch {
    return 1
  }
}

/** How recently work travelled the connector, this frame: 1 while something is on it, easing to 0 afterwards. */
export function edgeGlow(id: ID): number {
  try {
    return share(connectorLook(id).glow, 0)
  } catch {
    return 0
  }
}

/**
 * How far the connector is lit while someone presents ("Spotlight", docs/design/ai-factory-spec.md 2.8), this
 * frame: 1 for a connector of the step in hand, 0 for every other one and everywhere else, but for a connector
 * that the step of a story in hand lights beside the work: 1 with or without a room. It glows for as long
 * (glow.ts: `glowShown`) and its line is in the colour of the ring round a lit shape (tint.ts: `spotColours`).
 */
export function edgeSpot(id: ID): number {
  try {
    return share(connectorLook(id).lit, 0)
  } catch {
    return 0
  }
}

/**
 * The colour of the connector's group in the lens, this frame: the colour the connector is drawn in (tint.ts).
 * Null for a connector the lens has no colour for, which is every connector in Basic and with the lens Nothing.
 */
export function edgeTint(id: ID): Color | null {
  try {
    const tint: unknown = connectorLook(id).tint
    return isHexColor(tint) ? tint.trim() : null
  } catch {
    return null
  }
}

/**
 * The tie of what work waits for along a connector (ai-factory-toc.md T2.2, T9.3), as the scene draws it: a line
 * of its own under the connector, in dashes that are chevrons.
 */
export interface EdgeTie {
  /** The end of the connector that what holds the work up is at: the chevrons point there and travel there. */
  toward: 'from' | 'to'
  /** How far the dashes have travelled, counted in dashes: only the part after the point is drawn. */
  travel: number
  /** What stands at that end: a bar (the work is held up there), a dot (somebody is at work on it), or nothing (the chain goes on along the next connector). */
  end: 'bar' | 'dot' | null
  /** A wait that never ends in this run: the tie is in the tone "bad". */
  never: boolean
}

/**
 * The tie the connector carries this frame; null for none, which is every connector in Basic, with no run on
 * the stage, with the signs turned off and in a picture taken without the run. The run says it
 * (`connectorLook(id).tie`); an answer that is no tie reads as none, and one whose parts are not what a tie is
 * made of is drawn as far as it says: at rest, with no end, in ink.
 */
export function edgeTie(id: ID): EdgeTie | null {
  try {
    const tie: unknown = connectorLook(id).tie
    if (typeof tie !== 'object' || tie === null) return null
    const { toward, travel, end, never } = tie as Record<string, unknown>
    if (toward !== 'from' && toward !== 'to') return null
    const travelled = typeof travel === 'number' && Number.isFinite(travel)
    const ended = end === 'bar' || end === 'dot' || end === null
    // The run's own object when it is a tie as it stands: the same one for as long as the look is the same.
    if (travelled && ended && typeof never === 'boolean') return tie as EdgeTie
    return { toward, travel: travelled ? travel : 0, end: end === 'bar' || end === 'dot' ? end : null, never: never === true }
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ where the ties run on the stage */

/**
 * One leg of a tie as it is drawn: a straight stretch of its way on the stage, in
 * pixels of the stage from its top left corner, running toward what holds the work up. A sign and its words
 * keep off every one of them: what draws the signs reads `tieLegs()`.
 */
export interface TieLeg {
  /** Whose it is: the connector the tie lies on; for an arc or a stub, which no connector carries, the id of the stage's tie. */
  edge: ID
  ax: number
  ay: number
  bx: number
  by: number
  /** Half the width the tie is drawn at, in pixels: what keeps clear of the leg keeps this far from its middle line. */
  half: number
  /** The leg the tie ends with, at (bx, by): at its arrowhead and bar or its dot, and for a stub in its last chevron. */
  last: boolean
  /**
   * The room the mark at the tie's end takes, on the last leg: the arrowhead and the bar (16 px along the leg
   * before the tie's end and 9.5 px to either side on a tie of 10), or the dot; null where nothing stands there.
   * Where the last stretch of the way is too short to be drawn as a leg the mark stands
   * at the shape's edge past this leg's end, and this is its room there.
   */
  mark: { x: number; y: number; width: number; height: number } | null
  /**
   * What of that mark has to stay seen for the tie to end clearly: the box about the
   * middle line of its arrowhead, from the arrowhead's back to its point against the bar; of a dot, about the
   * dot's. The readable names of the shapes are drawn over a tie and keep off this (`tieHeads()`);
   * on the rest of the mark's room a name may lie. Absent where the mark's parts were not told (`room.head`).
   */
  head?: { x: number; y: number; width: number; height: number }
}

/** Two pieces that follow on within this many pixels, in one line within as many, are one leg. */
const LEG_JOIN_PX = 0.5
/** A piece shorter than this on the stage is no leg: an upright stretch seen from straight above is a point. */
const LEG_LEAST_PX = 0.05

/** A leg as it is found along a way: its two ends on the stage, and the pieces of the way it is made of. */
interface LegRun {
  ax: number
  ay: number
  bx: number
  by: number
  first: number
  last: number
}

/** The straight stretches of a way as it is seen, from its start to its end (see `legsOfWay`). */
function runsOfWay(seen: ArrayLike<number>, points: number): LegRun[] {
  const runs: LegRun[] = []
  for (let i = 0; i + 1 < points; i += 2) {
    const ax = seen[i * 2]
    const ay = seen[i * 2 + 1]
    const bx = seen[i * 2 + 2]
    const by = seen[i * 2 + 3]
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) continue
    const long = Math.hypot(bx - ax, by - ay)
    if (!(long > LEG_LEAST_PX)) continue
    const piece = i >> 1
    const before = runs[runs.length - 1]
    if (before && Math.hypot(ax - before.bx, ay - before.by) <= LEG_JOIN_PX) {
      // In one line with the leg before it: how far its end stands off that leg's line, and that it runs on.
      const dx = before.bx - before.ax
      const dy = before.by - before.ay
      const far = Math.hypot(dx, dy)
      const off = Math.abs(dx * (by - before.ay) - dy * (bx - before.ax)) / far
      if (off <= LEG_JOIN_PX && dx * (bx - ax) + dy * (by - ay) > 0) {
        before.bx = bx
        before.by = by
        before.last = piece
        continue
      }
    }
    runs.push({ ax, ay, bx, by, first: piece, last: piece })
  }
  return runs
}

/**
 * The legs of a tie from the way it is drawn along, as that way is seen: `seen` holds the way's pieces as pairs
 * of points on the stage, x then y, [from, to, from, to, …], `points` of them, with NaN for a point that is not
 * seen (behind the camera). Pieces that follow on in one line are one leg; a piece of which an end is not seen,
 * or that is a point on the stage, is none. The way runs from the connector's source to its target; the legs
 * run toward what holds the work up (`toward`), so the last of them ends there. `ends` says what stands at that
 * end: a mark that reaches `ends` pixels to either side of it (a bar with its arrowhead, a dot), nothing more
 * than the tie itself (0: a stub's chevron), or that the tie does not end here at all (null: the chain goes on
 * along the next connector).
 *
 * `room` says what the mark takes of the last leg (look.ts `tieEndRoom`): it is `along` pixels long before the
 * tie's end, and `mark` is the room of all of it. A last leg shorter than `least` is not drawn as a leg:
 * it is not in the list, and the leg before it is the last and carries the mark's room,
 * which stands at the shape's edge. Where the tie has no other leg, the one leg of the list is the stretch the
 * mark itself stands on. Without `room` every leg is listed and the mark's room is a square about the end.
 * `room.head` says how much of the mark, from where it begins, is its arrowhead (the whole of a dot): the leg
 * that carries the mark's room then also says `head`, the box about that stretch of the mark's middle line.
 */
export function legsOfWay(
  edge: ID,
  seen: ArrayLike<number>,
  points: number,
  half: number,
  toward: 'from' | 'to',
  ends: number | null,
  room?: { along: number; least: number; head?: number },
): TieLeg[] {
  const legs: TieLeg[] = []
  for (const run of runsOfWay(seen, points)) legs.push({ edge, ax: run.ax, ay: run.ay, bx: run.bx, by: run.by, half, last: false, mark: null })
  if (toward === 'from') {
    legs.reverse()
    for (const leg of legs) {
      const { ax, ay } = leg
      leg.ax = leg.bx
      leg.ay = leg.by
      leg.bx = ax
      leg.by = ay
    }
  }
  const last = legs[legs.length - 1]
  if (!last || ends === null) return legs
  last.last = true
  if (!(ends > 0)) return legs
  if (!room) {
    last.mark = { x: last.bx - ends, y: last.by - ends, width: ends * 2, height: ends * 2 }
    return legs
  }
  // The room of the mark: from where it begins on the leg to the tie's end, and its reach to either side of the
  // leg, as the box that holds all of it.
  const long = Math.hypot(last.bx - last.ax, last.by - last.ay)
  const ux = (last.bx - last.ax) / long
  const uy = (last.by - last.ay) / long
  const fx = last.bx - ux * room.along
  const fy = last.by - uy * room.along
  const sideX = Math.abs(uy) * ends
  const sideY = Math.abs(ux) * ends
  const mark = { x: Math.min(fx, last.bx) - sideX, y: Math.min(fy, last.by) - sideY, width: Math.abs(last.bx - fx) + sideX * 2, height: Math.abs(last.by - fy) + sideY * 2 }
  // What of it points at the bar: the middle line of the arrowhead, from where the mark begins.
  const pointed = room.head === undefined ? null : Math.min(room.along, Math.max(0, room.head))
  const head = pointed === null ? null : { x: Math.min(fx, fx + ux * pointed), y: Math.min(fy, fy + uy * pointed), width: Math.abs(ux * pointed), height: Math.abs(uy * pointed) }
  if (long >= room.least) {
    last.mark = mark
    if (head) last.head = head
    return legs
  }
  legs.pop()
  const before = legs[legs.length - 1]
  if (before) {
    before.last = true
    before.mark = mark
    if (head) before.head = head
  } else legs.push({ edge, ax: fx, ay: fy, bx: last.bx, by: last.by, half, last: true, mark, ...(head ? { head } : {}) })
  return legs
}

/**
 * How many pieces of a way are not drawn because its last leg, as it is seen, is shorter than `least` pixels:
 * the pieces of that leg, counted from the end the tie runs to; 0 where the leg is
 * long enough to be drawn as a leg, and where nothing of the way is seen. `seen`, `points` and `toward` as
 * `legsOfWay` takes them: the two agree on what the last leg is.
 */
export function shortLastLeg(seen: ArrayLike<number>, points: number, toward: 'from' | 'to', least: number): number {
  const runs = runsOfWay(seen, points)
  const run = toward === 'to' ? runs[runs.length - 1] : runs[0]
  if (!run || Math.hypot(run.bx - run.ax, run.by - run.ay) >= least) return 0
  return toward === 'to' ? (points >> 1) - run.first : run.last + 1
}

function sameLegs(a: readonly TieLeg[], b: readonly TieLeg[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const p = a[i]
    const q = b[i]
    if (p.edge !== q.edge || p.ax !== q.ax || p.ay !== q.ay || p.bx !== q.bx || p.by !== q.by || p.half !== q.half || p.last !== q.last) return false
    if ((p.mark === null) !== (q.mark === null)) return false
    if (p.mark && q.mark && (p.mark.x !== q.mark.x || p.mark.y !== q.mark.y || p.mark.width !== q.mark.width || p.mark.height !== q.mark.height)) return false
    if ((p.head === undefined) !== (q.head === undefined)) return false
    if (p.head && q.head && (p.head.x !== q.head.x || p.head.y !== q.head.y || p.head.width !== q.head.width || p.head.height !== q.head.height)) return false
  }
  return true
}

const NO_LEGS: readonly TieLeg[] = Object.freeze([])
/** The legs of each tie that is drawn, by its line. */
const legsDrawn = new Map<object, readonly TieLeg[]>()
let legsAll: readonly TieLeg[] | null = NO_LEGS

/**
 * Said by the line of a tie every frame it is drawn (`TieLine`): its legs on the stage in that frame; null, or
 * none, when it is not drawn and when it is taken away.
 */
export function noteTieLegs(line: object, legs: readonly TieLeg[] | null): void {
  const before = legsDrawn.get(line)
  if (!legs || legs.length === 0) {
    if (before && legsDrawn.delete(line)) legsAll = null
    return
  }
  if (before && sameLegs(before, legs)) return
  legsDrawn.set(line, legs)
  legsAll = null
}

/**
 * Every leg of every tie that is drawn, in pixels of the stage: the ties on
 * connectors, the arcs and the stubs, as their lines stood when they were last given a frame, which is the
 * frame in hand for whoever asks after every `useFrame` has run (the signs are laid out then). The legs of one
 * tie follow on, toward what holds the work up. The same list for as long as nothing has moved.
 */
export function tieLegs(): readonly TieLeg[] {
  if (legsAll === null) {
    const all: TieLeg[] = []
    for (const legs of legsDrawn.values()) for (const leg of legs) all.push(leg)
    legsAll = all.length === 0 ? NO_LEGS : all
  }
  return legsAll
}

type TieHead = NonNullable<TieLeg['head']>
const NO_HEADS: readonly TieHead[] = Object.freeze([])
/** What `tieHeads` answered last, and the list of legs it was read from. */
let headsOf: readonly TieLeg[] = NO_LEGS
let headsAll: readonly TieHead[] = NO_HEADS

/**
 * The arrowhead of every tie that is drawn with one (the dot of one that ends in a dot): the box about its
 * middle line, in pixels of the stage, of the same drawing as `tieLegs()`. A tie is drawn under the readable
 * names of the shapes, and a name that stood on the arrowhead hid where the tie ends
 * (its end is kept clear): the names' layout keeps a name off these boxes, as off a plate. The
 * same list for as long as nothing has moved.
 */
export function tieHeads(): readonly TieHead[] {
  const legs = tieLegs()
  if (legs !== headsOf) {
    headsOf = legs
    const all: TieHead[] = []
    for (const leg of legs) if (leg.head) all.push(leg.head)
    headsAll = all.length === 0 ? NO_HEADS : all
  }
  return headsAll
}

/* ------------------------------------------------------------------ whether a line glows */

/** The connectors whose line glows on the screen in this frame, each by the one thing that stands for it. */
const glowing = new Set<object>()

/**
 * Said by every connector that is drawn, once a frame before its parts are painted (`EdgeMesh`): whether its
 * line glows on the screen now, and that it does not when it is taken away.
 */
export function noteLineGlows(line: object, glows: boolean): void {
  if (glows) glowing.add(line)
  else glowing.delete(line)
}

/**
 * True while the line of any connector glows on the screen. A tie is then nearer than the line of every
 * connector: a line that glows is heavier and covered the chevrons under it. While
 * nothing glows a tie lies under the lines, which run through its chevrons and read well.
 */
export function linesGlow(): boolean {
  return glowing.size > 0
}

/** What a connector was drawn with on the last frame it was part of the diagram. */
export interface EdgeAsItLeft {
  /** The colour of its group in the lens; null when the lens had none for it. */
  tint: Color | null
  /** How far it had stepped back, 1 … 0.25. */
  emphasis: number
}

/** At the most this many are remembered: one that nobody ever asks for again must not stay for good. */
const LEFT_KEPT = 64

const left = new Map<ID, EdgeAsItLeft>()

/**
 * Remembers what a connector was drawn with when it was taken out of the diagram. The contract knows nothing
 * of a connector that is no longer in the document: it answers "no colour, outside every group", and a
 * connector in the colour of its lens would turn to its own colour and step back for the moment it is still
 * drawn, leaving (docs/ARCHITECTURE.md §4.15). The one that is drawn in its place reads this instead: a
 * connector leaves in the colour it had (docs/design/ai-factory-spec.md 6.2).
 */
export function noteEdgeLeft(id: ID, as: EdgeAsItLeft): void {
  left.delete(id)
  left.set(id, { tint: as.tint, emphasis: share(as.emphasis, 1) })
  if (left.size > LEFT_KEPT) {
    for (const oldest of left.keys()) {
      left.delete(oldest)
      break
    }
  }
}

/** What a connector that was taken out of the diagram was last drawn with; null for one that is not known to have left. */
export function edgeAsItLeft(id: ID): EdgeAsItLeft | null {
  return left.get(id) ?? null
}

/** The connector is back, or has left for good: nothing of how it left is kept. */
export function forgetEdgeLeft(id: ID): void {
  left.delete(id)
}

/**
 * True while a run is on the stage to be drawn: never in Basic. A glow settles on the screen only then (see
 * glow.ts); with no run nothing of one lingers, not for a frame.
 */
export function runOnStage(): boolean {
  try {
    return stagePicture() !== null
  } catch {
    return false
  }
}
