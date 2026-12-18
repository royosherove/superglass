import type { ComponentType } from 'react'
import { decisionsOf } from '../../model/decisions'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { decisionsAboutItems } from '../decisions/about'
import { foldTitle } from '../decisions/words'
import { SECTION } from '../explain/words'
import { hasSheet } from '../sankeySheet/rows'
import { BandAmounts } from '../sankeySheet/SankeySheet'
import { AMOUNTS } from '../sankeySheet/words'
import { allBands } from './bands'
import { DecisionsBody, Ends, ExplainBody, Flow, LineLabel, LineLook, RunBody } from './connectorBodies'
import type { ConnectorBodyProps } from './connectorBodies'
import { drawnBy, PART_TITLE } from './partNames'
import type { PartView } from './partNames'

/**
 * EVERYTHING A CONNECTOR HAS, AS ONE LIST OF PARTS, by the form of the list of what a shape has (shapeParts.tsx).
 * The right bar and the dialog of a connector's options are two views of it: each asks the list which parts are
 * there for the selected connectors, what each is called and what its fields are, and draws its own frame round
 * them, each part's fields through `ConnectorPartBody` (ConnectorPartBody.tsx). So a field that is added to a part, or a part that is
 * added here, is in both views or in neither (connectorParts.test.tsx holds the two equal), but for a part that
 * names its one view (`only`): the amounts of a band of a Sankey, which the dialog alone draws.
 */

/** Each part's id, as `data-part` says it on the element round the part's fields. In the right bar's order. */
export const CONNECTOR_PART = {
  explain: 'explain',
  decisions: 'decisions',
  run: 'run',
  label: 'label',
  line: 'line',
  ends: 'ends',
  flow: 'flow',
  amounts: 'amounts',
} as const

export type ConnectorPartId = keyof typeof CONNECTOR_PART

/** The right bar's title over where the two ends attach, which both views show. */
export const ENDS_TITLE = 'Where it attaches'

/** What both views know of the selection the parts are about. */
export interface ConnectorSelection {
  /** The selected connectors, and their ids in the same order. */
  edges: EdgeItem[]
  ids: ID[]
  /** The interface is AI factory. */
  factory: boolean
  /** A shape is selected too: then only what is worth saying of many things at once is there. */
  together: boolean
}

interface ConnectorPart {
  id: ConnectorPartId
  /** The right bar's word for it, which both views show over it: for the decisions with how many there are. */
  title: string | ((selection: ConnectorSelection, doc: ArchDocument) => string)
  /** THE ONE PLACE that says for which connectors and in which interface the part is there. */
  shows: (selection: ConnectorSelection, doc: ArchDocument) => boolean
  /** Its fields with no frame: no title, no fold, no panel round them (connectorBodies.tsx). */
  Body: ComponentType<ConnectorBodyProps>
  /** The one view that draws it, where the other does not. */
  only?: PartView
}

/** The decisions are counted for connectors alone. */
const NO_NODE_IDS: readonly ID[] = []

/** Connectors alone are selected. */
const alone = (selection: ConnectorSelection): boolean => !selection.together
const inFactory = (selection: ConnectorSelection): boolean => selection.factory

/** The parts, in the right bar's order (the decisions where they stand when the selection has one). */
export const CONNECTOR_PARTS: readonly ConnectorPart[] = [
  { id: CONNECTOR_PART.explain, title: SECTION, shows: () => true, Body: ExplainBody },
  {
    id: CONNECTOR_PART.decisions,
    title: (selection, doc) => foldTitle(decisionsAboutItems(doc, NO_NODE_IDS, selection.ids).length),
    // Basic stays as it is until the drawing has a decision.
    shows: (selection, doc) => selection.factory || decisionsOf(doc).length > 0,
    Body: DecisionsBody,
  },
  { id: CONNECTOR_PART.run, title: PART_TITLE.run, shows: inFactory, Body: RunBody },
  // A band of a Sankey draws no text: its name and its amount stand beside its bars.
  { id: CONNECTOR_PART.label, title: PART_TITLE.colours, shows: (selection, doc) => alone(selection) && !allBands(doc, selection.edges), Body: LineLabel },
  { id: CONNECTOR_PART.line, title: PART_TITLE.colours, shows: alone, Body: LineLook },
  { id: CONNECTOR_PART.ends, title: ENDS_TITLE, shows: alone, Body: Ends },
  // AI factory has no trace of the data flow, as Basic has none of a run.
  { id: CONNECTOR_PART.flow, title: PART_TITLE.flow, shows: (selection) => alone(selection) && !selection.factory, Body: Flow },
  // A sheet is the size of the dialog: the right bar keeps to what it showed of a band.
  { id: CONNECTOR_PART.amounts, title: AMOUNTS, shows: (selection, doc) => alone(selection) && selection.ids.length === 1 && hasSheet(doc, { of: 'band', id: selection.ids[0] }), Body: BandAmounts, only: 'dialog' },
]

/** The parts that a view draws for the selection, by id, in the list's order; none where no connector is selected. */
export function connectorPartsShown(selection: ConnectorSelection, doc: ArchDocument, view: PartView = 'bar'): ConnectorPartId[] {
  if (selection.edges.length === 0) return []
  return CONNECTOR_PARTS.filter((part) => drawnBy(view, part.only) && part.shows(selection, doc)).map((part) => part.id)
}

/** What a part is called for this selection. */
export function connectorPartTitle(id: ConnectorPartId, selection: ConnectorSelection, doc: ArchDocument): string {
  const title = CONNECTOR_PARTS.find((part) => part.id === id)?.title ?? ''
  return typeof title === 'string' ? title : title(selection, doc)
}
