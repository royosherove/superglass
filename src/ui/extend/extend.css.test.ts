import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The names of what is built in, in File, Extensions, as their sheet says them. The page holds one name a thing
 * (extend.dom.test.tsx); what tells two names apart for the eye is drawn by the sheet alone, and no test of the
 * page sees it.
 */
const CSS = sheet('ui/extend/extend.css')

describe('the names of what is built in', () => {
  it('have a middle dot after every name but the last: without it they would run together', () => {
    expect(declarations(CSS, '.xt__names li:not(:last-child)::after').get('content')).toBe("'·'")
  })
})

describe('the rows of File, Extensions', () => {
  it('are parted by a hairline, with no box round each; the heading over them is set without letter-spacing', () => {
    const row = declarations(CSS, '.xt__row')
    expect(['border', 'border-radius', 'background'].filter((property) => row.has(property))).toEqual([])
    expect(declarations(CSS, '.xt__row + .xt__row').get('border-top')).toBe('1px solid var(--line)')
    expect(declarations(CSS, '.xt__title').has('letter-spacing')).toBe(false)
  })
})

describe('the head of what was not added', () => {
  it('breaks anywhere: a name of one long word keeps the dialog where it stands', () => {
    expect(declarations(CSS, '.xt__faults-head').get('overflow-wrap')).toBe('anywhere')
  })
})
