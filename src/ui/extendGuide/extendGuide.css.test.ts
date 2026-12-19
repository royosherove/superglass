import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/** The rows of the dialog that says what a person can add, as their sheet draws them: no test of the page sees it. */
const CSS = sheet('ui/extendGuide/extendGuide.css')

describe('the rows of what a person can add', () => {
  it('are parted by a hairline, with no box round each', () => {
    const row = declarations(CSS, '.xg__row')
    expect(['border', 'border-radius', 'background'].filter((property) => row.has(property))).toEqual([])
    expect(declarations(CSS, '.xg__row + .xg__row').get('border-top')).toBe('1px solid var(--line)')
  })

  it('give the words the room that the button leaves, and break a long word: the button is never pushed out', () => {
    expect(declarations(CSS, '.xg__row').get('grid-template-columns')).toBe('minmax(0, 1fr) auto')
    for (const words of ['.xg__about', '.xg__who']) expect(declarations(CSS, words).get('overflow-wrap'), words).toBe('anywhere')
  })

  it('set every size and colour by a token', () => {
    for (const selector of ['.xg__name', '.xg__about', '.xg__who']) {
      for (const [property, value] of declarations(CSS, selector)) {
        if (property === 'color' || property === 'font-size') expect(value, `${selector} ${property}`).toMatch(/^var\(--[a-z-]+\)$/)
      }
    }
  })
})
