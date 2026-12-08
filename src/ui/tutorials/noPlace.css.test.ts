import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The tutorial's own card while it has no place (./usePlace.ts gives it none until what it is placed by has
 * come), as the sheet has it: on the page, laid out, and not drawn. The mark of a place is Card.tsx's `data-placed`.
 */
const CSS = sheet('ui/tutorials/tutorials.css')

describe('the tutorial’s card with no place yet, as the sheet has it', () => {
  it('is not drawn: nothing of it is seen, pressed, reached by a key or said to a screen reader', () => {
    expect(declarations(CSS, '.tutorial-card[data-tutorial-card]:not([data-placed])').get('visibility')).toBe('hidden')
  })

  it('is laid out all the same, so that its height can be measured before it has a place', () => {
    expect(declarations(CSS, '.tutorial-card[data-tutorial-card]:not([data-placed])').has('display')).toBe(false)
  })

  it('is the tutorial’s card alone: the offer of a first run is placed as it comes', () => {
    expect(declarations(CSS, '.tutorial-card:not([data-placed])').size).toBe(0)
  })
})
