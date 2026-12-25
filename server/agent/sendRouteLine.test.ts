import { describe, expect, it } from 'vitest'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of show_scenario that sends one piece of work or lights the route of
 * a story: what was asked, in fixed words, and never that a piece was sent or a route lit.
 */

const line = (call: Record<string, unknown>): string => describeToolCall('mcp__superglass__show_scenario', { id: 'cannery', ...call }).line

describe('the line of the chat for a piece of work and a route that were asked', () => {
  it('says each alone in fixed words', () => {
    expect(line({ sendOne: true })).toBe('Asked to send one piece of work')
    expect(line({ route: true })).toBe('Asked to light the route of the story so far')
    expect(line({ route: false })).toBe('Asked to light only the step of the story')
  })

  it('never says that a piece was sent or a route lit', () => {
    for (const call of [{ sendOne: true }, { route: true }, { route: false }]) expect(line(call)).not.toMatch(/^(Sent|Lit)\b/)
  })

  it('says them behind a speed and a piece of work let go and before a breakpoint', () => {
    expect(line({ speed: 2, work: 'none', sendOne: true, route: true, breakpoint: { do: 'clearAll' } })).toBe(
      'Set the speed to 2×, then stopped following a piece of work, then asked to send one piece of work, then asked to light the route of the story so far, then cleared all breakpoints',
    )
  })

  it('says them after what the call shows', () => {
    expect(line({ view: 'story', route: true })).toMatch(/, then asked to light the route of the story so far$/)
  })

  it('says a form that the tool refuses as the call with none of them', () => {
    const none = line({ view: 'simulate' })
    expect(line({ view: 'simulate', sendOne: false })).toBe(none)
    expect(line({ view: 'simulate', sendOne: 'true' })).toBe(none)
    expect(line({ view: 'simulate', route: 'on' })).toBe(none)
  })

  it('leaves the lines of a speed, a piece of work let go and a breakpoint as they were', () => {
    expect(line({ speed: 4 })).toBe('Set the speed to 4×')
    expect(line({ work: 'none' })).toBe('Stopped following a piece of work')
    expect(line({ breakpoint: { do: 'putBack' } })).toBe('Put the cleared breakpoints back')
  })
})
