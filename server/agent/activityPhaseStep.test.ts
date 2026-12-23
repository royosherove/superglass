import { describe, expect, it } from 'vitest'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view with the word next or back: the call alone does not say
 * whether a step was meant or a phase that bears the word as its name, so the line is true of both.
 */

const told = (asked: Record<string, unknown>): string => describeToolCall('mcp__superglass__set_view', { id: 'bakery', ...asked }).line

describe('the chat names a step of the phase in hand', () => {
  it('says the next phase and the phase before, and the phase of that name beside it', () => {
    expect(told({ phase: 'next' })).toBe('Showed the next phase (or the phase named "next", if the drawing has one)')
    expect(told({ phase: ' Back ' })).toBe('Showed the phase before (or the phase named "Back", if the drawing has one)')
  })

  it('goes beside what else the call asked of the view', () => {
    expect(told({ mode: '3d', phase: 'NEXT' })).toBe('Switched to the 3D view and showed the next phase (or the phase named "NEXT", if the drawing has one)')
  })

  it('a word that is near the two is a phase by its name, as before', () => {
    expect(told({ phase: 'nextt' })).toBe('Showed the phase "nextt"')
    expect(told({ phase: 'Next week' })).toBe('Showed the phase "Next week"')
  })
})
