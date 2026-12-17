import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'
import { sizesOf, TEXT_STEPS, USUAL } from '../settings/textSizeChoice'

/** The px of a room that the sheet writes as so many lines of the small text and a rest, for a count of lines and a letter. */
function roomOf(written: string | undefined, lines: number, letter: number): number {
  const [, more, height, rest] = /^calc\(\(?var\(--rail-about-lines\)( \+ 1)?\)? \* ([\d.]+) \* var\(--text-sm\) \+ ([\d.]+)px\)$/.exec(written ?? '') ?? []
  return Math.round(((lines + (more ? 1 : 0)) * Number(height) * letter + Number(rest)) * 10) / 10
}

describe('the lines in which the highlighted tile says its name and what it is for', () => {
  const styles = sheet('ui/rail/rail.css')
  /** The root says its text size only where it is larger than the usual one: one rule holds for every larger size. */
  const linesAt = (step: string): number => Number(declarations(styles, step === USUAL.step ? ':root' : ':root[data-text-size]').get('--rail-about-lines'))

  it('are two at the usual text and three at every larger text: the same words in larger letters need more lines', () => {
    expect(TEXT_STEPS.map(({ step }) => linesAt(step))).toEqual([2, 3, 3, 3])
  })

  it('are where the text is cut, and are the lines of its sheet', () => {
    expect(declarations(styles, '.rail-about').get('-webkit-line-clamp')).toBe('var(--rail-about-lines)')
    expect(declarations(styles, '.rail-flyout__foot').get('line-height')).toBe('1.3')
    expect(declarations(styles, '.rail-library__detail').get('line-height')).toBe('1.3')
  })

  it('have at the usual text the room they always had, to the px', () => {
    const letter = sizesOf(USUAL.step).sm
    expect(roomOf(declarations(styles, '.rail-flyout__foot').get('min-height'), 2, letter)).toBe(46)
    expect(roomOf(declarations(styles, '.rail-flyout__foot[data-with]').get('min-height'), 2, letter)).toBe(62)
    const list = declarations(styles, '.rail-library--grid > .rail-flyout__list')
    expect(roomOf(list.get('padding-bottom'), 2, letter)).toBe(48)
    expect(list.get('scroll-padding-bottom')).toBe(list.get('padding-bottom'))
  })

  it('keep the highlighted tile of the Library clear of the line at every text size: the list leaves the line its lines and its padding', () => {
    const list = declarations(styles, '.rail-library--grid > .rail-flyout__list').get('padding-bottom')
    for (const { step, sizes } of TEXT_STEPS) {
      // The line: its lines, 6 and 7 px of padding and the 1 px of its upper edge.
      expect(roomOf(list, linesAt(step), sizes.sm), step).toBeGreaterThanOrEqual(linesAt(step) * 1.3 * sizes.sm + 14)
    }
  })
})
