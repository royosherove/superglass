import { afterEach, describe, expect, it, vi } from 'vitest'
import { lettersOf } from './letters'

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
