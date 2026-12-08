import { describe, expect, it } from 'vitest'
import { batchWithInbox, lineWithReviewer } from '../engine/testcases'
import { factory, HOUR, scenario } from '../engine/testkit'
import { summaryOf } from './one'
import { bestOf, groupOf, LUCK_GROUPS, standingOf, tallyDigest, tallyOf, typicalOf, worseFirst, worstOf } from './tally'
import { luck, lucks } from './testkit'
import { LUCKS } from './types'
import type { LuckSummary } from './types'

/**
 * The count of many lucks (the owner's feature "lucks"): the groups and their standing, each expectation, the
 * ranges, the one order of lucks, and the digest. On the engine's fixtures where one reaches the form, and on
 * summaries written out by hand where none does.
 */

const NO_EXPECTS = { expects: [] }

/** A working day of a fixture under the forty runs from 1. */
function fortyOf(spec: ReturnType<typeof lineWithReviewer>, expects: Parameters<typeof scenario>[0] = {}): { summaries: LuckSummary[]; told: ReturnType<typeof scenario> } {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const told = scenario({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR }, ...expects })
  return { summaries: Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, told, { seed: 1 + index })), told }
}

describe('the groups a count is said in', () => {
  it('stand from the worst to the best, the two good ones at the end', () => {
    expect(LUCK_GROUPS).toEqual(['cannotSay', 'stalled', 'nothingFinished', 'mostFails', 'fallsBehind', 'timeUp', 'nothingArrives', 'tooShort', 'other', 'someFails', 'keepsUp', 'allDone'])
  })

  it('puts each kind of verdict in its group: keeping up with little to spare is keeping up, and work that all ended with some failed is its own', () => {
    expect(groupOf(luck(1, { kind: 'keepsUp' }))).toBe('keepsUp')
    expect(groupOf(luck(1, { kind: 'littleToSpare', at: 'reviewer' }))).toBe('keepsUp')
    expect(groupOf(luck(1, { kind: 'allDone', tone: 'good' }))).toBe('allDone')
    expect(groupOf(luck(1, { kind: 'allDone', tone: 'warn' }))).toBe('someFails')
    for (const kind of ['stalled', 'nothingFinished', 'mostFails', 'fallsBehind', 'timeUp', 'nothingArrives', 'tooShort']) expect(groupOf(luck(1, { kind }))).toBe(kind)
  })

  it('cannot say of a luck that outgrew a limit, whatever its verdict', () => {
    expect(groupOf(luck(1, { kind: 'keepsUp', stopped: 'tooBig' }))).toBe('cannotSay')
  })

  it('counts a kind it does not name as ending another way, never thrown', () => {
    expect(groupOf(luck(1, { kind: 'aKindOfTomorrow' }))).toBe('other')
    const tally = tallyOf([...lucks(1, 38, () => ({ kind: 'keepsUp' })), luck(39, { kind: 'aKindOfTomorrow' }), luck(40, { kind: 'another' })], NO_EXPECTS)
    expect(tally.groups.map((group) => [group.id, group.seeds.length])).toEqual([['other', 2], ['keepsUp', 38]])
  })

  it('does not count a run in which nothing takes part: that is no luck\'s doing', () => {
    expect(groupOf(luck(1, { kind: 'nothingTakesPart' }))).toBeNull()
    expect(tallyOf(lucks(1, 40, () => ({ kind: 'nothingTakesPart' })), NO_EXPECTS).of).toBe(0)
  })
})

describe('the tally of forty runs', () => {
  it('counts the verdicts of a line with a reviewer in groups, with the shape and how many have little to spare', () => {
    const { summaries, told } = fortyOf(lineWithReviewer())
    const tally = tallyOf(summaries, told)
    expect(tally.of).toBe(40)
    expect([tally.first, tally.last]).toEqual([1, 40])
    expect(tally.same).toBe(false)
    expect(tally.groups.map((group) => [group.id, group.seeds.length, group.little])).toEqual([['fallsBehind', 13, 0], ['keepsUp', 27, 15]])
    expect(tally.groups[0].shapes).toEqual([{ at: 'reviewer', seeds: tally.groups[0].seeds }])
    // A shape is kept only where the group's words name one.
    expect(tally.groups[1].shapes).toEqual([])
    expect(tally.summaries.map((one) => one.seed)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1))
  })

  it('counts each expectation: met, not met, cannot be said', () => {
    const { summaries, told } = fortyOf(batchWithInbox(), { expects: [{ measure: 'done', is: 'over', value: 20 }, { measure: 'costPerDone', is: 'under', value: 0.31 }] })
    const tally = tallyOf(summaries, told)
    expect(tally.checks[0].notMet).toEqual([17, 25])
    expect(tally.checks[0].met).toHaveLength(38)
    expect(tally.checks[1].met).toHaveLength(4)
    expect(tally.checks[1].unknown).toEqual([])
    const unknown = tallyOf(lucks(1, 40, (seed) => ({ kind: 'keepsUp', passed: [seed <= 31 ? true : seed <= 38 ? false : null] })), { expects: [{ measure: 'done', is: 'over', value: 1 }] })
    expect([unknown.checks[0].met.length, unknown.checks[0].notMet.length, unknown.checks[0].unknown]).toEqual([31, 7, [39, 40]])
  })

  it('keeps the least, the most and the middle of each row\'s number (the middle is the twentieth of forty)', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => ({ kind: 'keepsUp', totals: { done: seed, costPerDone: seed === 7 ? null : seed / 10 } })), NO_EXPECTS)
    expect(tally.ranges.done).toEqual({ least: 1, most: 40, middle: 20, count: 40 })
    expect(tally.ranges.costPerDone).toEqual({ least: 0.1, most: 4, middle: 2.1, count: 39 })
    expect(tallyOf(lucks(1, 3, () => ({ kind: 'nothingFinished', totals: { leadTime: null } })), NO_EXPECTS).ranges.leadTypical).toBeNull()
  })

  it('says "same" when every luck came to the same totals: nothing there is left to chance', () => {
    const graph = factory(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 0 },
        { id: 'agent', label: 'Agent', by: 'agent', workers: 2, takes: 600, varies: 0 },
        { id: 'done', label: 'Done', by: 'system' },
      ],
      [
        { id: 'a', from: 'tickets', to: 'agent' },
        { id: 'b', from: 'agent', to: 'done' },
      ],
    )
    const told = scenario({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR } })
    const tally = tallyOf(Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, told, { seed: 1 + index })), told)
    expect(tally.same).toBe(true)
    expect(tally.of).toBe(40)
  })

  it('counts a slow stream that sends nothing on some lucks: nothing arrives on 3', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => (seed % 13 === 0 ? { kind: 'nothingArrives', tone: 'plain', totals: { started: 0, done: 0, open: 0, leadTime: null, costPerDone: null } } : { kind: 'keepsUp' })), NO_EXPECTS)
    expect(tally.groups.map((group) => [group.id, group.seeds])).toEqual([['nothingArrives', [13, 26, 39]], ['keepsUp', expect.any(Array)]])
  })
})

describe('the one order of lucks', () => {
  it('goes by the group\'s standing, then by more expectations met', () => {
    const behind = luck(1, { kind: 'fallsBehind', at: 'inbox', passed: [true, true] })
    const keeps = luck(2, { kind: 'keepsUp', passed: [false, false] })
    const keepsMet = luck(3, { kind: 'keepsUp', passed: [true, false] })
    expect([keeps, behind, keepsMet].sort(worseFirst).map((one) => one.seed)).toEqual([1, 2, 3])
  })

  it('goes by the shorter run where everything is done, by the shorter slow lead time where it keeps up, by more done elsewhere, then by the lower number', () => {
    const done = [luck(1, { kind: 'allDone', ended: 300 }), luck(2, { kind: 'allDone', ended: 100 }), luck(3, { kind: 'allDone', ended: 100, totals: { leadTime: { typical: 1, slow: 50 } } })]
    expect(done.sort(worseFirst).map((one) => one.seed)).toEqual([1, 2, 3])
    const keeps = [luck(1, { kind: 'keepsUp', totals: { leadTime: { typical: 1, slow: 10 } } }), luck(2, { kind: 'littleToSpare', totals: { leadTime: { typical: 1, slow: 90 } } }), luck(3, { kind: 'keepsUp', totals: { leadTime: null } })]
    expect(keeps.sort(worseFirst).map((one) => one.seed)).toEqual([3, 2, 1])
    const behind = [luck(1, { kind: 'fallsBehind', totals: { done: 9 } }), luck(2, { kind: 'fallsBehind', totals: { done: 3 } }), luck(3, { kind: 'fallsBehind', totals: { done: 9 } })]
    expect(behind.sort(worseFirst).map((one) => one.seed)).toEqual([2, 3, 1])
  })

  it('names the worst, the typical one (the twentieth of forty from the worst) and the best, and where any luck stands', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => ({ kind: 'allDone', ended: 1000 - seed })), NO_EXPECTS)
    expect(tally.order[0]).toBe(1)
    expect([worstOf(tally), typicalOf(tally), bestOf(tally)]).toEqual([1, 20, 40])
    expect(standingOf(tally, 1)).toEqual({ place: 'worst' })
    expect(standingOf(tally, 20)).toEqual({ place: 'typical' })
    expect(standingOf(tally, 40)).toEqual({ place: 'best' })
    expect(standingOf(tally, 31)).toEqual({ place: 'betterThan', n: 30 })
    expect(standingOf(tally, 41)).toEqual({ place: 'none' })
  })
})

describe('the digest of a tally', () => {
  it('is of what each luck came to, in the order of the seeds, and never of an id', () => {
    const { summaries } = fortyOf(lineWithReviewer())
    const digest = tallyDigest(summaries)
    expect(digest).toBe('1fbed3cd8c5035ff')
    expect(tallyDigest([...summaries].reverse())).toBe(digest)
    expect(tallyDigest(summaries.map((one) => ({ ...one, id: 'r_other' })))).toBe(digest)
    expect(tallyDigest(summaries.map((one) => (one.seed === 7 ? { ...one, totals: { ...one.totals, done: one.totals.done + 1 } } : one)))).not.toBe(digest)
    expect(tallyDigest(summaries.map((one) => (one.seed === 7 ? { ...one, checks: [{ value: 1, passed: false }] } : one)))).not.toBe(digest)
  })

  it('reads a number to ten digits: Node and Chromium differ in the last digit of a time on a few lucks of forty', () => {
    const node = [luck(5, { kind: 'keepsUp', totals: { leadTime: { typical: 4235.530192305022, slow: 8444.93479777697 }, peopleTime: 18697.474301371898 } })]
    const chromium = [luck(5, { kind: 'keepsUp', totals: { leadTime: { typical: 4235.530192305023, slow: 8444.934797776972 }, peopleTime: 18697.474301371894 } })]
    expect(tallyDigest(node)).toBe(tallyDigest(chromium))
    const other = [luck(5, { kind: 'keepsUp', totals: { leadTime: { typical: 4235.53, slow: 8444.934797776972 }, peopleTime: 18697.474301371894 } })]
    expect(tallyDigest(other)).not.toBe(tallyDigest(node))
  })
})
