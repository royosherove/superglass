// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { resetApp, toasts } from '../../commands/defs/testkit'
import { threeTeams } from '../../factory/teams/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { renameEverywhere, setTeamOf, teamOfShape, teamsNow } from './actions'

beforeEach(() => {
  resetApp(threeTeams().doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  useUI.getState().setLens('none')
})

const doc = () => useDoc.getState().doc
const teamOn = (id: string) => doc().nodes[id].factory?.facts?.team
const said = () => teamsNow().list.map((team) => `${team.name} ${team.count}`)

describe('giving the selected shapes a team', () => {
  it('writes it on each in ONE step: one Undo gives the drawing back as it was', () => {
    const before = doc()
    setTeamOf(['lonely', 'deploy'], 'Platform')
    expect([teamOn('lonely'), teamOn('deploy')]).toEqual(['Platform', 'Platform'])
    expect(said()).toEqual(['Platform 6', 'Security 4', 'Operations 1'])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('says how many shapes, of which team, and the key that takes it back', () => {
    useUI.getState().setLens('by')
    setTeamOf(['lonely', 'deploy'], 'Platform')
    setTeamOf(['lonely'], 'Security')
    expect(toasts()).toEqual(['2 shapes are of Platform now. Ctrl+Z takes it back.', '1 shape is of Security now. Ctrl+Z takes it back.'])
    expect(useUI.getState().lens.build).toBe('by')
  })

  it('shows the teams where the view showed nothing on its shapes, and says so', () => {
    setTeamOf(['lonely'], 'Platform')
    expect(useUI.getState().lens.build).toBe('teams')
    expect(toasts()).toEqual(['1 shape is of Platform now. Ctrl+Z takes it back. Shapes show: Teams.'])
  })

  it('names a zone that is selected alone, with the shapes in it that take its team', () => {
    setTeamOf(['ops'], 'Security')
    expect(toasts().at(-1)).toMatch(/^The zone Ops and the 2 shapes in it are of Security now\. /)
    expect(teamOfShape('deploy')).toMatchObject({ key: 'security', from: 'zone', by: 'ops' })
    // Audit stands in the zone with a team of its own, and keeps it.
    expect(teamOfShape('audit')).toMatchObject({ from: 'own' })
  })

  it('takes a team away, and says of a zone the shapes that lose it with it', () => {
    setTeamOf(['intake'], null)
    expect(teamOn('intake')).toBeUndefined()
    expect(toasts().at(-1)).toMatch(/^1 shape has no team now\. /)
    setTeamOf(['ops'], null)
    expect(toasts().at(-1)).toMatch(/^The zone Ops and the 2 shapes in it have no team now\. /)
    expect(teamOfShape('deploy')).toBeNull()
  })
})

describe('renaming a team from its row', () => {
  const team = (name: string) => {
    const found = teamsNow().list.find((one) => one.name === name)
    if (!found) throw new Error(`no team ${name}`)
    return found
  }

  it('writes the new name everywhere in ONE step and says how many shapes', () => {
    const before = doc()
    renameEverywhere(team('Platform'), ' Core ')
    expect(said()).toEqual(['Core 4', 'Security 4', 'Operations 2'])
    expect(doc().diagrams?.inner.nodes.step2.factory?.facts?.team).toBe('Security')
    expect(toasts()).toEqual(['Platform is called Core now: 4 shapes. Ctrl+Z takes it back.'])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('joins two teams under the other team’s spelling, and says so', () => {
    renameEverywhere(team('Operations'), 'SECURITY')
    expect(said()).toEqual(['Platform 4', 'Security 6'])
    expect(teamOn('ops')).toBe('Security')
    expect(toasts()).toEqual(['Operations is joined to Security: 2 shapes. Ctrl+Z takes it back.'])
  })

  it('changes nothing for an empty name or the team’s own', () => {
    const before = doc()
    renameEverywhere(team('Platform'), '   ')
    renameEverywhere(team('Platform'), 'Platform')
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([])
  })
})
