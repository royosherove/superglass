import type { ThreeEvent } from '@react-three/fiber'
import { drawnBefore, phasesOf, ranksOf } from '../../model/phases'
import { shapesSettled } from '../../model/shapesSettled'
import type { ArchDocument, ID, Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { anotherShapeFrom, bendsAsideFrom, otherPlaceFrom, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { nameInRoom } from '../../ui/phases/words'
import { beginHandleDrag } from './drag'
import { zonePassengers } from './moveSet'

/*
 * A shape that the stage draws as another shape than the file's (a phase is shown from which it is another
 * shape) is not resized by its handles. A size set by hand is the shape's in every phase, and the size under
 * the handles is the other shape's: the handle says where the shape of the file is resized.
 *
 * A shape that the stage draws at a place that it says of a later phase is not resized or turned there: a
 * handle starts from the place of the file and would write a place that the stage does not show. It writes
 * nothing and says where the shape is changed.
 *
 * A move made by hand (a drag, the arrow keys, the arrows and the square of the handle) starts from the drawing
 * as the stage draws it and counts from the phase in hand on (`movesFromPhaseOn`), and so do Align and Space
 * evenly. What is of every phase is refused where it would write such a shape: a move, Align or Space evenly
 * that takes a zone along, and Arrange, which work their places out from the file.
 *
 * A connector of which an end stands elsewhere is drawn there on the route that is worked out, without the
 * bend points of the file: a pull on its line bends nothing and says where it is bent. Every command that would
 * take or write the bend points of the file asks the same question (`bendsAsideOf`, `bendsAsideAmong`): the
 * bend points that are not seen stay, and Tidy the connectors and Arrange write nothing and say which phase to show.
 */

/** Why the handle resized nothing, and where it does. */
export function anotherShapeSays(from: Pick<Phase, 'name'>): string {
  return `From ${nameInRoom(from.name)} on this shape is drawn as a different shape. Show an earlier phase to resize it.`
}

/** What would write the place of a shape for every phase: its handles, a move, Align or Space evenly that takes a zone along, and Arrange. */
export type ShapeAct = 'resize' | 'turn' | 'move' | 'arrange'

/** The acts that write what rides along in a zone too. */
const WRITES_RIDERS: readonly ShapeAct[] = ['move', 'arrange']

/** Why nothing was resized, turned or moved, and where it is. */
export function otherPlaceSays(from: Pick<Phase, 'name'>, act: ShapeAct): string {
  return `From ${nameInRoom(from.name)} on this shape stands in another place. Show an earlier phase to ${act} it.`
}

/**
 * THE ONE QUESTION of every act that would write a place: the phase from which on one of the shapes that the
 * act writes is drawn at a place that it says of a later phase. A move and an arrangement write what rides
 * along in a zone too.
 */
export function otherPlaceAmong(nodeIds: readonly ID[], act: ShapeAct): Phase | undefined {
  const { doc } = useDoc.getState()
  const written = WRITES_RIDERS.includes(act) ? [...nodeIds, ...zonePassengers(doc, nodeIds)] : nodeIds
  for (const id of written) {
    const from = doc.nodes[id] && otherPlaceFrom(doc, doc.nodes[id])
    if (from) return from
  }
  return undefined
}

/**
 * THE ONE QUESTION of a move made by hand (a drag, the arrow keys, the arrows and the square of the handle):
 * whether it counts from the phase in hand on. It does where no zone is among the shapes that move. A zone is
 * one in every phase and carries what the file has in it, so a move that takes a zone along is of every phase;
 * what rides along can be a zone only where a zone carries it, so the shapes that the act names answer for all.
 */
export function movesFromPhaseOn(nodeIds: readonly ID[]): boolean {
  const { doc } = useDoc.getState()
  return !nodeIds.some((id) => doc.nodes[id]?.kind === 'zone')
}

/**
 * The drawing that a move takes its starts from: as the stage draws it where the move counts from the phase in
 * hand on, so that what is moved, lined up and routed is what is seen; the file where the move is of every phase.
 */
export function moveStartsIn(fromPhaseOn: boolean): ArchDocument {
  const { doc } = useDoc.getState()
  return fromPhaseOn ? withShapesOnStage(doc) : doc
}

/**
 * The recipe that ends a move which counted from the phase in hand on: each moved shape is held to what a file
 * is held to (the model's `shapesSettled`), so an entry of a later phase that says the place where the shape now
 * stands already goes, as it would when the file is read. A shape that says nothing of later phases is left.
 */
export const movedSettled = shapesSettled

/** `movedSettled` at the end of a drag of the shapes of `starts`, inside its step of Undo. Nothing for a move of every phase. */
export function settleDragged(fromPhaseOn: boolean, starts: ReadonlyMap<ID, unknown>): void {
  if (fromPhaseOn) useDoc.getState().apply(movedSettled([...starts.keys()]))
}

/** True where the act would write such a shape: it then writes nothing and says why. For a move with a zone and for the commands that arrange. */
export function placeRefused(nodeIds: readonly ID[], act: ShapeAct): boolean {
  const from = otherPlaceAmong(nodeIds, act)
  if (from) useUI.getState().toast(otherPlaceSays(from, act))
  return from !== undefined
}

/** Why a pull bent nothing, and where the connector is bent: in an earlier phase, where one draws it. */
export function bendsAsideSays(from: Pick<Phase, 'name'>, drawnEarlier: boolean): string {
  return `From ${nameInRoom(from.name)} on an end of this connector stands elsewhere. ${drawnEarlier ? 'Show an earlier phase to bend it.' : 'Its route is automatic there.'}`
}

/**
 * THE ONE QUESTION of every act that would bend a connector: the phase from which on the stage sets its bend
 * points aside. It is asked of the document of the store, whichever drawing the asker holds.
 */
export function bendsAsideOf(edgeId: ID): Phase | undefined {
  const { doc } = useDoc.getState()
  return doc.edges[edgeId] && bendsAsideFrom(doc, doc.edges[edgeId])
}

/**
 * `bendsAsideOf` for several connectors: the earliest of the phases from which on the stage draws one of them
 * without the bend points of the file, so that the phase before it draws every one of them on its own route.
 */
export function bendsAsideAmong(edgeIds: readonly ID[]): Phase | undefined {
  const ranks = ranksOf(phasesOf(useDoc.getState().doc))
  const rank = (phase: Phase): number => ranks.get(phase.id) ?? 0
  let earliest: Phase | undefined
  for (const id of edgeIds) {
    const from = bendsAsideOf(id)
    if (from && (!earliest || rank(from) < rank(earliest))) earliest = from
  }
  return earliest
}

/** Why Tidy the connectors changed nothing, and where it tidies: it writes a route for every phase, and one of its connectors is not drawn on the route of the file. */
export function tidyRefusedSays(from: Pick<Phase, 'name'>): string {
  return `From ${nameInRoom(from.name)} on an end of a connector stands elsewhere. Show an earlier phase to tidy them.`
}

/** Why a pull on that connector bends nothing. Undefined where it is bent as the file has it. */
export function pullRefusedSays(edgeId: ID): string | undefined {
  const from = bendsAsideOf(edgeId)
  return from && bendsAsideSays(from, drawnBefore(useDoc.getState().doc, from.id).some(({ connectors }) => connectors.includes(edgeId)))
}

/** The press is the handle's all the same, so that it starts nothing behind the handle: it changes nothing and says why. */
function saysAtHandle(e: ThreeEvent<PointerEvent>, handleId: string, gesture: GestureKind, cursor: string, says: string): void {
  if (beginHandleDrag(e, { handleId, gesture, cursor, update: () => {}, release: () => 'cancel' })) useUI.getState().toast(says)
}

/** `placeRefused` for a handle: true where its act would write such a shape; the handle then says why. */
export function placeRefusedAtHandle(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], act: ShapeAct, handleId: string, gesture: GestureKind, cursor: string): boolean {
  const from = otherPlaceAmong(nodeIds, act)
  if (from) saysAtHandle(e, handleId, gesture, cursor, otherPlaceSays(from, act))
  return from !== undefined
}

/** True where one of those shapes is drawn as another shape than the file's: the handle resizes nothing, writes nothing and says why. */
export function resizeRefused(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], handleId: string, cursor: string): boolean {
  const { doc } = useDoc.getState()
  const from = nodeIds.map((id) => doc.nodes[id] && anotherShapeFrom(doc, doc.nodes[id])).find((phase) => phase !== undefined)
  if (!from) return false
  saysAtHandle(e, handleId, 'resize', cursor, anotherShapeSays(from))
  return true
}
