import { afterEach, describe, expect, it, vi } from 'vitest'
import { lettersOf, widestOf } from './letters'

const of = (...codes: number[]): string => String.fromCodePoint(...codes)
const JOINER = 0x200d
/** A man, a woman and a girl joined into one sign; the flag of France; an e with an accent laid on it; a heart with its selector. */
const FAMILY = of(0x1f468, JOINER, 0x1f469, JOINER, 0x1f467)
const FLAG = of(0x1f1eb, 0x1f1f7)
const ACCENTED = of(0x65, 0x301)
const HEART = of(0x2764, 0xfe0f)

describe('the letters of a text as a person sees them', () => {
  it.each([
    ['an emoji of several parts', FAMILY],
    ['a flag of two letters', FLAG],
    ['a letter with an accent laid on it', ACCENTED],
    ['a sign with its selector', HEART],
  ])('%s is one letter', (_, sign) => {
    expect([...lettersOf(`a${sign}b`)]).toEqual(['a', sign, 'b'])
  })

  it('gives the letters of plain words one by one, and none of an empty text', () => {
    expect([...lettersOf('CI pipe')]).toEqual(['C', 'I', ' ', 'p', 'i', 'p', 'e'])
    expect([...lettersOf('')]).toEqual([])
  })

  it('gives the first letters without reading on: a long text costs what is asked of it', () => {
    const letters = lettersOf(`ab${'x'.repeat(1_000_000)}`)
    expect([letters.next().value, letters.next().value]).toEqual(['a', 'b'])
  })

  describe('where the engine has no segmenter of letters', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.resetModules()
    })

    it('gives whole characters: no half of a pair, and a letter of several characters as several', async () => {
      vi.stubGlobal('Intl', {})
      vi.resetModules()
      const bare = await import('./letters')
      const face = of(0x1f600)
      expect([...bare.lettersOf(`a${face}${ACCENTED}`)]).toEqual(['a', face, 'e', of(0x301)])
    })
  })
})

describe('how wide a letter is drawn at the most', () => {
  it('is 620 thousandths of the size of the letters for a digit, 810 for any other character of ASCII and 1,000 for any other', () => {
    expect(['0', '9', 'W', ' ', '-', '~', of(0xe9), of(0x5d0), of(0x6f22), '…'].map(widestOf)).toEqual([620, 620, 810, 810, 810, 810, 1000, 1000, 1000, 1000])
  })

  it('is the sum of the characters of a letter that is made of several', () => {
    expect([ACCENTED, FLAG, FAMILY].map(widestOf)).toEqual([1810, 2000, 5000])
    expect(widestOf('')).toBe(0)
  })
})
