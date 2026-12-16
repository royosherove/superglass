import type { NodeItem } from '../../model/types'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { PlacingSpec } from '../../store/uiStore'
import { othersOf } from '../../ui/connectTo/commands'
import { shapeName } from '../../ui/wrap/words'
import { addPickedShape } from '../connectedShape'
import { currentDoc, layerForNewShapes } from '../context'
import { passOverRepeatsOfEnter } from '../defs/edit'
import { shapeOnItsWay } from '../defs/packs'
import { isArmed, letGoToDropAlone, shapeAPickJoins, shapeJoinedByPicking, shapeToJoin } from '../place'
import { runCommand } from '../registry'
import { enterOpenedTheName } from './enterPassed'
import type { PaletteItem } from './model'
import { isItemRow } from './onDrawing'
import type { ListRow } from './onDrawing'
import { whatRowIs } from './order'
import { runWithName } from './typedName'

/**
 * A SHAPE PICKED IN A LIST LANDS CONNECTED: the shape that is selected joins
 * it by itself, unless a person takes the connection off in the list. With one
 * shape selected the pick is two deeds in one: the row's own command puts the shape in the hand, and the pick
 * lands it at the selected shape's right, connected from it, its name open, in one undo step. When a pick joins
 * is `shapeJoinedByPicking` of ../place.ts: no rule is written here. The list says so before the pick and lets a
 * person take the connection off; the shape then stays in the hand.
 *
 * The two interfaces differ in what Enter does with a shape in the hand, and the pick follows each. In the AI
 * factory interface Enter joins too (`shapeToJoin`): the landing is "Drop the shape in hand", and with the
 * connection taken off the selected shape is let go, as Esc does, so that a press on the drawing and Enter both
 * land the shape alone. In Basic Enter joins nothing: the pick lands the shape itself, by the maker Enter's join
 * uses, and with the connection taken off the pick is what it always was there.
 *
 * Written once, for every list that offers shapes: the list of commands (src/ui/CommandPalette.tsx) runs its rows
 * by `runRow`; a list of another kind runs its own row and then calls `landThePick`, and says `connectsSays` of
 * `shapeJoinedByPicking` first.
 *
 * IN THE SIMPLE UI NOTHING STAYS IN THE HAND: there a pick goes on to Enter's own drop (`putOnTheDrawing`), so
 * a shape that joined nothing, or whose connection was taken off, stands on the drawing by itself with its name
 * open, at the one Enter or press that chose its row. The list of shapes of that interface (src/ui/lean) lands
 * its rows by the same function.
 *
 * THERE THE ENTER AFTER A LIST'S ENTER IS PASSED OVER ONCE, for the hand that presses Enter twice: the landing
 * says that its Enter opened the shape's name (`enterOpenedTheName` of ./enterPassed.ts, which says the rest);
 * a press on a row says nothing.
 *
 * A SHAPE THAT IS ALREADY ON THE DRAWING IS CONNECTED TO FROM ITS ROW: the list of commands also finds the shapes
 * of the drawing, and Enter goes to one. With one shape selected, the key of `PICK_ON_ITS_OWN_CHORD` on such a
 * row draws the connector from the selected shape to that one instead: the one that “Connect this shape to…”
 * draws. Which two shapes, if any, is `chordConnects`; the list says them first (`chordConnectsSays`).
 */

/** "Drop the shape in hand" (../defs/edit.ts): the command a second Enter ran, before a pick landed its shape. */
const DROP_THE_SHAPE_IN_HAND = 'edit.drop'
/** The tool that empties the hand (../defs/tools.ts). */
const SELECT = 'tool.select'

/** What the foot of the list of commands says Enter does on the row of a shape that a pick puts on the drawing. */
export const PUT_IT_ON_THE_DRAWING = 'Put it on the drawing'

/** How a row was chosen: with the connection left on or taken off, and by the Enter key or by a press. */
export interface Chosen {
  connected: boolean
  byEnter?: boolean
}

/** A list's line while a pick of its lit row would connect. */
export function connectsSays(from: NodeItem): string {
  return `Connects from ${shapeName(from)}`
}

/** That line once the connection was taken off. */
export const LANDS_ON_ITS_OWN = 'Lands on its own'

/** What the × of that line is called. */
export const TAKE_THE_CONNECTION_OFF = 'Take the connection off'

/** What the button in the ×'s place is called once the connection was taken off. */
export const PUT_THE_CONNECTION_BACK = 'Put the connection back'

/**
 * One key for what the lit row can do with the selected shape, once: on the row of a shape to add it picks with
 * the connection taken off; on the row of a shape that is already on the drawing it draws the connector to it
 * (`chordConnects`).
 */
export const PICK_ON_ITS_OWN_CHORD = 'Alt+Enter'

/** The shape a row of the list of commands puts in the hand; null for a row that is no shape. */
export function shapeOfRow(id: string): PlacingSpec | null {
  const { concept, outline } = whatRowIs(id)
  if (concept !== undefined) return { concept }
  return outline === undefined ? null : { kind: outline }
}

/**
 * The shape that a pick of this row would be connected from, asked before the pick: null for a row that is no
 * shape or cannot run, and wherever the pick of its shape joins nothing (`shapeJoinedByPicking`).
 */
export function connectsFrom(row: ListRow | undefined): NodeItem | null {
  if (row?.type !== 'command' || !row.enabled) return null
  const shape = shapeOfRow(row.command.id)
  return shape && shapeJoinedByPicking(shape)
}

/** Two shapes of the open drawing that a connector would join: it leads from the first to the second. */
export interface Connection {
  from: NodeItem
  to: NodeItem
}

/**
 * The two shapes that the key of `PICK_ON_ITS_OWN_CHORD` on this row would connect, asked before the key: the
 * shape that a pick joins (`shapeAPickJoins`, so the list speaks of a connection here exactly where it does for a
 * shape to add) and the shape of the row, where “Connect this shape to…” would offer it (`othersOf`: a shape that
 * the keyboard can reach and that no connector leads to yet from the selected one). Null for every other row: one
 * that is no shape of the open drawing, the selected shape's own, and wherever there is nothing to connect.
 */
export function chordConnects(row: ListRow | undefined): Connection | null {
  if (row?.type !== 'drawing' || !isItemRow(row) || row.found.item.where) return null
  const from = shapeAPickJoins()
  if (!from) return null
  const { others, joined } = othersOf(currentDoc(), from)
  const to = others.find((node) => node.id === row.found.item.id)
  return to && !joined.has(to.id) ? { from, to } : null
}

/** A list's line while that key on its lit row would connect; it follows the key's caps. */
export function chordConnectsSays({ from, to }: Connection): string {
  return `connects ${shapeName(from)} to ${shapeName(to)}`
}

/** The shape that the pick joins the shape in the hand to; null where it joins nothing, and with nothing in the hand. */
function joinedToTheShapeInHand(): NodeItem | null {
  const { placing } = useUI.getState()
  return isArmed() && placing ? shapeJoinedByPicking(placing) : null
}

/**
 * The pick's own landing, where Enter joins nothing: the shape in the hand, joined by the maker Enter's join uses.
 * Its name opens, so the repeats of the Enter that chose the row are passed over, as after Enter's own drop.
 */
function landJoined(): void {
  const { placing } = useUI.getState()
  const layer = joinedToTheShapeInHand() && layerForNewShapes()
  if (placing && layer && addPickedShape(placing, layer.id)) passOverRepeatsOfEnter()
}

/**
 * What a pick does once its row has put a shape in the hand that the pick joins: lands it connected, or leaves it
 * in the hand with the connection taken off. Where Enter would join too, the landing is Enter's own command and
 * taking the connection off lets go of the selected shape; where only the pick joins, the pick lands the shape
 * itself. In every other case nothing: the row's command was the whole pick, as it always was.
 */
export function landThePick({ connected }: Chosen): void {
  if (!connected) letGoToDropAlone()
  else if (shapeToJoin()) runCommand(DROP_THE_SHAPE_IN_HAND)
  else landJoined()
}

/** What is still in the hand lands by Enter's own drop; where the layer in hand took no shape, the hand is emptied. */
function putDown(): void {
  if (isArmed()) runCommand(DROP_THE_SHAPE_IN_HAND)
  if (isArmed()) runCommand(SELECT)
}

/**
 * Runs a row as it was chosen: its command, with the name typed after its words, and for a shape's row the
 * landing; with `down`, what is then still in the hand is put down too. A row that is no shape lands nothing: a
 * shape that was in the hand before stays there.
 */
function pick(row: PaletteItem, chosen: Chosen, down: boolean): void {
  const wasOpen = useUI.getState().editing
  if (row.name === undefined) runCommand(row.command.id)
  else runWithName(row.command.id, row.name)
  const shape = shapeOfRow(row.command.id)
  if (!shape) return
  const land = (as: Chosen): void => {
    landThePick(as)
    if (down) putDown()
    const { editing } = useUI.getState()
    if (chosen.byEnter && leanInUse() && editing?.type === 'node' && editing !== wasOpen) enterOpenedTheName(editing.id)
  }
  // A copied pack's shape reads its own picture first and is in the hand a moment later: the pick lands it then,
  // joined to the shape the list named and to no other. Where another one is selected by then, it stays in the
  // hand, or is put down on its own.
  const onItsWay = shapeOnItsWay(row.command.id)
  if (!onItsWay) return land(chosen)
  const named = shapeJoinedByPicking(shape)
  void onItsWay.then((inHand) => {
    if (!inHand) return
    if (joinedToTheShapeInHand()?.id === named?.id) land(chosen)
    else if (down) land({ connected: false })
  })
}

/**
 * Runs a row of the list of commands as it was chosen. In the classic UI a shape that the pick joined to nothing
 * waits in the hand; in the simple UI it is put on the drawing.
 */
export function runRow(row: PaletteItem, chosen: Chosen): void {
  pick(row, chosen, leanInUse())
}

/** Runs a row of a list whose every pick stands on the drawing at once: nothing stays in the hand. */
export function putOnTheDrawing(row: PaletteItem, chosen: Chosen): void {
  pick(row, chosen, true)
}

/** Whether Enter on this row of the list of commands puts a shape on the drawing: in the simple UI, on the row of a shape that can run. */
export function enterPutsOnTheDrawing(row: ListRow | undefined): boolean {
  return leanInUse() && row?.type === 'command' && row.enabled && shapeOfRow(row.command.id) !== null
}
