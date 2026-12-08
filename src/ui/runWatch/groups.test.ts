import { describe, expect, it } from 'vitest'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import { WATCH_GROUPS } from '../../factory/words/watch'
import { watchGroups } from './groups'
import { watchRows } from './rows'
import type { WatchRow } from './rows'
import { arrivalsThere, factsAt, madeRun, stopOf } from './testkit'

const row = (id: WatchRow['id'], words: string): WatchRow => ({ id, words })

/** A made run stopped at the shape "agent" of a line with a reviewer: a stop that has every kind of row. */
const made = madeRun(factoryDoc(lineWithReviewer().shapes, lineWithReviewer().connectors), scenario({ load: 'stream', clock: { lasts: DAY } }))
const list = watchRows(factsAt(made, stopOf(made, arrivalsThere(made, 'agent')[3])))

describe('the list of a stop as the watch window shows it', () => {
  it('stands under four names in their order, every row of the list under one of them, to the letter', () => {
    const groups = watchGroups(list.rows)
    expect(groups.map((group) => group.name)).toEqual(['The shape now', 'The piece of work that stopped here', 'What happens next here', 'The run so far'])
    expect(groups.map((group) => group.rows.map((one) => one.id))).toEqual([['now'], ['visit', 'spent'], list.rows.filter((one) => one.id === 'next' || one.id === 'then').map((one) => one.id), ['run']])
    expect(groups.flatMap((group) => group.rows)).toEqual(list.rows)
  })

  it('holds EVERY way on of a shape with several outcomes, not the first alone', () => {
    const ways = [row('next', 'A check works on it, 5 min.'), row('then', 'passed 80%: on to Deploy.'), row('then', 'failed 20%: ends here.')]
    expect(watchGroups(ways)).toEqual([{ id: 'next', name: WATCH_GROUPS.next, rows: ways }])
  })

  it('has no group that has no row: a telling in steps has no run to count, and where the work ends nothing happens next', () => {
    const inSteps = [row('now', '1 working.'), row('visit', 'First visit here.'), row('next', 'Takes no time here.')]
    expect(watchGroups(inSteps).map((group) => group.id)).toEqual(['shape', 'work', 'next'])
    const ends = [row('now', '1 working.'), row('spent', '14 min so far'), row('run', '10 started.')]
    expect(watchGroups(ends).map((group) => group.id)).toEqual(['shape', 'work', 'run'])
    expect(watchGroups([])).toEqual([])
  })

  it('words nothing: beside the rows’ own words it says the four names alone', () => {
    const said = watchGroups(list.rows).flatMap((group) => [group.name, ...group.rows.map((one) => one.words)])
    const names: readonly string[] = Object.values(WATCH_GROUPS)
    expect(said.filter((words) => !names.includes(words))).toEqual(list.rows.map((one) => one.words))
  })
})
