import type { Vec2 } from '../model/types'
import { ZONE_PADDING, ZONE_TITLE } from './layout'

/**
 * Where the shapes of a legend stand: a zone, and in it a row for each colour and each style of connector, the
 * sample on the left and its words beside it on the right. Numbers in, numbers out: no drawing is read here.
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
 * How wide the label font draws each printable letter of ASCII, in thousandths of the size of the letters, the space
 * first: the row `regular` of src/scene/nodes/fontMetrics.ts, which an operation may not read. A row of
 * ./legendLaid.test.ts holds the two together.
 */
export const LEGEND_ADVANCES: readonly number[] = [
  200, 295, 286, 634, 495, 808, 619, 141, 272, 272, 379, 468, 227, 360, 238, 395, 507, 309, 480, 471, 505, 471,
  472, 431, 478, 463, 291, 260, 468, 468, 468, 438, 791, 533, 540, 530, 544, 515, 487, 535, 560, 240, 507, 541,
  488, 623, 587, 542, 522, 516, 533, 507, 507, 559, 529, 762, 526, 514, 476, 355, 395, 355, 432, 445, 202, 471,
  492, 470, 492, 478, 326, 483, 487, 233, 227, 467, 213, 742, 487, 490, 497, 497, 341, 437, 322, 485, 445, 659,
  449, 432, 408, 313, 169, 313, 492,
]
/** The same for a letter that is not in the table: one of a wide script, any other. */
const WIDE = 1000
const OTHER = 650
/** What a text keeps free at its two sides together, and the air that keeps a line from breaking on a hair. */
const TEXT_SIDES = 16
const HAIR = 3

/**
 * The room of words on one line, as wide as they are drawn: a text stands in the middle of its room, so the words of
 * every row begin on one line only where each room fits its own.
 */
export function legendWordsRoom(words: string): Footprint {
  let units = 0
  // An accented letter is as wide as its base letter, and its accent adds nothing.
  for (const letter of words.normalize('NFD').replace(/\p{Mn}/gu, '')) {
    const code = letter.codePointAt(0) as number
    units += LEGEND_ADVANCES[code - 32] ?? (code < 0x1100 ? OTHER : WIDE)
  }
  return { width: Math.ceil((units * LEGEND_TEXT_SIZE) / 1000) + TEXT_SIDES + HAIR, depth: LETTER.tall }
}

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
