import { LAYER_TEXT_SIZE, layerTextSize } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { drawingTextSizePart } from './drawingTextSizePart'

/** The part's id in the list of Settings' parts. */
export const LAYER_TEXT_SIZE_PART_ID = 'layerTextSize'

/** The part's heading in Settings. */
export const LAYER_TEXT_SIZE_TITLE = 'Text size on layer names'

/** The part "Text size on layer names" of Settings: the size of the name of every layer beside its sheet in the 3D view. */
export const LAYER_TEXT_SIZE_PART = drawingTextSizePart({
  id: LAYER_TEXT_SIZE_PART_ID,
  title: LAYER_TEXT_SIZE_TITLE,
  usual: LAYER_TEXT_SIZE,
  shown: layerTextSize,
  write: (size) => useDoc.getState().updateSettings({ layerFontSize: size }),
  writes: 'at each step',
  on: 'layer',
})
