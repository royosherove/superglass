import { chance, seedOf } from '../../freehand/seed'
import type { Next } from '../../freehand/seed'
import type { ShapeFont } from '../../model/types'
import type { FontVariant } from './fontMetrics'

/**
 * A made-up table of texts for the rows that hold the layout of a text: every text is chance by one seed, so the
 * table is the same at every run. It holds short and long texts, words wider than their room, hyphens and bars,
 * a soft hyphen and a no-break space, line feeds inside and at the end, spaces at both ends, tabs, signs past
 * ASCII, the four cuts, the monospace font, rooms from narrow to endless and sizes from 6 to 40.
 */

/** One text of the table with what it is laid out at. */
export interface TableText {
  text: string
  size: number
  /** The width of its room; endless for a text that never wraps. */
  room: number
  /** The height of its room, for the fit; endless for a text that is never shrunk. */
  high: number
  cut: FontVariant
  font?: ShapeFont
}

export const CUTS: readonly FontVariant[] = ['regular', 'bold', 'italic', 'boldItalic']

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const MARKS = '.,:;!?()/&%+=#@'
/** Signs past ASCII by their numbers: two accented letters, a Greek and a Hebrew letter, a Chinese sign, an arrow, a face, a dash and a hyphen. */
const PAST_ASCII: readonly number[] = [0xe9, 0xfc, 0x3a9, 0x5d0, 0x4e2d, 0x2192, 0x1f600, 0x2014, 0x2010]
const SOFT_HYPHEN = String.fromCharCode(0xad)
const NO_BREAK_SPACE = String.fromCharCode(0xa0)
/** What stands between two words, the plain space most often. */
const BETWEEN: readonly string[] = [' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', '-', '|', SOFT_HYPHEN, NO_BREAK_SPACE, '\n', '\t', '  ', ' - ']
const ROOMS: readonly number[] = [8, 20, 40, 64, 90, 120, 160, 240, 400, 1000, Infinity]
const HEIGHTS: readonly number[] = [10, 18, 30, 44, 60, 100, 200, Infinity]

const oneOf = <T>(next: Next, from: ArrayLike<T>): T => from[Math.floor(next() * from.length)]
const upTo = (next: Next, least: number, most: number): number => least + Math.floor(next() * (most - least + 1))

function word(next: Next): string {
  const long = next() < 0.03
  let letters = ''
  for (let count = long ? upTo(next, 20, 60) : upTo(next, 1, 12); count > 0; count--) letters += oneOf(next, LETTERS)
  if (next() < 0.1) letters += oneOf(next, MARKS)
  if (next() < 0.04) letters += String.fromCodePoint(oneOf(next, PAST_ASCII))
  return letters
}

function text(next: Next): string {
  let words = next() < 0.1 ? oneOf(next, [' ', '  ', '\t']) : ''
  for (let count = upTo(next, 1, 40); count > 0; count--) words += word(next) + (count > 1 ? oneOf(next, BETWEEN) : '')
  if (next() < 0.1) words += oneOf(next, [' ', '   ', '\n', ' \n'])
  return words
}

/** The texts of the table: `count` of them, the same at every call. */
export function tableTexts(count = 4000): TableText[] {
  const next = chance(seedOf('a table of texts'))
  return Array.from({ length: count }, () => ({
    text: text(next),
    size: upTo(next, 6, 40),
    room: oneOf(next, ROOMS),
    high: oneOf(next, HEIGHTS),
    cut: oneOf(next, CUTS),
    ...(next() < 0.15 ? { font: 'mono' as const } : {}),
  }))
}
