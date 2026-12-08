import { meet } from './placeByRing'
import type { Ringed } from './placeByRing'

/** What the page says as the ring is looked at. */
export interface Looked {
  /** Another task is in hand than as the card was last placed. */
  taskBegan: boolean
  /** The ring the card goes to next is still on its way (`ringOnItsWay`). */
  onItsWay: boolean
  /** The stage has another size than as the card was last placed. */
  resized: boolean
}

/** A ring that is on the page and not shown is waited for this long: after that the task has nothing to ring, and the card is placed without it. */
const RING_COMES = 600

/** What is so of the ring the card goes to next, as the card looks for it. */
export interface RingAwaited {
  /** The ring of the task in hand is on the page. */
  onPage: boolean
  /** It is shown round what the task points at. */
  shown: boolean
  /** For how long it has been on the page, in milliseconds. */
  age: number
  /** The app is putting the practice drawing back for a task, or carrying a task's keys out ("Do it for me"). */
  atWork: boolean
}

/**
 * Whether the ring the card goes to next is still on its way. While the app is at work it is, whatever is on the
 * page and however long the work takes: the ring of the task that follows comes when the work is done. Else the
 * ring of the task in hand is, while it is on the page and not shown (a new shape's is shown once the shape has
 * come to rest), until it is given up.
 */
export function ringOnItsWay({ onPage, shown, age, atWork }: RingAwaited): boolean {
  return atWork || (onPage && !shown && age < RING_COMES)
}

/** A drawing that is seen the same at two looks this far apart has come to rest. */
const DRAWING_RESTS = 100
/** A drawing that moves is waited for this long: after that the card goes by the drawing as it then is, and is looked at again once it rests. */
const DRAWING_COMES = 1500

/** What the card's looks at the drawing have found, each look a word for where every shape is in the window. */
export interface DrawingSeen {
  /** The drawing at the last look, and since when it has been seen so. */
  seen: string
  since: number
  /** The drawing as it last rested. */
  rested: string
  /** Since when it has been elsewhere than it rested; null while it rests. */
  movesSince: number | null
}

/** The first look at the drawing: it is taken to rest as it is found. */
export function drawingFirstSeen(now: string, at: number): DrawingSeen {
  return { seen: now, since: at, rested: now, movesSince: null }
}

/**
 * One more look at the drawing, `at` on the page's clock. It rests where two looks a tenth of a second apart or more
 * find it the same: a view that glides is elsewhere at every look, and a shape that was taken in hand is found
 * the same from the look after.
 */
export function drawingSeenAgain(was: DrawingSeen, now: string, at: number): DrawingSeen {
  const since = now === was.seen ? was.since : at
  const rested = at - since >= DRAWING_RESTS ? now : was.rested
  return { seen: now, since, rested, movesSince: now === rested ? null : (was.movesSince ?? at) }
}

/** Whether the drawing is still on its way at a look: it is elsewhere than it rested; a drawing that never rests is given up. */
export function drawingOnItsWay({ movesSince }: DrawingSeen, at: number): boolean {
  return movesSince !== null && at - movesSince < DRAWING_COMES
}

/** How long the card glides to a place (the sheet's `[data-glides]`). */
const CARD_GLIDES = 250

/** What is so as a place has been worked out for a card that stands on the page. */
export interface DueForDrawing {
  /** The drawing is on its way (`drawingOnItsWay`). */
  onItsWay: boolean
  /** The pointer rests on the card. */
  underPointer: boolean
  /** The stage has another size than as the card was last placed. */
  resized: boolean
  /** For how long the card has been where it is, or on its way there, in milliseconds. */
  sinceLeft: number
}

/**
 * Whether a move of the card is put off until the drawing rests. WHERE A TASK'S KEYS MAKE THE VIEW GLIDE THE CARD
 * WAS PLACED TWICE (the tutorials' walk met the second move twice in one day: the card over the bar of the shape in
 * hand, the card past the stage's edge): by shapes on their way as the ring came to rest, and again once a look
 * found them at rest. So the place is worked out at each look as it always was, and kept as where the card is
 * MEANT to stand; the card walks there once, when the drawing rests, if that place still holds then, and to the
 * place that holds if it does not: where it rests is where it rested before, one move sooner.
 *
 * Not put off: a stage of another size (the card may lie outside it); a card under a resting pointer (it stays by
 * its own rule); and a card that left a quarter of a second ago or less: its glide still runs, and the new place
 * turns the same move (the view cube came into its corner, then its ring came to rest).
 */
export function putOffForDrawing({ onItsWay, underPointer, resized, sinceLeft }: DueForDrawing): boolean {
  return onItsWay && !underPointer && !resized && sinceLeft > CARD_GLIDES
}

/** A card that has come onto the page is drawn after this long at the latest, by what the page then has: work that goes on and a size that never comes hold it no longer than a ring that never shows. */
const DRAWN_AT_LATEST = RING_COMES

/** What one look at the page finds of a card that has come onto it and is not drawn yet. */
export interface Coming {
  /** For how long the card has been on the page, in milliseconds. */
  age: number
  /** The pointer rests where the card last stood (./cardMemory.ts). */
  underPointer: boolean
  /** The keyboard is coming to the card: a key that moves it there was pressed (src/tutorials/cardOnPage.ts). */
  keyboardComes: boolean
  /** What the card is placed by has come: the ring it goes to next is on its way no longer (`ringOnItsWay`), and the camera draws for the size the page gives the stage. */
  came: boolean
  /** Where the ring stands, as one word. */
  ring: string
  /** Where it stood at the last look, if all had come then too; null where it had not, and at the first look. */
  ringBefore: string | null
}

/**
 * Whether a card that has come onto the page is drawn at this look. A CARD THAT IS DRAWN ANEW IS DRAWN ONCE, WHERE
 * IT WILL STAND. The interface that comes back after "Present", or after it was hidden,
 * draws the card anew in a moment when the page has not caught up with itself: the task's ring is laid a moment
 * after the card, and the camera still draws the drawing for the stage as it was, which the stage frames anew as
 * its size comes. A card placed in that moment stood at the top of the stage and glided to its place a sixth of a
 * second later; so did the card of a tutorial that begins, drawn while its drawing was still being put on the
 * stage. So it is not drawn until all it is placed by has come AND the ring has stood in one place for two looks
 * running: a ring round a shape follows the camera a frame behind.
 *
 * Under a pointer that rests where it stood it is drawn at once, there: the next press must find it. So it is when
 * the keyboard comes to it: a card that is not drawn takes no keyboard, and a key that moves the keyboard into the
 * card is never lost; such a card is placed by what the page has at that key, and goes to its place once the rest
 * has come. And it is never kept back for long: what has not come by then is given up, and the card is placed by
 * what the page has (while a drawing is still put back: on its row, where it says so and can be left).
 */
export function drawnAtThisLook({ age, underPointer, keyboardComes, came, ring, ringBefore }: Coming): boolean {
  return underPointer || keyboardComes || age >= DRAWN_AT_LATEST || (came && ring === ringBefore)
}

/** A frame that began this long before its work is done is drawn late. */
const FRAME_LATE = 50
/** How many late frames in a row the placing passes over: on a page that is always late the card is placed all the same. */
const LATE_FRAMES_PASSED = 2

/**
 * Whether a frame is too late for the card to be placed in it. A glide runs from the moment its frame BEGAN, and a
 * frame begins long before it is drawn where the app was at work meanwhile (a view was opened and drawn): a glide
 * of a quarter of a second started in such a frame has run out, in whole or in part, before anything of it is
 * painted, and the card jumps. The card is placed in the next frame, which begins as it is drawn. `began` and
 * `now` are the frame's own time and the clock's, in milliseconds; `passed`: how many frames in a row were
 * passed over already.
 */
export function frameIsLate(began: number, now: number, passed: number): boolean {
  return passed < LATE_FRAMES_PASSED && now - began > FRAME_LATE
}

/**
 * What becomes of a placing that is due while the pointer rests on the card: it is put off (`owed`), so that a
 * second press lands where the first did, and done once the pointer has left the card.
 */
export function putOffWhileHeld(anew: boolean, held: boolean, owed: boolean): { anew: boolean; owed: boolean } {
  return held ? { anew: false, owed: owed || anew } : { anew: anew || owed, owed: false }
}

/**
 * When the tutorial's card is placed anew, and by which ring. Pure: ./usePlace.ts asks the page and reads this.
 *
 * The card is placed as a task begins, when the ring has come to rest somewhere else by more than its own size
 * (it no longer meets the box the card was placed by), and when the stage changes size. At every other change on
 * the stage it stays while its place holds (./placeByRing.ts).
 *
 * A ring that is on its way moves nothing: the card keeps the place it has until that ring shows, so a task
 * moves it once, and not to where no ring would put it and back (while "Do it for me" is at work no ring is on
 * the page for seconds). `waits`: the task that began is still to be placed for, once its ring has shown or been
 * given up.
 *
 * A RING ROUND A THING THAT GIVES WAY TO THE CARD IS NO NEW PLACE WHEN IT MOVES. The
 * legend takes the room the card leaves it, so the legend's own button moves when the card does: a card that
 * went after that button moved it again, and the two went up and down without end. Within a task the card is
 * placed for such a ring once, when the ring has come to rest; after that only what the card keeps off is read
 * from the ring as it stands (`by`), and the card leaves its place only where that place no longer holds.
 */
export function placedAnew(was: Ringed | null, now: Ringed | null, { taskBegan, onItsWay, resized }: Looked): { anew: boolean; by: Ringed | null; waits: boolean } {
  if (onItsWay) return { anew: resized, by: was, waits: taskBegan }
  const cameOrWent = (now === null) !== (was === null)
  const follows = now?.givesWay === true
  const elsewhere = now !== null && was !== null && !follows && !meet(now.box, was.box)
  const anew = taskBegan || resized || cameOrWent || elsewhere
  return { anew, by: anew || follows ? now : was, waits: false }
}
