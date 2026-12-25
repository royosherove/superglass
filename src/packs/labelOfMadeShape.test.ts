import { describe, expect, it } from 'vitest'
import { copiedConcept } from './concept'
import { readCopiedShape } from './copied'
import type { ShapeLists } from './shape'

/**
 * The label of a shape that a copied pack brings, as the one maker lays it: the label of its file without the
 * signs that draw nothing, and what stands in its place where nothing of it shows.
 */

/** A text made of signs by their numbers. */
const sign = (...numbers: number[]): string => String.fromCodePoint(...numbers)

/** The lists that the rows hand the maker: nothing of the app's catalogue is loaded here. */
const LISTS: ShapeLists<string, string> = { kinds: ['box', 'ellipse'], groups: ['Tools'], hasGlyph: () => false, shipped: () => undefined }

/** The text of a file of the made-up bakery pack. */
const fileOf = (label: string | undefined, name = 'Oven'): string => JSON.stringify({ name, hint: 'Bakes the loaves', group: 'Tools', kind: 'box', ...(label !== undefined && { label }) })

/** The label that the maker lays for such a file, called as the page calls it. */
const laid = (label: string | undefined, name?: string, file = 'oven'): string | undefined => copiedConcept('bakery', { id: file, text: fileOf(label, name) }, 'Bakery kit', LISTS)?.concept.label

/** The label that the reader of a shape's file wrote, before the maker. */
function read(label: string): string {
  const taken = readCopiedShape('oven', fileOf(label), LISTS)
  if (!taken.ok) throw new Error('the reader refused the file')
  return taken.shape.label
}

/** Signs that draw nothing where they stand between two Latin letters, by their numbers. */
const DRAW_NOTHING: [family: string, numbers: number[]][] = [
  ['a filler of Hangul', [0x115f, 0x1160, 0x3164, 0xffa0]],
  ['the joiner of graphemes', [0x34f]],
  ['the Mongolian vowel separator after a Latin letter', [0x180e]],
  ['the braille pattern with no dot beside Latin letters', [0x2800]],
  ['a selector of variation that follows no picture', [0xfe0f, 0xfe00, 0xe0100, 0xe01ef]],
  ['a sign of an annotation between lines', [0xfff9, 0xfffa, 0xfffb]],
  ['a sign that shapes a note of music', [0x1d173, 0x1d17a]],
  ['half of a pair of surrogates', [0xd83d, 0xdc00]],
]

/** Labels that an honest pack writes, each with a sign that draws nothing by itself and changes what is drawn beside it. */
const HONEST: [what: string, label: string][] = [
  ['a picture sign and its selector', `Heart ${sign(0x2764, 0xfe0f)}`],
  ['the pictures of one emoji joined', `Coder ${sign(0x1f469, 0x200d, 0x1f4bb)}`],
  ['a key cap', `Step ${sign(0x31, 0xfe0f, 0x20e3)}`],
  ['the flag of England', `Team ${sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f)}`],
  ['the flag of Scotland', `Team ${sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)}`],
  ['the flag of Wales', `Team ${sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0077, 0xe006c, 0xe0073, 0xe007f)}`],
  ['a joiner between two letters of Hindi', sign(0x915, 0x94d, 0x200d, 0x937)],
  ['an ideograph and the selector of its variant', sign(0x845b, 0xe0100)],
  ['a Mongolian letter and its separator', sign(0x1828, 0x180e, 0x1820)],
  ['words of braille and their blank', sign(0x2811, 0x2800, 0x2813)],
]

/** Signs that the cleaner of shown words leaves in a line. */
const STAY: [what: string, label: string][] = [
  ['a sign of private use', `Oven${sign(0xe000)}door`],
  ['the non-sign 0xFDD0', `Oven${sign(0xfdd0)}door`],
  ['the sign that stands for an object', `Oven${sign(0xfffc)}door`],
  ['a Cyrillic letter that looks Latin', `Oven d${sign(0x43e)}or`],
]

describe('the label of a shape of a copied pack, as it is laid', () => {
  it.each(DRAW_NOTHING)('comes without %s', (_family, numbers) => {
    for (const number of numbers) expect(laid(`Oven${sign(number)}door`), number.toString(16)).toBe('Ovendoor')
  })

  it('keeps one blank where such signs stood among blanks, and none at an end', () => {
    expect(laid(`${sign(0x3164)} Oven ${sign(0x2800, 0x34f)} door ${sign(0xffa0)}`)).toBe('Oven door')
  })

  it('comes without a joiner that joins nothing, and keeps one between two letters, as the cleaner of shown words rules', () => {
    const joiner = sign(0x200d)
    expect(laid(`Oven door${joiner}`)).toBe('Oven door')
    expect(laid(`${joiner}Oven 7${joiner}7`)).toBe('Oven 77')
    expect(laid(`Oven${joiner}door`)).toBe(`Oven${joiner}door`)
  })

  it.each(HONEST)('is %s to the letter, as the reader wrote it', (_what, label) => {
    expect(read(label)).toBe(label)
    expect(laid(label)).toBe(label)
  })

  it.each(STAY)('keeps %s', (_what, label) => {
    expect(laid(label)).toBe(read(label))
    expect(laid(label)).toBe(label)
  })

  it('is the label that the reader wrote where the reader took a sign out before the maker: a non-joiner between two letters', () => {
    const persian = sign(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645)
    expect(read(persian)).toBe(persian.replace(sign(0x200c), ''))
    expect(laid(persian)).toBe(read(persian))
  })

  it("is the shape's name where nothing of the label shows, and the name of its file where nothing of the name shows either", () => {
    const unseen = sign(0x3164, 0x2800, 0x115f)
    expect(laid(unseen)).toBe('Oven')
    expect(laid(` ${sign(0x200d)} `, `Ov${sign(0x1160)}en`)).toBe('Oven')
    expect(laid(unseen, unseen)).toBe('oven')
    expect(laid(undefined, unseen)).toBe('oven')
    expect(laid(unseen, unseen, `peel-${'p'.repeat(75)}`)).toBe(`peel-${'p'.repeat(35)}`)
  })

  it('is never empty and never longer than 40 letters', () => {
    // The reader cut the label of the file at 40 letters before the maker saw it: what it cut does not come back.
    expect(laid(`Oven of forty letter${sign(0x3164).repeat(20)}s, counted to the end`)).toBe('Oven of forty letter')
    expect(laid('Oven of forty letters, counted to the end')).toBe('Oven of forty letters, counted to the en')
    const every = [...DRAW_NOTHING.flatMap(([, numbers]) => numbers.map((number) => `Oven${sign(number)}door`)), ...HONEST.map(([, label]) => label), ...STAY.map(([, label]) => label)]
    for (const label of [...every, sign(0x3164).repeat(40), `${sign(0xe0100)}${'n'.repeat(39)}`]) {
      const made = laid(label, sign(0x2800)) ?? ''
      expect(made.length, label).toBeGreaterThan(0)
      expect(made.length, label).toBeLessThanOrEqual(40)
    }
  })
})
