import { describe, expect, it } from 'vitest'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of show_scenario that sets the speed or lets go of a piece of work:
 * one clause each, after the line of the scenario where the same call shows one, and alone where it shows none.
 */

const line = (call: Record<string, unknown>): string => describeToolCall('mcp__superglass__show_scenario', { id: 'bakery', ...call }).line

describe('the line of the chat for a speed and for a piece of work let go', () => {
  it('says a speed asked alone, and names no scenario as shown', () => {
    expect(line({ speed: 4 })).toBe('Set the speed to 4×')
    expect(line({ speed: 0.25 })).toBe('Set the speed to 0.25×')
    expect(line({ speed: 'faster' })).toBe('Set the speed one step faster')
    expect(line({ speed: 'slower' })).toBe('Set the speed one step slower')
  })

  it('says a piece of work let go alone, and never that one named none is followed', () => {
    expect(line({ work: 'none' })).toBe('Stopped following a piece of work')
    expect(line({ work: 'None' })).toBe('Stopped following a piece of work')
    expect(line({ scenario: 'Morning bake', work: 'none' })).not.toMatch(/following (the )?none/i)
  })

  it('says both, then a breakpoint, in the order in which the page does them', () => {
    expect(line({ speed: 2, work: 'none' })).toBe('Set the speed to 2×, then stopped following a piece of work')
    expect(line({ speed: 'slower', work: 'none', breakpoint: { do: 'clearAll' } })).toBe('Set the speed one step slower, then stopped following a piece of work, then cleared all breakpoints')
  })

  it('says them after the line of the scenario where the call shows one', () => {
    const shown = line({ scenario: 'Morning bake', view: 'simulate', play: true })
    expect(shown.startsWith('Showed you the scenario')).toBe(true)
    expect(line({ scenario: 'Morning bake', view: 'simulate', play: true, speed: 8 })).toBe(`${shown}, then set the speed to 8×`)
    expect(line({ scenario: 'Morning bake', view: 'simulate', play: true, speed: 8, work: 'none' })).toBe(`${shown}, then set the speed to 8×, then stopped following a piece of work`)
  })

  it('leaves a call with neither as it was', () => {
    expect(line({ scenario: 'Morning bake', work: 'slowest' })).toBe(`${line({ scenario: 'Morning bake' })}, following the slowest piece of work`)
    expect(line({ speed: 'quick' })).toBe(line({}))
  })
})
