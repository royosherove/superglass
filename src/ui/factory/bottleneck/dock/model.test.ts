import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gained } from '../../../../factory/bottleneck'
import type { Tried } from '../../../../factory/bottleneck'
import { AT_REVIEWER } from '../../../../factory/bottleneck/testkit'
import type { Constraint } from '../../../../factory/waits'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import { formatShare } from '../../../../factory/words'
import type { RunTotals } from '../../../../model/types'
import { bottleneckWords, COLUMNS, dockOf, doneWords, escapedWords, NOT_RUN_YET, TRIALS_TITLE, TRIED_COMPARED, TRIED_TITLE } from './model'

/*
 * The dock "Tried" as data (ai-factory-toc.md, T3.5), on a record of the product's engine in which a line grows
 * in front of one reviewer. The rows are the pure half's (`triedRows`, another seat's) and are written out here
 * in its documented shape; the one rule of a gain (`gained`) is stood in for by its rule for a run that falls
 * behind (by Done), so that this file holds what the TABLE makes of both.
 */

vi.mock('../../../../factory/bottleneck', async (original) => ({
  ...(await original<typeof import('../../../../factory/bottleneck')>()),
  gained: vi.fn(() => 'same'),
}))

const fixture = lineAtReviewer()
const { graph, run } = fixture
const totals = run.totals

function row(over: Partial<Tried>): Tried {
  return { whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over }
}

const with_ = (over: Partial<RunTotals>): RunTotals => ({ ...totals, ...over })
const ELSEWHERE: Constraint = { ...AT_REVIEWER, at: 'tickets' }
const KEEPS_UP: Constraint = { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' }

beforeEach(() => {
  vi.mocked(gained).mockReset().mockImplementation((now, was) => (now.done > was.done ? 'more' : now.done < was.done ? 'less' : 'same'))
})

describe('the words of the table', () => {
  it('has its title, what it is compared with, its fold and its seven columns, the measures by their own names', () => {
    expect(TRIED_TITLE).toBe('Tried')
    expect(TRIED_COMPARED).toBe('each compared with no what-if')
    expect(TRIALS_TITLE).toBe('Trials')
    expect(NOT_RUN_YET).toBe('not run yet in this session')
    expect(COLUMNS).toEqual(['Tried', 'Done', 'Lead time', 'Still open', 'Cost', 'Escaped', 'Bottleneck'])
  })

  it('says Done with what started when that differs from "No what-if", and what failed when any did', () => {
    expect(doneWords(with_({ done: 108, started: 704, failed: 0 }), null)).toBe('108')
    expect(doneWords(with_({ done: 97, started: 150, failed: 0 }), with_({ started: 704 }))).toBe('97 of 150')
    expect(doneWords(with_({ done: 97, started: 704, failed: 31 }), with_({ started: 704 }))).toBe('97 · 31 failed')
    expect(doneWords(with_({ done: 1250, started: 2000, failed: 2 }), with_({ started: 704 }))).toBe('1,250 of 2,000 · 2 failed')
  })

  it('says what escaped as a count and as a share of what was done, never the one without the other', () => {
    expect(escapedWords(with_({ escaped: 0, done: 108 }))).toBe('0')
    // The share is the words' own (`formatShare`): what it says of 5 in 108.
    expect(escapedWords(with_({ escaped: 5, done: 108 }))).toBe(`5, ${formatShare(5 / 108)}`)
    expect(escapedWords(with_({ escaped: 5, done: 108 }))).toMatch(/^5, \d+(\.\d)?%$/)
  })

  it('says where the bottleneck was in a run: by name, still there, moved, or none', () => {
    expect(bottleneckWords(AT_REVIEWER, null, true, graph, run)).toBe('Reviewer')
    expect(bottleneckWords(AT_REVIEWER, AT_REVIEWER, false, graph, run)).toBe('still Reviewer')
    expect(bottleneckWords(ELSEWHERE, AT_REVIEWER, false, graph, run)).toBe('moved to Tickets')
    expect(bottleneckWords(KEEPS_UP, AT_REVIEWER, false, graph, run)).toBe('none')
    // There was none before: the shape is named plainly, it did not "move" from anywhere.
    expect(bottleneckWords(AT_REVIEWER, KEEPS_UP, false, graph, run)).toBe('Reviewer')
    // Not read yet: nothing is said.
    expect(bottleneckWords(null, AT_REVIEWER, false, graph, run)).toBe('')
  })
})

describe('the rows of the table', () => {
  const base = row({ totals: with_({ done: 108, started: 704 }), constraint: AT_REVIEWER })
  const allHours = row({ whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', totals: with_({ done: 308, started: 704 }), constraint: AT_REVIEWER })
  const twoAgents = row({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess', totals: with_({ done: 97, started: 704 }), constraint: ELSEWHERE })
  const six = row({ whatIf: 'w3', name: 'Six reviewers', play: 'oneMore' })
  const agents = row({ whatIf: 'w4', name: 'Reviewers at night', by: 'agent', totals: with_({ done: 108, started: 704 }), constraint: AT_REVIEWER })

  it('gives each row its cells, compared with "No what-if", and says "not run yet" for one with no numbers', () => {
    const table = dockOf([base, allHours, twoAgents, six, agents], 'w1', graph, run)
    expect(table.now.map((one) => [one.name, one.cells?.done ?? null, one.cells?.bottleneck ?? null, one.gain, one.staged])).toEqual([
      ['No what-if', '108', 'Reviewer', null, false],
      ['Open when work is waiting', '308', 'still Reviewer', 'more', true],
      ['Two agents at once', '97', 'moved to Tickets', 'less', false],
      ['Six reviewers', null, null, null, false],
      ['Reviewers at night', '108', 'still Reviewer', 'same', false],
    ])
    // The triangle of Done points the way Done went: up for more, down for less, and nowhere for the same number.
    expect(table.now.map((one) => one.went)).toEqual([null, 'up', 'down', null, null])
    // The count beside the title is of the table's rows, with numbers or not: T3.2 draws "Tried 5" as the view
    // opens on an example with four what-ifs, when only "No what-if" has numbers.
    expect(table.count).toBe(5)
    expect(dockOf([base, six, row({ whatIf: 'w5', name: 'Nothing goes to people first' })], null, graph, run).count).toBe(3)
    expect(table.now[4].agent).toBe(true)
    expect(table.now[0]).toMatchObject({ none: true, whatIf: null, on: 'done' })
    expect(table.now[1].cells).toMatchObject({ open: String(totals.open), escaped: '0' })
    expect(table.trials).toEqual([])
    expect(table.before).toEqual([])
  })

  it('marks "No what-if" as the run on the stage when no what-if is there', () => {
    const table = dockOf([base, allHours], null, graph, run)
    expect(table.now.map((one) => one.staged)).toEqual([true, false])
  })

  it('puts the triangle on Lead time where the run keeps up, by the one rule of a gain', () => {
    vi.mocked(gained).mockReturnValue('more')
    const was = row({ totals: with_({ done: 40, started: 40, leadTime: { typical: 190_080, slow: 250_000 } }), constraint: KEEPS_UP })
    const faster = row({ whatIf: 'w1', name: 'Clients upload within the hour', totals: with_({ done: 40, started: 40, leadTime: { typical: 103_680, slow: 200_000 } }), constraint: KEEPS_UP })
    const table = dockOf([was, faster], null, graph, run)
    // A lead time that fell is better and its triangle points down: the way the number went, as on the card (10.3).
    expect(table.now[1]).toMatchObject({ on: 'leadTime', gain: 'more', went: 'down' })
    expect(table.now[0]).toMatchObject({ gain: null, went: null })
    expect(table.now[1].cells).toMatchObject({ done: '40', leadTime: '1.2 days', bottleneck: 'none' })
    // The one rule is handed the row's own bottleneck with its numbers.
    expect(vi.mocked(gained)).toHaveBeenCalledWith(faster.totals, was.totals, 'leadTime', KEEPS_UP)
  })

  it('puts the triangle for worse on Done where the run keeps up and a smaller share is done while the lead time fell: beside what got worse', async () => {
    // The one rule itself, as its seat wrote it.
    const real = await vi.importActual<typeof import('../../../../factory/bottleneck')>('../../../../factory/bottleneck')
    vi.mocked(gained).mockImplementation(real.gained)
    // "A ticket becomes a merged pull request" after "Prove it": the trial finishes one piece fewer, sooner.
    const lead = (hours: number) => ({ typical: hours * 3600, slow: hours * 9 * 3600 })
    const was = row({ totals: with_({ started: 90, done: 83, failed: 0, open: 7, leadTime: lead(2.1) }), constraint: KEEPS_UP })
    const second = row({ whatIf: 'w1', name: 'A second reviewer', totals: with_({ started: 90, done: 86, failed: 0, open: 4, leadTime: lead(1.3) }), constraint: KEEPS_UP })
    const twice = row({ whatIf: 'w2', name: 'Twice the tickets', totals: with_({ started: 180, done: 128, failed: 0, open: 52, leadTime: lead(24) }), constraint: KEEPS_UP })
    const trial = row({ name: 'Trial: Coding agent 2 at once', totals: with_({ started: 90, done: 82, failed: 0, open: 8, leadTime: lead(1.4) }), constraint: KEEPS_UP, trial: true })
    const table = dockOf([was, second, twice, trial], null, graph, run)
    // Less by the share done, and the lead time fell: the mark stands on Done, which went down; Lead time has none.
    expect(table.trials[0]).toMatchObject({ gain: 'less', on: 'done', went: 'down' })
    expect(table.trials[0].cells).toMatchObject({ done: '82', leadTime: '1.4 h' })
    // As much done, sooner: better, on Lead time, pointing down. A lead time that rose: worse, on Lead time, pointing up.
    expect(table.now[1]).toMatchObject({ gain: 'more', on: 'leadTime', went: 'down' })
    expect(table.now[2]).toMatchObject({ gain: 'less', on: 'leadTime', went: 'up' })
    expect(table.now[2].cells).toMatchObject({ done: '128 of 180', leadTime: '1 day' })
    // The row everything is compared with has no mark, and says which column it would stand in.
    expect(table.now[0]).toMatchObject({ gain: null, on: 'leadTime', went: null })

    // A row that falls behind where "No what-if" kept up is worse whatever its counts say (the rule
    // reads the row's own bottleneck). It finished a larger share, sooner: the mark stands on Still open, which rose.
    const behind = row({ whatIf: 'w3', name: 'The filter keeps half', totals: with_({ started: 180, done: 170, failed: 0, open: 10, leadTime: lead(1.9) }), constraint: AT_REVIEWER })
    const worse = dockOf([was, behind], null, graph, run).now[1]
    expect(worse).toMatchObject({ gain: 'less', on: 'open', went: 'up' })
    expect(worse.cells).toMatchObject({ done: '170 of 180', open: '10', bottleneck: 'Reviewer' })
    // The same numbers with no bottleneck of its own read: better, by its lead time.
    expect(dockOf([was, { ...behind, constraint: KEEPS_UP }], null, graph, run).now[1]).toMatchObject({ gain: 'more', on: 'leadTime', went: 'down' })
  })

  it('sets the trials of "Prove it" under their fold and the rounds before under the line that names their ground', () => {
    const trial = row({ name: 'Trial: Reviewer 2 at once', totals: with_({ done: 149, started: 704 }), constraint: AT_REVIEWER, trial: true })
    const wasBase = row({ totals: with_({ done: 90, started: 704 }), constraint: AT_REVIEWER, before: 'Before, as drawn:' })
    const wasTried = row({ whatIf: 'w1', name: 'Open when work is waiting', totals: with_({ done: 108, started: 704 }), constraint: AT_REVIEWER, before: 'Before, as drawn:' })
    const table = dockOf([base, allHours, trial, wasBase, wasTried], 'w1', graph, run)
    expect(table.now.map((one) => one.name)).toEqual(['No what-if', 'Open when work is waiting'])
    expect(table.trials.map((one) => [one.name, one.whatIf, one.none, one.cells?.done, one.gain])).toEqual([['Trial: Reviewer 2 at once', null, false, '149', 'more']])
    expect(table.before).toHaveLength(1)
    expect(table.before[0].say).toBe('Before, as drawn:')
    // A round before is compared with its own "No what-if", and none of its rows is "on the stage".
    expect(table.before[0].rows.map((one) => [one.name, one.cells?.done, one.gain, one.staged])).toEqual([
      ['No what-if', '90', null, false],
      ['Open when work is waiting', '108', 'more', false],
    ])
    // The trials are rows of this round's table; the rounds before are not counted.
    expect(table.count).toBe(3)
    // Every row has a key of its own.
    const keys = [...table.now, ...table.trials, ...table.before.flatMap((round) => round.rows)].map((one) => one.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('compares nothing while "No what-if" has no numbers yet', () => {
    const table = dockOf([row({}), allHours], 'w1', graph, run)
    expect(table.now.map((one) => [one.cells?.done ?? null, one.cells?.bottleneck ?? null, one.gain])).toEqual([
      [null, null, null],
      ['308', 'Reviewer', null],
    ])
  })
})
