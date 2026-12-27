import { describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../format'
import { drawnAsLatin, LETTERS_DRAWN_AS_LATIN } from './drawnAsLatin'

/** The table of the letters of other scripts that are drawn as a Latin letter or a digit, and the one walk that turns a name by it. */

const mark = (number: number): string => String.fromCodePoint(number)
/** The blocks that the table is of: Greek, Cyrillic with its supplement, Armenian. */
const BLOCKS: readonly (readonly [number, number])[] = [[0x370, 0x3ff], [0x400, 0x52f], [0x530, 0x58f]]

describe('the letters that are drawn as a Latin letter or a digit', () => {
  it('holds no letter twice, and turns each to one of a to z and 0 to 9', () => {
    const numbers = LETTERS_DRAWN_AS_LATIN.map(([number]) => number)
    expect(new Set(numbers).size).toBe(numbers.length)
    for (const [, latin] of LETTERS_DRAWN_AS_LATIN) expect(latin).toMatch(/^[a-z0-9]$/)
  })

  it('holds letters of Greek, of Cyrillic and of Armenian alone, each in the form that a name is asked in', () => {
    for (const [number] of LETTERS_DRAWN_AS_LATIN) {
      expect(BLOCKS.some(([from, to]) => number >= from && number <= to)).toBe(true)
      expect(mark(number).normalize('NFKC')).toBe(mark(number))
    }
  })

  it('turns each letter of the table and leaves every other letter and sign as it is', () => {
    expect(drawnAsLatin([0x412, 0x57d, 0x456, 0x4cf, 0x501].map(mark).join(''))).toBe('build')
    expect(drawnAsLatin(`Glaze ${mark(0x416)}-${mark(0x3a9)} 7`)).toBe(`Glaze ${mark(0x416)}-${mark(0x3a9)} 7`)
  })

  it('asks a letter in its plain form: a mathematical letter of Greek is the letter', () => {
    expect(drawnAsLatin(mark(0x1d6c2))).toBe('a')
  })

  it('walks a name of the most letters that the door lets through once: one look into the table a letter', () => {
    const longest = mark(0x430).repeat(EXTENSION_LIMITS.name)
    let looks = 0
    const counting = { get: (number: number): string | undefined => ((looks += 1), number === 0x430 ? 'a' : undefined) }
    expect(drawnAsLatin(longest, counting)).toBe('a'.repeat(EXTENSION_LIMITS.name))
    expect(looks).toBe(EXTENSION_LIMITS.name)
  })
})
