import { describe, expect, it } from 'vitest'
import { everyCodePoint } from '../testing/marks'
import { showLines, showWhole } from './fields'
import { describeView, readViewState } from './view'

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

describe('the mark that a copied page leaves where a picture stood (U+FFFC)', () => {
  const OBJECT = String.fromCodePoint(0xfffc)
  /** The blank of braille: honest braille is written with it, so it passes beside the four. */
  const BRAILLE_BLANK = String.fromCodePoint(0x2800)

  it('is written out by showWhole and by showLines', () => {
    expect(showWhole(`a${OBJECT}b`)).toBe('"a\\ufffcb"')
    expect(showLines(`a${OBJECT}b`)).toBe('a\\ufffcb')
  })

  it('is written out in the words and the rows of a stop that the text of the view says', () => {
    const report = { appMode: 'factory', factoryView: 'observe', viewMode: '2d', run: { status: 'ready', headline: '11 of 13 done' }, time: 2400 }
    const text = describeView(readViewState({ ...report, stop: { words: `Paused at Review${OBJECT}agent.`, rows: [`First${OBJECT}visit here.`] } }))
    expect(text).not.toContain(OBJECT)
    expect(text).toContain('Paused at Review\\ufffcagent.')
    expect(text).toContain('First\\ufffcvisit here.')
  })

  it.each([...PASS, BRAILLE_BLANK].map((passes) => [`U+${passes.codePointAt(0)?.toString(16).toUpperCase()}`, passes]))('leaves %s as it is: a joiner, a selector of an emoji or the blank of braille', (_number, passes) => {
    expect(showWhole(`a${passes}b`)).toBe(`"a${passes}b"`)
    expect(showLines(`a${passes}b`)).toBe(`a${passes}b`)
  })
})
