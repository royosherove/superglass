import { kindName } from '../../model/shapeWords'
import type { EdgeItem, NodeItem } from '../../model/types'
import { bandsTitle } from '../inspector/bands'
import { firstLine, selectionTitle } from '../inspector/summary'

/** The command's title, the word a person asks for it by. */
export const OPTIONS_TITLE = 'Options…'

/** What the command waits for with nothing selected: its greyed row says it. */
export const NEEDS_SELECTION = 'Select shapes, or one connector, first'

/**
 * Why the command is greyed with several connectors and no shape selected: the dialog shows what one connector
 * has, not what several share. Its greyed row and Enter say it.
 */
export const ONE_CONNECTOR_AT_A_TIME = 'Options open for one connector at a time'

/** The one tab whose title is the dialog's own: the right bar has no one word for "Position and size" and "Layer". */
export const PLACE = 'Place'

/** What the strip of tabs is, for who cannot see it. */
export const TABS_LABEL = 'What the options are about'

/** The question asked once before the dialog closes over a fact that was typed and not added, and its two answers. */
export const NOT_ADDED = 'A fact you typed is not added yet.'
export const GO_BACK = 'Go back to it'
export const CLOSE_WITHOUT = 'Close without it'

/** The same question over words their field refuses: “Stands for” with an address it does not know. */
export const notKept = (row: string | null): string => (row ? `“${row}” does not take what you typed.` : 'A field does not take what you typed.')

/**
 * The dialog's title: "Developer: options", by the name that the phase in hand draws (`named`: the one that the
 * Name field under the title shows; the name of the file where none is given); a shape with no name by its kind,
 * in the word the button "Kind" says it in beside the title; several as "3 shapes: options".
 */
export function optionsTitle(nodes: readonly NodeItem[], named?: string | null): string {
  const whose = nodes.length === 1 ? (firstLine(named ?? nodes[0].label) ?? kindName(nodes[0])) : selectionTitle(nodes.length, 0)
  return titled(whose)
}

/**
 * The same for a connector, by the text on it: "merged: options"; one that wears no text as "Connector: options".
 * A band of a Sankey (`bands`) draws no text and is called what it is: "Sankey band: options".
 */
export function connectorOptionsTitle(edges: readonly EdgeItem[], bands = false): string {
  return titled(bands ? bandsTitle(edges.length) : (edges.length === 1 && firstLine(edges[0].label)) || selectionTitle(0, edges.length))
}

const titled = (whose: string): string => `${whose}: options`
