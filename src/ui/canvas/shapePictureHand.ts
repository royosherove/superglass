import { pickFiles } from '../../commands/images'
import { shapePictureWords } from '../../files/words'
import { wearsPicture, withShapePicture } from '../../model/pictureFill'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { layPicture, storedForDrawing } from './canvasPicture'

/**
 * A picture on shapes and zones as a person's hand lays it: one file chosen from their computer repeats on the
 * top of every selected shape, and on the floor of every selected zone, that draws a picture. The file goes the
 * way of the canvas picture (./canvasPicture.ts: the door of a picture that a person gives, then one entry of
 * the table), and the two words of each shape are written by `withShapePicture` (src/model/pictureFill.ts)
 * alone, all in the step that lays the entry: one Undo takes the picture off every shape. Which kinds draw one
 * is the one question that the stage asks of the model (`wearsPicture`).
 */

/** Of these shapes, the ones that stand in the open drawing and draw a picture: a plain shape on its top, a zone on its floor. */
export function shapesThatTakeAPicture(ids: readonly ID[]): ID[] {
  const { nodes } = useDoc.getState().doc
  return ids.filter((id) => Object.hasOwn(nodes, id) && wearsPicture(nodes[id].kind))
}

/**
 * Where a press asks for a picture on shapes: the drawing that has the stage, and which of its diagrams (null:
 * the main one). An id names one shape within its diagram only, so the shapes of a press are found again in
 * that diagram and in no other.
 */
export interface Pressed {
  drawing: ID
  diagram: ID | null
}

const diagramOnStage = (): ID | null => useDoc.getState().doc.openDiagramId ?? null

/** The drawing and the diagram that have the stage now: what a press takes before anything is awaited. */
export const pressedNow = (): Pressed => ({ drawing: useDoc.getState().doc.id, diagram: diagramOnStage() })

/** Says why nothing was laid, and answers that nothing was. */
function notLaid(sentence: string): false {
  useUI.getState().toast(sentence, 'error')
  return false
}

/**
 * Lays a picture file on the shapes and zones that were asked for (`ids`, where `asked` says): those of them
 * that still stand and still draw a picture once the store has answered. Each keeps the width of a tile that it
 * had, and nothing else of its style moves. False where nothing was laid, after the reason was said by the name
 * of the file: on the way into the drawing (`storedForDrawing`, `layPicture`), or here where another diagram of
 * the drawing has the stage by then, or none of the shapes is left.
 */
export async function shapePictureFromFile(file: File, ids: readonly ID[], asked: Pressed): Promise<boolean> {
  const stored = await storedForDrawing(file, asked.drawing, shapePictureWords.otherDrawing)
  if (stored === null) return false
  if (diagramOnStage() !== asked.diagram) return notLaid(shapePictureWords.otherDiagram(file.name))
  const left = shapesThatTakeAPicture(ids)
  if (left.length === 0) return notLaid(shapePictureWords.shapesGone(file.name))
  return layPicture(stored, file.name, (draft, picture) => {
    for (const id of left) draft.nodes[id].style = withShapePicture(draft.nodes[id].style, picture)
  })
}

/**
 * Opens the file chooser of the system for one picture, and lays the file that is chosen on the selected shapes
 * that draw one. The shapes, their drawing and their diagram are those of the press: nothing is awaited before
 * the chooser opens. With no such shape selected nothing opens and nothing is written.
 */
export async function chooseShapePicture(): Promise<void> {
  const ids = shapesThatTakeAPicture(useUI.getState().selection.nodeIds)
  if (ids.length === 0) return
  const asked = pressedNow()
  const [file] = await pickFiles('image/*', false)
  if (file !== undefined) await shapePictureFromFile(file, ids, asked)
}
