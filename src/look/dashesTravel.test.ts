import { describe, expect, it } from 'vitest'
import type { EdgeStyle } from '../model/types'
import { DRAWN_WORDS, drawsWord, hasDashes, standsByDrawing } from './dashesTravel'

/** A style as far as these rows go; `animate` may be whatever a file by hand could hold. */
const style = (dash: EdgeStyle['dash'], animate?: unknown) => ({ dash, animate }) as Pick<EdgeStyle, 'animate' | 'dash'>

describe('whether the dashes of a connector travel by its drawing', () => {
  it('draws the word march and no other', () => {
    expect(DRAWN_WORDS).toEqual(['march'])
    expect(drawsWord('march')).toBe(true)
  })

  it.each([
    ['a word of another build', 'pulse'],
    ['a word with a capital', 'March'],
    ['an empty word', ''],
    ['a number', 1],
    ['the name of the prototype', '__proto__'],
    ['a name that every list has', 'includes'],
    ['nothing', undefined],
  ])('does not draw %s', (_, word) => {
    expect(drawsWord(word)).toBe(false)
  })

  it('finds dashes on a dashed and on a dotted line and none on a solid one', () => {
    expect([hasDashes('dashed'), hasDashes('dotted'), hasDashes('solid')]).toEqual([true, true, false])
  })

  it.each([
    ['dashed', 'march', null],
    ['dotted', 'march', null],
    ['dashed', undefined, 'no word'],
    ['solid', undefined, 'no word'],
    ['dashed', 'pulse', 'word not drawn'],
    ['solid', 'pulse', 'word not drawn'],
    ['dotted', 'March', 'word not drawn'],
    ['solid', 'march', 'no dashes'],
  ] as const)('a %s line that says %s: %s', (dash, word, stands) => {
    expect(standsByDrawing(style(dash, word))).toBe(stands)
  })
})
