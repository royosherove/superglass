/** What a row that was sent for one thing of the drawing shows, by the field that names it. */
export const LEGEND_THINGS = ['connector', 'badge', 'shape'] as const
export type LegendThing = (typeof LEGEND_THINGS)[number]

/**
 * The ids that the shapes of a legend wear, by which a later legend finds the one that stands: the zone
 * `legend-<number>`, and the sample and the text of a row the id of their zone, then which of the two and the row.
 * The sample says by its id what it is of: a style of connector, a colour, or a thing that the row was sent for.
 */
export type LegendRowOf = 'sample' | 'colour' | LegendThing

const LEGEND_ID = /^(legend-([1-9]\d{0,8}))(?:-(?:sample|colour|connector|badge|shape|text)-[1-9]\d{0,2})?$/

export const legendZoneId = (number: number): string => `legend-${number}`

/** The ids of the sample and of the text of a row, the first row being 0. */
export const legendRowIds = (zone: string, row: number, of: LegendRowOf = 'sample'): { sample: string; text: string } => ({ sample: `${zone}-${of}-${row + 1}`, text: `${zone}-text-${row + 1}` })

/** The id of the text beside the sample of a colour, by the id of that sample; null for any other id. */
export function legendTextOfColour(id: string): string | null {
  return LEGEND_ID.test(id) && id.includes('-colour-') ? legendTextBeside(id) : null
}

/** What the sample of a thing shows, by its id; null for the id of any other shape. */
export function legendThingOf(id: string): LegendThing | null {
  return LEGEND_ID.test(id) ? (LEGEND_THINGS.find((kind) => id.includes(`-${kind}-`)) ?? null) : null
}

/** The id of the text beside a sample, by the id of that sample. */
export const legendTextBeside = (sample: string): string => sample.replace(/-[a-z]+-(\d+)$/, '-text-$1')

/** What an id says of a legend: the id of the zone that it is or stands in, and the number of that zone; null for any other id. */
export function legendOfId(id: string): { zone: string; number: number } | null {
  const read = LEGEND_ID.exec(id)
  return read ? { zone: read[1], number: Number(read[2]) } : null
}
