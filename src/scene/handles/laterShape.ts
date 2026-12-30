import type { ThreeEvent } from '@react-three/fiber'
import { phaseForNew, transact } from '../../commands/context'
import { isSankeyBar } from '../../geometry/sankeyBar'
import { drawnBefore, phasesOf, ranksOf } from '../../model/phases'
import { isZone } from '../../model/shapeDiffers'
import { shapesSettled } from '../../model/shapesSettled'
import type { ArchDocument, ID, Phase } from '../../model/types'
import { drawnApart } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { LAYERS_APART_SAYS } from '../../store/layersApartSays'
import { bendsAsideFrom, otherPlaceFrom } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { nameInRoom } from '../../ui/phases/words'
import { beginHandleDrag } from './drag'
import { zonePassengers } from './moveSet'

/*
 * A size made by hand (a pull on a handle that sizes shapes, Make taller, Make shorter, Make the same size, the
 * fields of a size) starts from the drawing as the stage draws it and counts from the phase in hand on
 * (`sizedApart`, `sizesFromPhaseOn`), of a zone as of any shape. A bar of a Sankey is one in every phase: its
 * Sankey lays its width, its depth and its place. A turn is of every phase, about the middle where the stage
 * draws the shape.
 *
 * A move made by hand (a drag, the arrow keys, the arrows and the square of the handle) starts from the drawing
 * as the stage draws it and counts from the phase in hand on (`movesFromPhaseOn`), and so do Align and Space
 * evenly. With a later phase in hand a zone moves so too and carries what that phase draws in it and what comes
 * in after it (`ridersOf`, `staysBehind`, `ridesUnseen`, asked in ./ridersInZone.ts); with the first phase shown
 * it carries what comes in with a later phase too (`comesInLater`). Arrange the shapes and
 * Arrange this layer plan on the drawing as the stage draws it and write their places from that phase on
 * (`laterPhaseInHand`, `placedFromPhaseOn`). What is of every phase is refused where it would write a shape that
 * stands elsewhere: a move, Align or Space evenly that takes a zone along while no later phase is in hand.
 *
 * A connector of which an end stands elsewhere is drawn there on the route that is worked out, without the
 * bend points of the file: a pull on its line bends nothing and says where it is bent. Every command that would
 * take or write the bend points of the file asks the same question (`bendsAsideOf`, `bendsAsideAmong`): the
 * bend points that are not seen stay, and Tidy the connectors writes nothing and says which phase to show.
 */

/** What would write the place of a shape for every phase: a frame round several shapes with a bar of a Sankey among them, and a move, Align or Space evenly that takes a zone along with no later phase in hand. */
/** Who rides in a zone and what a move starts from: asked in ./ridersInZone.ts and handed on to the handles and the gestures. */
export { comesInLater, laterPhaseInHand, moveStartsIn, ridersOf, ridesUnseen, staysBehind } from './ridersInZone'

export type ShapeAct = 'resize' | 'move' | 'arrange'

/** The acts that write what rides along in a zone too. */
const WRITES_RIDERS: readonly ShapeAct[] = ['move', 'arrange']

/** Why nothing was resized, moved or arranged, and where it is. */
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
 * whether it counts from the phase in hand on. It does where no zone is among the shapes that move, and for a
 * zone where a later phase is in hand (`phaseForNew`). With none in hand a move that takes a zone along carries
 * what the file has in it and is of every phase. What rides along can be a zone only where a zone carries it,
 * so the shapes that the act names answer for all.
 */
export function movesFromPhaseOn(nodeIds: readonly ID[]): boolean {
  const { doc } = useDoc.getState()
  return phaseForNew() !== undefined || !nodeIds.some((id) => doc.nodes[id] && isZone(doc.nodes[id]))
}

/** Those shapes in two lists: the bars of a Sankey among them, and the rest in their order. */
function barsApart(nodeIds: readonly ID[]): { bars: ID[]; rest: ID[] } {
  const { doc } = useDoc.getState()
  const bars = nodeIds.filter((id) => isSankeyBar(doc, id))
  return { bars, rest: bars.length === 0 ? [...nodeIds] : nodeIds.filter((id) => !bars.includes(id)) }
}

/** The shapes of one write of a size made by hand, and whether the write counts from the phase in hand on. */
export interface SizedPart {
  ids: ID[]
  fromPhaseOn: boolean
}

/**
 * THE ONE QUESTION of a size made by hand that is written shape by shape (the handle of the height, Make taller,
 * Make shorter, the fields of a size): those shapes in the parts that are written apart. The size of a bar of a
 * Sankey is of every phase, that of every other shape counts from the phase in hand on. A part with no shape is
 * left out.
 */
export function sizedApart(nodeIds: readonly ID[]): SizedPart[] {
  const { bars, rest } = barsApart(nodeIds)
  return [{ ids: rest, fromPhaseOn: true }, { ids: bars, fromPhaseOn: false }].filter(({ ids }) => ids.length > 0)
}

/**
 * `sizedApart` for a size that is written of all those shapes at once, with their places (a handle of the frame
 * of a shape or of several, Make the same size): it counts from the phase in hand on where no bar of a Sankey
 * is among them, and is of every phase where one is.
 */
export function sizesFromPhaseOn(nodeIds: readonly ID[]): boolean {
  return barsApart(nodeIds).bars.length === 0
}

/**
 * The recipe that ends a move or a size which counted from the phase in hand on: each such shape is held to what
 * a file is held to (the model's `shapesSettled`), so an entry of a later phase that says the place where the
 * shape now stands, or the size that it now has, goes, as it would when the file is read. A shape that says
 * nothing of later phases is left.
 */
export const movedSettled = shapesSettled

/**
 * Writes places that count from the phase in hand on, in one step of Undo: `place` runs on the drawing as that
 * phase draws it and is written through the one writer, `then` writes what follows from where the shapes then
 * stand, and each of those shapes is last held to what a file is held to (`movedSettled`). Answers what `then` answers.
 */
export function placedFromPhaseOn<Said>(nodeIds: readonly ID[], place: (draft: ArchDocument) => void, then: () => Said): Said {
  return transact(() => {
    useDoc.getState().apply(place, { fromPhaseOn: true })
    const said = then()
    useDoc.getState().apply(movedSettled(nodeIds))
    return said
  })
}

/** `movedSettled` at the end of a drag of the shapes of `starts`, inside its step of Undo. Nothing for a move of every phase. */
export function settleDragged(fromPhaseOn: boolean, starts: ReadonlyMap<ID, unknown>): void {
  if (fromPhaseOn) useDoc.getState().apply(movedSettled([...starts.keys()]))
}

/** `movedSettled` for each part of a size made by hand that counted from the phase in hand on, as a write of the store or of a run of presses lays it. */
export function settleSized(parts: readonly SizedPart[], write: (recipe: (draft: ArchDocument) => void) => void = (recipe) => useDoc.getState().apply(recipe)): void {
  for (const { ids, fromPhaseOn } of parts) if (fromPhaseOn) write(movedSettled(ids))
}

/** True where the act would write such a shape: it then writes nothing and says why. For a move, Align or Space evenly of every phase that takes a zone along. */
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

/**
 * True where a handle or a drag would write places while the flat view draws the layers apart: it then writes
 * nothing. The store refuses such a change by itself (`apply`); a hand asks here first, so that nothing follows it.
 */
export function apartRefused(): boolean {
  const apart = drawnApart(useDoc.getState().doc)
  if (apart) useUI.getState().toast(LAYERS_APART_SAYS)
  return apart
}

/** `apartRefused` for a handle: the press is the handle's all the same, and starts nothing behind it. */
export function apartRefusedAtHandle(e: ThreeEvent<PointerEvent>, handleId: string, gesture: GestureKind, cursor: string): boolean {
  const apart = drawnApart(useDoc.getState().doc)
  if (apart) saysAtHandle(e, handleId, gesture, cursor, LAYERS_APART_SAYS)
  return apart
}

/** `placeRefused` for a handle: true where its act would write such a shape; the handle then says why. */
export function placeRefusedAtHandle(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], act: ShapeAct, handleId: string, gesture: GestureKind, cursor: string): boolean {
  const from = otherPlaceAmong(nodeIds, act)
  if (from) saysAtHandle(e, handleId, gesture, cursor, otherPlaceSays(from, act))
  return from !== undefined
}

