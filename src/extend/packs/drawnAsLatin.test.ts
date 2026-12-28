import { describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../format'
import { drawnAsLatin, LETTERS_DRAWN_AS_LATIN, SIGNS_OF_LATIN } from './drawnAsLatin'

/** The table of the letters of other scripts that are drawn as a Latin letter or a digit, and the one walk that turns a name by it. */

const mark = (number: number): string => String.fromCodePoint(number)
const written = (...numbers: readonly number[]): string => numbers.map(mark).join('')
/** The scripts that the table is of, each with its blocks and with how many letters of it the table holds. */
const SCRIPTS: readonly (readonly [string, number, readonly (readonly [number, number])[]])[] = [
  ['Greek', 35, [[0x370, 0x3ff]]],
  ['Cyrillic', 61, [[0x400, 0x52f]]],
  ['Armenian', 18, [[0x530, 0x58f]]],
  ['Latin', 37, [[0x100, 0x2af], [0x1d00, 0x1d7f], [0x2c60, 0x2c7f], [0xa720, 0xa7ff]]],
  ['Cherokee', 58, [[0x13a0, 0x13ff], [0xab70, 0xabbf]]],
  ['Lisu', 25, [[0xa4d0, 0xa4ff]]],
  ['Coptic', 24, [[0x2c80, 0x2cff]]],
  ['Old Italic', 25, [[0x10300, 0x1032f]]],
  ['Deseret', 26, [[0x10400, 0x1044f]]],
]
const within = (number: number, blocks: readonly (readonly [number, number])[]): boolean => blocks.some(([from, to]) => number >= from && number <= to)

describe('the letters that are drawn as a Latin letter or a digit', () => {
  it('holds no letter twice, and turns each to one of a to z and 0 to 9', () => {
    const numbers = LETTERS_DRAWN_AS_LATIN.map(([number]) => number)
    expect(new Set(numbers).size).toBe(numbers.length)
    for (const [, latin] of LETTERS_DRAWN_AS_LATIN) expect(latin).toMatch(/^[a-z0-9]$/)
  })

  it('holds letters of Greek, Cyrillic, Armenian, Latin, Cherokee, Lisu, Coptic, Old Italic and Deseret alone, each in the form that a name is asked in', () => {
    for (const [number] of LETTERS_DRAWN_AS_LATIN) {
      expect(SCRIPTS.some(([, , blocks]) => within(number, blocks))).toBe(true)
      expect(mark(number).normalize('NFKC')).toBe(mark(number))
      expect(mark(number)).toMatch(/^[\p{L}\p{N}]$/u)
    }
  })

  it('holds 309 letters: as many of each script as are counted here', () => {
    const counted = SCRIPTS.map(([script, , blocks]) => [script, LETTERS_DRAWN_AS_LATIN.filter(([number]) => within(number, blocks)).length])
    expect(counted).toEqual(SCRIPTS.map(([script, count]) => [script, count]))
    expect(LETTERS_DRAWN_AS_LATIN.length).toBe(309)
  })

  it('holds the small letter of each capital of Cherokee, of Coptic and of Deseret under the same Latin letter', () => {
    const latinOf = new Map(LETTERS_DRAWN_AS_LATIN)
    const capitals = LETTERS_DRAWN_AS_LATIN.filter(([number]) => /[\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Deseret}]/u.test(mark(number)) && mark(number).toLowerCase() !== mark(number))
    expect(capitals.length).toBe(29 + 12 + 13)
    for (const [number, latin] of capitals) expect(latinOf.get(mark(number).toLowerCase().codePointAt(0)!)).toBe(latin)
  })

  it('turns each letter of the table and leaves every other letter and sign as it is', () => {
    expect(drawnAsLatin([0x412, 0x57d, 0x456, 0x4cf, 0x501].map(mark).join(''))).toBe('build')
    expect(drawnAsLatin(`Glaze ${mark(0x416)}-${mark(0x3a9)} 7`)).toBe(`Glaze ${mark(0x416)}-${mark(0x3a9)} 7`)
  })

  it.each<[string, string, string]>([
    ['small capitals of Latin', written(0x1d0b, 0x026a, 0x029f, 0x0274), 'kiln'],
    ['the other letters of Latin', written(0x0261, 0x029f, 0x0251, 0x1d22, 0x0131, 0x0274, 0x0261), 'glazing'],
    ['capitals of Cherokee', written(0x13da, 0x13a2, 0x13aa, 0x13a1, 0x13a2), 'start'],
    ['small letters of Cherokee', written(0xabaa, 0xab72, 0xab7a, 0xab71, 0xab72), 'start'],
    ['letters of Lisu', written(0xa4d6, 0xa4e1, 0xa4ee, 0xa4dc, 0xa4f0), 'glaze'],
    ['capitals and small letters of Coptic', written(0x2c94, 0x2c93, 0x2c98, 0x2c9f), 'kimo'],
  ])('turns a name in %s to its Latin word', (_letters, name, latin) => {
    expect(drawnAsLatin(name)).toBe(latin)
  })

  it('turns each of the signs that show a whole Latin letter, in the order of A to Z, and holds none that has a plain form', () => {
    for (const first of SIGNS_OF_LATIN) {
      const signs = Array.from({ length: 26 }, (_, at) => mark(first + at)).join('')
      expect(signs.normalize('NFKC')).toBe(signs)
      expect(drawnAsLatin(signs)).toBe('abcdefghijklmnopqrstuvwxyz')
    }
  })

  it('turns the capital of Greek that is drawn as a C before its plain form, which is sigma, and leaves sigma', () => {
    expect(drawnAsLatin(`${mark(0x3f9)}osts`)).toBe('costs')
    expect(drawnAsLatin(mark(0x3a3))).toBe(mark(0x3a3))
  })

  it.each([0x115f, 0x1160, 0x3164, 0xffa0])('leaves out the letter of number %i, which draws nothing', (filler) => {
    expect(drawnAsLatin(`Ki${mark(filler)}ln`)).toBe('Kiln')
    expect(drawnAsLatin(mark(filler))).toBe('')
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
