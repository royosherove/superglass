import { useId } from 'react'
import { trailOf } from '../../model/diagrams'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ID } from '../../model/types'
import { cx, Field, MenuButton } from '../kit'
import { nameOf, readEnd, waysOf } from './ends'
import type { Way } from './ends'
import { connectorRows, readingOptions } from './insideMenu'
import { shapeThere, useShapesThere } from './shapeThere'
import { WAYS_HEADING } from './words'
import './inside.css'

interface WaysListProps {
  /** The shape with a diagram inside, in the open diagram: the list of its panel's "Diagram inside". */
  nodeId?: ID
  /**
   * The panel with nothing selected, while a diagram inside is open: the list for the shape the person came
   * through, whose connectors lie in the diagram above. Drawn only then.
   */
  through?: boolean
}

/**
 * "Ways in and out": one row for each connector of a shape with a diagram inside, named for the shape at its
 * other end ("from Source control", "to Coding agent · failed", "calls LLM gateway", "uses Cloud computers"),
 * each with the field that says where it goes in or comes out. The one place that shows them all without
 * opening the diagram; and, with the diagram open and nothing selected, what says where work comes in.
 */
export function WaysList({ nodeId, through = false }: WaysListProps) {
  const doc = useDoc((s) => s.doc)
  useShapesThere()
  useUI((s) => s.appMode)
  const heading = useId()
  const where = through ? 'above' : 'open'
  const trail = trailOf(doc)
  const shapeId = through ? trail[trail.length - 1]?.viaNodeId : nodeId
  if (!shapeId) return null
  const ways = waysOf(doc, shapeId, readingOptions(where))
  if (ways.length === 0) return null
  const shape = through ? trail[trail.length - 1]?.nodes[shapeId] : doc.nodes[shapeId]
  return (
    <div className={cx('inside-ways', through && 'inside-ways--through')} role="group" aria-labelledby={heading} data-testid="inside-ways">
      <p id={heading} className="insp-subhead">
        {through && shape ? `${WAYS_HEADING} of ${nameOf(shapeThere(doc, shape))}` : WAYS_HEADING}
      </p>
      {ways.map((way) => (
        <WayRow key={`${way.edge.id}.${way.end}`} way={way} />
      ))}
    </div>
  )
}

/** What the closed field of a row says: the full words, since the row is named for the other shape. */
function rowWords(way: Way): string {
  return way.reading.said ? `${way.reading.field} ${way.reading.said.name}` : way.reading.nothingSaid
}

function WayRow({ way }: { way: Way }) {
  const { edge, end, reading } = way
  return (
    <Field label={way.name} stack>
      <MenuButton
        className="inside-field"
        label={rowWords(way)}
        startAtChecked
        // The rows of the bar's list for this end: at the outer shape the last is "Open it and show me".
        items={() => connectorRows([readEnd(useDoc.getState().doc, edge.id, end, readingOptions(reading.where)) ?? reading])}
      />
    </Field>
  )
}
