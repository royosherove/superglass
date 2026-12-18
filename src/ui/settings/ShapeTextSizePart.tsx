import { SHAPE_TEXT_SIZE, shapeTextSize } from '../../model/textSize'
import type { TextSizeBound } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { drawingTextSizePart } from './drawingTextSizePart'

/** The part's id in the list of Settings' parts. */
export const SHAPE_TEXT_SIZE_PART_ID = 'shapeTextSize'

/** The part's heading in Settings. Whose the size is, the drawing's and not the app's, is said by the heading that the part stands behind (./tabs.ts). */
export const SHAPE_TEXT_SIZE_TITLE = 'Text size on shapes'

/** Said under the field: what the number stands for, and what another number does to every text, one sized by hand too. */
export const SHAPE_TEXT_SIZE_SAYS = `${SHAPE_TEXT_SIZE} is the usual size. Another number makes every text on shapes larger or smaller by the same share.`

/**
 * Said where the drawing does not take a number: with it some text would come to the least or the most a size
 * may be and lose its share to the others. It names the number that stands, which the field shows again, and
 * names it as a number whatever the drawing holds in memory.
 */
export function shapeTextSizeStays(met: TextSizeBound, stands: number): string {
  return `That size would make some text too ${met === 'least' ? 'small' : 'large'} to keep its proportions. Try a number nearer to ${Number(stands)}.`
}

/** Writes the number into the drawing, or says why the drawing does not take it. */
function write(size: number): void {
  const stands = shapeTextSize(useDoc.getState().doc.settings)
  const met = useDoc.getState().setShapeTextSize(size)
  if (met) useUI.getState().toast(shapeTextSizeStays(met, stands), 'error')
}

/**
 * The part "Text size on shapes" of Settings: one number for the whole drawing. Each shape
 * says its own size, so a change of the number resizes them all, and each writing must be one change from
 * the number that the drawing said: the field writes on Enter or as it is left, never at a step of an arrow key.
 * A number that the drawing does not take is said in one sentence, and the field shows the number that stands.
 */
export const SHAPE_TEXT_SIZE_PART = drawingTextSizePart({
  id: SHAPE_TEXT_SIZE_PART_ID,
  title: SHAPE_TEXT_SIZE_TITLE,
  usual: SHAPE_TEXT_SIZE,
  shown: shapeTextSize,
  write: (size) => write(size ?? SHAPE_TEXT_SIZE),
  writes: 'when left',
  sentence: SHAPE_TEXT_SIZE_SAYS,
  on: 'shape',
})
