import { describe, expect, it } from 'vitest'
import { viewActions } from './commands/view'
import { UsageError } from './errors'

/** `view <diagram> phase next` and `back`: the word goes to the server as it was typed, which knows the drawing's phases. */

function refused(...asked: Parameters<typeof viewActions>): string {
  try {
    viewActions(...asked)
  } catch (error) {
    if (error instanceof UsageError) return error.message
    throw error
  }
  return ''
}

describe('view: the verb phase with next and back', () => {
  it('sends the word as it was typed: a phase of that name or id comes first, and the server knows them', () => {
    expect(viewActions('phase', ['next'])).toEqual([{ type: 'view', phase: 'next' }])
    expect(viewActions('phase', ['Back'])).toEqual([{ type: 'view', phase: 'Back' }])
  })

  it('with no word after it says the two words, and that a phase with such a name or id comes first', () => {
    expect(refused('phase', [])).toBe(
      '"view phase" takes one phase after it, by its name or its id, or none for every phase: not nothing. The words next and back step one phase on or back; a phase of the drawing with such a name or id comes first.',
    )
  })
})
