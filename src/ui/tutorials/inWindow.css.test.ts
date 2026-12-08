import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'
import { IN_WINDOW } from './inWindow'

/** The card that stands in the window while the pointer rests on it, as the sheet draws it: by the mark and the corner ./inWindow.ts lays on it. */
const RULE = declarations(sheet('ui/tutorials/tutorials.css'), `.tutorial-card[${IN_WINDOW.mark}]`)

describe('the card that stands in the window, as the sheet draws it', () => {
  it('is fixed in the window: the stage’s edge does not cut it', () => {
    expect(RULE.get('position')).toBe('fixed')
  })

  it('is moved by the stage’s corner, and so stands where it stood on the stage', () => {
    expect(RULE.get('translate')).toBe(`var(${IN_WINDOW.left}) var(${IN_WINDOW.top})`)
  })
})
