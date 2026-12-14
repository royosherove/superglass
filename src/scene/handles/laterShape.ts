import type { ThreeEvent } from '@react-three/fiber'
import { insideCurlyMarks } from '../../model/line'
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

/** Why the handle resized nothing, and where it does. */
export function anotherShapeSays(from: Pick<Phase, 'name'>): string {
  return `From “${insideCurlyMarks(shortName(from.name, NAME_ROOM))}” on this shape is drawn as a different shape. Show an earlier phase to resize it.`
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
