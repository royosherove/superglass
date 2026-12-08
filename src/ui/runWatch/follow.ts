import { onCommandRan } from '../../commands/registry'
import { runStandsAtStop } from '../../factory/breakStop'
import type { ID } from '../../model/types'
import { breakMarks, onBreakMarks, sameMark } from '../../scene/breakpoints/markAt'
import type { BreakMark } from '../../scene/breakpoints/markAt'
import { isOnStage, stageOrigin } from '../../scene/interaction/stage'
import { useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { TO_BREAKPOINT } from '../breakpoints/ids'
import { cardStaysMs } from '../settings/cardStayChoices'
import type { Corner } from '../whatIs/place'
import { changesIn, markUnder, NO_REST, pointerMoved, restedAt, restsAnew } from './rest'
import type { Rest } from './rest'
import type { ShortForm } from './rows'

/*
 * Who follows the pointer for the watch's hover (./WatchHover.tsx). The mark of a breakpoint takes no pointer
 * in the scene, so the page reckons it: the pointer's place, heard on the window as the wait's signs hear it,
 * held against the marks' rooms of the last drawing (src/scene/breakpoints/markAt.ts) by the rule of rest
 * (./rest.ts). It asks the reach again at every move of the pointer, when a mark changes, when a stop comes and
 * when the rule's clock is due. It asks no drawing of the stage.
 */

let rest: Rest = NO_REST
/** Where the pointer is, in pixels of the window, while it is on the stage; null off it, and for a finger, which points at nothing before it presses. */
let pointer: { x: number; y: number } | null = null
/** The mark of the stop as it last stood. */
let stopMark: BreakMark | undefined
/** The values of a stop were shown once in this visit of the page, by the hover or on the stopped shape's card: a person who has found them is not told again how. */
let seen = false
let due: ReturnType<typeof setTimeout> | undefined
/** Where a hover stands, and in which of its forms. */
export interface Placed {
  form: ShortForm
  corner: Corner
}
/** Where the hover that is up stands, once it has found its place; null with no hover, and until then. */
let placed: Placed | null = null
/** The hover a key has just taken away, where it stood, and the stop the run stood at then: kept only until that key's own command has run. */
let keyTook: { rest: Rest; placed: Placed | null; stop: RunStop | null } | null = null
const listeners = new Set<() => void>()

/**
 * True while a pointer on a mark is the hover's: in AI factory, the tool Select in hand, no gesture, no pan held,
 * no picture being made, and no card of a wait up (where a wait's sign and a mark both hold the pointer the
 * wait's card keeps it).
 */
function answers(): boolean {
  const ui = useUI.getState()
  return ui.appMode === 'factory' && ui.tool === 'select' && ui.gesture === null && !ui.panHeld && !ui.exporting && ui.waitCard === null
}

/**
 * The shape of the stop whose mark holds the pointer at this moment; null where none does, or no run stands at
 * a stop. A sign that left the pointer brings nothing: the pointer is on it only where it then stands.
 */
function stopUnder(): ID | null {
  if (pointer === null || !answers() || !runStandsAtStop()) return null
  const { left, top } = stageOrigin()
  const under = markUnder(breakMarks(), pointer.x - left, pointer.y - top)
  return under?.stopped ? under.shape : null
}

/** Takes what the rule has come to, tells the listeners where the reach or the hover changed, and comes back when the rule's clock is due. */
function take(next: Rest): void {
  const now = performance.now()
  const stay = cardStaysMs()
  const was = rest
  rest = restedAt(next, now, stay)
  clearTimeout(due)
  const wait = changesIn(rest, now, stay)
  if (wait !== null) due = setTimeout(() => take(pointerMoved(rest, stopUnder(), performance.now())), wait)
  if (rest.shown !== null) seen = true
  else placed = null
  if (rest.on !== was.on || rest.shown !== was.shown) for (const listener of listeners) listener()
}

/** The hover goes at once, and what the pointer rests on from this moment is rested on anew. */
function anew(): void {
  take(restsAnew(NO_REST, stopUnder(), performance.now()))
}

/** A press, a turn of the wheel: the hover goes at once and comes again only after a new rest. */
function away(): void {
  take(NO_REST)
}

/** A key: the hover goes at once, as at a press; what it was is kept for the command the key runs (`commandRan`). */
function keyed(): void {
  const took = { rest, placed, stop: useRunDebug.getState().stopped }
  away()
  if (took.rest.shown === null) return
  keyTook = took
  setTimeout(() => {
    if (keyTook === took) keyTook = null
  })
}

/**
 * "To the next pause" ran by its key and the run stands at the stop it stood at: no work arrives at a breakpoint
 * after that moment, and the command says so itself. The hover the key took away is given back as it was, with
 * that stop's values, where it stood and in the form it had: nothing changed, and without it a person would have
 * to move the pointer to read them again. The page draws it anew (the key took it off the page), so its place is
 * handed back with it: the command's own message, come meanwhile, moves it by no pixel.
 */
function commandRan(id: string): void {
  const took = keyTook
  if (id !== TO_BREAKPOINT || took === null) return
  keyTook = null
  if (useRunDebug.getState().stopped !== took.stop || stopUnder() !== took.rest.shown) return
  placed = took.placed
  take(took.rest)
}

function moved(event: PointerEvent): void {
  pointer = event.pointerType !== 'touch' && isOnStage(event.target) ? { x: event.clientX, y: event.clientY } : null
  take(pointerMoved(rest, stopUnder(), performance.now()))
}

function wentOut(event: PointerEvent): void {
  // Out of the page altogether: no move says where it went.
  if (event.relatedTarget !== null) return
  pointer = null
  take(pointerMoved(rest, null, performance.now()))
}

/** The mark of the stop came, went or stands elsewhere (the view moved, the mark took another seat): the hover goes, and the pointer rests from now on what is there. */
function marksChanged(): void {
  const stands = breakMarks().find((mark) => mark.stopped)
  if (stands === stopMark || (stands && stopMark && sameMark(stands, stopMark))) return
  stopMark = stands
  anew()
}

/**
 * Follows the pointer from now on, until the answer is called. The hover's one follower: ./WatchHover.tsx starts
 * it as it is mounted.
 */
export function followPointer(): () => void {
  const stops = [
    onBreakMarks(marksChanged),
    // A stop that comes under a pointer left on the mark is rested on from then: no move is asked.
    useRunDebug.subscribe((state, before) => {
      if (state.stopped !== before.stopped) anew()
    }),
    useUI.subscribe(() => {
      if (rest !== NO_REST && !answers()) away()
    }),
    onCommandRan(commandRan),
  ]
  window.addEventListener('pointermove', moved, { capture: true, passive: true })
  window.addEventListener('pointerdown', away, { capture: true, passive: true })
  window.addEventListener('keydown', keyed, { capture: true })
  window.addEventListener('wheel', away, { capture: true, passive: true })
  document.addEventListener('pointerout', wentOut, { capture: true, passive: true })
  return () => {
    for (const stop of stops) stop()
    window.removeEventListener('pointermove', moved, { capture: true })
    window.removeEventListener('pointerdown', away, { capture: true })
    window.removeEventListener('keydown', keyed, { capture: true })
    window.removeEventListener('wheel', away, { capture: true })
    document.removeEventListener('pointerout', wentOut, { capture: true })
    clearTimeout(due)
    rest = NO_REST
    pointer = null
    stopMark = undefined
    seen = false
    placed = null
    keyTook = null
  }
}

/** True while the mark of a stop holds the pointer: the card "What … is" of what lies under the mark does not come there (one pointer, one card). */
export function inBreakMarkReach(): boolean {
  return rest.on !== null
}

/** The shape of the stop whose hover is up; null with none. */
export function hoverShown(): ID | null {
  return rest.shown
}

/** Where the hover that is up stands and in which form; null until it has found its place. A hover that is given back begins there. */
export function hoverPlaced(): Placed | null {
  return placed
}

/** The hover that is up found its place: it keeps it until it goes. */
export function hoverTookPlace(at: Placed): void {
  placed = at
}

/** Tells `listener` when the pointer comes into or leaves the reach of a stop's mark, when the hover comes or goes, and when the values were first seen; the answer ends the telling. */
export function onBreakMark(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True once the values of a stop were shown in this visit of the page. */
export function valuesWereSeen(): boolean {
  return seen
}

/** The card of the stopped shape showed the values at its head: they were seen there. */
export function seenOnCard(): void {
  if (seen) return
  seen = true
  for (const listener of listeners) listener()
}

/** Another card's own rest brought that card: the hover goes at once. */
export function hoverGivesWay(): void {
  if (rest.shown !== null) away()
}
