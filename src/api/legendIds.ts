/**
 * The ids that the shapes of a legend wear, by which a later legend finds the one that stands: the zone
 * `legend-<number>`, and the sample and the text of a row the id of their zone, then which of the two and the row.
 * The sample of a colour is told by its id from the sample of a style of connector.
 */
const LEGEND_ID = /^(legend-([1-9]\d{0,8}))(?:-(?:sample|colour|text)-[1-9]\d{0,2})?$/

export const legendZoneId = (number: number): string => `legend-${number}`

/** The ids of the sample and of the text of a row, the first row being 0. */
export const legendRowIds = (zone: string, row: number, of: 'sample' | 'colour' = 'sample'): { sample: string; text: string } => ({ sample: `${zone}-${of}-${row + 1}`, text: `${zone}-text-${row + 1}` })

/** The id of the text beside the sample of a colour, by the id of that sample; null for any other id. */
export function legendTextOfColour(id: string): string | null {
  return LEGEND_ID.test(id) && id.includes('-colour-') ? id.replace('-colour-', '-text-') : null
}

/** What an id says of a legend: the id of the zone that it is or stands in, and the number of that zone; null for any other id. */
export function legendOfId(id: string): { zone: string; number: number } | null {
  const read = LEGEND_ID.exec(id)
  return read ? { zone: read[1], number: Number(read[2]) } : null
}
