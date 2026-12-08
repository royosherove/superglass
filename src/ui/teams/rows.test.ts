import { describe, expect, it } from 'vitest'
import { teamsOf } from '../../factory/teams'
import { threeTeams } from '../../factory/teams/testkit'
import { menuRows } from './rows'
import type { TeamMenuRow } from './rows'

const { doc, graph } = threeTeams()
const teams = teamsOf(doc, graph).list
const said = (rows: TeamMenuRow[]): string[] => rows.map((row) => (row.kind === 'team' ? `${row.team.name}${row.ticked ? ' ✓' : ''}` : row.kind === 'new' ? `new ${row.name}` : 'none'))

describe('the rows of the menu "Set the team…"', () => {
  it('are the drawing’s teams in their order, then "No team"', () => {
    expect(said(menuRows(teams, [null], ''))).toEqual(['Platform', 'Security', 'Operations', 'none'])
  })

  it('tick the team every selected shape carries itself, and none where they differ or one has none', () => {
    expect(said(menuRows(teams, ['platform', 'platform'], ''))[0]).toBe('Platform ✓')
    expect(said(menuRows(teams, ['platform', 'security'], ''))).toEqual(['Platform', 'Security', 'Operations', 'none'])
    expect(said(menuRows(teams, ['platform', null], ''))[0]).toBe('Platform')
  })

  it('narrow to the teams whose name holds what is typed, in any capitals, and then offer the typed name as a new team', () => {
    expect(said(menuRows(teams, [null], 'ION'))).toEqual(['Operations', 'new ION'])
    expect(said(menuRows(teams, [null], 'Plat'))).toEqual(['Platform', 'new Plat'])
  })

  it('offer no new team under a name the drawing has, however it is spelled', () => {
    expect(said(menuRows(teams, [null], '  platform '))).toEqual(['Platform'])
  })

  it('have the new team as their one row where no team matches', () => {
    expect(said(menuRows(teams, [null], 'Data'))).toEqual(['new Data'])
    expect(said(menuRows([], [null], 'Data'))).toEqual(['new Data'])
    expect(said(menuRows([], [null], ''))).toEqual(['none'])
  })
})
