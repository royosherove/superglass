import type { ID } from '../../model/types'
import type { NameAsk, NamePlace, NamePut, NameSpot } from './nameRules'

/**
 * The places a name does not try again until the stage changes (`NameAsk.barred`): how the stage comes to rest
 * with the readable names on it.
 *
 * THE RING. Where a name stands moves what it stands among: a line hangs under its shape's name, a line that is
 * not kept gives way to a name in hand, and the words of a sign keep off the lines as they were last drawn. So a
 * name that took a place whenever it looked free would come and go with them for ever. The name of a shape that
 * wears a line stands under it; its line hangs lower; the words of a neighbour's sign take the room that frees,
 * on the name; the name goes, the line goes back up, the words go back, and the name comes again.
 *
 * TWO KINDS OF PLACE are kept from a name (`NameBars`):
 * - one it has LEFT BY ITS OWN DOING: it stood there while the stage stood as it stood, and stands there no
 *   more. One rule for every name, in hand or not; what differs is what a name can move. A name in hand moves
 *   the stage wherever it stands (a line that is not kept gives way to it) and gives way to no other name. An
 *   ordinary name moves one thing in one place: its own line, where it stands under its shape with the line
 *   hung under it (the stack); and it gives way to every name in hand, so for it they are ground too. One that
 *   leaves another place, or leaves while a name in hand moves, has not left for anything of its own doing.
 * - one A LINE AS DRAWN TOOK IT FROM (an ordinary name gives way to the lines).
 *
 * WHAT GIVES A PLACE BACK. Everything, at once: the camera, the document, the lens, the view, what is in hand
 * or selected (the stage knows those and begins again from `NO_BARS`). What a line took: a line that comes or
 * goes. What a name has left: what it is laid out among (`nameGround`: what a run prints is most of it) has
 * changed since AND has then come to rest (`PRINT_RESTS`). Not at every change, and never while a run plays:
 * it changes what it prints several times a second, with a second's lull now and then, and a name that tried
 * its place at each would turn the ring for as long as the run plays.
 *
 * A TRY THAT FAILS LEAVES A NAME WHERE IT STOOD. A name in hand takes the first of its places that is free,
 * those nearest its own shape first, so one that rests at a later place leaves it for a place it is given
 * back. Nothing took that place from it: it is where its try began (`triedFrom`), and leaving it is not
 * leaving it by its own doing. When the ring takes the places it tried from it again, it stands where it
 * stood. Kept from that place as well, it would have no place left and be drawn all the same, on a neighbour.
 *
 * The stage keeps one `StageStood` and one `NameBars` for each name from drawing to drawing and asks the
 * functions below: `ShapeNames.tsx` on the stage, `rest.test.ts` drawing by drawing.
 */

/**
 * The stage stands as it stood once it has been the same for this many drawings in a row. Not from the first:
 * the signs and the lines read the book as it was last said, so what a change of the stage moves arrives one
 * drawing late, and a name that leaves its place then has not left it for anything of the names' own doing.
 */
const STILL_FROM = 2

/**
 * What is printed on the stage has come to rest once it has not changed for this long, in seconds of the names'
 * clock: a run that plays, steps or is sought changes it more often, and a person reads a stage that has stood
 * this long.
 */
export const PRINT_RESTS = 1

/** What names were laid out among in the last drawing, in a word; for how many drawings in a row it has been the same; when it last changed or a run last played, on the names' clock. */
interface GroundSeen {
  ground: string
  unchangedFor: number
  changedAt: number
}

const UNSEEN: GroundSeen = { ground: '', unchangedFor: 0, changedAt: Number.NEGATIVE_INFINITY }

/**
 * A drawing's ground held against the last one's. The empty word is the ground of a drawing whose names are
 * laid out by another rule (the camera moves or has only just stopped, a diagram opens): it is never the same
 * as the last.
 */
function seeGround(was: GroundSeen, ground: string, now: number): GroundSeen {
  return ground !== '' && ground === was.ground ? { ground, unchangedFor: was.unchangedFor + 1, changedAt: was.changedAt } : { ground, unchangedFor: 0, changedAt: now }
}

/** How the stage has stood over its last drawings. */
export interface StageStood {
  /** The names' clock at the drawing in hand, in seconds. */
  now: number
  /** The ground alone (`nameGround`): what a name in hand is laid out among. */
  ground: GroundSeen
  /** The ground with the names in hand where a drawing has laid them out: what an ordinary name is laid out among. */
  amongHands: GroundSeen
  /** How many lines the last drawing drew, and whether the one before drew another number: a line came or went. */
  lines: number
  lineCameOrWent: boolean
}

/** Before the first drawing. */
export const STAGE_UNSEEN: StageStood = { now: 0, ground: UNSEEN, amongHands: UNSEEN, lines: -1, lineCameOrWent: false }

/**
 * A drawing begins, at `now` on the names' clock: its ground (`nameGround`; the empty word where the names are
 * laid out by another rule) against the last one's. `printing`: a run plays or a step of it is on its way, so
 * what it prints has not come to rest, whether or not this very drawing shows another ground than the last.
 */
export function drawingBegins(stood: StageStood, ground: string, now: number, printing: boolean): StageStood {
  const seen = seeGround(stood.ground, ground, now)
  return { ...stood, now, ground: printing ? { ...seen, changedAt: now } : seen }
}

/** A drawing is laid out: where its names in hand stand and how many lines it draws, against the last one's. */
export function drawingLaidOut(stood: StageStood, names: Iterable<NamePut>, lines: number): StageStood {
  const hands: Array<[ID, NamePlace, number]> = []
  for (const put of names) if (put.hand) hands.push([put.id, put.place, put.out ?? 0])
  const { ground } = stood.ground
  return { ...stood, amongHands: seeGround(stood.amongHands, ground === '' ? '' : `${ground}${JSON.stringify(hands)}`, stood.now), lines, lineCameOrWent: lines !== stood.lines }
}

const NONE: readonly NameSpot[] = []

/** The places one name does not try again until the stage changes. */
export interface NameBars {
  /** The places it has left by its own doing while the stage stood as it stood. */
  left: readonly NameSpot[]
  /** When it left the first of them, on the names' clock. */
  leftSince: number
  /** The places a line as drawn took it from. */
  byLines: readonly NameSpot[]
  /** Where it stood when it was last given back the places it had left, until it leaves that place: where its try began. */
  triedFrom: NameSpot | null
}

/** No place is kept from a name: as a diagram opens, and whenever the stage itself changes. */
export const NO_BARS: NameBars = { left: NONE, leftSince: 0, byLines: NONE, triedFrom: null }

/** What the layout is handed (`NameAsk.barred`): every place the name does not try in this drawing. */
export function barredPlaces(bars: NameBars): readonly NameSpot[] {
  if (bars.byLines.length === 0) return bars.left
  return bars.left.length === 0 ? bars.byLines : [...bars.byLines, ...bars.left]
}

/** A name as these rules ask about it: whether it is in hand, and whether its shape wears a line. */
type Asked = Pick<NameAsk, 'hand' | 'line'>

/**
 * The stage stands as it stood for a name, in hand or ordinary: whatever takes it from its place now was moved
 * by the names themselves, and not by a name it gives way to.
 */
function standsStill(stood: StageStood, ask: Asked): boolean {
  return stood.ground.unchangedFor >= STILL_FROM && (ask.hand === true || stood.amongHands.unchangedFor >= STILL_FROM)
}

/** When what a name is laid out among last changed. */
function changedAt(stood: StageStood, ask: Asked): number {
  return ask.hand === true ? stood.ground.changedAt : Math.max(stood.ground.changedAt, stood.amongHands.changedAt)
}

/**
 * When a name tries the places it has left again, on the names' clock: once what it is laid out among has
 * changed since it left them and has then come to rest. Null where nothing has changed since, or it has left
 * none. The stage draws on demand: it asks for a drawing then.
 */
export function triesAgainAt(bars: NameBars, stood: StageStood, ask: Asked): number | null {
  if (bars.left.length === 0) return null
  const changed = changedAt(stood, ask)
  return changed > bars.leftSince ? changed + PRINT_RESTS : null
}

/**
 * A name's bars as a drawing begins: the places it has left are given back once it tries them again
 * (`triesAgainAt`). `stands`: where it stands as the drawing begins, null where it does not show.
 */
export function barsBefore(bars: NameBars, stood: StageStood, ask: Asked, stands: NameSpot | null): NameBars {
  const again = triesAgainAt(bars, stood, ask)
  return again !== null && stood.now >= again ? { ...bars, left: NONE, triedFrom: stands } : bars
}

/**
 * A name's bars once the lines of a drawing are known: a line came or went, so it may try again the places a
 * line as drawn took it from. (Not the places it has left: a line gives way to a name in hand and hangs under
 * an ordinary one, so the name's own place may have brought that about.)
 */
export function barsAsLinesStand(bars: NameBars, stood: StageStood): NameBars {
  return stood.lineCameOrWent && bars.byLines.length > 0 ? { ...bars, byLines: NONE } : bars
}

/** A name at this place moves what the names are laid out among: a name in hand anywhere, an ordinary name where its line hangs under it. */
function movesTheStage(ask: Asked, spot: NameSpot): boolean {
  return ask.hand === true || (spot.place === 'under' && !!ask.line)
}

const isAt = (spot: NameSpot, place: NamePlace, out: number): boolean => spot.place === place && spot.out === out

/**
 * The place a name has left from one drawing to the next: where it `stood`, free or drawn all the same, unless
 * it stands there still. A name that shows no more has left its place too (an ordinary name that found no
 * other place free; a name in hand always shows). Null for a name that did not show.
 */
export function placeLeft(stood: NameSpot | null, now: NamePut | null): NameSpot | null {
  if (!stood) return null
  return now && isAt(stood, now.place, now.out ?? 0) ? null : { place: stood.place, out: stood.out }
}

/**
 * A name's bars once a drawing is laid out. One more place a line took it from: `takenFrom`, where a line as
 * drawn lay on it in this drawing (`NameLayout.taken`). One more place left: where the stage stands as it stood
 * and the name is no longer at the place it `had`, a place where it moves the stage; not the place its try
 * began at, which it leaves for a place it was given back. `now`: where the drawing has laid it out, null
 * where it does not show (an ordinary name: a name in hand always shows).
 */
export function barsAfter(bars: NameBars, stood: StageStood, ask: Asked, had: NameSpot | null, now: NamePut | null, takenFrom: NamePlace | null): NameBars {
  const byLines = takenFrom !== null && !bars.byLines.some((spot) => spot.place === takenFrom) ? [...bars.byLines, { place: takenFrom, out: 0 }] : bars.byLines
  const gone = placeLeft(had, now)
  // Where its try began: it goes for a place it was given back, once; nothing has taken this one from it.
  if (gone && bars.triedFrom && isAt(bars.triedFrom, gone.place, gone.out)) return { ...bars, byLines, triedFrom: null }
  if (!gone || !standsStill(stood, ask) || !movesTheStage(ask, gone)) return byLines === bars.byLines ? bars : { ...bars, byLines }
  return { ...bars, left: [...bars.left, gone], leftSince: bars.left.length === 0 ? stood.now : bars.leftSince, byLines }
}
