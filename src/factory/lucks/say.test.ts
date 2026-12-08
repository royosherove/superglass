import { describe, expect, it } from 'vitest'
import { batchWithInbox, lineWithReviewer } from '../engine/testcases'
import { DAY, factory, HOUR, scenario } from '../engine/testkit'
import type { FactoryGraph } from '../engine'
import { summaryOf } from './one'
import { lucksText, MIXED_TIP, NO_LUCK, NO_LUCK_IN_A_TOUR, sayCameTo, sayFilling, sayLucks, sayLucksTip, sayMet, sayMixed, sayMixedOnCard, sayNoLuck, sayOrder, sayPair, sayRunOfThose, saySample, saySpread, sayStanding, sayWhyNot } from './say'
import { PAIR_SAME, pairOf, tallyOf } from './tally'
import { luck, lucks } from './testkit'
import { LUCKS } from './types'
import type { LuckTally } from './types'

/**
 * What is said of a count of lucks: every form of the sentence after the verdict, of the line under an
 * expectation and of the small line on the card, on the engine's fixtures where one reaches the form and on
 * summaries written out by hand where none does. The shipped examples are held in `shipped.test.ts`.
 */

const NAMES: Record<string, string> = { inbox: 'Inbox', reviewer: 'Reviewer', agent: 'Coding agent', lead: 'Lead agent' }
const name = (id: string): string => NAMES[id] ?? id
const NO_EXPECTS = { expects: [] }
const ONE_EXPECT = { expects: [{ measure: 'done' as const, is: 'over' as const, value: 1 }] }

function fortyOf(spec: ReturnType<typeof lineWithReviewer>, lasts: number, expects: Parameters<typeof scenario>[0] = {}): { tally: LuckTally; graph: FactoryGraph; told: ReturnType<typeof scenario> } {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const told = scenario({ name: 'A working day', load: 'stream', clock: { lasts }, ...expects })
  return { tally: tallyOf(Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, told, { seed: 1 + index })), told), graph, told }
}
const label = (graph: FactoryGraph) => (id: string): string => graph.stations.get(id)?.label ?? id

describe('the sentence after the verdict, on the engine\'s fixtures', () => {
  it('says one group on all, with its one shape', () => {
    const { tally, graph } = fortyOf(lineWithReviewer(), 5 * DAY)
    expect(sayLucks(tally, label(graph), 1)).toBe('Over 40 runs: falls behind at Reviewer on all 40.')
  })

  it('says a slow stream that sends nothing on some lucks, on records the engine makes: "nothing arrives on 3"', () => {
    // A mail every twenty minutes on average, fifty minutes of it. The lead is in every run (R3), so a plain
    // stream starts one piece of work on every luck; here the scenario lists its own first piece of work for
    // after the run has ended, so no lead is made, and a luck whose first mail comes late starts nothing.
    const graph = factory(
      [
        { id: 'mail', label: 'Mail', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 1 },
        { id: 'filter', label: 'Filter', by: 'system', workers: 4, takes: 30, varies: 0.5 },
        { id: 'filed', label: 'Filed', by: 'system' },
      ],
      [
        { id: 'toFilter', from: 'mail', to: 'filter' },
        { id: 'toFiled', from: 'filter', to: 'filed' },
      ],
    )
    const told = scenario({ name: 'A slow hour', load: 'stream', clock: { lasts: 3000 }, starts: [{ at: { node: 'mail' }, when: DAY }] })
    const summaries = Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, told, { seed: 1 + index }))
    const nothing = summaries.filter((summary) => summary.totals.started === 0)
    expect(nothing.map((summary) => summary.seed)).toEqual([13, 17, 25])
    expect(nothing.map((summary) => summary.verdict)).toEqual([0, 1, 2].map(() => ({ kind: 'nothingArrives', tone: 'plain', at: null })))
    const tally = tallyOf(summaries, told)
    expect(tally.groups.map((group) => [group.id, group.seeds.length])).toEqual([['nothingFinished', 1], ['nothingArrives', 3], ['keepsUp', 36]])
    expect(sayLucks(tally, label(graph), 1)).toBe('Over 40 runs: keeps up on 36, nothing arrives on 3 (runs 13, 17, 25), nothing finishes on 1 (run 38).')
  })

  it('says one group on all with no shape', () => {
    const { tally, graph } = fortyOf(batchWithInbox(), 8 * HOUR)
    expect(sayLucks(tally, label(graph), 1)).toBe('Over 40 runs: keeps up on all 40.')
  })

  it('says two groups, the most common first, and "with little to spare" where over half of those that keep up have little', () => {
    const day = fortyOf(lineWithReviewer(), 8 * HOUR)
    expect(sayLucks(day.tally, label(day.graph), 1)).toBe('Over 40 runs: keeps up with little to spare on 27, falls behind at Reviewer on 13.')
    const week = fortyOf(batchWithInbox(), 5 * DAY)
    expect(sayLucks(week.tally, label(week.graph), 1)).toBe('Over 40 runs: keeps up with little to spare on 35, falls behind at Explain the exceptions on 5.')
  })
})

describe('the sentence after the verdict, every form', () => {
  it('says nothing where nothing is counted and where every luck gives the same totals', () => {
    expect(sayLucks(tallyOf([], NO_EXPECTS), name)).toBeNull()
    expect(sayLucks(tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 1 } })), NO_EXPECTS), name)).toBeNull()
  })

  it('says how long it takes where everything is done on every luck: the least, the most, and the length of the typical luck', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => ({ kind: 'allDone', ended: (3 + seed / 10) * DAY })), NO_EXPECTS)
    // The typical luck is the twentieth from the worst: the longest run is run 40, so it is run 21.
    expect(sayLucks(tally, name, 1)).toBe('Over 40 runs: it takes 3.1 to 7 days; 5.1 days is typical.')
    expect(sayLucks(tally, name, 1)).not.toContain('40 of 40')
  })

  it('says "everything is done on all 40" where the shortest run and the longest read the same', () => {
    expect(sayLucks(tallyOf(lucks(1, 40, () => ({ kind: 'allDone', ended: 8 * HOUR })), NO_EXPECTS), name)).toBe('Over 40 runs: everything is done on all 40.')
  })

  it('names the lucks of a group that is not the first and has three or fewer', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => ([4, 15, 20].includes(seed) ? { kind: 'fallsBehind', at: 'inbox' } : { kind: 'keepsUp' })), NO_EXPECTS)
    expect(sayLucks(tally, name, 1)).toBe('Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20).')
    // On one of the three the verdict turns and the count stays.
    expect(sayLucks(tally, name, 4)).toBe('Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20).')
    const one = tallyOf(lucks(1, 40, (seed) => (seed === 17 ? { kind: 'keepsUp' } : { kind: 'mostFails', tone: 'bad' })), NO_EXPECTS)
    expect(sayLucks(one, name, 1)).toBe('Over 40 runs: most of the work fails on 39, keeps up on 1 (run 17).')
  })

  it('says the worse group first where it is the more common, and the worse of two alike', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => (seed <= 22 ? { kind: 'fallsBehind', at: 'agent' } : { kind: 'littleToSpare', at: 'reviewer' })), NO_EXPECTS)
    expect(sayLucks(tally, name, 1)).toBe('Over 40 runs: falls behind at Coding agent on 22, keeps up with little to spare on 18.')
    const alike = tallyOf(lucks(1, 40, (seed) => (seed <= 20 ? { kind: 'keepsUp' } : { kind: 'fallsBehind', at: 'inbox' })), NO_EXPECTS)
    expect(sayLucks(alike, name, 1)).toBe('Over 40 runs: falls behind at Inbox on 20, keeps up on 20 (run 1 among them).')
  })

  it('says the shape that has over half where a group names several, and none where none has', () => {
    const several = tallyOf(lucks(1, 40, (seed) => (seed <= 31 ? { kind: 'keepsUp' } : { kind: 'fallsBehind', at: seed <= 37 ? 'inbox' : 'lead' })), NO_EXPECTS)
    expect(sayLucks(several, name, 1)).toBe('Over 40 runs: keeps up on 31, falls behind on 9 (most often at Inbox, 6 of 9).')
    expect(sayLucks(several, name, 33)).toBe('Over 40 runs: keeps up on 31, falls behind on 9 (most often at Inbox, 6 of 9; run 33 among them).')
    const all = tallyOf(lucks(1, 40, (seed) => ({ kind: 'fallsBehind', at: seed <= 37 ? 'agent' : 'reviewer' })), NO_EXPECTS)
    expect(sayLucks(all, name, 1)).toBe('Over 40 runs: falls behind on all 40 (most often at Coding agent, 37 of 40).')
    const half = tallyOf(lucks(1, 40, (seed) => (seed <= 30 ? { kind: 'keepsUp' } : { kind: 'fallsBehind', at: seed <= 35 ? 'inbox' : 'lead' })), NO_EXPECTS)
    expect(sayLucks(half, name, 1)).toBe('Over 40 runs: keeps up on 30, falls behind on 10.')
  })

  it('says three groups, and a fourth and those after it as one clause', () => {
    const three = tallyOf(lucks(1, 40, (seed) => (seed === 37 ? { kind: 'mostFails', tone: 'bad' } : seed <= 16 ? { kind: 'fallsBehind', at: seed <= 14 ? 'reviewer' : 'agent' } : { kind: 'keepsUp' })), NO_EXPECTS)
    expect(sayLucks(three, name, 1)).toBe('Over 40 runs: keeps up on 23, falls behind on 16 (most often at Reviewer, 14 of 16; run 1 among them), most of the work fails on 1 (run 37).')
    expect(sayLucks(three, name, 20)).toBe('Over 40 runs: keeps up on 23, falls behind on 16 (most often at Reviewer, 14 of 16), most of the work fails on 1 (run 37).')
    const five = tallyOf(lucks(1, 40, (seed) => (seed === 1 ? { kind: 'stalled', at: 'inbox', tone: 'bad' } : seed === 2 ? { kind: 'nothingFinished', tone: 'bad' } : seed <= 5 ? { kind: 'timeUp' } : seed <= 15 ? { kind: 'fallsBehind', at: 'inbox' } : { kind: 'keepsUp' })), NO_EXPECTS)
    expect(sayLucks(five, name, 20)).toBe('Over 40 runs: keeps up on 25, falls behind at Inbox on 10, not done in time on 3 (runs 3, 4, 5), ends another way on 2.')
  })

  it('has words for a verdict that is too short to tell, for a made-up kind, for a stream that sends nothing and for a run that outgrew a limit', () => {
    const say = (kind: string, more: object = {}): string | null => sayLucks(tallyOf(lucks(1, 40, (seed) => (seed <= 3 ? { kind, tone: 'plain', ...more } : { kind: 'keepsUp' })), NO_EXPECTS), name, 20)
    expect(say('tooShort')).toBe('Over 40 runs: keeps up on 37, is too short to tell on 3 (runs 1, 2, 3).')
    expect(say('aKindOfTomorrow')).toBe('Over 40 runs: keeps up on 37, ends another way on 3 (runs 1, 2, 3).')
    expect(say('nothingArrives')).toBe('Over 40 runs: keeps up on 37, nothing arrives on 3 (runs 1, 2, 3).')
    expect(say('keepsUp', { stopped: 'tooBig' })).toBe('Over 40 runs: keeps up on 37, cannot be said on 3 (runs 1, 2, 3).')
    expect(say('stalled', { at: 'inbox' })).toBe('Over 40 runs: keeps up on 37, stops moving at Inbox on 3 (runs 1, 2, 3).')
  })

  it('ends with the luck on the stage where that is not one of those counted', () => {
    const tally = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp' })), NO_EXPECTS)
    expect(sayLucks(tally, name, 41)).toBe('Over 40 runs: keeps up on all 40; run 41 is not one of them.')
  })

  it('is a count with its noun in the head: no share, no "40 of 40", no "always", no "never"', () => {
    const tallies = [fortyOf(lineWithReviewer(), 8 * HOUR).tally, fortyOf(batchWithInbox(), 5 * DAY).tally, tallyOf(lucks(1, 40, () => ({ kind: 'allDone', ended: 8 * HOUR })), NO_EXPECTS)]
    for (const tally of tallies) {
      const said = sayLucks(tally, name, 1) ?? ''
      expect(said.startsWith('Over 40 runs: ')).toBe(true)
      expect(said).not.toMatch(/%|\d\/\d|40 of 40|always|never/)
    }
  })
})

describe('while a count is on its way, and where none is made', () => {
  it('says how many lucks are worked out, and no count of anything', () => {
    expect(sayFilling(12)).toBe('12 of 40 runs worked out')
    expect(sayFilling(0, 40)).toBe('0 of 40 runs worked out')
  })

  it('says in one line why no count is made', () => {
    expect(sayWhyNot('fault')).toBe('Not counted over 40 runs: a fault was dropped in by hand.')
    expect(sayWhyNot('alone')).toBe('Not counted over 40 runs: this is the diagram inside, run by itself.')
    expect(sayWhyNot('unproven')).toBe('Not counted over 40 runs: this run could not be worked out again as it stands.')
  })

  it('says where chance plays no part the two sentences the command `run.again` reads from here', () => {
    expect([NO_LUCK, NO_LUCK_IN_A_TOUR]).toEqual(['One piece of work goes the main way: chance plays no part', 'This scenario is a tour: chance plays no part'])
    expect([sayNoLuck(), sayNoLuck(true)]).toEqual([`No runs were counted. ${NO_LUCK}.`, `No runs were counted. ${NO_LUCK_IN_A_TOUR}.`])
  })
})

describe('under an expectation, and the small line on the card', () => {
  const of = (met: (seed: number) => boolean | null): LuckTally => tallyOf(lucks(1, 40, (seed) => ({ kind: 'keepsUp', passed: [met(seed)] })), ONE_EXPECT)

  it('says on how many lucks an expectation is met, and names three lucks or fewer on which it is not', () => {
    expect(sayMet(of(() => true), 0)).toBe('Met on all 40 runs.')
    expect(sayMet(of((seed) => seed !== 19 && seed !== 32), 0)).toBe('Met on 38 of 40 runs (not on 19, 32).')
    expect(sayMet(of((seed) => seed !== 20), 0)).toBe('Met on 39 of 40 runs (not on 20).')
    expect(sayMet(of((seed) => seed > 4), 0)).toBe('Met on 36 of 40 runs.')
    expect(sayMet(of(() => false), 0)).toBe('Met on none of 40 runs.')
    expect(sayMet(of((seed) => (seed <= 31 ? true : seed <= 38 ? false : null)), 0)).toBe('Met on 31 of 40 runs; cannot be said on 2.')
  })

  it('says the count with no what-if beside it when that is in', () => {
    expect(sayMet(of(() => true), 0, of((seed) => seed > 2))).toBe('Met on all 40 runs; with no what-if on 38.')
    expect(sayMet(of(() => true), 0, of(() => false))).toBe('Met on all 40 runs; with no what-if on none.')
    expect(sayMet(of((seed) => seed > 9), 0, of(() => true))).toBe('Met on 31 of 40 runs; with no what-if on all 40.')
  })

  it('says nothing where every luck gives the same totals, and for an expectation the tally does not have', () => {
    expect(sayMet(tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 1 }, passed: [true] })), ONE_EXPECT), 0)).toBeNull()
    expect(sayMet(of(() => true), 3)).toBeNull()
  })

  it('says on the card that an expectation is met on some lucks and not on all', () => {
    expect(sayMixed(of(() => true))).toBeNull()
    expect(sayMixed(of(() => false))).toBeNull()
    expect(sayMixed(of((seed) => seed !== 19 && seed !== 32))).toBe('One expectation is met on 38 of 40 runs.')
    const { tally } = fortyOf(batchWithInbox(), 8 * HOUR, { expects: [{ measure: 'done', is: 'over', value: 20 }, { measure: 'costPerDone', is: 'under', value: 0.31 }] })
    expect(sayMet(tally, 0)).toBe('Met on 38 of 40 runs (not on 17, 25).')
    expect(sayMet(tally, 1)).toBe('Met on 4 of 40 runs.')
    expect(sayMixed(tally)).toBe('2 expectations are met on some of the 40 runs, not on all.')
    expect(MIXED_TIP).toBe('In the Simulate tab, under Expect')
  })

  it('on the short card the small line gives way where the verdict above has a second sentence; unfolded it is said as it is', () => {
    // Lucks 1 to 37 keep up (one sentence); 38, 39 and 40 fall behind at Inbox (a second sentence: how many arrive, how many leave).
    const tally = tallyOf(lucks(1, 40, (seed) => (seed <= 37 ? { kind: 'keepsUp', passed: [seed !== 20] } : { kind: 'fallsBehind', at: 'inbox', more: true, passed: [true] })), ONE_EXPECT)
    const line = 'One expectation is met on 39 of 40 runs.'
    expect(sayMixed(tally)).toBe(line)
    // Unfolded: as it is, whichever luck stands on the card.
    for (const stage of [1, 38, 41, null]) expect(sayMixedOnCard(tally, false, stage)).toBe(line)
    // Short: said under a verdict of one sentence, not under one of two.
    expect(sayMixedOnCard(tally, true, 1)).toBe(line)
    expect(sayMixedOnCard(tally, true, 37)).toBe(line)
    expect(sayMixedOnCard(tally, true, 38)).toBeNull()
    expect(sayMixedOnCard(tally, true, 40)).toBeNull()
    // A luck that is not one of those counted has no summary here: it is read as having a second sentence.
    expect(sayMixedOnCard(tally, true, 41)).toBeNull()
    expect(sayMixedOnCard(tally, true, null)).toBeNull()
    // Where there is no small line there is none in either form.
    const all = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', passed: [true] })), ONE_EXPECT)
    expect(sayMixedOnCard(all, true, 1)).toBeNull()
    expect(sayMixedOnCard(all, false, 1)).toBeNull()
    // The count's own sentence is the same in both forms: it does not ask which form the card has.
    expect(sayLucks(tally, name, 38)).toBe('Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 38, 39, 40).')
  })
})

describe('the spread of a row over the lucks', () => {
  const waits = (at: string | null, some = true) => ({ at, longestLine: 2, longestWait: 600, some })

  it('says the two ends and the middle (the twentieth of forty) of Done, of the lead time and of the cost', () => {
    const tally = tallyOf(lucks(1, 40, (seed) => ({ kind: 'keepsUp', totals: { done: 59 + seed, leadTime: { typical: seed * 3600, slow: seed * 7200 }, costPerDone: 0.4 + seed / 100 } })), NO_EXPECTS)
    expect(saySpread(tally, 'done', name)).toBe('60 to 99 done across 40 runs; 79 in the middle')
    expect(saySpread(tally, 'leadTime', name)).toBe('1 h to 1.7 days typical across 40 runs; 20 h in the middle')
    expect(saySpread(tally, 'cost', name)).toBe('$0.41 to $0.80 each across 40 runs; $0.60 in the middle')
  })

  it('says a spread only where it matters: the ends read differently and are over a tenth apart as they read', () => {
    const close = tallyOf(lucks(1, 40, (seed) => ({ kind: 'allDone', ended: 1000 + seed, totals: { done: 40, started: 40, leadTime: { typical: 3704 + seed * 10.9, slow: 9000 }, costPerDone: 1.0266 + seed * 0.0002 } })), NO_EXPECTS)
    // Every luck does all forty; "1 h" to "1.1 h" is a tenth and no more; "$1.03" to "$1.03" reads the same.
    expect(saySpread(close, 'done', name)).toBeNull()
    expect(saySpread(close, 'leadTime', name)).toBeNull()
    expect(saySpread(close, 'cost', name)).toBeNull()
    const none = tallyOf(lucks(1, 40, () => ({ kind: 'nothingFinished', tone: 'bad', totals: { done: 0, leadTime: null, costPerDone: null } })), NO_EXPECTS)
    expect(saySpread(none, 'leadTime', name)).toBeNull()
    expect(saySpread(none, 'cost', name)).toBeNull()
  })

  it('says where work waits most where the shape differs between lucks: two shapes named, the others together', () => {
    const two = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp' })).map((one) => ({ ...one, waits: waits(one.seed <= 28 ? 'inbox' : 'lead') })), NO_EXPECTS)
    expect(saySpread(two, 'waitsMost', name)).toBe('At Inbox on 28 of 40 runs, at Lead agent on 12.')
    const three = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp' })).map((one) => ({ ...one, waits: one.seed <= 20 ? waits('inbox') : one.seed <= 35 ? waits('reviewer') : one.seed <= 38 ? waits('agent') : waits(null, false) })), NO_EXPECTS)
    expect(saySpread(three, 'waitsMost', name)).toBe('At Inbox on 20 of 40 runs, at Reviewer on 15, elsewhere on 5.')
    const one = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp' })).map((luckOne) => ({ ...luckOne, waits: waits('inbox') })), NO_EXPECTS)
    expect(saySpread(one, 'waitsMost', name)).toBeNull()
  })
})

describe('the tooltip, one luck among the forty, and the block of a run\'s text', () => {
  const mail = tallyOf(lucks(1, 40, (seed) => ([4, 15, 20].includes(seed) ? { kind: 'fallsBehind', at: 'inbox', totals: { done: seed, started: 30 }, passed: [seed !== 20] } : { kind: 'keepsUp', totals: { leadTime: { typical: 600, slow: 1000 + seed } }, passed: [true] })), ONE_EXPECT)

  it('says in the tooltip what was done, and the lucks of every group but the first', () => {
    expect(sayLucksTip(mail, name)).toEqual(['The same scenario worked out 40 times, each with different chances (runs 1 to 40). A sample: another forty can give a count a few apart.', 'Falls behind at Inbox: runs 4, 15, 20.'])
    expect(saySample()).toBe('Forty runs are a sample: another forty can give a count a few apart.')
  })

  it('says where a luck stands, by the number that placed it in its group', () => {
    // Run 20 meets no expectation: it stands under the two that fall behind and meet theirs.
    expect(sayStanding(mail, 20)).toBe('Run 20: the worst of the 40 runs, by how much gets done (20 of 30 done).')
    expect(sayStanding(mail, 4)).toBe('Run 4: better than 1 of the 40 runs, by how much gets done (4 of 30 done).')
    expect(sayStanding(mail, 1)).toBe('Run 1: the best of the 40 runs, by the slow lead time (17 min).')
    expect(sayStanding(mail, 41)).toBe('Run 41: not one of the 40 runs counted (1 to 40).')
    expect(sayOrder()).toContain('In order by the verdict, then by how many expectations are met')
  })

  it('names the run on the stage on the button that opens the runs to choose from: “of 40” only where that is true of its number', () => {
    expect(sayRunOfThose(mail, 1)).toBe('Run 1 of 40')
    expect(sayRunOfThose(mail, 20)).toBe('Run 20 of 40')
    // Not one of those counted: its name alone.
    expect(sayRunOfThose(mail, 41)).toBe('Run 41')
    // Forty that a scenario numbers from 5: “Run 44 of 40” would be said of the last of them.
    const fromFive = tallyOf(lucks(5, 40, (seed) => ({ kind: 'keepsUp', totals: { cost: seed } })), NO_EXPECTS)
    expect([fromFive.first, fromFive.last]).toEqual([5, 44])
    expect(sayRunOfThose(fromFive, 44)).toBe('Run 44')
  })

  it('says what one luck came to as a row of a list', () => {
    expect(sayCameTo(luck(19, { kind: 'allDone', ended: 7.1 * DAY, totals: { done: 40, started: 40 } }), name)).toBe('all 40 done in 7.1 days')
    expect(sayCameTo(luck(20, { kind: 'fallsBehind', at: 'inbox', totals: { done: 1, started: 36 } }), name)).toBe('falls behind at Inbox, 1 of 36 done')
    expect(sayCameTo(luck(32, { kind: 'keepsUp', totals: { done: 3, started: 31 } }), name)).toBe('keeps up, 3 of 31 done')
  })

  it('writes the block of a run\'s text: the count, each expectation, the ranges, the run\'s own luck', () => {
    const { tally, graph, told } = fortyOf(batchWithInbox(), 8 * HOUR, { expects: [{ measure: 'done', is: 'over', value: 20 }] })
    const lines = lucksText({ tally, scenario: told, graph, name: label(graph), stage: 1 }).split('\n')
    expect(lines[0]).toBe('Over 40 runs (1 to 40):')
    expect(lines[1]).toBe('- Keeps up on all 40.')
    expect(lines[2]).toBe('- Expected: Done over 20: met on 38 (not on runs 17, 25).')
    expect(lines[3]).toMatch(/^- Lead time .+ typical; cost \$.+ each\.$/)
    expect(lines[4]).toMatch(/^- Run 1, the one above: better than \d+ of the 40, by the slow lead time \(.+\)\. The worst is run \d+, the typical one run \d+, the best run \d+\.$/)
    expect(lines).toHaveLength(5)
    const same = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 1 } })), NO_EXPECTS)
    expect(lucksText({ tally: same, scenario: NO_EXPECTS, graph, name })).toBe('Over 40 runs (1 to 40):\n- Every run comes out the same: nothing here is left to chance.')
  })
})

describe('a what-if beside "No what-if", luck by luck', () => {
  /** Forty runs with no what-if, each by `spec`, and the same forty with one. */
  const pair = (none: Parameters<typeof lucks>[2], withIt: Parameters<typeof lucks>[2]) => {
    const without = tallyOf(lucks(1, 40, none), NO_EXPECTS)
    const tally = tallyOf(lucks(1, 40, withIt), NO_EXPECTS)
    const counted = pairOf(tally, without)!
    return { row: counted.row, counted, say: sayPair(counted, without, name) }
  }
  const keepsUp = (totals: Parameters<typeof luck>[1]['totals'] = {}) => () => ({ kind: 'keepsUp', totals })

  it('says what "No what-if" came to where the what-if sends more work, or the most common verdict or its count is another', () => {
    // Twice the work on every luck.
    const more = pair((seed) => ({ kind: seed <= 37 ? 'keepsUp' : 'fallsBehind', at: 'reviewer' }), () => ({ kind: 'fallsBehind', at: 'reviewer', totals: { started: 40 } }))
    expect(more.row).toBe('ground')
    expect(more.say).toBe('With no what-if it keeps up on 37 of 40 runs.')
    // The same work, another verdict on most lucks; and the same verdict on another number of lucks.
    expect(pair(() => ({ kind: 'fallsBehind', at: 'inbox' }), keepsUp()).say).toBe('With no what-if it falls behind at Inbox on all 40 runs.')
    expect(pair((seed) => ({ kind: seed <= 30 ? 'keepsUp' : 'fallsBehind', at: 'inbox' }), (seed) => ({ kind: seed <= 38 ? 'keepsUp' : 'fallsBehind', at: 'inbox' })).say).toBe('With no what-if it keeps up on 30 of 40 runs.')
    // Words that have a subject of their own stand with no "it".
    expect(pair(() => ({ kind: 'allDone' }), keepsUp()).say).toBe('With no what-if everything is done on all 40 runs.')
    expect(pair(() => ({ kind: 'mostFails' }), keepsUp()).say).toBe('With no what-if most of the work fails on all 40 runs.')
    expect(pair(() => ({ kind: 'timeUp' }), keepsUp()).say).toBe('With no what-if it is not done in time on all 40 runs.')
  })

  it('says "the same" where on no luck any of the four numbers differs', () => {
    // People's time and the tokens are none of the four.
    const same = pair(keepsUp(), keepsUp({ peopleTime: 500, tokens: 9 }))
    expect(same.row).toBe('same')
    expect(same.say).toBe('The same as with no what-if on all 40 runs.')
  })

  it('says first that more of what gets done is flawed, where that is so on over half of the lucks', () => {
    const flawed = pair(keepsUp({ escaped: 1 }), (seed) => ({ kind: 'keepsUp', totals: { escaped: seed <= 30 ? 4 : 2, leadTime: { typical: 300, slow: 600 } } }))
    expect(flawed.row).toBe('flawed')
    expect(flawed.say).toBe('More of what gets done is flawed than with no what-if on 30 of 40 runs, the same on 10.')
    // One piece more is not more: the count must differ by more than one.
    expect(pair(keepsUp({ escaped: 1 }), keepsUp({ escaped: 2 })).row).toBe('same')
  })

  it('says how much gets done where the run with no what-if falls behind or fails on over half of the lucks', () => {
    const behind = (totals: Parameters<typeof luck>[1]['totals'] = {}) => ({ kind: 'fallsBehind', at: 'reviewer', totals })
    const less = pair(() => behind({ done: 100 }), (seed) => behind({ done: seed <= 37 ? 60 : seed <= 39 ? 140 : 100 }))
    expect(less.row).toBe('done')
    expect(less.say).toBe('Less gets done than with no what-if on 37 of 40 runs, more on 2, the same on 1.')
    expect(pair(() => behind({ done: 100 }), () => behind({ done: 300 })).say).toBe('More gets done than with no what-if on all 40 runs.')
    // Within one in a hundred Done is the same; and of two ways alike the worse is said first.
    expect(pair(() => behind({ done: 100 }), () => behind({ done: 101, leadTime: { typical: 300, slow: 600 } })).row).toBe('leadTime')
    expect(pair(() => behind({ done: 100 }), (seed) => behind({ done: seed <= 20 ? 150 : 50 })).say).toBe('Less gets done than with no what-if on 20 of 40 runs, more on 20.')
  })

  it('says the cost for each one done where the lead time is the same on over half of the lucks and the cost is not', () => {
    const cheaper = pair(keepsUp({ costPerDone: 1 }), keepsUp({ costPerDone: 0.8, leadTime: { typical: 610, slow: 1210 } }))
    expect(cheaper.row).toBe('cost')
    expect(cheaper.say).toBe('Cheaper for each one done than with no what-if on all 40 runs.')
    expect(pair(keepsUp({ costPerDone: 1 }), (seed) => ({ kind: 'keepsUp', totals: { costPerDone: seed <= 25 ? 1.5 : seed <= 35 ? 0.5 : 1 } })).say).toBe('Dearer for each one done than with no what-if on 25 of 40 runs, cheaper on 10, the same on 5.')
  })

  it('else says the lead time: by the typical time where that is over 5% apart, else by the slow one; the same when both are within 5%', () => {
    const shorter = pair(keepsUp(), keepsUp({ leadTime: { typical: 300, slow: 1200 } }))
    expect(shorter.row).toBe('leadTime')
    expect(shorter.say).toBe('Shorter lead time than with no what-if on all 40 runs.')
    // The typical times within 5%, the slow ones not: by the slow one.
    expect(pair(keepsUp(), keepsUp({ leadTime: { typical: 590, slow: 2400 } })).say).toBe('Longer lead time than with no what-if on all 40 runs.')
    // Both within 5% (the bound of the sentence above it on the card), and the cost too: nothing differs.
    expect(PAIR_SAME).toBe(0.05)
    expect(pair(keepsUp(), keepsUp({ leadTime: { typical: 600 * 0.96, slow: 1200 * 1.04 }, costPerDone: 1.04 })).row).toBe('same')
    const mixed = pair(keepsUp(), (seed) => ({ kind: 'keepsUp', totals: { leadTime: seed <= 25 ? { typical: 900, slow: 1200 } : seed <= 35 ? { typical: 300, slow: 1200 } : { typical: 600, slow: 1200 } } }))
    expect(mixed.say).toBe('Longer lead time than with no what-if on 25 of 40 runs, shorter on 10, the same on 5.')
  })

  it('says on how many lucks a number cannot be said, and never "better"', () => {
    // On two lucks nothing is done with the what-if: there is no lead time to set beside the other.
    const some = pair(keepsUp(), (seed) => ({ kind: 'keepsUp', totals: seed <= 2 ? { leadTime: null, costPerDone: null, done: 10 } : { leadTime: { typical: 300, slow: 600 } } }))
    expect(some.row).toBe('leadTime')
    expect(some.say).toBe('Shorter lead time than with no what-if on 38 of 40 runs; cannot be said on 2.')
    expect(some.say).not.toMatch(/better|worse|%/)
  })

  it('is counted luck by luck over the lucks both counts have, and is nothing where they have none in common', () => {
    const without = tallyOf(lucks(1, 40, keepsUp()), NO_EXPECTS)
    const later = tallyOf(lucks(41, 40, keepsUp()), NO_EXPECTS)
    expect(pairOf(later, without)).toBeNull()
    const half = tallyOf(lucks(21, 40, keepsUp({ leadTime: { typical: 300, slow: 600 } })), NO_EXPECTS)
    expect(pairOf(half, without)?.of).toBe(20)
  })
})
