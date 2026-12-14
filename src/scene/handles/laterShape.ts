import type { ThreeEvent } from '@react-three/fiber'
import { nameInMarks } from '../../api/labelSaid'
import type { ID, Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { anotherShapeFrom, otherPlaceFrom } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { shortName } from '../../ui/phases/words'
import { beginHandleDrag } from './drag'
import { zonePassengers } from './moveSet'

/*
 * A shape that the stage draws as another shape than the file's (a phase is shown from which it is another
 * shape) is not resized by its handles. A size set by hand is the shape's in every phase, and the size under
 * the handles is the other shape's: the handle says where the shape of the file is resized.
 *
 * A shape that the stage draws at a place that it says of a later phase is not resized, turned or moved there:
 * a handle, a drag and the arrow keys start from the place of the file and would write a place that the stage
 * does not show. They write nothing and say where the shape is changed.
 */

/** The room of the phase's name in the sentence, so that the whole is 120 letters at the most. */
const NAME_ROOM = 32

/**
 * The phase's name between its marks, in that room as it is said: a mark that is written out by its number takes
 * six letters, so a name that those make longer than the room is said by fewer of its letters. The cut is of the
 * name as typed: no written-out mark is cut in half, and a name with no such mark is cut as it always was.
 */
function nameInRoom(name: string): string {
  for (let room = NAME_ROOM; ; room -= 1) {
    const cut = shortName(name, room)
    const said = nameInMarks(cut)
    if (room === 1 || said.length - '“”'.length <= Math.max(NAME_ROOM, cut.length)) return said
  }
}

/** Why the handle resized nothing, and where it does. */
export function anotherShapeSays(from: Pick<Phase, 'name'>): string {
  return `From ${nameInRoom(from.name)} on this shape is drawn as a different shape. Show an earlier phase to resize it.`
}

/** What is done to a shape by its handles, by a drag and by the arrow keys. */
export type ShapeAct = 'resize' | 'turn' | 'move'

/** Why nothing was resized, turned or moved, and where it is. */
export function otherPlaceSays(from: Pick<Phase, 'name'>, act: ShapeAct): string {
  return `From ${nameInRoom(from.name)} on this shape stands in another place. Show an earlier phase to ${act} it.`
}

/**
 * THE ONE QUESTION of every act that would write a place: the phase from which on one of the shapes that the
 * act writes is drawn at a place that it says of a later phase. A move writes what rides along in a zone too.
 */
export function otherPlaceAmong(nodeIds: readonly ID[], act: ShapeAct): Phase | undefined {
  const { doc } = useDoc.getState()
  const written = act === 'move' ? [...nodeIds, ...zonePassengers(doc, nodeIds)] : nodeIds
  for (const id of written) {
    const from = doc.nodes[id] && otherPlaceFrom(doc, doc.nodes[id])
    if (from) return from
  }
  return undefined
}

/** True where the act would write such a shape: it then writes nothing and says why. For a drag and for the keys. */
export function placeRefused(nodeIds: readonly ID[], act: ShapeAct): boolean {
  const from = otherPlaceAmong(nodeIds, act)
  if (from) useUI.getState().toast(otherPlaceSays(from, act))
  return from !== undefined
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
