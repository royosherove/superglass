import { isHash } from './sha256'

/**
 * What a drawing keeps of a font file that was read (./fontRead.ts): its hash, and how wide its letters are. With
 * the widths a text can be measured where nobody has the file, such as in a drawing that was sent away.
 */

/** The cuts of a font that a brand has a file for. */
export const FONT_CUTS = ['regular', 'bold'] as const
export type FontCutName = (typeof FONT_CUTS)[number]

/** The widths of characters that follow one another, in thousandths of the size of the text: the code of the first, and a width each. */
export type WidthRun = [first: number, widths: number[]]

export interface FontCut {
  /** SHA-256 of the file, 64 hex characters. */
  hash: string
  /** The widths of the Latin letters, digits and marks that the font has. */
  widths: WidthRun[]
}

/** The characters whose widths are kept: the Latin ones, and the marks, arrows and signs of everyday text. */
export const MEASURED: ReadonlyArray<readonly [first: number, last: number]> = [
  [0x20, 0x7e],
  [0xa0, 0x17f],
  [0x2010, 0x2044],
  [0x20ac, 0x20ac],
  [0x2122, 0x2122],
  [0x2190, 0x2193],
  [0x2212, 0x2212],
]
/** The most characters whose widths a cut holds. */
export const MOST_MEASURED = MEASURED.reduce((sum, [first, last]) => sum + last - first + 1, 0)
/** The widest letter, in thousandths of the size of the text. */
export const WIDEST = 4_000

export const lettersOf = ({ widths }: FontCut): number => widths.reduce((sum, [, run]) => sum + run.length, 0)

const isWidth = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= WIDEST

/** What a drawing says of a font file, with nothing trusted: a hash, and runs of widths that rise and lie among the measured characters. */
export function readCut(value: unknown): FontCut | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { hash, widths } = value as Record<string, unknown>
  if (!isHash(hash) || !Array.isArray(widths) || widths.length > MOST_MEASURED) return undefined
  const runs: WidthRun[] = []
  let free = 0
  for (const run of widths as unknown[]) {
    if (!Array.isArray(run) || run.length !== 2) return undefined
    const [first, list] = run as unknown[]
    if (!Number.isInteger(first) || (first as number) < free || !Array.isArray(list) || list.length === 0 || list.length > MOST_MEASURED || !list.every(isWidth)) return undefined
    free = (first as number) + list.length
    if (!MEASURED.some(([from, to]) => (first as number) >= from && free - 1 <= to)) return undefined
    runs.push([first as number, [...(list as number[])]])
  }
  return { hash, widths: runs }
}
