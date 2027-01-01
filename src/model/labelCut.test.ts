import { describe, expect, it } from 'vitest'
import { IN_A_SENTENCE, shortLabel } from './labelCut'

/** A cook: a person, a joiner and a pan, five units that are one letter to whoever reads them. */
const COOK = '\u{1f469}\u200d\u{1f373}'
/** A letter with a column of marks laid on it. */
const TALL = `a${'\u0301'.repeat(200)}`

describe('a label as a sentence says it back', () => {
  it('is on one line, whole where it has the room', () => {
    expect(shortLabel('  Bread\n\toven ')).toBe('Bread oven')
    expect(shortLabel('x'.repeat(48))).toBe('x'.repeat(48))
    expect(shortLabel(COOK.repeat(9))).toBe(COOK.repeat(9))
  })

  it('is cut after the units that it has the room for, where its letters are of one unit', () => {
    expect(shortLabel('x'.repeat(49))).toBe(`${'x'.repeat(48)}…`)
    expect(shortLabel('x'.repeat(49), 40)).toBe(`${'x'.repeat(40)}…`)
  })

  it.each([
    ['an emoji of two units', '\u{1f950}', 24],
    ['an emoji of several parts', COOK, 9],
    ['a flag of two letters', '\u{1f1e8}\u{1f1ed}', 12],
    ['a letter with an accent laid on it', 'e\u0301', 24],
  ])('is cut before the letter that does not fit whole: %s', (_, letter, fit) => {
    expect(shortLabel(letter.repeat(60))).toBe(`${letter.repeat(fit)}…`)
    expect(shortLabel(`${'x'.repeat(IN_A_SENTENCE - 1)}${letter} and on`)).toBe(`${'x'.repeat(IN_A_SENTENCE - 1)}…`)
  })

  it('takes no more room for a first letter that is longer than all of it', () => {
    expect(shortLabel(TALL)).toBe(`${TALL.slice(0, 48)}…`)
    expect(shortLabel(`x${TALL}`)).toBe('x…')
  })

  it('keeps every beginning of a letter whole, whatever the room', () => {
    const text = `Ten ${COOK}${COOK} bake \u{1f950} and e\u0301clairs`
    for (let most = 1; most < text.length; most += 1) {
      const said = shortLabel(text, most).slice(0, -1)
      expect(text.startsWith(said), String(most)).toBe(true)
      expect(said.length, String(most)).toBeLessThanOrEqual(most)
      expect([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].some(({ index }) => index === said.length), String(most)).toBe(true)
    }
  })
})
