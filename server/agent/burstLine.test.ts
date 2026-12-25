import { describe, expect, it } from 'vitest'
import { describedByAnswer, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view that asks for a burst of the data flow: what was asked,
 * in fixed words, and never that packets were sent.
 */

const TOOL = 'mcp__superglass__set_view'
const line = (call: Record<string, unknown>): string => describeToolCall(TOOL, { id: 'quarry', ...call }).line

describe('the line of the chat for a burst that was asked', () => {
  it('says what was asked, in fixed words', () => {
    expect(line({ flow: 'burst' })).toBe('Asked for a burst of the data flow')
  })

  it('says the same whatever stands beside it, and nothing of what was sent', () => {
    expect(line({ flow: 'burst', flowOnly: ['Crusher'], mode: '3d' })).toBe('Asked for a burst of the data flow')
    expect(line({ flow: 'burst' })).not.toMatch(/sent|packet/i)
  })

  it('is the line of the call, not made anew from the answer', () => {
    expect(describedByAnswer(TOOL, { id: 'quarry', flow: 'burst' })).toBeUndefined()
  })

  it('leaves the lines of play, pause and stop as they were', () => {
    const before = ['play', 'pause', 'stop'].map((flow) => line({ flow }))
    expect(before.every((one) => !one.includes('burst'))).toBe(true)
    expect(line({ flow: 'Burst' })).not.toBe('Asked for a burst of the data flow')
  })
})
