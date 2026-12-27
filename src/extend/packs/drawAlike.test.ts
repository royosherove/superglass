import { describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../format'
import { drawAlike, nameDrawn } from './drawAlike'

/** Whether two names draw alike: each pair is asked both ways round. Every name here is made up. */

const mark = (number: number): string => String.fromCodePoint(number)
const written = (...numbers: readonly number[]): string => numbers.map(mark).join('')

/** Whether two names draw alike, where both ways round say the same. */
function alike(one: string, other: string): boolean {
  const said = drawAlike(nameDrawn(one), nameDrawn(other))
  expect(drawAlike(nameDrawn(other), nameDrawn(one))).toBe(said)
  return said
}

const RAISED_COMMA = mark(0x2bc)
/** "Tar" in letters of Cyrillic alone, and the same with its middle letter written in Latin. */
const TAR = written(0x422, 0x430, 0x433)
const TAR_MIXED = `${mark(0x422)}a${mark(0x433)}`

describe('two names draw alike', () => {
  it.each<[string, string, string]>([
    ['small capitals of Latin', written(0x1d0b, 0x026a, 0x029f, 0x0274), 'Kiln'],
    ['the other letters of Latin', written(0x0261, 0x029f, 0x0251, 0x1d22, 0x0131, 0x0274, 0x0261), 'Glazing'],
    ['capitals of Cherokee', written(0x13da, 0x13a2, 0x13aa, 0x13a1, 0x13a2), 'Start'],
    ['small letters of Cherokee', written(0xabaa, 0xab72, 0xab7a, 0xab71, 0xab72), 'Start'],
    ['letters of Lisu', written(0xa4d6, 0xa4e1, 0xa4ee, 0xa4dc, 0xa4f0), 'Glaze'],
    ['letters of Coptic', written(0x2c94, 0x2c93, 0x2c98, 0x2c9f), 'Kimo'],
    ['letters of Cyrillic', TAR, 'Tar'],
    ['letters of Greek, the capital that is drawn as a C among them', written(0x3f9, 0x3bf, 0x3b9, 0x39d), 'Coin'],
    ['letters of Armenian', written(0x54f, 0x585, 0x57c), 'Son'],
  ])('where one is written in %s and the other in plain ones', (_letters, one, other) => {
    expect(alike(one, other)).toBe(true)
  })

  it.each([0x115f, 0x1160, 0x3164, 0xffa0])('where one holds the letter of number %i, which draws nothing, between two letters', (filler) => {
    expect(alike(`Ki${mark(filler)}ln`, 'Kiln')).toBe(true)
    expect(alike(`${mark(0x422)}${mark(filler)}${mark(0x430)}${mark(0x433)}`, TAR)).toBe(true)
  })

  it('where both are of one script but for one letter of the second, which is Latin', () => {
    expect(alike(TAR, TAR_MIXED)).toBe(true)
  })

  it('where each is written wholly in another script', () => {
    expect(alike(TAR, written(0x3a4, 0x3b1, 0x280))).toBe(true)
    expect(alike(written(0x41e, 0x422), written(0x39f, 0x3a4))).toBe(true)
  })

  it('where they have the same letters', () => {
    expect(alike('Glaze times', 'glaze-times')).toBe(true)
    expect(alike(TAR, TAR.toLowerCase())).toBe(true)
  })
})

describe('two names do not draw alike', () => {
  it.each<[string, string, string]>([
    ['Cherokee', written(0x13a0, 0x13b3, 0x13a5), written(0x13a0, 0x13d4, 0x13a5)],
    ['Greek', written(0x3c4, 0x3c3, 0x3c0), written(0x3c4, 0x3bf, 0x3c0)],
    ['Cyrillic', written(0x43c, 0x435, 0x43b), written(0x43c, 0x451, 0x43b)],
    ['Cyrillic with a raised comma, which is of no one script,', written(0x43c, 0x2bc, 0x435, 0x43b), written(0x43c, 0x2bc, 0x451, 0x43b)],
    ['Cyrillic with a digit', `${written(0x43c, 0x435, 0x43b)} 2`, `${written(0x43c, 0x451, 0x43b)} 2`],
  ])('where both are written wholly in %s and differ by a letter', (_script, one, other) => {
    expect(nameDrawn(one).drawn).toBe(nameDrawn(other).drawn)
    expect(alike(one, other)).toBe(false)
  })

  it('where a letter has an accent and the other has none', () => {
    expect(alike(`Glaz${mark(0xe9)}`, 'Glaze')).toBe(false)
    expect(alike(`Glaze${mark(0x301)}`, 'Glaze')).toBe(false)
  })

  it('where one has no letter that draws, whatever the other is', () => {
    const [signs, fillers] = ['!!! --- ???', written(0x115f, 0x1160, 0x3164, 0xffa0)]
    for (const one of [signs, fillers, '']) for (const other of [signs, fillers, '', 'Kiln']) expect(alike(one, other)).toBe(false)
  })
})

describe('the forms of a name', () => {
  it.each<[string, string, string | null]>([
    ['letters of one script', TAR, 'Cyrillic'],
    ['letters of one script with digits, blanks and a raised comma', `${TAR}${RAISED_COMMA} 7`, 'Cyrillic'],
    ['a letter of Greek in a mathematical form', mark(0x1d6c2), 'Greek'],
    ['letters of two scripts', TAR_MIXED, null],
    ['small capitals, which are letters of Latin', written(0x1d0b, 0x026a), null],
    ['digits alone', '2 7', null],
    ['a raised comma alone', RAISED_COMMA, null],
    ['no letter', '---', null],
  ])('of %s name the script', (_what, name, script) => {
    expect(nameDrawn(name).script).toBe(script)
  })

  it('take one look into the table for each letter of a name of the most letters', () => {
    let looks = 0
    const counting = { get: (): string | undefined => ((looks += 1), 'a') }
    expect(nameDrawn(mark(0x430).repeat(EXTENSION_LIMITS.name), counting).drawn).toBe('a'.repeat(EXTENSION_LIMITS.name))
    expect(looks).toBe(24)
  })
})
