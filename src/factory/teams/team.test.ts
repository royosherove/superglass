import { describe, expect, it } from 'vitest'
import { readFactory } from '../engine'
import { TEAM_NAME_MOST, teamKey, teamName, teamOf, teamsOf } from './team'
import { at, noTeams, threeTeams } from './testkit'

describe('a team’s name', () => {
  it('is read as the first line of what is written, trimmed, forty characters at the most', () => {
    expect(teamName('  Platform  ')).toBe('Platform')
    expect(teamName('Platform\nand the people of the second floor')).toBe('Platform')
    expect(teamName(`${'x'.repeat(60)}`)).toHaveLength(TEAM_NAME_MOST)
    expect(teamName('   ')).toBeNull()
    expect(teamName(undefined)).toBeNull()
  })

  it('is one team in every spelling: trimmed, inner spaces joined, capitals folded', () => {
    expect(teamKey(' Platform  Team ')).toBe(teamKey('platform team'))
    expect(teamKey('Platform')).not.toBe(teamKey('Platfrom'))
  })
})

describe('the one rule of which team a shape is of', () => {
  const { graph } = threeTeams()
  const said = (id: string) => {
    const team = teamOf(at(graph, id), graph)
    return team && `${team.name} (${team.from} ${team.by})`
  }

  it('is its own team first, though it stands in another team’s zone', () => {
    expect(said('intake')).toBe('Platform (own intake)')
    expect(said('audit')).toBe('Security (own audit)')
  })

  it('else the team of the zone it stands in', () => {
    expect(said('deploy')).toBe('Operations (zone ops)')
    expect(said('monitor')).toBe('Operations (zone ops)')
  })

  it('else, for a waiting place, the team of the person it keeps work for', () => {
    expect(said('inbox')).toBe('Security (serves reviewer)')
  })

  it('else the team of the shape whose diagram it is in, unless it says its own', () => {
    expect(said('holder/step1')).toBe('Platform (holder holder)')
    expect(said('holder/step2')).toBe('Security (own holder/step2)')
  })

  it('else none', () => {
    expect(said('lonely')).toBeNull()
    expect(said('note')).toBeNull()
  })

  it('reads the zone round a zone that carries none', () => {
    const { doc } = threeTeams()
    // A small zone with no team inside Ops, round Deploy alone.
    doc.nodes = { ...doc.nodes, small: { ...doc.nodes.ops, id: 'small', label: 'Small', position: { ...doc.nodes.deploy.position }, size: { ...doc.nodes.ops.size, width: 120, depth: 120 }, factory: { role: 'none' } } }
    const nested = readFactory(doc)
    expect(at(nested, 'deploy').zone).toBe('small')
    expect(teamOf(at(nested, 'deploy'), nested)).toMatchObject({ name: 'Operations', from: 'zone', by: 'ops' })
  })
})

describe('the teams of a drawing', () => {
  const { doc, graph } = threeTeams()
  const teams = teamsOf(doc, graph)

  it('are listed in the order they are first met, two spellings as one team under the first', () => {
    expect(teams.list.map((team) => `${team.name} ${team.count}`)).toEqual(['Platform 4', 'Security 4', 'Operations 2'])
  })

  it('count the shapes of a run by the one rule, the shapes inside shapes too, and never a zone', () => {
    const names = (key: string) => teams.list.find((team) => team.key === key)?.shapes.map((s) => s.label)
    expect(names('platform')).toEqual(['Intake', 'Agent', 'Holder', 'Step 1'])
    expect(names('security')).toEqual(['Inbox', 'Reviewer', 'Audit', 'Step 2'])
    expect(names('operations')).toEqual(['Deploy', 'Monitor'])
  })

  it('give each team a colour of its own, by its place', () => {
    expect(new Set(teams.list.map((team) => team.color)).size).toBe(3)
  })

  it('say the team of a shape, and list the shapes of a run that have none', () => {
    expect(teams.of(at(graph, 'inbox'))?.name).toBe('Security')
    expect(teams.of(at(graph, 'ops'))).toBeNull()
    expect(teams.none.map((s) => s.label)).toEqual(['Lonely'])
  })

  it('count a shape that takes no part once it carries a team itself', () => {
    const { doc: noted } = threeTeams()
    noted.nodes.note.factory = { ...noted.nodes.note.factory, facts: { team: 'Security' } }
    expect(teamsOf(noted, readFactory(noted)).list.map((team) => `${team.name} ${team.count}`)).toEqual(['Platform 4', 'Security 5', 'Operations 2'])
  })

  it('list a team that only an empty zone names, with no shape', () => {
    const { doc: empty } = threeTeams()
    for (const id of ['deploy', 'monitor']) empty.nodes[id].position.x += 5000
    expect(teamsOf(empty, readFactory(empty)).list.map((team) => `${team.name} ${team.count}`)).toContain('Operations 0')
  })

  it('are none on a drawing with no team: every shape of a run has none', () => {
    const bare = noTeams()
    const none = teamsOf(bare.doc, bare.graph)
    expect(none.list).toEqual([])
    expect(none.none.map((s) => s.label)).toEqual(['Intake', 'Agent', 'Inbox', 'Reviewer', 'Deploy', 'Monitor', 'Audit', 'Holder', 'Lonely', 'Step 1', 'Step 2'])
  })
})
