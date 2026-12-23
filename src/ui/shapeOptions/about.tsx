import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { EdgeItem, NodeItem } from '../../model/types'
import { nameInHand } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { allBands } from '../inspector/bands'
import { ConnectorPartBody } from '../inspector/ConnectorPartBody'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import type { ConnectorSelection } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import { PartBody } from '../inspector/PartBody'
import type { PartSelection } from '../inspector/shapeParts'
import { selectionDetail, selectionHint } from '../inspector/summary'
import type { Subject } from './store'
import { CONNECTOR_HEAD_PARTS, connectorTabsShown, HEAD_PARTS, tabsShown } from './tabs'
import type { ShownTab, TabId } from './tabs'
import { connectorOptionsTitle, optionsTitle } from './words'

/**
 * WHAT THE DIALOG IS ABOUT, SAID ONE WAY FOR SHAPES AND FOR A CONNECTOR: its title, the name over the tabs, the
 * tabs with their parts. The shapes' come from the list of what a shape has (src/ui/inspector/shapeParts.tsx), a
 * connector's from the list of what a connector has (connectorParts.tsx), each part through that list's one way
 * of mounting it; the dialog itself (ShapeOptionsDialog.tsx) knows neither list and writes no field.
 */

/** A tab as the dialog draws it: its parts, each with the list's title to wear where it does not stand alone, and its fields. */
interface DrawnTab {
  id: TabId
  title: string
  parts: Array<{ id: string; heading: string | null; body: ReactNode }>
}

export interface About {
  /** Everything it opened for is still in the drawing. */
  whole: boolean
  title: string
  /** What the thing is, in a line under the title; none where nothing says it. */
  description: string | undefined
  /** The parts over the tabs, always in sight. */
  head: ReactNode
  /** The part whose field is the name: the keyboard is in it at opening, and Enter in it closes. */
  named: string
  tabs: DrawnTab[]
}

const NO_NODES: NodeItem[] = []
const NO_EDGES: EdgeItem[] = []

function drawn<Part extends string>(tabs: Array<ShownTab<Part>>, body: (part: Part) => ReactNode): DrawnTab[] {
  return tabs.map(({ id, title, parts }) => ({ id, title, parts: parts.map((part) => ({ ...part, body: body(part.id) })) }))
}

export function useAbout({ of, ids }: Subject): About {
  const doc = useDoc((s) => s.doc)
  const factory = useUI((s) => s.appMode === 'factory')
  const nodes = useMemo<NodeItem[]>(() => (of === 'shapes' ? ids.map((id) => doc.nodes[id]).filter(Boolean) : NO_NODES), [of, ids, doc.nodes])
  const edges = useMemo<EdgeItem[]>(() => (of === 'connector' ? ids.map((id) => doc.edges[id]).filter(Boolean) : NO_EDGES), [of, ids, doc.edges])
  const shapes = useMemo<PartSelection>(() => ({ nodes, ids: [...ids], factory, together: false }), [nodes, ids, factory])
  const connector = useMemo<ConnectorSelection>(() => ({ edges, ids: [...ids], factory, together: false }), [edges, ids, factory])
  // (While they are, the dialog is drawn for them to the last: what is typed in a field is theirs, also in the
  // moment in which the selection has become another.)
  const whole = nodes.length + edges.length === ids.length
  // Asked at every change of the store, as the Name field asks: the phase in hand is not of the drawing.
  const named = useDoc(() => (of === 'shapes' && ids.length === 1 ? nameInHand(ids[0]) : null))
  if (of === 'connector') {
    return {
      whole,
      title: connectorOptionsTitle(edges, allBands(doc, edges)),
      description: selectionDetail(NO_NODES, edges, doc.nodes, '') || undefined,
      head: CONNECTOR_HEAD_PARTS.map((part) => <ConnectorPartBody key={part} part={part} selection={connector} view="dialog" />),
      named: CONNECTOR_PART.label,
      tabs: whole ? drawn(connectorTabsShown(connector, doc), (part) => <ConnectorPartBody part={part} selection={connector} view="dialog" />) : [],
    }
  }
  return {
    whole,
    title: optionsTitle(nodes, named),
    description: (factory && selectionHint(nodes, NO_EDGES)) || undefined,
    head: HEAD_PARTS.map((part) => <PartBody key={part} part={part} selection={shapes} view="dialog" />),
    named: PART.name,
    tabs: whole ? drawn(tabsShown(shapes, doc), (part) => <PartBody part={part} selection={shapes} view="dialog" />) : [],
  }
}
