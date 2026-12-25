import { describe, expect, it } from 'vitest'
import { scenarioActions } from './commands/view'

/**
 * The list of view actions that a scenario asked of a tab becomes, where it sends one piece of work or lights
 * the route of a story: each asked alone is the whole list, and beside the rest each stands behind a speed and
 * a piece of work let go and before a breakpoint.
 */

const SEND_ONE = { type: 'playback', do: 'sendOne' }
const ROUTE = { type: 'playback', do: 'route' }
const STEP_ONLY = { type: 'playback', do: 'stepOnly' }

describe('the actions of a scenario that sends one piece of work or lights the route', () => {
  it('are the whole list where one is asked alone, and the tab is taken nowhere', () => {
    expect(scenarioActions({ sendOne: true })).toEqual([SEND_ONE])
    expect(scenarioActions({ route: true })).toEqual([ROUTE])
    expect(scenarioActions({ route: false })).toEqual([STEP_ONLY])
    expect(scenarioActions({ sendOne: true, route: false })).toEqual([SEND_ONE, STEP_ONLY])
  })

  it('stand behind a speed and a piece of work let go and before a breakpoint', () => {
    expect(scenarioActions({ speed: 2, work: 'none', sendOne: true, route: true, breakpoint: { do: 'next' } })).toEqual([
      { type: 'playback', do: 'speed', speed: 2 },
      { type: 'playback', do: 'allWork' },
      SEND_ONE,
      ROUTE,
      { type: 'breakpoint', do: 'next' },
    ])
  })

  it('go last where the tab is taken somewhere first', () => {
    expect(scenarioActions({ view: 'story', beat: 4, route: true })).toEqual([{ type: 'factory', mode: 'factory', view: 'story' }, { type: 'playback', do: 'pause', beat: 4 }, ROUTE])
    expect(scenarioActions({ scenario: 'Night shift', sendOne: true })).toEqual([{ type: 'factory', mode: 'factory', scenario: 'Night shift' }, SEND_ONE])
  })

  it('leave the lists that stood as they were', () => {
    expect(scenarioActions({ view: 'observe' })).toEqual([{ type: 'factory', mode: 'factory', view: 'observe' }])
    expect(scenarioActions({ speed: 'faster' })).toEqual([{ type: 'playback', do: 'speed', speed: 'faster' }])
    expect(scenarioActions({ work: 'none' })).toEqual([{ type: 'playback', do: 'allWork' }])
    expect(scenarioActions({ play: true, work: 3 })).toEqual([{ type: 'factory', mode: 'factory' }, { type: 'playback', do: 'play', follow: 3 }])
  })
})
