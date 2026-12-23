import { useUI } from '../../store/uiStore'
import { chooseShapePicture, shapesThatTakeAPicture } from '../../ui/canvas/shapePictureHand'
import type { CommandDef } from '../meta'
import { FILL_WITH_A_PICTURE, NO_PICTURE_HERE, NO_SHAPE_FOR_A_PICTURE, PICTURE_FILL_COMMAND, PICTURE_FILL_HINT, PICTURE_FILL_KEYWORDS } from './pictureFillWords'

/**
 * A picture on the selected shapes and zones: the one command that opens the file chooser for it (./style.ts
 * lists the command, ./pictureFillWords.ts says its words, ../../ui/canvas/shapePictureHand.ts lays the file).
 * It can run while at least one selected shape draws a picture, on its top or, a zone, on its floor; a selected
 * shape that draws none is passed by. Which shapes draw one is asked of the hand, which asks the model: this file names no kind of shape.
 * Taking the picture off again is Undo.
 */

/** Why the command is greyed: no shape is selected, or none of the selected shapes draws a picture. */
export function whyNoPictureFill(): string | undefined {
  const { nodeIds } = useUI.getState().selection
  if (nodeIds.length === 0) return NO_SHAPE_FOR_A_PICTURE
  return shapesThatTakeAPicture(nodeIds).length === 0 ? NO_PICTURE_HERE : undefined
}

export function pictureFillCommand(): CommandDef {
  return {
    id: PICTURE_FILL_COMMAND,
    title: FILL_WITH_A_PICTURE,
    group: 'Style',
    keywords: PICTURE_FILL_KEYWORDS,
    run: () => void chooseShapePicture(),
    enabled: () => whyNoPictureFill() === undefined,
    meta: { hint: PICTURE_FILL_HINT, unavailable: whyNoPictureFill },
  }
}
