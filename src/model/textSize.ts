import type { DocSettings, EdgeStyle } from './types'

/** The least and the most that a file and an operation may say as the size of a text: of the name of a shape, of the text on a connector, and of the text on the connectors of a drawing. */
export const TEXT_SIZE_BOUNDS = { least: 1, most: 1000 } as const

/** The size of the text on a connector where neither the connector nor its drawing says one, in world units. */
export const CONNECTOR_TEXT_SIZE = 13

/** A connector as far as the size of its text goes: one with no style says none. */
export interface SaysTextSize {
  style?: Pick<EdgeStyle, 'fontSize'>
}

/**
 * The size of the text on a connector, in world units: the one the connector says, else the one its drawing says
 * for every connector, else the usual one. Whatever draws, measures, exports or checks that text asks here.
 */
export function connectorTextSize(edge: SaysTextSize | undefined, settings: Pick<DocSettings, 'connectorFontSize'>): number {
  return edge?.style?.fontSize ?? settings.connectorFontSize ?? CONNECTOR_TEXT_SIZE
}
