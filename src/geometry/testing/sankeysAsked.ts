import type { SankeyBandIn, SankeyLayout, SankeyLayoutIn } from '../sankeyLayout'
import type { SankeyPicture } from './sankeyPictures'

/** For the rows of the layout: Sankeys written as what the layout is asked with, and the slant of what it answers. */

/** A row of a table: the bar a band leaves, the bar it reaches, and its amount. */
type Row = readonly [from: string, to: string, amount: number]

const THICK = 16

/** The Sankey of a table in a frame 600 long and 400 across: the bars in the order in which the rows name them, a band a row. */
function askedOfRows(rows: readonly Row[]): SankeyLayoutIn {
  const names = [...new Set(rows.flatMap(([from, to]) => [from, to]))]
  return {
    bars: names.map((id) => ({ id, thickness: THICK })),
    bands: rows.map(([from, to, amount], made) => ({ id: `row${made}`, from, to, amount })),
    along: 600,
    across: 400,
  }
}

/** Two small sources feed one long bar that pays six: the long bar gives out far more than the two bring. */
export const TANK_ROWS: readonly Row[] = [
  ['Well', 'Tank', 10],
  ['Spring', 'Tank', 8],
  ['Tank', 'Baths', 14],
  ['Tank', 'Kitchen', 12],
  ['Tank', 'Garden', 11],
  ['Tank', 'Laundry', 9],
  ['Tank', 'Trough', 8],
  ['Tank', 'Fountain', 6],
]

/** Three columns of bars of very different lengths; one band of the scrap skips the middle column. */
export const SMELTER_ROWS: readonly Row[] = [
  ['Mine', 'Smelter', 50],
  ['Mine', 'Forge', 6],
  ['Scrap', 'Forge', 4],
  ['Scrap', 'Ingots', 3],
  ['Smelter', 'Ingots', 20],
  ['Smelter', 'Rails', 30],
  ['Forge', 'Nails', 10],
]

/** A ring: what the sorting sends back to the washing is the smallest band of the ring, so that band goes back. */
export const WASH_ROWS: readonly Row[] = [
  ['Kerb', 'Intake', 25],
  ['Yard', 'Intake', 15],
  ['Intake', 'Wash', 40],
  ['Wash', 'Sort', 38],
  ['Sort', 'Wash', 6],
  ['Sort', 'Bales', 30],
  ['Sort', 'Tip', 2],
]

/** The three Sankeys of the pictures, by their names. */
export const MADE_SANKEYS: ReadonlyArray<readonly [name: string, asked: SankeyLayoutIn]> = [
  ['two small sources into one long bar', askedOfRows(TANK_ROWS)],
  ['a band that skips the middle column', askedOfRows(SMELTER_ROWS)],
  ['a ring', askedOfRows(WASH_ROWS)],
]

/** A dealt picture as what the layout is asked with: each bar stands at its place in its column of the picture. */
export function askedOfPicture(picture: SankeyPicture, frame: Pick<SankeyLayoutIn, 'along' | 'across'> = { along: 900, across: 500 }): SankeyLayoutIn {
  return {
    bars: picture.columns.flatMap((column) => column.map((id, place) => ({ id, thickness: THICK, stands: place }))),
    bands: picture.bands.map((band, made) => ({ id: `dealt${made}`, from: band.from, to: band.to, amount: band.value })),
    ...frame,
  }
}

/**
 * The slant of a laid Sankey: over its forward bands, the amount times the distance across the flow between the
 * middles of its two slots. The plain rule, and it stands here alone: the layout's own sum must not be larger.
 */
export function slantOf(bands: readonly SankeyBandIn[], layout: SankeyLayout): number {
  let slant = 0
  for (const band of bands) {
    const place = layout.bands.get(band.id)
    if (place && !place.back && band.amount > 0) slant += band.amount * Math.abs(place.from.z - place.to.z)
  }
  return slant
}

/** The bars of each column of a laid Sankey from the top, by their ids. */
export function columnsOf(layout: SankeyLayout): string[][] {
  const columns: string[][] = []
  for (const [id, place] of [...layout.bars].sort(([, a], [, b]) => a.z - b.z)) (columns[place.column] ??= []).push(id)
  return columns
}
