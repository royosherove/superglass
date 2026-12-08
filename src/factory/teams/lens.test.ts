import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { readFactory } from '../engine'
import { factoryDoc } from '../engine/testkit'
import { LENSES, readLens } from '../lenses'
import type { LensReading } from '../lenses'
import { BETWEEN_COLOUR, MORE_TEAMS_COLOUR, NO_TEAM_COLOUR, TEAM_COLOURS } from './colours'
import { TEAM_ROWS } from './lens'
import * as inRun from './run'
import type { Drawn } from './testkit'
import { noTeams, threeTeams } from './testkit'
import { LENS_ABOUT, NO_TEAM_ANYWHERE } from './words'

function read({ doc, graph }: Drawn, scope = '', record: FactoryRun | null = null): LensReading {
  const reading = readLens('teams', doc, graph, null, scope, record)
  if (!reading) throw new Error('the lens Teams reads nothing')
  return reading
}

/** A group as the legend's line says it: its name, its count, and its shapes and connectors on the stage. */
const lines = (reading: LensReading) => reading.groups.map((group) => `${group.name} ${group.count}: ${group.nodes.join(' ')} | ${group.edges.join(' ')}`)

afterEach(() => vi.restoreAllMocks())

describe('the lens Teams, in the list of lenses', () => {
  it('is the last of the list, needs no run and says what it shows', () => {
    expect(LENSES[LENSES.length - 1]).toEqual({ id: 'teams', name: 'Teams', about: LENS_ABOUT, needsRun: false })
  })
})

describe('what the lens Teams reads', () => {
  it('has one group a team with the connectors inside it, then the crossings, then the shapes with no team', () => {
    expect(lines(read(threeTeams()))).toEqual([
      'Platform 4: intake agent holder | c1',
      'Security 4: inbox reviewer audit | c3',
      'Operations 2: deploy monitor | c5',
      'Between teams 5:  | c2 c4 c6 c8',
      'No team yet 1: lonely | ',
    ])
  })

  it('gives each team its colour, the crossings one that is no team’s, and slate to the rest; nothing steps back', () => {
    const reading = read(threeTeams())
    expect(reading.groups.map((group) => group.color)).toEqual([TEAM_COLOURS[0], TEAM_COLOURS[1], TEAM_COLOURS[2], BETWEEN_COLOUR, NO_TEAM_COLOUR])
    expect(reading.focus).toBe(false)
  })

  it('counts the teams, the hand-offs and the calls between them, and names the pairs', () => {
    const reading = read(threeTeams())
    // A shape of Platform and one of Security stand in the diagram inside "holder": the counts hold them, and the words say so.
    expect(reading.says).toEqual(['3 teams. Work crosses between teams on 4 hand-offs and 1 call.', '1 shape has no team yet. The counts are of the whole drawing. Not in this diagram: Platform 1, Security 1.'])
    expect(reading.found).toEqual([{ say: 'Platform to Security: 2 hand-offs, 1 call' }, { say: 'Security to Operations: 1 hand-off' }, { say: 'Operations to Security: 1 hand-off' }])
  })

  it('inside a shape lists the shapes of that diagram and counts the whole drawing', () => {
    const inside = read(threeTeams(), 'holder')
    expect(lines(inside).slice(0, 4)).toEqual(['Platform 4: step1 | ', 'Security 4: step2 | ', 'Operations 2:  | ', 'Between teams 5:  | i1'])
    expect(inside.says[0]).toBe('3 teams. Work crosses between teams on 4 hand-offs and 1 call.')
  })

  it('rings nothing and says where to begin while no shape has a team', () => {
    const reading = read(noTeams())
    expect(reading.groups).toEqual([])
    expect(reading.says).toEqual([NO_TEAM_ANYWHERE])
    expect(reading.found).toEqual([])
  })

  it('gives ten teams a row of their own and the rest one row, in one colour', () => {
    const names = Array.from({ length: 12 }, (_, i) => `Team ${String.fromCharCode(65 + i)}`)
    const doc = factoryDoc(names.map((team, i) => ({ id: `s${i}`, x: i * 200, facts: { team } })), [{ id: 'far', from: 's10', to: 's11' }])
    const reading = read({ doc, graph: readFactory(doc) })
    expect(TEAM_ROWS).toBe(10)
    expect(reading.groups.map((group) => group.name)).toEqual([...names.slice(0, 10), '2 more teams', 'Between teams'])
    expect(reading.groups[10]).toMatchObject({ id: 'more', color: MORE_TEAMS_COLOUR, nodes: ['s10', 's11'], count: 2 })
    expect(reading.says).toEqual(['12 teams. Work crosses between teams on 1 hand-off.'])
  })

  it('names five pairs at the most, then says how many more there are', () => {
    const doc = factoryDoc(
      Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, x: i * 200, facts: { team: `Team ${i}` } })),
      Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, from: `s${i}`, to: `s${i + 1}` })),
    )
    const found = read({ doc, graph: readFactory(doc) }).found
    expect(found).toHaveLength(6)
    expect(found[5]).toEqual({ say: 'and 1 more pair of teams' })
  })
})

describe('the lens Teams with a run', () => {
  it('asks what the run says of the hand-offs between teams, with the run it was handed', () => {
    const asked = vi.spyOn(inRun, 'betweenInRun').mockReturnValue(null)
    const drawn = threeTeams()
    const run = {} as FactoryRun
    read(drawn, '', run)
    expect(asked).toHaveBeenCalledWith(run, drawn.graph)
  })

  it('says the pairs of the whole run in place of the drawing’s, by the teams’ names', () => {
    const pair = { from: 'platform', to: 'security', at: 'inbox', connectors: ['c2'], times: 14, cameBack: 0, typical: 0, slow: 0, waitedInAll: 0, kinds: [] }
    vi.spyOn(inRun, 'betweenInRun').mockReturnValue({ pairs: [pair], crossed: 14, waited: 0, light: false })
    expect(read(threeTeams(), '', {} as FactoryRun).found).toEqual([{ say: 'Platform to Security: 14 times' }])
  })

  it('says the run’s first sentence in place of the drawing’s, and keeps the shapes with no team', () => {
    vi.spyOn(inRun, 'betweenInRun').mockReturnValue({ pairs: [], crossed: 14, waited: 7200, light: false })
    expect(read(threeTeams(), '', {} as FactoryRun).says).toEqual([
      'Work crossed between teams 14 times in this run and waited 2 h in all.',
      '1 shape has no team yet. The counts are of the whole drawing. Not in this diagram: Platform 1, Security 1.',
    ])
  })

  it('says the drawing’s own counts with no run', () => {
    expect(inRun.betweenInRun(null, threeTeams().graph)).toBeNull()
    expect(read(threeTeams()).found[0]).toEqual({ say: 'Platform to Security: 2 hand-offs, 1 call' })
  })
})
