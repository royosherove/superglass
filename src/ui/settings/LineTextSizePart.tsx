import { CONNECTOR_TEXT_SIZE, connectorTextSize } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { TextSizeField } from '../inspector/TextSizeField'
import type { SettingsPart } from './part'

/** The part's id in the list of Settings' parts. */
export const LINE_TEXT_SIZE_PART_ID = 'lineTextSize'

/** The part's heading in Settings, which says whose the size is: the drawing's, not the app's. */
export const LINE_TEXT_SIZE_TITLE = 'Text size on lines in this drawing'

/** The size that the drawing says for the text on its connectors; undefined where it says none. */
const said = (): number | undefined => useDoc.getState().doc.settings.connectorFontSize

/**
 * Writes the size into the drawing, as one step of Undo. The usual size says nothing again: the drawing then
 * keeps no such property. Nothing is written where the drawing says that already.
 */
function setLineTextSize(size: number | undefined): void {
  const next = size === CONNECTOR_TEXT_SIZE ? undefined : size
  if (next !== said()) useDoc.getState().updateSettings({ connectorFontSize: next })
}

/** The size of the text on every connector that says none of its own: the field that sizes the name of a shape, beside the heading. */
function LineTextSize() {
  const size = useDoc((s) => connectorTextSize(undefined, s.doc.settings))
  return (
    <div className="settings__line-text-size">
      <TextSizeField label={LINE_TEXT_SIZE_TITLE} value={size} onChange={setLineTextSize} />
    </div>
  )
}

/** The part is its heading's line: it has no rows. */
function NoRows() {
  return null
}

/**
 * The part "Text size on lines in this drawing" of Settings. Unlike its neighbours it is no choice of the
 * person that the browser keeps: it writes the drawing, and is kept in the drawing's file.
 */
export const LINE_TEXT_SIZE_PART: SettingsPart = {
  id: LINE_TEXT_SIZE_PART_ID,
  title: LINE_TEXT_SIZE_TITLE,
  Beside: LineTextSize,
  Body: NoRows,
  atDefaults: () => said() === undefined,
  reset: () => setLineTextSize(undefined),
  onChange: (reader) =>
    useDoc.subscribe((now, before) => {
      if (now.doc.settings.connectorFontSize !== before.doc.settings.connectorFontSize) reader()
    }),
}
