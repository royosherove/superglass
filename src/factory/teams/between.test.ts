import { describe, expect, it } from 'vitest'
import { betweenOf, pairsOf, withinTeam } from './between'
import { noTeams, threeTeams } from './testkit'

describe('the connectors between teams', () => {
  const { graph } = threeTeams()
  const crossings = betweenOf(graph)
  const said = crossings.map(({ link, from, to }) => `${link.edgeId}: ${from} > ${to} (${link.role})`)

  it('are the hand-offs and the calls whose two ends have two teams', () => {
    expect(said).toEqual(['c2: platform > security (flow)', 'c4: security > operations (flow)', 'c6: platform > security (call)', 'c8: operations > security (flow)', 'i1: platform > security (flow)'])
  })

  it('read the shape inside that a connector goes in at, not the shape it is drawn to', () => {
    // Deploy > Holder goes in at Step 2, which is of Security; Holder itself is of Platform.
    expect(said).toContain('c8: operations > security (flow)')
  })

  it('never count a use, nor a connector one of whose ends has no team', () => {
    expect(crossings.map(({ link }) => link.edgeId)).not.toContain('c7')
    expect(crossings.map(({ link }) => link.edgeId)).not.toContain('c9')
  })

  it('are told by pairs of teams, the pair with the most connectors first', () => {
    expect(pairsOf(crossings)).toEqual([
      { from: 'platform', to: 'security', handOffs: 2, calls: 1 },
      { from: 'security', to: 'operations', handOffs: 1, calls: 0 },
      { from: 'operations', to: 'security', handOffs: 1, calls: 0 },
    ])
  })

  it('leave to a team the hand-offs and calls whose two ends are both its own', () => {
    expect(withinTeam(graph, 'platform').map((link) => link.edgeId)).toEqual(['c1'])
    expect(withinTeam(graph, 'security').map((link) => link.edgeId)).toEqual(['c3'])
    expect(withinTeam(graph, 'operations').map((link) => link.edgeId)).toEqual(['c5'])
  })

  it('are none on a drawing with no team', () => {
    expect(betweenOf(noTeams().graph)).toEqual([])
  })
})
