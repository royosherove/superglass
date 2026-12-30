import type { Vec2 } from '../model/types'
import { ZONE_PADDING, ZONE_TITLE } from './layout'

/**
 * Where the shapes of a legend stand: a zone, and in it a row for each colour, each thing and each style of connector, the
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

/** The usual size of the letters of a row, that of the name under a picture, and the room of a letter along the line and across it in shares of its size. */
export const LEGEND_TEXT_SIZE = 20
const LETTER = { wide: 3 / 7, tall: 11 / 7 }

const lineDepth = (size: number): number => Math.ceil(size * LETTER.tall)

/** The room of a text of so many letters, written on one line in letters of a size. */
export function legendTextRoom(letters: number, size = LEGEND_TEXT_SIZE): Footprint {
  return { width: Math.ceil(Math.max(1, letters) * size * LETTER.wide) + BESIDE, depth: lineDepth(size) }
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
export function legendWordsRoom(words: string, size = LEGEND_TEXT_SIZE): Footprint {
  let units = 0
  // An accented letter is as wide as its base letter, and its accent adds nothing.
  for (const letter of words.normalize('NFD').replace(/\p{Mn}/gu, '')) {
    const code = letter.codePointAt(0) as number
    units += LEGEND_ADVANCES[code - 32] ?? (code < 0x1100 ? OTHER : WIDE)
  }
  return { width: Math.ceil((units * size) / 1000) + TEXT_SIDES + HAIR, depth: lineDepth(size) }
}

export interface LegendPlaces {
  /** The size of the zone that holds every row. */
  zone: Footprint
  /** The middle of the sample and of the text of each row, measured from the top left corner of the zone. */
  rows: { sample: Vec2; text: Vec2 }[]
}

/** The places of a legend whose samples and texts have the sizes given, a row each, from the top: the samples stand in one column and the texts begin on one line. */
export function legendPlaces(rows: ReadonlyArray<{ sample: Footprint; text: Footprint }>): LegendPlaces {
  const widestOf = (sizes: readonly Footprint[]): number => Math.max(0, ...sizes.map(({ width }) => width))
  const samples = widestOf(rows.map(({ sample }) => sample))
  const textsBegin = AROUND + samples + BESIDE
  let begins = LEGEND_NAME_ROOM
  const placed = rows.map(({ sample, text }) => {
    const depth = Math.max(sample.depth, text.depth)
    const z = begins + depth / 2
    begins += depth + BETWEEN
    return { sample: { x: AROUND + samples / 2, z }, text: { x: textsBegin + text.width / 2, z } }
  })
  return {
    zone: { width: textsBegin + widestOf(rows.map(({ text }) => text)) + AROUND, depth: begins - BETWEEN + AROUND },
    rows: placed,
  }
}
