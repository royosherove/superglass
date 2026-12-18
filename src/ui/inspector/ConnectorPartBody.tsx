import { useDoc } from '../../store/docStore'
import { CONNECTOR_PARTS, connectorPartsShown } from './connectorParts'
import type { ConnectorPartId, ConnectorSelection } from './connectorParts'
import { PART_MARK } from './partNames'
import type { PartView } from './partNames'

interface ConnectorPartBodyProps {
  part: ConnectorPartId
  selection: ConnectorSelection
  /** The right bar unless said otherwise. */
  view?: PartView
}

/**
 * THE ONE WAY a view mounts the fields of a part of what a connector has: nothing where the list says the part is
 * not there for the selection; else the fields inside an element that says which part they are (`data-part`) and
 * takes no box. The fields are keyed by the ids: they are never reused for other connectors, and a draft belongs
 * to the connectors it was typed for.
 */
export function ConnectorPartBody({ part, selection, view = 'bar' }: ConnectorPartBodyProps) {
  // Drawn again only when the part comes or goes.
  const shown = useDoc((s) => connectorPartsShown(selection, s.doc, view).includes(part))
  const Body = CONNECTOR_PARTS.find((each) => each.id === part)?.Body
  if (!shown || !Body) return null
  return (
    <div data-part={part} style={PART_MARK}>
      <Body key={selection.ids.join(' ')} edges={selection.edges} ids={selection.ids} view={view} factory={selection.factory} />
    </div>
  )
}
