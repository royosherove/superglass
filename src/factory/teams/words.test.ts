import { describe, expect, it } from 'vitest'
import { withCounts, elsewhereSays, givenSays, legendSays, moreTeams, NAME_AT_MOST, newTeam, NO_TEAM_ANYWHERE, pairInRunLine, pairLine, renamedSays, renameTeamLabel, severalTeams, takesBack, teamFromWords } from './words'

describe('what the legend says of teams', () => {
  it('says where to begin while no shape has a team', () => {
    expect(legendSays(0, 0, 0, 11)).toEqual([NO_TEAM_ANYWHERE])
    expect(NO_TEAM_ANYWHERE).toBe('No shape has a team yet. Select shapes, then Set the team…')
  })

  it('counts the teams, the hand-offs and the calls between them, then the shapes with no team', () => {
    expect(legendSays(3, 4, 1, 5)).toEqual(['3 teams. Work crosses between teams on 4 hand-offs and 1 call.', '5 shapes have no team yet.'])
    expect(legendSays(2, 1, 0, 1)).toEqual(['2 teams. Work crosses between teams on 1 hand-off.', '1 shape has no team yet.'])
    expect(legendSays(2, 0, 2, 0)).toEqual(['2 teams. Work crosses between teams on 2 calls.'])
    expect(legendSays(1, 0, 0, 0)).toEqual(['1 team. No work crosses between teams.'])
  })

  it('says how many shapes of each group are counted and are not in the diagram on the stage', () => {
    expect(elsewhereSays([{ name: 'Agent platform', elsewhere: 17 }, { name: 'No team yet', elsewhere: 15 }])).toBe('The counts are of the whole drawing. Not in this diagram: Agent platform 17, No team yet 15.')
  })

  it('keeps the legend’s two sentences: what is said of the counts goes with the second', () => {
    expect(withCounts(['One.'], 'Counts.')).toEqual(['One.', 'Counts.'])
    expect(withCounts(['One.', 'Two.'], 'Counts.')).toEqual(['One.', 'Two. Counts.'])
  })

  it('names a pair of teams with its connectors, and with its crossings in a run', () => {
    expect(pairLine('Platform', 'Security', 3, 1)).toBe('Platform to Security: 3 hand-offs, 1 call')
    expect(pairLine('Platform', 'Security', 1, 0)).toBe('Platform to Security: 1 hand-off')
    expect(pairLine('Platform', 'Security', 0, 2)).toBe('Platform to Security: 2 calls')
    expect(pairInRunLine('Platform', 'Security', 14)).toBe('Platform to Security: 14 times')
    expect(pairInRunLine('Platform', 'Security', 1)).toBe('Platform to Security: 1 time')
  })

  it('says the bound of a name with its number', () => {
    expect(NAME_AT_MOST).toBe('A team’s name is one line of 40 characters at the most.')
  })

  it('counts teams for its rows', () => {
    expect(moreTeams(2)).toBe('2 more teams')
    expect(moreTeams(1)).toBe('1 more team')
    expect(severalTeams(3)).toBe('3 teams')
  })
})

describe('what the menu and the row say', () => {
  it('says from where a team comes that is not the shape’s own', () => {
    expect(teamFromWords('Security', 'own', 'Reviewer')).toBe('Security')
    expect(teamFromWords('Security', 'zone', 'Review')).toBe('Security, from the zone Review')
    expect(teamFromWords('Security', 'serves', 'Reviewer')).toBe('Security, from Reviewer, whom it keeps work for')
    expect(teamFromWords('Platform', 'holder', 'Mail agent')).toBe('Platform, from Mail agent, which holds it')
  })

  it('names a new team and a rename', () => {
    expect(newTeam('Platform')).toBe('New team “Platform”')
    expect(renameTeamLabel('Platfrom')).toBe('Rename Platfrom')
  })

  it('says what was given a team, and how to take it back', () => {
    expect(givenSays({ shapes: 6 }, 'Platform')).toBe('6 shapes are of Platform now.')
    expect(givenSays({ shapes: 1 }, 'Platform')).toBe('1 shape is of Platform now.')
    expect(givenSays({ zone: 'Review', inside: 4 }, 'Security')).toBe('The zone Review and the 4 shapes in it are of Security now.')
    expect(givenSays({ zone: 'Review', inside: 0 }, 'Security')).toBe('The zone Review is of Security now.')
    expect(givenSays({ shapes: 6 }, null)).toBe('6 shapes have no team now.')
    expect(givenSays({ shapes: 1 }, null)).toBe('1 shape has no team now.')
    expect(givenSays({ zone: 'Review', inside: 4 }, null)).toBe('The zone Review and the 4 shapes in it have no team now.')
    expect(takesBack('Ctrl+Z')).toBe('Ctrl+Z takes it back.')
  })

  it('says a rename, and a rename that joins two teams', () => {
    expect(renamedSays('Platfrom', 'Platform', 6, true)).toBe('Platfrom is joined to Platform: 6 shapes.')
    expect(renamedSays('Platform', 'Core', 1, false)).toBe('Platform is called Core now: 1 shape.')
  })
})
