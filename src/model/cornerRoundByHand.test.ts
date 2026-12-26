import { describe, expect, it } from 'vitest'
import { CUT_CORNER, cornerDrawn, withCorner, withRoundCorner } from './radiusWord'
import { LATER_WORDS } from './testing/cornerWords'

/** The hand of a person who asks for round corners: it takes off the one word that cuts them and writes nothing else. */

/** A style of the ferry: a fill and a radius beside whatever it says of its corners. */
const deck = (corner?: unknown): { fill: string; radius: number; corner?: string } => ({ fill: '#2f6f4e', radius: 18, ...(corner === undefined ? {} : { corner: corner as string }) })

describe('round corners asked by hand', () => {
  it('takes the word that cuts off a style and leaves no key behind, every other word as it was', () => {
    const cut = deck(CUT_CORNER)
    const round = withRoundCorner(cut)
    expect(Object.keys(round)).toEqual(['fill', 'radius'])
    expect(round).toEqual(deck())
    expect(cut).toEqual(deck(CUT_CORNER))
  })

  it('hands back the style itself where it says nothing of its corners', () => {
    const plain = deck()
    expect(withRoundCorner(plain)).toBe(plain)
  })

  it.each(LATER_WORDS)('hands back the style itself where it keeps the word %s of a later build: it is drawn round already', (word) => {
    const later = deck(word)
    expect(cornerDrawn('box', { width: 200, depth: 120 }, later)?.cut).toBe(false)
    expect(withRoundCorner(later)).toBe(later)
    expect(JSON.stringify(later)).toBe(JSON.stringify(deck(word)))
  })

  it.each<[what: string, value: unknown]>([
    ['a number', 7],
    ['a record', { cut: true }],
    ['a list', [CUT_CORNER]],
  ])('leaves %s that a drawing built in memory holds under the word, and the hand that cuts lays the word over it', (_what, value) => {
    const odd = deck(value)
    expect(withRoundCorner(odd)).toBe(odd)
    expect(withCorner(odd, CUT_CORNER).corner).toBe(CUT_CORNER)
  })

  it('cut and then round by hand gives a style equal to the first, key for key', () => {
    const first = deck()
    const back = withRoundCorner(withCorner(first, CUT_CORNER))
    expect(JSON.stringify(back)).toBe(JSON.stringify(first))
  })

  it('a cut laid over a word of a later build is taken off whole by the round hand', () => {
    expect(withRoundCorner(withCorner(deck(LATER_WORDS[0]), CUT_CORNER))).toEqual(deck())
  })
})
