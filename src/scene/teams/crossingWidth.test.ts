import { describe, expect, it } from 'vitest'
import { readLens } from '../../factory/lenses'
import { threeTeams } from '../../factory/teams/testkit'
import { MIN_LINE_PX } from '../edges/look'
import { CROSSING, crossingsOf, crossingWidth } from './crossingWidth'

describe('the width of a connector between two teams under the lens Teams', () => {
  const { doc, graph } = threeTeams()

  it('is at least 2 px on the screen at every zoom, and wider than a line beside it', () => {
    const beside = { drawnWidth: 2, least: MIN_LINE_PX }
    const crossing = crossingWidth(beside, true)
    expect(crossing.least).toBeGreaterThanOrEqual(2)
    expect(crossing.least).toBeGreaterThan(beside.least)
    expect(crossing.drawnWidth).toBe(beside.drawnWidth * CROSSING.times)
    // A thinner line (a call) keeps its place under a hand-off, and still has its 2 px.
    expect(crossingWidth({ drawnWidth: 1, least: 0.7 }, true)).toEqual({ drawnWidth: 1.75, least: 2 })
  })

  it('leaves every other connector as it is', () => {
    const own = { drawnWidth: 2, least: MIN_LINE_PX }
    expect(crossingWidth(own, false)).toBe(own)
  })

  it('names the connectors of the group "Between teams" of the lens Teams, and none under another lens or none', () => {
    const teams = readLens('teams', doc, graph, null, '')
    expect([...crossingsOf(teams)].sort()).toEqual(['c2', 'c4', 'c6', 'c8'])
    expect(crossingsOf(teams)).toBe(crossingsOf(teams))
    expect(crossingsOf(readLens('people', doc, graph, null, '')).size).toBe(0)
    expect(crossingsOf(null).size).toBe(0)
  })
})
