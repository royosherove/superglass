import { describe, expect, it } from 'vitest'
import { scenarioActions } from './commands/view'

/**
 * The lists of view actions that are made for a scenario where one of the forty runs is asked: the luck is an
 * action of its own, the last of those that are done where the tab stands, and asked alone it is the whole
 * list, so that the tab is taken nowhere. A list without it is made as before.
 */

const WORST = { type: 'playback', do: 'luck', luck: 'worst' }

describe('the list of actions for a scenario with a luck', () => {
  it('is the luck alone where nothing else is asked', () => {
    expect(scenarioActions({ luck: 'worst' })).toEqual([WORST])
    expect(scenarioActions({ luck: 'own' })).toEqual([{ type: 'playback', do: 'luck', luck: 'own' }])
  })

  it('goes to the scenario first where one is named, and shows the run last', () => {
    expect(scenarioActions({ scenario: 'Night shift', luck: 'worst' })).toEqual([{ type: 'factory', mode: 'factory', scenario: 'Night shift' }, WORST])
    expect(scenarioActions({ scenario: 'Night shift', view: 'simulate', play: true, luck: 'best' })).toEqual([
      { type: 'factory', mode: 'factory', view: 'simulate', scenario: 'Night shift' },
      { type: 'playback', do: 'play' },
      { type: 'playback', do: 'luck', luck: 'best' },
    ])
  })

  it('stands behind the speed, the piece of work let go or sent and the route, and takes the tab nowhere', () => {
    expect(scenarioActions({ speed: 2, luck: 'typical' })).toEqual([{ type: 'playback', do: 'speed', speed: 2 }, { type: 'playback', do: 'luck', luck: 'typical' }])
    expect(scenarioActions({ speed: 'faster', work: 'none', sendOne: true, route: true, luck: 'worst' })).toEqual([
      { type: 'playback', do: 'speed', speed: 'faster' },
      { type: 'playback', do: 'allWork' },
      { type: 'playback', do: 'sendOne' },
      { type: 'playback', do: 'route' },
      WORST,
    ])
  })

  it('is made without a luck as before', () => {
    expect(scenarioActions({ speed: 2 })).toEqual([{ type: 'playback', do: 'speed', speed: 2 }])
    expect(scenarioActions({ scenario: 'Night shift' })).toEqual([{ type: 'factory', mode: 'factory', scenario: 'Night shift' }])
    expect(JSON.stringify(scenarioActions({ scenario: 'Night shift', play: true, route: false }))).not.toContain('luck')
  })
})
