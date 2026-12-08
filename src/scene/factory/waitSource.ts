import { connectorLook, restBeatsFrom, stationLook, waitCard } from '../../factory'
import type { WaitSign } from '../../factory'
import type { WaitCard } from '../../factory/waits'
import type { ID } from '../../model/types'
import { invalidate } from '../bridge'
import type { Box } from './plateLayout'
import { signPartUnder, signUnder } from './waitRules'
import type { SignPart } from './waitRules'

/**
 * What the scene reads the signs of what work waits for from (docs/design/ai-factory-toc.md, T9.3): the
 * runtime's looks and its card, and nothing else. `WaitSigns.tsx` draws from it and `RunItems.tsx` asks it for
 * the line more on the card of a piece of work. Beside it, what the last drawing left out, for the legend.
 */

/** What the signs and their card are read from. */
export interface WaitSource {
  /** What a shape wears; absent for none. */
  sign: (id: ID) => WaitSign | undefined
  /** True for a connector that carries a tie: pointing at it shows the card of that wait. */
  tied: (edgeId: ID) => boolean
  /** The card of what is pointed at; null for none. */
  card: (at: { node: ID } | { edge: ID } | { item: number }) => WaitCard | null
  /** The wall-clock moment (`performance.now()`) from which the sign that beats plays its three beats at rest; null for none. */
  restFrom: () => number | null
}

const RUNTIME: WaitSource = {
  sign: (id) => stationLook(id).wait,
  tied: (edgeId) => connectorLook(edgeId).tie !== undefined,
  card: (at) => waitCard(at),
  restFrom: () => restBeatsFrom(),
}
let source: WaitSource = RUNTIME

/** What the scene reads the signs from at this moment: the runtime, unless a test has handed in its own. */
export function waitSource(): WaitSource {
  return source
}

/**
 * Hands the scene signs of the caller's own in place of the runtime's, or with null the runtime's again: for a
 * test, and for a picture of signs on a record that has none (every cause on one stage). Whatever is not handed
 * in stays the runtime's. Nothing in the app calls it.
 */
export function readWaitsFrom(given: Partial<WaitSource> | null): void {
  source = given ? { ...RUNTIME, ...given } : RUNTIME
  invalidate()
}

let shown: { shown: number; of: number } | null = null

/**
 * How many "waits" signs the last drawing drew of those on screen; null while none gave way (T2.7: over
 * twenty-four "waits" signs on screen those farthest from the camera go, "and the legend's last line says how
 * many are shown"). The signs that hold work up never give way and are counted on neither side:
 * the count is of the "waits" signs alone, how many are shown of how many. It changes with the camera and nothing
 * announces it: whoever draws the legend reads it then.
 */
export function signsShown(): { shown: number; of: number } | null {
  return shown
}

/** Said by `WaitSigns.tsx` as it lays a drawing out. */
export function noteSignsShown(drawn: number, of: number): void {
  shown = drawn < of ? { shown: drawn, of } : null
}

/** Where a shape's sign stands in the drawing in hand, in pixels of the stage: its middle, how far it reaches from there, and the box of its text. */
export interface SignPlace {
  x: number
  y: number
  reach: number
  text: Box | null
}

const NO_PLACES: ReadonlyMap<ID, SignPlace> = new Map()
let places: ReadonlyMap<ID, SignPlace> = NO_PLACES

/**
 * Where the sign of a shape was laid out in the last drawing, or null when it wears none or its sign gave way:
 * for what begins at a sign and should begin clear of it (the stub of a tie whose other end is not on the stage).
 * It is of the frame's own camera, so it is read while that frame is drawn or just after.
 */
export function signPlace(id: ID): SignPlace | null {
  return places.get(id) ?? null
}

/**
 * The shape whose sign, as the last drawing laid it out, a point of the stage is on (its disc, else the words
 * beside it); null for none. For the card of a sign that stands off its shape (`cardWanted`).
 */
export function signAt(x: number, y: number): ID | null {
  return places.size === 0 ? null : signUnder(x, y, places)
}

/** The sign a point of the stage is on, as the last drawing laid it out, and which part of it: its disc or its words; null for none. */
export function signPartAt(x: number, y: number): SignPart | null {
  return places.size === 0 ? null : signPartUnder(x, y, places)
}

/** Said by `WaitSigns.tsx` as it lays a drawing out; null: no sign is on the stage. */
export function noteSignPlaces(laid: ReadonlyMap<ID, SignPlace> | null): void {
  places = laid ?? NO_PLACES
}

let cardBox: Box | null = null

/**
 * Where the card of a wait stands in the last drawing, in pixels of the stage; null while none shows. For what
 * the page lays beside that card and should lay clear of it (the card that says what a shape is: a hover shows
 * everything its item has, and neither card lies on the other).
 */
export function waitCardBox(): Box | null {
  return cardBox
}

/** Said by `WaitSigns.tsx` as it lays the card out, and with null as the card goes. */
export function noteWaitCardBox(box: Box | null): void {
  cardBox = box
}

const NO_IDS: ReadonlySet<ID> = new Set()
let gaveWay: ReadonlySet<ID> = NO_IDS
let outOfFrame: ReadonlySet<ID> = NO_IDS

/**
 * True for a shape that wears a sign which the last drawing did not draw wherever its frame was: it gave way
 * (over twenty-four "waits" signs on screen, T2.7), or its shape is on a layer that is a ghost, hidden by a
 * solid sheet or faded out. The rows of work at that shape keep their count of the rest (`rowsCounted`).
 */
export function signGaveWay(id: ID): boolean {
  return gaveWay.has(id)
}

/** True for a shape whose sign stood outside the frame of the last drawing: nothing of it was on screen. */
export function signOutOfFrame(id: ID): boolean {
  return outOfFrame.has(id)
}

function sameIds(a: ReadonlySet<ID>, b: ReadonlySet<ID>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/**
 * Said by `WaitSigns.tsx` as it lays a drawing out: the shapes whose sign gave way or was not drawn, and those
 * whose sign stood outside the frame; null for none. True when either differs from what the drawing before
 * said: the rows of work were written before this was known, and are right at the next frame.
 */
export function noteSignsLeftOut(gave: ReadonlySet<ID> | null, out: ReadonlySet<ID> | null): boolean {
  const nextGave = gave && gave.size > 0 ? gave : NO_IDS
  const nextOut = out && out.size > 0 ? out : NO_IDS
  const changed = !sameIds(nextGave, gaveWay) || !sameIds(nextOut, outOfFrame)
  gaveWay = nextGave
  outOfFrame = nextOut
  return changed
}

let pointed: SignPart | null = null

/**
 * The sign the pointer is on, where it answers the pointer (the Select tool in hand, no gesture, the pointer
 * on the stage), and which part of it; null for none. On a disc the sign is what is pointed at, whatever lies
 * under it: the card of a piece of work under a disc is not shown (`RunItems.tsx`).
 */
export function pointedSign(): SignPart | null {
  return pointed
}

/** Said by `WaitSigns.tsx` as the pointer moves and as a frame is drawn. */
export function notePointedSign(on: SignPart | null): void {
  pointed = on
}
