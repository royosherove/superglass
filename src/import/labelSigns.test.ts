import { describe, expect, it } from 'vitest'
import { LABEL_SIGNS, labelSigns } from './labelSigns'

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const everyOf = (runs: ReadonlyArray<readonly [number, number]>): number[] => runs.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, nth) => first + nth))
const written = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`

const GONE = everyOf(LABEL_SIGNS.gone)
const BREAKS = everyOf(LABEL_SIGNS.breaks)
const LINE_ENDS = everyOf(LABEL_SIGNS.lineEnds)
const JOINERS = everyOf(LABEL_SIGNS.joiners)

/** The signs of the same kind that a script draws or that its words need. */
const STAY = [...everyOf([[0x0600, 0x0605], [0x0890, 0x0891], [0x13430, 0x1343f]]), 0x06dd, 0x070f, 0x08e2, 0x180e, 0x110bd, 0x110cd]

/** Words that are written with a joiner inside them, each sign by its number. */
const WORDS_WITH_A_JOINER: ReadonlyArray<readonly [script: string, word: string]> = [
  ['Persian', sign(0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645)],
  ['Arabic', sign(0x0647, 0x200d, 0x0640)],
  ['Devanagari', sign(0x0915, 0x094d, 0x200d, 0x0937)],
  ['Devanagari, the non-joiner', sign(0x0915, 0x094d, 0x200c, 0x0937)],
  ['Bengali', sign(0x09b0, 0x200d, 0x09cd, 0x09af)],
  ['Malayalam', sign(0x0d28, 0x0d4d, 0x200d, 0x0d31)],
  ['Sinhala', sign(0x0d9a, 0x0dca, 0x200d, 0x0dbb)],
  ['Adlam', sign(0x1e900, 0x200d, 0x1e901)],
]

/** Honest words with no sign of the class in them. */
const PLAIN_WORDS = [sign(0x05e9, 0x05dc, 0x05d5, 0x05dd), sign(0x05e9, 0x05b8, 0x05c1, 0x05dc, 0x05d5, 0x05b9, 0x05dd), sign(0x0633, 0x0644, 0x0627, 0x0645), sign(0x0928, 0x092e, 0x0938, 0x094d, 0x0924, 0x0947), 'Quay 7, intake']

describe('the signs of a label of a file of another format', () => {
  it('names 28 signs that go, the space of no width, the two separators, the two joiners and the halves of a pair', () => {
    expect([GONE.length, BREAKS.length, LINE_ENDS.length, JOINERS.length]).toEqual([28, 1, 2, 2])
    expect(LABEL_SIGNS.halves).toEqual([[0xd800, 0xdfff]])
  })

  it.each([...GONE, ...BREAKS].map((code) => [written(code), code] as const))('%s goes: between letters, at both ends, alone', (_, code) => {
    const one = sign(code)
    expect(labelSigns(`al${one}pha`)).toBe('alpha')
    expect(labelSigns(`${one}alpha${one}`)).toBe('alpha')
    expect(labelSigns(one)).toBe('')
    expect(labelSigns(`${sign(0x05e9)}${one}${sign(0x05dc)}`)).toBe(sign(0x05e9, 0x05dc))
  })

  it.each(LINE_ENDS.map((code) => [written(code), code] as const))('%s is a line feed', (_, code) => {
    expect(labelSigns(`first${sign(code)}second`)).toBe('first\nsecond')
  })

  it.each(STAY.map((code) => [written(code), code] as const))('%s stays', (_, code) => {
    const words = `${sign(0x0633)}${sign(code)}${sign(0x0644)}`
    expect(labelSigns(words)).toBe(words)
  })

  it.each(WORDS_WITH_A_JOINER)('a word of %s keeps its joiner', (_, word) => {
    expect(labelSigns(word)).toBe(word)
    expect(labelSigns(`alpha ${word} beta`)).toBe(`alpha ${word} beta`)
  })

  it.each(PLAIN_WORDS.map((word) => [word] as const))('honest words stay as they are: %s', (word) => {
    expect(labelSigns(word)).toBe(word)
  })

  it.each(JOINERS.map((code) => [written(code), code] as const))('%s goes between two letters of which one is of no joined script, in a run of two, and alone', (_, code) => {
    const one = sign(code)
    expect(labelSigns(`al${one}pha`)).toBe('alpha')
    expect(labelSigns(`${sign(0x05e9)}${one}${sign(0x05dc)}`)).toBe(sign(0x05e9, 0x05dc))
    expect(labelSigns(`${sign(0x0633)}${one}x`)).toBe(`${sign(0x0633)}x`)
    expect(labelSigns(`${sign(0x0633)}${one}${one}${sign(0x0644)}`)).toBe(sign(0x0633, 0x0644))
    expect(labelSigns(one)).toBe('')
  })

  it('a joiner stays between two picture signs that it makes one, and the non-joiner does not', () => {
    const family = sign(0x1f469, 0x200d, 0x1f467)
    const atADesk = sign(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb)
    const flag = sign(0x1f3f3, 0xfe0f, 0x200d, 0x1f308)
    for (const picture of [family, atADesk, flag]) expect(labelSigns(`Team ${picture}`)).toBe(`Team ${picture}`)
    expect(labelSigns(sign(0x1f469, 0x200c, 0x1f467))).toBe(sign(0x1f469, 0x1f467))
    expect(labelSigns(`a${sign(0x200d, 0x1f467)}`)).toBe(`a${sign(0x1f467)}`)
  })

  it('a text with none of the signs is answered as it is, and a text read twice is as it was read once', () => {
    const plain = 'Intake\nof the quay'
    expect(labelSigns(plain)).toBe(plain)
    const every = [...GONE, ...BREAKS, ...LINE_ENDS, ...JOINERS].map((code) => `${sign(0x0633)}${sign(code)}x`).join('')
    expect(labelSigns(labelSigns(every))).toBe(labelSigns(every))
  })
})
