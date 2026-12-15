import { cancelHandleDrag } from '../scene/handles/drag'
import { interaction } from '../scene/interaction'
import { rightClickAt } from '../scene/overlay/rightClickAt'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { UIState } from '../store/uiStore'
import { isTextInput } from './registry'
import { diagramOf, insideByAPerson } from './slides'
import { selectionIsTheStorys } from './storySelection'

/**
 * While presenting no press of the pointer changes the drawing: in front
 * of a room the pointer points. ./present.ts holds the pointer so for
 * as long as presenting lasts (`holdPointerAtRest`).
 *
 * THE RIGHT BUTTON is the next slide, said where a click becomes a menu (src/scene/overlay/StageContextMenu.tsx)
 * for a press on the stage's canvas. ON EVERYTHING ELSE THE APP SHOWS WHILE PRESENTING (the keys' sentence, which
 * comes up under the pointer that pressed the top bar's "Present"; a message of the app; the line) the browser's
 * event for its menu is heard here, on the window, and handed to that one answer (`onMenuAsked`): none of them
 * has a handler of its own, and the browser's own menu never opens before a room.
 *
 * THE PRESS. A press of the main button on the stage's canvas is taken as a piece of work of a run takes one
 * (`interaction.takePress`): it moves nothing, selects nothing and draws no box, and a double click with such a
 * press in it opens no text and drops no shape. It is heard on the window, after the scene's own objects. Where
 * one of them claimed the press before, a handle's drag is called off with nothing changed (a connector's line,
 * its last pixels and its text are handles: src/scene/handles/drag.ts) and whatever else claimed it keeps it: a
 * piece of work is still followed, and the chip of a shape that holds a diagram inside still goes in.
 *
 * THE EDITOR IS AT REST. Three of its states are held (`AT_REST`), and whatever sets one is taken back at once:
 * a press on a connector, which selects before this file hears of it; Tab and Ctrl+A; a tool's key; a double
 * click; a script. So no other key of the editor finds a selection, a tool or a text to work on. ONE SELECTION
 * OF A SCRIPT STANDS FOR A MOMENT: the shape an agent picks (`duringAScriptsPick`), which is selected for as long
 * as the pick takes to say what was picked and lets go of it itself.
 *
 * WHAT THE BROWSER LAYS ON THE DRAWING BY ITSELF. A paste that no key of the app's asked for (Shift+Insert, the
 * browser's Edit menu; Ctrl+V is silent with the other keys, ./presentKeys.ts) and a file let go on the stage
 * arrive as the browser's own events, and the clipboard and the stage make shapes of them (./clipboard.ts,
 * src/scene/overlay/FileDrop.tsx). Each is taken on the window before either hears of it (`keepOffTheDrawing`):
 * what was copied that morning does not land in front of a room.
 *
 * WHAT THE EDITOR HAD IN HAND IS GIVEN BACK when presenting ends (`keepWhatIsInHand`): the layer, which a press
 * on a shape of another layer takes before this file hears of it, and what was selected.
 */

function nothingSelected(ui: UIState): boolean {
  return ui.selection.nodeIds.length === 0 && ui.selection.edgeIds.length === 0
}

/** A way out of a diagram that a person asked for is under way: the shape it leaves selected is not a story's doing. */
let personLeaves = false

/**
 * True while what is selected is the shape a story's own swap of diagrams left selected (./storySelection.ts):
 * the stage's doing, which stays as it is outside presenting. Not the shape a person came out of.
 */
function selectionIsAStorys(): boolean {
  return selectionIsTheStorys() && !personLeaves
}

/** How many picks of a script are under way: what such a pick selects is its own until it ends. */
let scriptPicks = 0

/**
 * Runs a script's pick of a shape (src/remote/uiActions.ts). The pick selects the shape so that the view on the
 * stage can say what was picked (Observe picks the row at the selected shape) and, while presenting, lets go of
 * the selection itself at its end: taken back at once, as every other selection is here, the view would be
 * asked about nothing.
 */
export async function duringAScriptsPick<T>(pick: () => Promise<T>): Promise<T> {
  scriptPicks += 1
  try {
    return await pick()
  } finally {
    scriptPicks -= 1
  }
}

/** What the editor is held to while presenting: when each of the three states is at rest, and how it is put there. */
const AT_REST: ReadonlyArray<{ rests: (ui: UIState) => boolean; put: (ui: UIState) => void }> = [
  { rests: (ui) => ui.tool === 'select', put: (ui) => ui.setTool('select') },
  { rests: (ui) => ui.editing === null, put: (ui) => ui.setEditing(null) },
  { rests: (ui) => nothingSelected(ui) || selectionIsAStorys() || scriptPicks > 0, put: (ui) => ui.clearSelection() },
]

/** Puts the editor at rest. Each state is read anew: putting one back tells this file's own follower again. */
function rest(): void {
  for (const state of AT_REST) {
    const ui = useUI.getState()
    if (!state.rests(ui)) state.put(ui)
  }
}

function follow(ui: UIState, before: UIState): void {
  // Asked as the way out begins, while the stage still shows the diagram that is left: afterwards nothing tells
  // a person's way out from a story's.
  if (ui.diagramTransition !== before.diagramTransition && ui.diagramTransition !== null) {
    personLeaves = ui.diagramTransition === 'leaving' && insideByAPerson()
  }
  rest()
}

/** A press of the main button on the stage's canvas: one on the line, a card or a button of the page is not held. */
function isOnStage(e: PointerEvent): boolean {
  return e.button === 0 && e.target instanceof HTMLCanvasElement
}

function onPress(e: PointerEvent): void {
  if (!isOnStage(e)) return
  // Refused, the press was claimed before this file heard of it: a handle's drag is called off, a piece of work
  // or a chip keeps its click.
  if (!interaction.takePress(e)) cancelHandleDrag()
  // A press takes the stage in hand: the shape a story left selected is the person's from here on, and goes.
  rest()
}

/** The browser's own events that end as shapes on the drawing: a paste, and a file held over the stage and let go on it. */
const LAID_BY_THE_BROWSER = ['paste', 'dragenter', 'dragover', 'drop'] as const

/**
 * Takes one of them before the clipboard or the stage hears of it. A file is refused as the stage refuses one
 * that is let go beside it: taken all the same, so that the browser does not open the file in the tab, and with
 * the cursor that says no.
 */
function keepOffTheDrawing(e: Event): void {
  // A field keeps what is pasted or dropped into it: the list of commands is still a person's to type in.
  if (isTextInput(e.target)) return
  const carried = (e as Partial<DragEvent>).dataTransfer
  if (carried) carried.dropEffect = 'none'
  e.preventDefault()
  e.stopPropagation()
}

/**
 * A menu that a key asked for (Shift+F10, the Menu key) has no button of a pointer behind it: it is the key's
 * own, which opens nothing while presenting (src/scene/overlay/menuByKey.ts), and never a slide.
 */
function askedByAKey(e: MouseEvent): boolean {
  const pointer = (e as Partial<PointerEvent>).pointerType
  return e.button !== 2 && e.buttons === 0 && pointer !== 'touch' && pointer !== 'pen'
}

/**
 * A right click on a thing of the page that lies on the stage. Heard on the window as the last of the page, so
 * whatever answered the press before keeps it (the stage for its canvas, a card that hands its own press on),
 * and handed to the stage's one answer for a right click at a point (`rightClickAt`): the next slide, while
 * presenting. A field keeps the browser's menu, as it keeps its paste.
 */
function onMenuAsked(e: MouseEvent): void {
  if (e.defaultPrevented || askedByAKey(e) || isTextInput(e.target)) return
  e.preventDefault()
  rightClickAt({ x: e.clientX, y: e.clientY })
}

/**
 * Notes what a person has in hand in the editor, the layer (with its pin for the dive) and what is selected, and
 * returns what gives both back. Presenting asks as it begins, before it clears the selection, and calls the
 * answer when it ends: the next shape a person adds after the room has gone lands where it would have. Given
 * back only where the same diagram of the same drawing is still on the stage, as far as it is still in it, and
 * the selection only where nothing else is selected by then (a story's own swap of diagrams may leave a shape
 * selected, which stays).
 */
export function keepWhatIsInHand(): () => void {
  const { activeLayerId, pinnedLayerId, selection } = useUI.getState()
  const stood = useDoc.getState().doc
  return () => {
    const { doc } = useDoc.getState()
    if (doc.id !== stood.id || diagramOf(doc) !== diagramOf(stood)) return
    if (doc.layers.some((layer) => layer.id === activeLayerId)) useUI.setState({ activeLayerId, pinnedLayerId })
    const ui = useUI.getState()
    if (nothingSelected(ui)) ui.select({ nodeIds: selection.nodeIds.filter((id) => doc.nodes[id]), edgeIds: selection.edgeIds.filter((id) => doc.edges[id]) })
  }
}

/**
 * Holds the pointer and the editor at rest from now on, for one time of presenting. Returns what lets go again:
 * from then on every press, every key, every paste and every dropped file is the editor's, as before.
 */
export function holdPointerAtRest(): () => void {
  personLeaves = false
  rest()
  window.addEventListener('pointerdown', onPress)
  window.addEventListener('contextmenu', onMenuAsked)
  for (const type of LAID_BY_THE_BROWSER) window.addEventListener(type, keepOffTheDrawing, true)
  const unfollow = useUI.subscribe(follow)
  return () => {
    window.removeEventListener('pointerdown', onPress)
    window.removeEventListener('contextmenu', onMenuAsked)
    for (const type of LAID_BY_THE_BROWSER) window.removeEventListener(type, keepOffTheDrawing, true)
    unfollow()
  }
}
