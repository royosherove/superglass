import { describe, expect, it } from 'vitest'
import { HEADING_SCALES } from '../../model/noteDoc'
import { declarations, rules, sheet } from '../../styles/testing/sheet'

/** An explanation on the page, as its sheet says it: what a page lays out of it is measured in the running app. */
const CSS = sheet('ui/explain/explain.css')

describe('the sheet of an explanation', () => {
  it('draws a link that cannot be pressed as the words round it: no rule marks it as a link', () => {
    expect(rules(CSS).filter(({ head }) => head.includes('.explain__link'))).toEqual([])
    expect(declarations(CSS, '.explain a').get('text-decoration')).toBe('underline')
  })

  it('cuts an explanation at 18 times its words’ size, or where what holds it allows less', () => {
    expect(declarations(CSS, '.explain-cut').get('max-height')).toBe('var(--explain-cut-at, 18em)')
  })

  it('breaks a paragraph where its words do: a line begun with Enter is a line on the page', () => {
    expect(declarations(CSS, '.explain p').get('white-space')).toBe('pre-line')
  })

  it.each([1, 2, 3] as const)('sets a heading that says its size %i as large as the stage draws it on a note', (size) => {
    expect(declarations(CSS, `.explain > .explain__heading.explain__heading--${size}`).get('font-size')).toBe(`${HEADING_SCALES[size - 1]}em`)
  })

  it('leaves a heading that says no size at the size of the words round it', () => {
    expect(declarations(CSS, '.explain__heading').has('font-size')).toBe(false)
  })

  it('breaks a line to mind inside a word that is longer than the column: the end of a long host stays in sight', () => {
    expect(declarations(CSS, '.explain-dialog__mind').get('overflow-wrap')).toBe('anywhere')
  })
})
