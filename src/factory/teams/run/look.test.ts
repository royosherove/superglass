import { describe, expect, it } from 'vitest'
import { readRun } from '../../engine'
import { LOOKS, LOOK_CALLOUTS } from '../../observe/looks'
import type { LookContext } from '../../observe/looks'
import { listRows, traceOf } from '../../observe/trace'
import { workOf } from '../../observe/work'
import { NO_TEAM_ANYWHERE } from '../words'
import { callAcrossTeams, doorway, lineOfTwoTeams, noTeamAnywhere, splitThatCrosses } from './testkit'
import type { Ran } from './testkit'

const look = LOOKS.between

function ctxOf({ doc, graph, run }: Ran, over: Partial<LookContext> = {}): LookContext {
  const reader = readRun(run, graph)
  return { doc, run, graph, reader, work: workOf(run, graph, doc), trace: null, until: run.ended, ...over }
}

describe('Observe’s look "Hand-offs between teams"', () => {
  const line = lineOfTwoTeams()

  it('is named and wears the lens Teams', () => {
    expect([look.id, look.name, look.overlay]).toEqual(['between', 'Hand-offs between teams', 'teams'])
  })

  it('keeps in the list the pieces of work that crossed between teams at least once, and no other', () => {
    const { run, work } = ctxOf(line)
    const caseOf = new Map(run.items.map((item) => [item.id, item.case]))
    const crossed = new Set(run.spans.filter((span) => span.kind === 'move' && span.at === 'e2').map((span) => caseOf.get(span.item)))
    const kept = work.filter((one) => look.keepsWork(one)).map((one) => one.case)
    expect(new Set(kept)).toEqual(crossed)
    expect(kept.length).toBeLessThan(work.length)
  })

  it('says what its sentence counts: the run so far at a playhead before the end, the one piece of work in hand', () => {
    const all = ctxOf(line)
    const trace = traceOf(line.run, line.graph, all.reader, all.work[2].case)
    expect(look.table(ctxOf(line, { until: 100 }))?.say).toBe('No work has crossed between teams yet in this run.')
    expect(look.table(ctxOf(line, { until: 1220 }))?.say).toMatch(/^Work crossed between teams 3 times so far in this run and waited .+ in all\.$/)
    expect(look.table(ctxOf(line, { trace }))?.say).toBe('This piece of work crossed between teams 1 time and waited 46 min in all.')
    expect(look.table(ctxOf(line, { trace, until: 100 }))?.say).toBe('This piece of work has not crossed between teams yet.')
  })

  it('says how many more pieces wait for another team where it lists the longest waits', () => {
    const lines = look.table(ctxOf(lineOfTwoTeams(14400)))?.lists[0].lines ?? []
    expect(lines).toHaveLength(LOOK_CALLOUTS + 1)
    expect(lines[LOOK_CALLOUTS]).toMatch(/^and \d+ more pieces of work$/)
  })

  it('lights the shapes at both ends of every crossing so far, and their connectors', () => {
    expect(look.lights(ctxOf(line))).toEqual({ stations: ['agent', 'inbox'], links: ['e2'] })
    expect(look.lights(ctxOf(line, { until: 100 }))).toEqual({ stations: [], links: [] })
    const split = look.lights(ctxOf(splitThatCrosses()))
    expect([...(split?.stations ?? [])].sort()).toEqual(['fan', 'scan', 'ship'])
    expect([...(split?.links ?? [])].sort()).toEqual(['e2', 'e3'])
  })

  it('puts a plate at each receiving shape that counts up as the run plays', () => {
    expect(look.callouts(ctxOf(line))).toEqual([{ station: 'inbox', title: 'From Platform', lines: ['7 times', 'waits 26 min'], tone: 'plain' }])
    expect(look.callouts(ctxOf(line, { until: 1220 }))[0].lines).toEqual(['3 times', 'waits 5.3 min'])
    expect(look.callouts(ctxOf(line, { until: 100 }))).toEqual([])
    expect(look.callouts(ctxOf(splitThatCrosses())).length).toBeLessThanOrEqual(LOOK_CALLOUTS)
  })

  it('leaves out the plates of another diagram than the one on the stage', () => {
    const third = doorway(true)
    expect(look.callouts(ctxOf(third, { scope: '' })).map((plate) => plate.station)).toEqual(['holder'])
    expect(look.callouts(ctxOf(third, { scope: 'holder' })).map((plate) => plate.station)).toEqual(['holder/check'])
  })

  it('the table: one row a pair that has a crossing, named by the shape the work arrives at', () => {
    const table = look.table(ctxOf(line))
    expect(table).toMatchObject({
      title: 'Hand-offs between teams',
      say: 'Work crossed between teams 7 times in this run and waited 2.7 h in all.',
      count: '7 times, waited 2.7 h',
      columns: ['From', 'To', 'Work', 'Times', 'Typical wait', 'Slow wait', 'Waited in all'],
      rows: [{ station: 'inbox', name: 'Inbox', cells: ['Platform', 'Security', 'task', '7', '26 min', '46 min', '2.7 h'] }],
    })
  })

  it('lists the pieces that wait for another team at the playhead, the longest wait first', () => {
    const lists = look.table(ctxOf(line, { until: 2200 }))?.lists ?? []
    expect(lists).toHaveLength(1)
    expect(lists[0]).toMatchObject({ lead: true })
    expect(lists[0].title.startsWith('Waiting for another team now, ')).toBe(true)
    expect(lists[0].lines).toHaveLength(3)
    expect(lists[0].lines[0]).toMatch(/ at Inbox, for Security: 22 min so far$/)
  })

  it('with one piece of work in hand the table, the plates and the lights are that piece’s own', () => {
    const all = ctxOf(line)
    const inHand = ctxOf(line, { trace: traceOf(line.run, line.graph, all.reader, all.work[2].case) })
    expect(look.table(inHand)?.rows[0].cells.slice(3)).toEqual(['1', '46 min', '46 min', '46 min'])
    expect(look.callouts(inHand)[0].lines).toEqual(['1 time', 'waits 46 min'])
  })

  it('keeps the rows of a trace that are arrivals from another team', () => {
    const all = ctxOf(line)
    const trace = traceOf(line.run, line.graph, all.reader, all.work[2].case)
    const kept = listRows(trace, () => true, (row) => look.keepsRow(row, all)).filter((row) => look.keepsRow(row, all))
    expect(kept.map((row) => row.station)).toEqual(['inbox'])
  })

  it('says the calls between teams under the table, and that a run that keeps no calls cannot count them', () => {
    expect(look.table(ctxOf(callAcrossTeams('full')))?.lists).toEqual([{ title: 'Calls between teams', lines: ['Platform asks Security at Gate: 2 calls, answered in 2 min'] }])
    expect(look.table(ctxOf(callAcrossTeams('light')))?.lists).toEqual([{ title: 'Calls between teams', lines: ['This run keeps no calls, so calls between teams are not counted.'] }])
  })

  it('in a drawing with no team says one sentence and lights nothing', () => {
    const none = ctxOf(noTeamAnywhere())
    expect(look.table(none)).toEqual({ title: 'Hand-offs between teams', say: NO_TEAM_ANYWHERE, facts: [], columns: [], rows: [], lists: [] })
    expect(look.lights(none)).toEqual({ stations: [], links: [] })
    expect(look.callouts(none)).toEqual([])
  })
})
