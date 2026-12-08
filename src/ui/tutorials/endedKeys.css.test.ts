import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The line of a card whose tutorial has ended that says how the keyboard reaches its buttons (./Card.tsx draws it
 * with this class), as the sheet has it. It is the one sentence that says how to go on, read from where the card
 * is read: what a page paints of it is measured in the running app.
 */
const CSS = sheet('ui/tutorials/tutorials.css')
const KEYS = declarations(CSS, '.tutorial-card__keys')
const NOTE = declarations(CSS, '.tutorial-card__note')

describe('the ended card’s line that names its keys, as the sheet has it', () => {
  it('is read as a task’s sentence is: it sets no size and no colour of its own, where the card’s small note sets both', () => {
    expect([KEYS.has('font-size'), KEYS.has('color'), NOTE.has('font-size'), NOTE.has('color')]).toEqual([false, false, true, true])
  })

  it('keeps a key whole on one line, as the card’s sentences do', () => {
    expect(declarations(CSS, '.tutorial-card__keys .k-kbd').get('white-space')).toBe('nowrap')
  })
})
