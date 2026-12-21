import type { MovingItem, RestingItem, RunReader, StationNow } from '../factory/engine'
import type { ID, Seconds, StationId } from '../model/types'

/**
 * A shape that is working on something wears a ring that beats for as long as it works, so that even in a
 * large diagram, zoomed out, a person sees at once which shape is at work on what came into it.
 * These are its rules, with nothing of a screen in
 * them: the stage keeps what they need from one picture to the next (src/factory/workShown.ts) and the scene
 * draws the ring by what they answer (src/scene/nodes).
 */

/** How a shape that is shown at work wears its ring: what the stage's look carries (`StationLook.working`). */
export interface WorkingLook {
  /** The piece of work in hand is worked on here, or is in the diagram inside this shape: its ring is the wider one. */
  own: boolean
  /** How much of the ring is there, 0 to 1: all of it while the shape is at work; what is left of it through the moment after, as it fades. */
  strength: number
  /** The ring goes with the stage's one beat. False where it stands steady at the beat's foot. */
  beats: boolean
}

/**
 * A shape is at work while the engine counts work being done there: a piece worked on at it, a unit of it in
 * use, work in the diagram inside it. Work that only waits there or is held there is not work being done: the
 * sign of a wait speaks for that.
 */
export function atWork(now: Pick<StationNow, 'working'> | null): boolean {
  return now !== null && now.working > 0
}

/**
 * Whether work was done at a shape between two moments of a run. At the pace a load plays at, a visit of a
 * minute begins and ends between two pictures, so no picture ever shows the shape at work: this tells that it
 * was. Asked for a shape at which a visit ended in that stretch (`StationNow.finished` grew): a visit that only
 * waited, was only held or had no length ends there too, and did no work.
 */
export function workedSince(reader: Pick<RunReader, 'station'>, station: StationId, from: Seconds, to: Seconds): boolean {
  return reader.station(station, to).worked > reader.station(station, from).worked
}

/**
 * Seconds of watching the ring of a shape takes to fade once its work has ended: as long as a piece of work
 * that has hopped is still drawn on its connector, so the shape it left is told for as long as the work is
 * seen leaving it.
 */
const WORK_LEAST = 0.6

/**
 * How much of a ring is left at the moment its shape's work has ended, of a ring at work that stands steady.
 * At the pace a load plays at, a dozen shapes have just worked at any moment and two or three are at work: a
 * ring after the work that began as strong as theirs made a dozen rings all alike. A little over half is still
 * seen on a dark canvas, zoomed out, and is told from a ring at work at a glance.
 */
const WORK_AFTER = 0.55

/**
 * What is left of the ring a shape keeps after its work, `since` seconds of watching after it was last at
 * work: `WORK_AFTER` at that moment, none from `WORK_LEAST` on. It never beats: only what is at work now is
 * shown whole.
 */
export function afterRing(since: number): number {
  return WORK_AFTER * afterShare(since)
}

/**
 * How far through the moment after its work a shape still is, `since` seconds of watching after it was last at
 * work: 1 at that moment, evenly down to 0 at `WORK_LEAST`. The ring after the work is this share of
 * `WORK_AFTER`; whoever lets the rest of a drawing step back for the shapes at work lets the shape follow them by
 * it, with no step where its work ends.
 */
export function afterShare(since: number): number {
  return since >= 0 && since < WORK_LEAST ? 1 - since / WORK_LEAST : 0
}

/**
 * WORK THAT A PICTURE HAS SHOWN IS SHOWN FOR ONE WHOLE BEAT. At the pace the
 * largest example plays at, work lasts a fiftieth of a second of watching: its ring flashed for a frame or two
 * and nothing beat. So a shape that a picture has shown at work stays shown at work, whole and beating, until one
 * beat after that work began, one swell of the ring, and then fades as any ring does. Work that no picture
 * showed (it began and ended between two pictures) keeps the faint ring alone: shown whole too, more than half
 * of the shapes of that example would be ringed for most of a film, and a ring on everything tells nothing.
 *
 * `began`: when the work a picture showed last began at the shape, `now`: this moment, both in seconds of
 * watching; undefined for a shape no picture has shown at work.
 */
export function shownAtWork(began: number | undefined, now: number): boolean {
  return began !== undefined && now >= began && now - began < WORK_BEAT
}

/**
 * When a shape was last shown at work, for the ring that fades after it (`afterRing`): when it was last at work
 * (`last`), or the end of the beat its work is shown for, whichever is later; undefined for a shape that neither
 * worked nor was shown. All in seconds of watching.
 */
export function lastShownAtWork(last: number | undefined, began: number | undefined, now: number): number | undefined {
  const shown = began === undefined ? undefined : Math.min(now, began + WORK_BEAT)
  if (last === undefined || shown === undefined) return last ?? shown
  return Math.max(last, shown)
}

/**
 * The moment from which nothing is left of a shape's ring, whole or fading, when no later picture shows it at
 * work: `WORK_LEAST` after it was last shown at work (`lastShownAtWork`). Before every moment for a shape that
 * neither worked nor was shown. All in seconds of watching.
 */
export function ringGone(last: number | undefined, began: number | undefined): number {
  const shown = lastShownAtWork(last, began, Number.POSITIVE_INFINITY)
  return shown === undefined ? Number.NEGATIVE_INFINITY : shown + WORK_LEAST
}

const NO_SHAPES: ReadonlySet<ID> = new Set()

/**
 * The shapes at which a picture draws a piece of work being worked on. Work that is in the diagram inside a
 * shape is in the picture at that shape, as worked on, and so is each call made for the piece: all of them are
 * that piece at work. None for no piece. A piece that is still drawn on its way to a shape is not among them
 * (`arrivingAt`).
 */
export function ownShapes(resting: readonly RestingItem[], piece: number | null): ReadonlySet<ID> {
  if (piece === null) return NO_SHAPES
  const shapes = new Set<ID>()
  for (const item of resting) if (item.case === piece && item.doing === 'working') shapes.add(item.nodeId)
  return shapes
}

/**
 * The shapes a piece of work is still drawn on its way to. The engine counts an item at the shape it has
 * hopped to from the moment of the hop, and the picture draws it on its connector for a moment longer: such an
 * item is among those that move, not among those that rest, so the picture does not say what is done to it
 * where it arrives. `endOf`: the shape a connector of the drawing leads to (`back`: the one it comes from, for
 * an answer on its way back). None for no piece.
 */
export function arrivingAt(moving: readonly MovingItem[], piece: number | null, endOf: (edgeId: ID, back: boolean) => ID | undefined): ID[] {
  const shapes: ID[] = []
  if (piece === null) return shapes
  for (const item of moving) {
    const shape = item.case === piece ? endOf(item.edgeId, item.back) : undefined
    if (shape !== undefined && !shapes.includes(shape)) shapes.push(shape)
  }
  return shapes
}

/**
 * The ring of a shape, from what its picture says of it (null: no picture has the shape, as with no run on the
 * stage); none where the shape is not shown at work. `after`: what is left of the ring it keeps after its work,
 * or after something that no run tells of happened at it (`afterRing`); `own`: the piece of work in hand is
 * worked on here; `inHand`: a piece of work is in hand at all.
 *
 * Only a shape that is shown at work beats (it is at work at this very moment, or a picture showed its work less
 * than a beat ago: `shownAtWork`; its caller says so in `now`), and with a piece of work in hand only the shape
 * that works on that piece: the rest stand steady, so that one rhythm on the stage says one thing.
 */
export function workingLook(now: Pick<StationNow, 'working'> | null, after: number, own: boolean, inHand: boolean): WorkingLook | undefined {
  if (atWork(now)) return { own, strength: 1, beats: own || !inHand }
  return after > 0 ? { own: false, strength: after, beats: false } : undefined
}

/** Seconds one beat of the ring lasts. The sign of a wait beats every 1.6 s: the two rhythms are told apart. */
const WORK_BEAT = 1.2
/** How many beats the ring plays once the picture has come to rest, before it stands. */
const WORK_REST_BEATS = 3

/** How full the ring is `seconds` into its beating: 1 at the top of a beat, where each beat begins and ends, 0 at its foot half way. */
export function beatAt(seconds: number): number {
  return (1 + Math.cos((2 * Math.PI * seconds) / WORK_BEAT)) / 2
}

/**
 * How full the ring is `seconds` after the picture came to rest: it plays its beats and then stands at its
 * fullest, which is 1 and nothing else. While a beat still plays the answer is under 1, at the very top of a
 * beat too, so whoever draws by it knows from the number alone whether to ask for another frame.
 */
export function restBeat(seconds: number): number {
  return seconds >= WORK_REST_BEATS * WORK_BEAT ? 1 : Math.min(beatAt(seconds), 1 - Number.EPSILON)
}
