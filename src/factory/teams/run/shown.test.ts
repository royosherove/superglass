import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readRun } from '../../engine'
import { lensBadgeOn, readLens } from '../../lenses'
import { formatSpan } from '../../words/format'
import { teamBadge } from './badge'
import { byTeam } from './byTeam'
import { betweenOfRun } from './inRun'
import { lineOfSevenTeams, lineOfTwoTeams, noTeamAnywhere, twoTeamsHandOver, twoWaysIn, withTeam } from './testkit'
import type { Ran } from './testkit'
import { betweenText } from './text'

const station = (ran: Ran, id: string) => {
  const found = ran.graph.stations.get(id)
  if (!found) throw new Error(`no shape ${id}`)
  return found
}

describe('the lens Teams with a run', () => {
  const line = lineOfTwoTeams()

  it('the legend says the run’s first sentence and one line a pair with its typical wait', () => {
    const reading = readLens('teams', line.doc, line.graph, readRun(line.run, line.graph), '', line.run)
    expect(reading?.says).toEqual(['Work crossed between teams 7 times in this run and waited 2.7 h in all.'])
    expect(reading?.found).toEqual([{ say: 'Platform to Security: 7 times, waits 26 min' }])
  })

  it('the badge stands at the receiving shape, counts up with the playhead, and says the legend’s number', () => {
    expect(teamBadge(line.graph, station(line, 'inbox'), line.run, Infinity)).toBe('from Platform: 7 · waits 26 min')
    expect(teamBadge(line.graph, station(line, 'inbox'), line.run, 1220)).toBe('from Platform: 3 · waits 5.3 min')
    expect(teamBadge(line.graph, station(line, 'inbox'), line.run, 100)).toBeNull()
    expect(teamBadge(line.graph, station(line, 'reviewer'), line.run, Infinity)).toBeNull()
  })

  it('where two teams hand over at one shape, the badge is of the team whose work waits longer and says one more team', () => {
    const two = twoTeamsHandOver()
    const pairs = betweenOfRun(two.run, two.graph).pairs.filter((pair) => pair.at === 'reviewer')
    expect(pairs.map((pair) => pair.from).sort()).toEqual(['operations', 'platform'])
    const longest = pairs.reduce((best, pair) => (pair.typical > best.typical ? pair : best))
    const badge = teamBadge(two.graph, station(two, 'reviewer'), two.run, Infinity)
    expect(badge).toBe(`from ${longest.from === 'platform' ? 'Platform' : 'Operations'}: ${longest.times} · waits ${formatSpan(longest.typical)} and 1 more team`)
  })

  it('the lens’s badge finds the run by its reader once the lens was read with both, and has none for a reader never remembered', () => {
    const reader = readRun(line.run, line.graph)
    expect(lensBadgeOn(line.graph, 'teams', station(line, 'inbox'), reader, Infinity)).toBeNull()
    readLens('teams', line.doc, line.graph, reader, '', line.run)
    expect(lensBadgeOn(line.graph, 'teams', station(line, 'inbox'), reader, Infinity)).toEqual({ text: 'from Platform: 7 · waits 26 min', tone: 'plain', fill: null })
    expect(lensBadgeOn(line.graph, 'teams', station(line, 'inbox'), null, Infinity)).toBeNull()
  })
})

describe('the texts of a run in a drawing with teams', () => {
  it('sums cost, time worked and time waited by team, from the totals by shape', () => {
    const two = twoWaysIn()
    const teams = byTeam(two.run.stations, two.graph)
    expect(teams.map((team) => team.name)).toEqual(['Platform', 'Security'])
    const sum = (ids: string[], field: 'worked' | 'waited' | 'cost') => ids.reduce((all, id) => all + (two.run.stations[id]?.[field] ?? 0), 0)
    expect(teams[0]).toMatchObject({ worked: sum(['src', 'agent'], 'worked'), waited: sum(['src', 'agent'], 'waited') })
    expect(teams[1]).toMatchObject({ worked: sum(['desk', 'reviewer'], 'worked'), waited: sum(['desk', 'reviewer'], 'waited'), cost: sum(['desk', 'reviewer'], 'cost') })
  })

  it('writes "Waited most between teams:" and "By team:"', () => {
    const line = lineOfTwoTeams()
    const blocks = betweenText(line.run, line.graph, null)
    expect(blocks[0]).toBe('Waited most between teams:\n- Platform to Security at Inbox: 7 times (task), typical wait 26 min, slow 46 min, 2.7 h in all')
    expect(blocks[1].split('\n').map((text) => text.split(':')[0])).toEqual(['By team', '- Platform', '- Security'])
    expect(blocks).toHaveLength(2)
  })

  it('ends a pair’s line with the bottleneck’s own sentence where the receiving shape is the run’s bottleneck', () => {
    const line = lineOfTwoTeams()
    const constraint = { none: null, at: 'reviewer', seenAt: 'inbox' } as Parameters<typeof betweenText>[2]
    expect(betweenText(line.run, line.graph, constraint)[0]).toMatch(/2\.7 h in all\. Reviewer sets the pace of this run: more here is not the first thing to try\.$/)
  })

  it('writes nothing in a drawing with no team', () => {
    const none = noTeamAnywhere()
    expect(betweenText(none.run, none.graph, null)).toEqual([])
  })
})

describe('the lens Teams when teams change while a run stands', () => {
  const line = lineOfTwoTeams()
  const reader = readRun(line.run, line.graph)
  const now = withTeam(withTeam(line, 'src', 'Core'), 'agent', 'Core')
  const legend = (ran: Ran) => readLens('teams', ran.doc, ran.graph, reader, '', line.run)?.found

  it('the legend’s lines are of the teams as they stand', () => {
    expect(legend(line)).toEqual([{ say: 'Platform to Security: 7 times, waits 26 min' }])
    expect(legend(now)).toEqual([{ say: 'Core to Security: 7 times, waits 26 min' }])
  })

  it('the badge is of the drawing the lens last read, by the team’s name, though the stage hands the graph the run was worked out on', () => {
    legend(now)
    expect(lensBadgeOn(line.graph, 'teams', station(line, 'inbox'), reader, Infinity)?.text).toBe('from Core: 7 · waits 26 min')
  })
})

describe('the legend’s lines of more pairs of teams than it lists', () => {
  it('end with how many more there are', () => {
    const seven = lineOfSevenTeams()
    const found = readLens('teams', seven.doc, seven.graph, readRun(seven.run, seven.graph), '', seven.run)?.found ?? []
    expect(found).toHaveLength(6)
    expect(found[5]).toEqual({ say: 'and 1 more pair of teams' })
  })
})

describe('no ring of modules between Observe’s looks and this folder', () => {
  const here = join(process.cwd(), 'src/factory/teams/run')
  const importsOf = (file: string): string[] => [...readFileSync(file, 'utf8').matchAll(/^import (type )?[^'"]*['"]([^'"]+)['"]/gm)].map((found) => `${found[1] ? 'type ' : ''}${found[2]}`)
  const sources = ['index.ts', 'inRun.ts', 'look.ts', 'runWords.ts', 'byTeam.ts', 'badge.ts', 'text.ts', 'types.ts']

  it('this folder imports types alone from src/factory/observe', () => {
    const fromObserve = sources.flatMap((file) => importsOf(join(here, file)).filter((path) => path.includes('observe')).map((path) => `${file}: ${path}`))
    expect(fromObserve).toEqual(['look.ts: type ../../observe/looks'])
  })

  it('Observe’s looks import look.ts and nothing else of this folder', () => {
    const fromLooks = importsOf(join(process.cwd(), 'src/factory/observe/looks.ts')).filter((path) => path.includes('teams'))
    expect(fromLooks).toEqual(['../teams/run/look'])
  })
})
