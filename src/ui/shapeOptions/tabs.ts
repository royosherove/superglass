import type { ArchDocument } from '../../model/types'
import { CONNECTOR_PART, connectorPartsShown, connectorPartTitle } from '../inspector/connectorParts'
import type { ConnectorPartId, ConnectorSelection } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import type { PartId } from '../inspector/partNames'
import { partsShown, partTitle } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'
import { PLACE } from './words'

/**
 * THE DIALOG'S TABS, AS A TABLE OVER THE LIST OF WHAT A SHAPE HAS (src/ui/inspector/shapeParts.tsx) and one over
 * the list of what a connector has (connectorParts.tsx). A table says only which parts stand together; which part
 * is there for which selection, what it is called and its fields are the list's. A part of a list that is in no
 * row here is drawn by nobody: tabs.test.ts holds every part of both lists in one row.
 */

/** The parts that stand over the tabs, always in sight: a shape's name, a connector's text. */
export const HEAD_PARTS: readonly PartId[] = [PART.name]
export const CONNECTOR_HEAD_PARTS: readonly ConnectorPartId[] = [CONNECTOR_PART.label]

interface TabRow<Part extends string> {
  id: string
  parts: readonly Part[]
  /** The part the tab is called after while that part is there; else it is called after the first that is. */
  named?: Part
  /** A word of the dialog's own, where the list has no one word for the parts of the row. */
  title?: string
}

/** The amounts of a bar of a Sankey come first: they are what its options are opened for. */
const TABS = [
  { id: 'amounts', parts: [PART.amounts] },
  { id: 'needs', parts: [PART.needs] },
  { id: 'run', parts: [PART.run] },
  { id: 'about', parts: [PART.explain, PART.about], named: PART.about },
  { id: 'decisions', parts: [PART.decisions] },
  { id: 'look', parts: [PART.colours] },
  { id: 'inside', parts: [PART.linked, PART.inside] },
  { id: 'place', parts: [PART.geometry, PART.placement], title: PLACE },
  { id: 'file', parts: [PART.file] },
  { id: 'flow', parts: [PART.flow] },
] as const satisfies ReadonlyArray<TabRow<PartId>>

/** A connector's, in the same order: the amount of a band, what it is in a run, what is said of it, how it looks, where it attaches. */
const CONNECTOR_TABS = [
  { id: 'amounts', parts: [CONNECTOR_PART.amounts] },
  { id: 'run', parts: [CONNECTOR_PART.run] },
  { id: 'about', parts: [CONNECTOR_PART.explain] },
  { id: 'decisions', parts: [CONNECTOR_PART.decisions] },
  { id: 'look', parts: [CONNECTOR_PART.line] },
  { id: 'ends', parts: [CONNECTOR_PART.ends] },
  { id: 'flow', parts: [CONNECTOR_PART.flow] },
] as const satisfies ReadonlyArray<TabRow<ConnectorPartId>>

export type TabId = (typeof TABS)[number]['id'] | (typeof CONNECTOR_TABS)[number]['id']

/** The tables, for what must name every row of them. */
export const OPTION_TABS: ReadonlyArray<TabRow<PartId> & { id: TabId }> = TABS
export const CONNECTOR_OPTION_TABS: ReadonlyArray<TabRow<ConnectorPartId> & { id: TabId }> = CONNECTOR_TABS

/** A tab as the dialog draws it for a selection. */
export interface ShownTab<Part extends string> {
  id: TabId
  title: string
  /** Its parts that are there, each with the list's title to wear as a heading: none where it stands alone. */
  parts: Array<{ id: Part; heading: string | null }>
}

/** The tabs of a table that are there: a tab is there when one of its parts is, and its title is the list's. */
function tabsOver<Part extends string>(rows: ReadonlyArray<TabRow<Part> & { id: TabId }>, there: readonly Part[], titleOf: (part: Part) => string): Array<ShownTab<Part>> {
  return rows.flatMap((row) => {
    const ids = row.parts.filter((part) => there.includes(part))
    if (ids.length === 0) return []
    const titles = ids.map(titleOf)
    const named = row.named !== undefined && ids.includes(row.named) ? titles[ids.indexOf(row.named)] : titles[0]
    return [{ id: row.id, title: row.title ?? named, parts: ids.map((id, at) => ({ id, heading: ids.length > 1 ? titles[at] : null })) }]
  })
}

/** The tabs that are there for the selected shapes. */
export function tabsShown(selection: PartSelection, doc: ArchDocument): Array<ShownTab<PartId>> {
  return tabsOver(OPTION_TABS, partsShown(selection, doc, 'dialog'), (part) => partTitle(part, selection, doc))
}

/** The tabs that are there for the selected connector. */
export function connectorTabsShown(selection: ConnectorSelection, doc: ArchDocument): Array<ShownTab<ConnectorPartId>> {
  return tabsOver(CONNECTOR_OPTION_TABS, connectorPartsShown(selection, doc, 'dialog'), (part) => connectorPartTitle(part, selection, doc))
}

/** The tab that holds a part of what a shape has. */
export function tabOf(part: PartId): TabId | undefined {
  return OPTION_TABS.find((row) => row.parts.includes(part))?.id
}
