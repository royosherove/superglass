import { phaseForNew } from '../../commands/context'
import { comesAfter, comesAfterFirst, goneBy } from '../../model/goneByPhase'
import { movableIds } from '../../model/lineUp'
import type { ArchDocument, ID } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { zonePassengers } from './moveSet'

/*
 * WHO RIDES IN A ZONE, asked in one place: of a move made by hand (`ridersOf`, with `moveStartsIn`, `staysBehind`
 * and `ridesUnseen`) and of an act that writes no place: a copy, a cut, a duplicate and a move to another layer
 * (`ridersTaken`, `takenToLayer`). With a later phase in hand the zone is asked of the drawing that the stage
 * draws; no other file hands that drawing to the walk of a zone. The file loads no handle and no gesture, so
 * a list of layers and a clipboard may ask it.
 */

/**
 * The shapes that go along with no zone under a move made by hand: those that the phase in hand has gone
 * (`goneBy`). That phase draws them nowhere, so they stay where they are. None with no later phase in hand.
 */
export function staysBehind(): ReadonlySet<ID> {
  return goneBy(useDoc.getState().doc, phaseForNew() ?? null)
}


/**
 * Whether a later phase is in hand. A move, a carry and an arrangement then take what that phase draws, where
 * the stage draws it, and count from that phase on; with none in hand they take the shapes as the file has them.
 */
export function laterPhaseInHand(): boolean {
  return phaseForNew() !== undefined
}


/**
 * The drawing that a move or a size made by hand takes its starts from: as the stage draws it where the act
 * counts from the phase in hand on, so that what is moved, sized, lined up and routed is what is seen; the file
 * where the act is of every phase, with its layers where the view shows them (`apartOnStage`).
 */
export function moveStartsIn(fromPhaseOn: boolean): ArchDocument {
  const { doc } = useDoc.getState()
  return fromPhaseOn ? withShapesOnStage(doc) : apartOnStage(doc)
}


/**
 * The shapes that a zone carries under a move made by hand though the stage does not draw them: those that come
 * in after the phase in hand (`comesAfter`). None with no later phase in hand.
 */
export function ridesUnseen(): ReadonlySet<ID> {
  return comesAfter(useDoc.getState().doc, phaseForNew() ?? null)
}


/**
 * The shapes that come in with a later phase while the first phase holds the stage (`comesAfterFirst`). The
 * stage does not draw them, and a zone that is dragged by its body or carried to another layer takes those that
 * stand in it along, as the keys and the handle do. None while no phase or a later phase holds the stage.
 */
export function comesInLater(): ReadonlySet<ID> {
  return comesAfterFirst(useDoc.getState().doc, useUI.getState().phaseHolds?.phase ?? null)
}


/**
 * The shapes that ride along in the zones among those of a move made by hand: who stands in a zone is asked of
 * the drawing that the move starts from (`moveStartsIn`), and what the phase in hand has gone stays (`staysBehind`).
 */
export function ridersOf(nodeIds: readonly ID[], fromPhaseOn: boolean): ID[] {
  return zonePassengers(moveStartsIn(fromPhaseOn), nodeIds, staysBehind())
}


/** That drawing with no shape and no layer locked. */
function withoutLocks(doc: ArchDocument): ArchDocument {
  const open = <T extends { locked?: boolean }>(item: T): T => (item.locked ? { ...item, locked: false } : item)
  return { ...doc, layers: doc.layers.map(open), nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, open(node)])) }
}


/**
 * The shapes that go with the zones among those of an act that writes no place (a copy, a cut, a duplicate, a
 * move to another layer). With a later phase in hand they are the riders of a move (`ridersOf`): what that phase
 * draws in the zone goes, what it draws outside stays, and so does what it has gone. With none in hand, what
 * the file has in the zone. A copy takes a locked shape too: it asks with the locks `open`.
 */
export function ridersTaken(nodeIds: readonly ID[], locks: 'kept' | 'open' = 'kept'): ID[] {
  const stood = moveStartsIn(laterPhaseInHand())
  return zonePassengers(locks === 'open' ? withoutLocks(stood) : stood, nodeIds, staysBehind())
}


/**
 * The shapes that a move of those to another layer takes, whichever door asks: those that may be moved, what
 * goes with the zones among them (`ridersTaken`) and, unseen, what the phase in hand has gone and the file has
 * in those zones. A shape has one layer in every phase, so a gone shape that stayed would stand in its zone in
 * no phase.
 */
export function takenToLayer(nodeIds: readonly ID[]): ID[] {
  const { doc } = useDoc.getState()
  const named = movableIds(doc, nodeIds)
  const gone = staysBehind()
  const goneInZones = gone.size === 0 ? [] : zonePassengers(doc, named).filter((id) => gone.has(id))
  return [...named, ...ridersTaken(named), ...goneInZones]
}
