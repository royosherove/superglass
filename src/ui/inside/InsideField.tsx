import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ID } from '../../model/types'
import { Field, MenuButton } from '../kit'
import { readEnd, valueWords } from './ends'
import type { EndName, Where } from './ends'
import { connectorRows, readingOptions } from './insideMenu'
import { useShapesThere } from './shapeThere'
import './inside.css'

/**
 * The field "Goes in at" (under "Ends at {shape}") or "Comes out of" (under "Starts at {shape}") of the panel's
 * "Where it attaches": which shape of the diagram inside that end's shape the connector leads to or comes
 * from. Drawn only where the end is at a shape with a diagram inside that has a shape to lead to; for every
 * other end it is nothing, and the panel is what it was. Its rows are the rows of the bar's list for that end,
 * to the last one, "Open it and show me".
 */
export function InsideField({ edgeId, end, where = 'open' }: { edgeId: ID; end: EndName; where?: Where }) {
  const doc = useDoc((s) => s.doc)
  useShapesThere()
  // Read again when the interface changes: AI factory greys what takes no part in a run.
  useUI((s) => s.appMode)
  const reading = readEnd(doc, edgeId, end, readingOptions(where))
  if (!reading) return null
  return (
    <Field label={reading.field}>
      <MenuButton className="inside-field" label={valueWords(reading)} startAtChecked items={() => connectorRows([readEnd(useDoc.getState().doc, edgeId, end, readingOptions(where)) ?? reading])} />
    </Field>
  )
}
