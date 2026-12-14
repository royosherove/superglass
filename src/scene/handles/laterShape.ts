import type { ThreeEvent } from '@react-three/fiber'
import { nameInMarks } from '../../api/labelSaid'
import type { ID, Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { anotherShapeFrom } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { shortName } from '../../ui/phases/words'
import { beginHandleDrag } from './drag'

/*
 * A shape that the stage draws as another shape than the file's (a phase is shown from which it is another
 * shape) is not resized by its handles. A size set by hand is the shape's in every phase, and the size under
 * the handles is the other shape's: the handle says where the shape of the file is resized.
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

/**
 * True where one of those shapes is drawn as another shape than the file's. The press is the handle's all the
 * same, so that it starts nothing behind the handle: it resizes nothing, writes nothing and says why.
 */
export function resizeRefused(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], handleId: string, cursor: string): boolean {
  const { doc } = useDoc.getState()
  const from = nodeIds.map((id) => doc.nodes[id] && anotherShapeFrom(doc, doc.nodes[id])).find((phase) => phase !== undefined)
  if (!from) return false
  if (beginHandleDrag(e, { handleId, gesture: 'resize', cursor, update: () => {}, release: () => 'cancel' })) useUI.getState().toast(anotherShapeSays(from))
  return true
}
