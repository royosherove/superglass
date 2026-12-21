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

  it('stand a row’s two buttons one above the other at the row’s end, a step of the scale apart', () => {
    const doors = declarations(CSS, '.xg__doors')
    expect([doors.get('display'), doors.get('flex-direction'), doors.get('align-items')]).toEqual(['flex', 'column', 'flex-end'])
    expect(doors.get('gap')).toMatch(/^var\(--sp-[0-9]\)$/)
  })

  it('make the name a button that reads as the name: no padding, no border, the name’s own letters, and a sign no taller than a letter', () => {
    const opens = declarations(CSS, '.xg__opens')
    expect([opens.get('padding'), opens.get('border'), opens.get('font'), opens.get('color'), opens.get('background')]).toEqual(['0', '0', 'inherit', 'inherit', 'none'])
    expect(declarations(CSS, '.xg__chevron').get('height')).toBe('1em')
    expect(declarations(CSS, ".xg__opens[aria-expanded='false'] > .xg__chevron").get('transform')).toBe('rotate(-90deg)')
  })

  it('lay what an open row adds across the whole row, under its words and its buttons, and break a long word there', () => {
    const more = declarations(CSS, '.xg__more')
    expect([more.get('grid-column'), more.get('overflow-wrap')]).toEqual(['1 / -1', 'anywhere'])
    // Shown and hidden by being there or not: nothing of the sheet can show a closed row's part.
    expect(more.has('display')).toBe(false)
    expect(declarations(CSS, '.xg__example').get('grid-template-columns')).toBe('minmax(0, 1fr) minmax(0, 2fr)')
  })

  it('stand the button that saves an example under its words, where they begin, a step of the scale below them: a long name never pushes it out', () => {
    const save = declarations(CSS, '.xg__save')
    expect([save.get('grid-column'), save.get('justify-self')]).toEqual(['2', 'start'])
    expect(save.get('margin-top')).toMatch(/^var\(--sp-[0-9]\)$/)
    expect(save.get('margin-left')).toMatch(/^calc\(-1 \* var\(--sp-[0-9]\)\)$/)
    expect(['width', 'min-width', 'position', 'float'].filter((property) => save.has(property))).toEqual([])
  })

  it('set every size and colour by a token', () => {
    for (const selector of ['.xg__name', '.xg__about', '.xg__who', '.xg__chevron', '.xg__more', '.xg__examples-head', '.xg__example-name', '.xg__found', '.xg__save']) {
      for (const [property, value] of declarations(CSS, selector)) {
        if (property === 'color' || property === 'font-size') expect(value, `${selector} ${property}`).toMatch(/^var\(--[a-z-]+\)$/)
      }
    }
  })
})
