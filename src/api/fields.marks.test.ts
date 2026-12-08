import { describe, expect, it } from 'vitest'
import { everyCodePoint } from '../testing/marks'
import { showLines, showWhole } from './fields'

/**
 * The marks that a message writes out are listed in the code, so that every engine writes out the same ones.
 * Here the list is held against the classes of Unicode as this engine knows them: what no person sees, what
 * turns the order of a line, the controls and the separators of lines and of paragraphs. An engine that knows
 * a mark of a later Unicode turns this case red: the mark then joins the list, or the four that pass.
 */

const UNSEEN_OR_OBEYED = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cc}\p{Zl}\p{Zp}]/u

/** The two joiners and the two selectors of an emoji: Persian, Hindi and an emoji of several parts are written with them. */
const PASS = [0x200c, 0x200d, 0xfe0e, 0xfe0f].map((point) => String.fromCodePoint(point))

describe('the marks that a message writes out, held against the classes of Unicode', () => {
  const marks = everyCodePoint().filter((point) => UNSEEN_OR_OBEYED.test(point))

  it('showWhole writes out every code point of those classes but the two joiners and the two selectors of an emoji', () => {
    expect(marks.length).toBeGreaterThan(4_000)
    expect(marks.filter((mark) => showWhole(mark) === `"${mark}"`)).toEqual(PASS)
  })

  it('showLines keeps the tab and the line break beside those four, and writes out every other', () => {
    expect(marks.filter((mark) => showLines(mark) === mark)).toEqual(['\t', '\n', ...PASS])
  })
})
