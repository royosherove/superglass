import type { Vec2 } from '../model/types'
import { ZONE_PADDING, ZONE_TITLE } from './layout'

/**
 * Where the shapes of a legend of connectors stand: a zone, and in it a row for each style, the sample of the
 * line on the left and its words beside it on the right. Numbers in, numbers out: no drawing is read here.
 */

/** The room of a shape on the ground. */
export interface Footprint {
  width: number
  depth: number
}

/**
 * The room between the edge of the zone and its rows, at the sides and at the foot, and the room at the top, where
 * the name of the zone stands: what a zone keeps round a shape that is put in it, so that it does not grow for one.
 */
const AROUND = ZONE_PADDING
export const LEGEND_NAME_ROOM = ZONE_PADDING + ZONE_TITLE
/** The room between a sample and its words, and between a row and the next. */
const BESIDE = 12
const BETWEEN = 10

/** The size of the letters of a row, and the room of one letter of that size along the line and across it. */
export const LEGEND_TEXT_SIZE = 14
const LETTER = { wide: 6, tall: 22 }

/** The room of a text of so many letters, written on one line. */
export function legendTextRoom(letters: number): Footprint {
  return { width: Math.max(1, letters) * LETTER.wide + BESIDE, depth: LETTER.tall }
}

/**
 * The ids that the shapes of a legend wear, by which a later legend finds the one that stands: the zone
 * `legend-<number>`, and the sample and the text of a row the id of their zone, then which of the two and the row.
 */
const LEGEND_ID = /^(legend-([1-9]\d{0,8}))(?:-(?:sample|text)-[1-9]\d{0,2})?$/

export const legendZoneId = (number: number): string => `legend-${number}`

/** The ids of the sample and of the text of a row, the first row being 0. */
export const legendRowIds = (zone: string, row: number): { sample: string; text: string } => ({ sample: `${zone}-sample-${row + 1}`, text: `${zone}-text-${row + 1}` })

/** What an id says of a legend: the id of the zone that it is or stands in, and the number of that zone; null for any other id. */
export function legendOfId(id: string): { zone: string; number: number } | null {
  const read = LEGEND_ID.exec(id)
  return read ? { zone: read[1], number: Number(read[2]) } : null
}

export interface LegendPlaces {
  /** The size of the zone that holds every row. */
  zone: Footprint
  /** The middle of the sample and of the text of each row, measured from the top left corner of the zone. */
  rows: { sample: Vec2; text: Vec2 }[]
}

/** The places of a legend whose samples all have one size and whose texts have the sizes given, a row each, from the top. */
export function legendPlaces(sample: Footprint, texts: readonly Footprint[]): LegendPlaces {
  const row = Math.max(sample.depth, ...texts.map((text) => text.depth))
  const textsBegin = AROUND + sample.width + BESIDE
  const widest = Math.max(0, ...texts.map((text) => text.width))
  const rows = texts.map((text, at) => {
    const z = LEGEND_NAME_ROOM + at * (row + BETWEEN) + row / 2
    return { sample: { x: AROUND + sample.width / 2, z }, text: { x: textsBegin + text.width / 2, z } }
  })
  return {
    zone: { width: textsBegin + widest + AROUND, depth: LEGEND_NAME_ROOM + texts.length * (row + BETWEEN) - BETWEEN + AROUND },
    rows,
  }
}
