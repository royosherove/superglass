import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ID } from '../../model/types'
import { DiagramGlyph } from '../inspector/glyphs'
import { MenuButton } from '../kit'
import type { Side } from '../kit'
import { holdsWords, readEnds } from './ends'
import { graphNow } from './graphDoor'
import { connectorRows, readingOptions } from './insideMenu'
import { useShapesThere } from './shapeThere'
import './inside.css'

/**
 * The one button this feature adds to the bar by a selected connector, with the glyph of the chip a shape
 * with a diagram inside wears. Its tooltip says what holds ("Goes in at PR event", "Goes in where the app
 * chooses: PR event", "Comes out of All green?", or what a run does at a starting end with nothing said);
 * pressed, it shows the list. Shown only for ONE connector with an end at a shape that has a diagram inside:
 * for every other connector it is nothing, and the bar is what it was.
 */
export function InsideButton({ edgeId, away }: { edgeId: ID | null; away?: Side }) {
  const doc = useDoc((s) => s.doc)
  useShapesThere()
  const factory = useUI((s) => s.appMode === 'factory')
  // What the app chooses is read from the graph the runtime already holds: the drawing is not read again for a tooltip.
  const readings = edgeId === null ? [] : readEnds(doc, edgeId, factory ? { ...readingOptions('open'), graph: graphNow() } : readingOptions('open'))
  if (edgeId === null || readings.length === 0) return null
  return (
    <MenuButton
      className="inside-button"
      icon={<DiagramGlyph />}
      label={readings.map(holdsWords).join('. ')}
      startAtChecked
      tooltipSide={away}
      items={() => connectorRows(readEnds(useDoc.getState().doc, edgeId, readingOptions('open')))}
    />
  )
}
