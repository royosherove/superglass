import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'

/**
 * THE ONE LISTENER for a drawing that takes the stage from another, with what it remembers of the drawings that
 * left. Two rules answer that moment and each sets the view mode, so both are asked here, in ONE order:
 *
 * 1. A drawing that COMES BACK, one this stage has had before, is shown as it was left: in the view mode it had
 *    where a rule changed the mode as it left, and where none did in the mode the stage is in, which is the one
 *    the person chose last, as it always was. Its start view is not asked: whoever goes back and forth between
 *    two drawings expects each where they left it.
 * 2. A drawing that ARRIVES is shown with its start view (startView.ts hands that rule over).
 *
 * Three things change the view mode under a drawing that leaves: a start view, rule 1 itself, and right after
 * the swap an example that says how it opens (samples/browser/open.ts, which says so with `rememberLeftIn`). The
 * mode that drawing was in is read before any of them has set one: read from the stage afterwards it would be
 * what a rule has just set, taken for how the person left the drawing.
 *
 * It is remembered for this page only, and the camera is left to the stage, which frames a drawing that comes
 * back by itself; the view a reload comes back to is persistence's (persistence/view.ts).
 */

/** More drawings than can come back: the list of recent diagrams holds five. */
const ROOM = 8
/** The drawings that left this stage, the one that left longest ago first. */
const wasHere = new Set<ID>()
/** The view mode a drawing was left in, where a rule changed the mode as another drawing took the stage from it. */
const leftIn = new Map<ID, ViewMode>()
/** Shows a drawing that arrives with its start view. Null while no start views are honoured. */
let showArrival: (() => void) | null = null
/** Ends the watch of the stage. Null while there is nothing to watch for. */
let stopWatching: (() => void) | null = null

/** Lets the drawing a memory has held longest go, once it holds more than can come back. */
function makeRoom(memory: Set<ID> | Map<ID, ViewMode>): void {
  const [oldest] = memory.keys()
  if (memory.size > ROOM) memory.delete(oldest)
}

function noteItWasHere(id: ID): void {
  // Listed again as the newest.
  wasHere.delete(id)
  wasHere.add(id)
  makeRoom(wasHere)
}

/**
 * Remembers the view mode the drawing `id` was left in. A rule has changed the mode as another drawing took the
 * stage from it; when it comes back it gets its own again.
 */
export function rememberLeftIn(id: ID, mode: ViewMode): void {
  leftIn.delete(id)
  leftIn.set(id, mode)
  makeRoom(leftIn)
  stopWatching ??= watchTheStage()
}

/**
 * Gives the drawing `id`, which has come back, the view mode it was left in. Once: what the person chooses
 * afterwards is how the drawing is left.
 */
function showAsLeft(id: ID): void {
  const mode = leftIn.get(id)
  leftIn.delete(id)
  if (mode !== undefined && mode !== useUI.getState().viewMode) useUI.getState().setViewMode(mode)
}

/** Ends the watch once there is nothing to watch for: no start view to honour and no view mode to give back. */
function restWhenIdle(): void {
  if (showArrival || leftIn.size > 0) return
  stopWatching?.()
  stopWatching = null
  wasHere.clear()
}

function watchTheStage(): () => void {
  return useDoc.subscribe((state, previous) => {
    const incoming = state.doc.id
    const outgoing = previous.doc.id
    if (incoming === outgoing) return
    const wasIn = useUI.getState().viewMode
    if (wasHere.has(incoming) || leftIn.has(incoming)) showAsLeft(incoming)
    else showArrival?.()
    noteItWasHere(outgoing)
    if (useUI.getState().viewMode !== wasIn) rememberLeftIn(outgoing, wasIn)
    restWhenIdle()
  })
}

/**
 * Hands over how a drawing that arrives is shown, in place of what was handed over before, and answers the way
 * to take it back. The stage is watched for as long as it is held.
 */
export function whenADrawingArrives(show: () => void): () => void {
  showArrival = show
  stopWatching ??= watchTheStage()
  return () => {
    if (showArrival !== show) return
    showArrival = null
    restWhenIdle()
  }
}
