import { createNode } from '../model/defaults'
import type { ID, NodeItem } from '../model/types'
import { staysArmed } from '../scene/interaction/armed'
import { newTextLook } from '../scene/interaction/newText'
import { useDoc } from '../store/docStore'
import { takeLayerOfPlace } from '../store/partOfPage'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import type { PlacingSpec } from '../store/uiStore'
import { canBeLedTo } from '../ui/inside/ends'
import { addPickedShape, canAddConnected, shapeAsPicked, takesShapes } from './connectedShape'
import { dropPoint, freeDropPoint, keepShown, layerForNewShapes, onlySelectedNode, phaseForNew, pointerOnStage, revealNodes, wouldPile } from './context'
import { roomNear } from './dropRoom'
import { footprintOfPicture } from './images'

/**
 * Dropping the armed shape from the keyboard: "R, Enter, type" makes a labelled box without touching the
 * mouse. The shape lands under the pointer when that is over the stage, otherwise mid-stage, and goes
 * straight into text editing.
 *
 * A shape that was armed to stay (ARCHITECTURE.md 4.18, "Shift keeps it armed") stays armed after Enter as it
 * does after a click on the stage: every Enter drops another, and only the kinds that are for writing in (free
 * text, sticky notes) open for typing, since the others would each have to be closed before the next drop.
 * The rule is the stage's (`placeShape` in scene/interaction/create.ts); Esc puts the tool down.
 *
 * Between one Enter and the next the pointer rests where it was, and the spot under it is the middle of the
 * shape just dropped. So a shape that stays armed lands under the pointer unless the pointer rests on a shape
 * (a zone: on a zone); then it finds room beside it, as it does mid-stage. The first lands under the pointer,
 * the next ones next to it, none on top of another. (A click is different: there the pointer was put on the
 * spot for that one drop.)
 *
 * In the AI factory interface the next shape joins the one in hand, so that a whole factory is built from the
 * keyboard, between layers too, without knowing many shortcuts: with one shape
 * selected, Enter puts the armed shape beside it, joined to it, on the layer in hand, wherever the pointer rests
 * (`shapeToJoin` says when). A shape picked in the list of commands is landed so by the list's own Enter
 * (./palette/pickLands.ts): a line is the list's key, a word, Enter, a name, Enter, again and again. A shape
 * taken from the rail or by its single key waits in the hand for that Enter. A click is the pointer's way and
 * joins nothing. In Basic Enter joins nothing either: there only the pick of a list joins (`shapeAPickJoins`),
 * and a shape in the hand drops as it always did.
 *
 * To drop the armed shape on its own instead, Esc first: it lets go of the selected shape and keeps the armed
 * one (`letGoToDropAlone`), and Enter then drops it where there is room. While a shape is armed the Esc key is
 * the stage's (`onKeyDown` in scene/interaction/controller.ts takes it before any command hears of it), which
 * asks that answer first; so does "Cancel, or clear the selection" (defs/tools.ts) when it is run from the list.
 */

/** True when the place tool is armed with something to drop. */
export function isArmed(): boolean {
  const ui = useUI.getState()
  return ui.tool === 'place' && ui.placing !== null
}

function finish(id: ID, editText: boolean, keepArmed: boolean): void {
  const ui = useUI.getState()
  if (!keepArmed) ui.setTool('select')
  keepShown([id])
  ui.select({ nodeIds: [id] })
  revealNodes([id])
  if (editText) ui.setEditing({ type: 'node', id })
}

/** A picture armed on its own, which lands as an image shape with the picture's proportions. */
function isPictureAlone(spec: PlacingSpec): boolean {
  return !!spec.imageSrc && !spec.concept && (!spec.kind || spec.kind === 'image')
}

/**
 * The shape that room is found for when the armed one drops on its own: the shape that lands. Basic asks as it
 * always did, for the shape as the theme of a NEW diagram draws it, though the one that lands is drawn by this
 * diagram's own theme: Basic stays to the letter what it was.
 */
function shapeToFindRoomFor(spec: PlacingSpec, picked: NodeItem): NodeItem {
  if (useUI.getState().appMode === 'factory') return picked
  return createNode({ kind: spec.kind, concept: spec.concept, layerId: picked.layerId })
}

/**
 * The shape that a shape picked in a list joins, in both interfaces: the one shape that is selected, on a layer
 * one can work on, unless it is scenery (a zone, a text, a sticky note, a picture: nothing is led to those), and
 * while the layer in hand can take a new shape. Null in every other case.
 */
export function shapeAPickJoins(): NodeItem | null {
  if (!takesShapes(useUI.getState().activeLayerId)) return null
  const selected = onlySelectedNode()
  return selected && canAddConnected() && canBeLedTo(selected) ? selected : null
}

/**
 * The shape that the next shape joins when Enter drops it, picked from the list or the rail: in the AI factory
 * interface, the shape a pick joins. Always null in Basic, where Enter drops a shape on its own. What the screen
 * says of the next shape, at rest and while one is armed, follows this.
 */
export function shapeTheNextJoins(): NodeItem | null {
  return useUI.getState().appMode === 'factory' ? shapeAPickJoins() : null
}

/**
 * `joined`, while this shape is one for one drop that a connector is led to: not scenery either, as the
 * diagram's theme draws it, and not armed to stay. Null in every other case.
 */
function whileLedTo(spec: PlacingSpec, joined: NodeItem | null): NodeItem | null {
  if (!joined || staysArmed(spec) || isPictureAlone(spec)) return null
  return canBeLedTo(shapeAsPicked(spec, useUI.getState().activeLayerId)) ? joined : null
}

/** The shape that Enter would join this shape to once it is in the hand; null where Enter would drop it on its own. */
function shapeJoinedBy(spec: PlacingSpec): NodeItem | null {
  return whileLedTo(spec, shapeTheNextJoins())
}

/**
 * The shape that the pick of this shape in a list joins it to, in both interfaces; null where the pick joins
 * nothing. Asked of a shape that is not in the hand yet by a list that says, before the pick, what its pick
 * will do, and of the shape in the hand when the pick lands it.
 */
export function shapeJoinedByPicking(spec: PlacingSpec): NodeItem | null {
  return whileLedTo(spec, shapeAPickJoins())
}

/**
 * The shape that Enter joins the armed one to (`shapeJoinedBy`, of the shape in the hand). Null in every other
 * case: Enter then drops the armed shape on its own, as it always did, or the layer in hand says why it cannot
 * (`layerForNewShapes`).
 */
export function shapeToJoin(): NodeItem | null {
  const spec = useUI.getState().placing
  return isArmed() && spec ? shapeJoinedBy(spec) : null
}

/**
 * Esc while Enter would join: lets go of the selected shape and keeps the armed one, so that the next Enter
 * drops it on its own where there is room (the start of a second row). The Esc after that puts the tool down.
 * @returns true when it let go of a shape; false when Esc is what it always was
 */
export function letGoToDropAlone(): boolean {
  if (!shapeToJoin()) return false
  useUI.getState().clearSelection()
  return true
}

async function dropPicture(spec: PlacingSpec, layerId: ID, at: { x: number; z: number }, keepArmed: boolean): Promise<void> {
  // An armed picture has only its data: read its proportions so it does not land squeezed into the default slab.
  const footprint = spec.imageSrc ? await footprintOfPicture(spec.imageSrc) : null
  const id = useDoc.getState().addNode({
    kind: 'image',
    layerId,
    x: at.x,
    z: at.z,
    imageSrc: spec.imageSrc,
    size: footprint ?? undefined,
  })
  if (stands(id)) finish(id, false, keepArmed)
}

/**
 * Drops the armed shape on the active layer, selects it and starts editing its text. Where Enter joins
 * (`shapeToJoin`) it lands to the right of the selected shape, joined to it, in one undo step.
 * @returns false when nothing is armed or the active layer cannot take new shapes
 */
export function dropArmedShape(): boolean {
  const spec = useUI.getState().placing
  if (!isArmed() || !spec) return false
  const joins = shapeToJoin() !== null
  if (!joins) takeLayerOfPlace(dropPoint(useUI.getState().activeLayerId))
  const layer = layerForNewShapes()
  if (!layer) return false
  if (joins) return addPickedShape(spec, layer.id) !== null
  const keepArmed = staysArmed(spec)
  const picked = shapeAsPicked(spec, layer.id)
  const like = shapeToFindRoomFor(spec, picked)
  const zone = like.kind === 'zone'
  // Under the pointer the person chose the spot; mid-stage, find room clear of what is there already. So does
  // a shape that stays armed when the spot under the pointer would make a pile: after its first drop, with the
  // pointer resting where it was, that spot is the middle of the shape it has just dropped.
  // In AI factory the spot under the pointer is where the shape's ghost stands and where a click would land it:
  // beside the shape the pointer rests on (`roomNear`), so that the key, the click and the ghost are one place.
  const under = roomNear(layer.id, dropPoint(layer.id), like)
  const chosen = pointerOnStage() && !(keepArmed && wouldPile(layer.id, under, zone))
  const at = chosen ? under : freeDropPoint(layer.id, like.size, zone)
  if (isPictureAlone(spec)) {
    void dropPicture(spec, layer.id, at, keepArmed)
    return true
  }
  // A free text is as large as its words read where it lands (scene/interaction/newText.ts), as after a click.
  const shape: NodeItem = { ...picked, position: at, ...newTextLook(spec, layer.id, at) }
  const phase = phaseForNew()
  if (phase) shape.phase = phase
  useDoc.getState().apply((draft) => {
    draft.nodes[shape.id] = shape
  }, { placesOfStage: true })
  // The store took none and said why: the press is answered, and what is selected stays.
  if (!stands(shape.id)) return true
  finish(shape.id, !keepArmed || shape.kind === 'text' || shape.kind === 'note', keepArmed)
  return true
}
