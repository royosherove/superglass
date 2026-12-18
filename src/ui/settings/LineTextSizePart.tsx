import { CONNECTOR_TEXT_SIZE, connectorTextSize } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { drawingTextSizePart } from './drawingTextSizePart'

/** The part's id in the list of Settings' parts. */
export const LINE_TEXT_SIZE_PART_ID = 'lineTextSize'

/** The part's heading in Settings. Whose the size is, the drawing's and not the app's, is said by the heading that the part stands behind (./tabs.ts). */
export const LINE_TEXT_SIZE_TITLE = 'Text size on lines'

/**
 * The part "Text size on lines" of Settings: the size of the text on every connector that says
 * none of its own. A connector follows it as it is drawn, so each step of the field shows at once.
 */
export const LINE_TEXT_SIZE_PART = drawingTextSizePart({
  id: LINE_TEXT_SIZE_PART_ID,
  title: LINE_TEXT_SIZE_TITLE,
  usual: CONNECTOR_TEXT_SIZE,
  shown: (settings) => connectorTextSize(undefined, settings),
  write: (size) => useDoc.getState().updateSettings({ connectorFontSize: size }),
  writes: 'at each step',
  on: 'line',
})
