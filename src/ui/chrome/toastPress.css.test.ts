import { describe, expect, it } from 'vitest'
import { declared, rules, sheet } from '../../styles/testing/sheet'

/**
 * A message only says something (after a double click on the stage fell on a message and
 * added no shape): the pointer goes through it to what lies under it, but for the cross of one that waits to be
 * dismissed and the button that copies it. Held by what the sheet says; that a double click on a message adds a
 * shape to the stage under it is e2e/recent-messages.spec.ts's.
 */
const CSS = sheet('ui/chrome/chrome.css')

/** The selectors of the messages' rules that set `pointer-events` to this, in the sheet's order. */
const pointer = (value: string): string[] =>
  rules(CSS)
    .filter(({ head, body }) => head.includes('.chrome-toast') && declared(body).some(([property, set]) => property === 'pointer-events' && set === value))
    .map(({ head }) => head)

describe('the sheet of the messages, for a press', () => {
  it('lets the pointer through the list and every message, leaving or not, over a dialog or not', () => {
    expect(pointer('none')).toEqual(['.chrome-toasts', '.chrome-toast'])
  })

  it('gives a press to the button that copies a message, to its cross and to the button of the command that it offers, and to nothing else of it', () => {
    expect(pointer('auto')).toEqual(['.chrome-toast-offer', '.chrome-toast-copy', '.chrome-toast__close'])
  })
})
