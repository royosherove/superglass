import { describe, expect, it } from 'vitest'
import type { EdgeStyle } from '../model/types'
import { DRAWN_WORDS, drawsWord, hasDashes, movesBy, standsByDrawing } from './dashesTravel'

/** A style as far as these rows go; `animate` and `glow` may be whatever a file by hand could hold. */
const style = (dash: EdgeStyle['dash'], animate?: unknown, glow?: unknown) => ({ dash, animate, glow }) as Pick<EdgeStyle, 'animate' | 'dash' | 'glow'>

describe('whether the line of a connector moves by its drawing', () => {
  it('draws the words march and pulse and no other', () => {
    expect(DRAWN_WORDS).toEqual(['march', 'pulse'])
    expect([drawsWord('march'), drawsWord('pulse')]).toEqual([true, true])
  })

  it.each([
    ['a word of another build', 'ripple'],
    ['pulse with a capital', 'Pulse'],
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
    ['dashed', 'ripple', 'word not drawn'],
    ['solid', 'ripple', 'word not drawn'],
    ['dotted', 'March', 'word not drawn'],
    ['solid', 'march', 'no dashes'],
  ] as const)('a %s line that says %s: %s', (dash, word, stands) => {
    expect(standsByDrawing(style(dash, word))).toBe(stands)
  })

  it.each([
    ['solid', 'pulse', 0.6, null],
    ['dashed', 'pulse', 0.6, null],
    ['dotted', 'pulse', 1, null],
    ['solid', 'pulse', 7, null],
    ['solid', 'pulse', undefined, 'no glow'],
    ['solid', 'pulse', 0, 'no glow'],
    ['solid', 'pulse', -0.4, 'no glow'],
    ['solid', 'pulse', '0.6', 'no glow'],
    ['solid', 'pulse', Number.NaN, 'no glow'],
    ['solid', 'pulse', Number.POSITIVE_INFINITY, 'no glow'],
    ['dashed', 'pulse', undefined, 'no glow'],
    ['dotted', 'pulse', 0, 'no glow'],
    ['solid', 'march', 0.6, 'no dashes'],
    ['dashed', 'march', 0.6, null],
    ['dashed', 'Pulse', 0.6, 'word not drawn'],
    ['dashed', 'ripple', 0.6, 'word not drawn'],
    ['dashed', undefined, 0.6, 'no word'],
  ] as const)('a %s line that says %s with a glow of %s: %s', (dash, word, glow, stands) => {
    expect(standsByDrawing(style(dash, word, glow))).toBe(stands)
  })

  it.each([
    ['dashed', 'march', undefined, 'march'],
    ['dashed', 'march', 0.6, 'march'],
    ['solid', 'pulse', 0.6, 'pulse'],
    ['dashed', 'pulse', 0.6, 'pulse'],
    ['dashed', 'pulse', undefined, null],
    ['solid', 'march', 0.6, null],
    ['dashed', 'ripple', 0.6, null],
    ['dashed', undefined, 0.6, null],
  ] as const)('a %s line that says %s with a glow of %s moves by %s', (dash, word, glow, by) => {
    expect(movesBy(style(dash, word, glow))).toBe(by)
  })
})
