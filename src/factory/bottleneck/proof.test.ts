import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import type { RunTotals, Scenario } from '../../model/types'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { readFactory, simulate } from '../engine'
import { askKeepsPlace, heldByTimer } from '../engine/testcases'
import { budgetStream, contextOf, KEEPS_UP, makerFeeds, NAMED, overWeekend, roomAfter } from './plays/grounds'
import { gained, LEVER_NAMES, proofAsks, shownBy } from './proof'
import { AT_REVIEWER, atReviewer } from './testkit'
import type { PlayContext, Tried } from './types'

/**
 * "Prove it" (ai-factory-toc.md, T5.5 and T9.2): the trials that test a bottleneck, each on top of the number in
 * force, and what they have shown. On records the engine makes.
 */

const asks = (ctx: PlayContext) => proofAsks(ctx.constraint, ctx.graph, ctx.scenario, ctx.whatIf)
const row = (over: Partial<Tried>): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over })

describe('the trials of a bottleneck', () => {
  it('asks for none where no shape is named', () => {
    const { graph, scenario, constraint } = atReviewer()
    expect(proofAsks({ ...constraint, none: 'unknown', at: null }, graph, scenario, null)).toEqual([])
    expect(proofAsks({ ...AT_REVIEWER, at: 'a shape that is gone' }, graph, scenario, null)).toEqual([])
  })

  it('asks for none where the bottleneck has neither a lever of its own nor a number of its own to raise', () => {
    // A budget that fails the work: the shape that holds it has no at once, and more anywhere else tests nothing of it.
    const budget = contextOf(budgetStream(), { at: 'purse', seenAt: 'agent', kind: 'budget', rule: true })
    expect(asks(budget)).toEqual([])
    expect(proofAsks(budget.constraint, budget.graph, budget.scenario, null, budget.run.stations)).toEqual([])
    // The same drawing with the bottleneck at the agent, which has a limit: its own lever, as ever.
    expect(asks(contextOf(budgetStream(), { at: 'agent' })).map((ask) => [ask.name, ask.at])).toEqual([['One more at once', 'agent']])
  })

  it('begins with its own lever, which is that thing to try’s what-if and is named after it: one more at once where it is too few', () => {
    const { graph, scenario } = atReviewer()
    expect(proofAsks(AT_REVIEWER, graph, scenario, null)).toEqual([
      { name: 'One more at once', at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }], play: 'oneMore' },
    ])
  })

  it('for its hours: works all hours first, then one more at once at the bottleneck itself, so that "its hours, or too few?" is tried', () => {
    const ctx = contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' })
    expect(asks(ctx)).toEqual([
      { name: 'Open when work is waiting', at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }], play: 'allHours' },
      { name: 'Trial: Reviewer 2 at once', at: 'reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }], play: null },
    ])
  })

  it('for a call that keeps its place: lets go first, on that call', () => {
    const ctx = contextOf(askKeepsPlace(), { ...KEEPS_UP, at: 'lead', kind: 'keepsPlace' })
    const [lever, here] = asks(ctx)
    expect(lever).toEqual({ name: 'Free its place while it waits', at: 'lead', changes: [{ target: { edge: 'ask' }, set: { parks: true } }], play: 'letGo' })
    expect(here).toEqual({ name: 'Trial: Lead agent 2 at once', at: 'lead', changes: [{ target: { node: 'lead' }, set: { workers: 2 } }], play: null })
  })

  it('for a timer that keeps work longer than an hour: the timer at an hour', () => {
    const ground = heldByTimer()
    const day = { ...ground, shapes: ground.shapes.map((one) => (one.id === 'pause' ? { ...one, takes: 86_400 } : one)) }
    const ctx = contextOf(day, { ...KEEPS_UP, at: 'pause', kind: 'onPurpose', rule: true })
    expect(asks(ctx)[0]).toEqual({ name: 'Ask for it sooner', at: 'pause', changes: [{ target: { node: 'pause' }, set: { takes: 3600 } }], play: 'sooner' })
    // A timer of ten minutes has no lever, and no limit to raise.
    expect(asks(contextOf(heldByTimer(), { ...KEEPS_UP, at: 'pause', kind: 'onPurpose', rule: true }))).toEqual([])
  })

  it('tries the second of two waits of about one size as it tries the first: its own lever where that is another thing to try, then one more at once there', () => {
    const list = (ctx: PlayContext) => asks(ctx).map((ask) => [ask.name, ask.at, ask.play])
    // The maker and its reviewers, who keep office hours here.
    const drawn = makerFeeds()
    const office = (): typeof drawn => ({ ...drawn, shapes: drawn.shapes.map((one) => (one.id === 'reviewers' ? { ...one, hours: 'office' as const } : one)) })
    // The run keeps up and two waits are named (`also`): the bottleneck's own first, then the second wait's lever, which
    // is that thing to try's what-if as the first is, and one more at once there.
    const ctx = contextOf(office(), { ...KEEPS_UP, at: 'agents', kind: 'tooFew', also: { at: 'reviewers', kind: 'hours', share: 0.3 } })
    expect(list(ctx)).toEqual([
      ['One more at once', 'agents', 'oneMore'],
      ['Open when work is waiting', 'reviewers', 'allHours'],
      ['Trial: Reviewers 2 at once', 'reviewers', null],
    ])
    expect(asks(ctx)[1].changes).toEqual([{ target: { node: 'reviewers' }, set: { hours: 'always' } }])
    // A second wait whose kind has no lever of its own: one more at once there, after the bottleneck's two.
    const few = contextOf(office(), { ...KEEPS_UP, at: 'reviewers', kind: 'hours', also: { at: 'agents', kind: 'tooFew', share: 0.3 } })
    const three = [
      ['Open when work is waiting', 'reviewers', 'allHours'],
      ['Trial: Reviewers 2 at once', 'reviewers', null],
      ['Trial: Coding agents 4 at once', 'agents', null],
    ]
    expect(list(few)).toEqual(three)
    // The same thing to try for both is one what-if, never two of one name: the second wait gets one more at once alone.
    const both = { ...drawn, shapes: drawn.shapes.map((one) => (one.id === 'reviewers' || one.id === 'agents' ? { ...one, hours: 'office' as const } : one)) }
    expect(list(contextOf(both, { ...KEEPS_UP, at: 'reviewers', kind: 'hours', also: { at: 'agents', kind: 'hours', share: 0.3 } }))).toEqual(three)
    // A second wait that names the bottleneck itself, or a shape that is gone, adds nothing.
    expect(list(contextOf(office(), { ...KEEPS_UP, at: 'reviewers', kind: 'tooFew', also: { at: 'reviewers', kind: 'hours', share: 0.3 } })).filter((ask) => ask[2] !== null)).toEqual([['One more at once', 'reviewers', 'oneMore']])
    expect(list(contextOf(office(), { ...KEEPS_UP, at: 'reviewers', kind: 'hours', also: { at: 'gone', kind: 'hours', share: 0.3 } }))).toEqual(three)
  })

  it('then one more at once at the second line, then other shapes with a limit: those the rule found room at last', () => {
    const ctx = contextOf(roomAfter(), { at: 'second', second: 'first', room: ['publish'] })
    expect(asks(ctx).map((ask) => [ask.name, ask.at, ask.play])).toEqual([
      ['One more at once', 'second', 'oneMore'],
      ['Trial: Coding agent 2 at once', 'first', null],
      ['Trial: Boxes 11 machines', 'boxes', null],
      ['Trial: Publisher 3 at once', 'publish', null],
    ])
  })

  it('is on top of the number in force, and a tenth more from twenty up', () => {
    const six = { id: 'w', name: 'Six reviewers', changes: [{ target: { node: 'reviewers' }, set: { workers: 6 } }] }
    const ctx = contextOf(makerFeeds(), { at: 'reviewers', second: 'agents' }, { whatIf: six })
    expect(asks(ctx).map((ask) => ask.changes[0].set)).toEqual([{ workers: 7 }, { workers: 4 }])
    const many = { id: 'w', name: 'Sixty reviewers', changes: [{ target: { node: 'reviewers' }, set: { workers: 60 } }] }
    expect(asks(contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: many }))[0].changes).toEqual([{ target: { node: 'reviewers' }, set: { workers: 66 } }])
    // Boxes: ten machines, one more; twenty would be two more.
    expect(asks(contextOf(roomAfter(), { at: 'second' })).find((ask) => ask.at === 'boxes')?.changes[0].set).toEqual({ workers: 11 })
  })

  it('lists eight at the most, each shape once', () => {
    const ground = makerFeeds()
    const more = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, label: `Step ${i + 1}`, by: 'code' as const, workers: 2, takes: 1 }))
    const long = {
      ...ground,
      shapes: [...ground.shapes.filter((one) => one.id !== 'out'), ...more, { id: 'out', label: 'Merged', by: 'system' as const }],
      connectors: [
        ...ground.connectors.filter((one) => one.id !== 'c'),
        { id: 'c', from: 'reviewers', to: 's0' },
        ...more.slice(1).map((one, i) => ({ id: `l${i}`, from: `s${i}`, to: one.id })),
        { id: 'z', from: 's11', to: 'out' },
      ],
    }
    const list = asks(contextOf(long, { at: 'reviewers', second: 'agents' }))
    // The own lever, the second line, and five others: T5.5 gives the others five places.
    expect(list).toHaveLength(7)
    expect(list.length).toBeLessThanOrEqual(8)
    expect(new Set(list.map((ask) => ask.at)).size).toBe(list.length)
    expect(list.filter((ask) => ask.play !== null)).toHaveLength(1)
    for (const ask of list.slice(1)) expect(ask.name).toMatch(/^Trial: /)
  })

  // That `proof.ts` imports neither the playbook nor one of its lists is its row in `src/layering.test.ts`.
  it('names the levers as T5.3 names the things to try', () => {
    expect(LEVER_NAMES).toEqual({ allHours: 'Open when work is waiting', letGo: 'Free its place while it waits', sooner: 'Ask for it sooner', oneMore: 'One more at once' })
  })
})

describe('what the trials have shown', () => {
  const ctx = contextOf(makerFeeds(), { at: 'reviewers', second: 'agents' })
  const was: RunTotals = { ...ctx.run.totals, done: 108 }
  const done = (n: number): RunTotals => ({ ...was, done: n })
  const ground = row({ totals: was })
  const hours = { ...ctx.constraint, kind: 'hours' as const }

  it('says nothing with no trial, with no run to compare with, and where no shape is named', () => {
    expect(shownBy(AT_REVIEWER, [])).toEqual({})
    expect(shownBy(hours, [row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(108) })])).toEqual({})
    expect(shownBy({ ...hours, at: null }, [ground, row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(108) })])).toEqual({})
  })

  it('shows a rule, not a shortage, once one more at once at the bottleneck was tried and gained nothing', () => {
    const lever = row({ whatIf: 'w1', name: 'Open when work is waiting', play: 'allHours', totals: done(308) })
    expect(shownBy(hours, [ground, lever, row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(108) })])).toEqual({ rule: true })
    expect(shownBy({ ...hours, kind: 'keepsPlace' }, [ground, row({ name: 'Trial: Lead agent 2 at once', trial: true, totals: done(107) })])).toEqual({ rule: true })
    // One more at once there that got less done gained nothing either (T5.5: "When one more here gained nothing").
    expect(shownBy(hours, [ground, lever, row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(97) })])).toEqual({ rule: true })
    expect(shownBy(hours, [ground, lever, row({ name: 'Trial: Reviewers 3 at once', trial: true, at: 'reviewers', totals: done(97) })])).toEqual({ rule: true })
    // One more at once gained: its hours first, and a shortage as well.
    expect(shownBy(hours, [ground, lever, row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(149) })])).toEqual({})
    // The lever alone says nothing of it: "its hours, or too few?" is not tried yet.
    expect(shownBy(hours, [ground, lever])).toEqual({})
  })

  it('reads a what-if of "One more at once" as that trial, and never says it of a kind that is no rule to show', () => {
    const six = row({ whatIf: 'w2', name: 'Six reviewers', play: 'oneMore', totals: done(108) })
    expect(shownBy(hours, [ground, six])).toEqual({ rule: true })
    expect(shownBy({ ...hours, kind: 'tooFew' }, [ground, six])).toEqual({})
  })

  it('shows both where one more at once gained at the bottleneck and at the second line too', () => {
    const tooFew = { ...ctx.constraint, kind: 'tooFew' as const }
    const here = row({ whatIf: 'w1', name: 'One more at once', play: 'oneMore', totals: done(480) })
    const there = row({ name: 'Trial: Coding agents 4 at once', trial: true, totals: done(498) })
    expect(shownBy(tooFew, [row({ totals: done(433) }), here, there])).toEqual({ both: 'agents' })
    // More anywhere else does not: the usual answer.
    expect(shownBy(tooFew, [row({ totals: done(433) }), here, row({ name: 'Trial: Coding agents 4 at once', trial: true, totals: done(433) })])).toEqual({})
    expect(shownBy({ ...tooFew, second: null }, [row({ totals: done(433) }), here, there])).toEqual({})
    // A trial after which the run stopped moving has not gained, whatever it got done first:
    // the row's own bottleneck says so.
    expect(shownBy(tooFew, [row({ totals: done(433) }), here, { ...there, constraint: { ...ctx.constraint, kind: 'never' } }])).toEqual({})
    expect(shownBy(tooFew, [row({ totals: done(433) }), here, { ...there, constraint: ctx.constraint }])).toEqual({ both: 'agents' })
    // For its hours the trial of the bottleneck itself comes first, the second line's after it.
    const lever = row({ whatIf: 'w3', name: 'Open when work is waiting', play: 'allHours', totals: done(600) })
    const itself = row({ name: 'Trial: Reviewers 2 at once', trial: true, totals: done(480) })
    expect(shownBy(hours, [row({ totals: done(433) }), lever, itself, there])).toEqual({ both: 'agents' })
  })

  it('reads the rows of this ground alone, and only those with the numbers of a run', () => {
    const before = row({ name: 'Trial: Reviewers 3 at once', trial: true, totals: done(108), before: 'Before, as drawn:' })
    expect(shownBy(hours, [ground, before])).toEqual({})
    expect(shownBy(hours, [ground, row({ name: 'Trial: Reviewers 3 at once', trial: true })])).toEqual({})
  })

  it('where the run keeps up, judges by the lead time', () => {
    const keeps = { ...hours, none: 'keepsUp' as const, limits: 'leadTime' as const }
    const lead = (typical: number): RunTotals => ({ ...was, leadTime: { typical, slow: typical * 2 } })
    const base = row({ totals: lead(190_000) })
    expect(shownBy(keeps, [base, row({ name: 'Trial: Reviewer 2 at once', trial: true, totals: lead(190_000) })])).toEqual({ rule: true })
    expect(shownBy(keeps, [base, row({ name: 'Trial: Reviewer 2 at once', trial: true, totals: lead(100_000) })])).toEqual({})
  })
})

describe('the worked example of T5.5: "Review becomes the bottleneck", the busy week, run 1', () => {
  it('tries works all hours, a third reviewer and a seventh coding agent, and the trials bear the bottleneck out', () => {
    const doc = reviewBottleneck()
    const graph = readFactory(doc)
    const scenario = factoryOf(doc).scenarios.find((one) => one.name === 'One pull request in a busy week') as Scenario
    const id = (label: string): string => [...graph.stations.values()].find((one) => one.label === label)?.id ?? ''
    // The bottleneck as T4.1's table names it for this ground: Reviewers, its hours first; the second line at Coding agents.
    const constraint = { ...NAMED, at: id('Reviewers'), kind: 'hours' as const, second: id('Coding agents'), closedShare: 0.72 }
    const drawn = simulate(graph, scenario, { part: 'load' })
    expect(drawn.totals.done).toBe(108)
    const three = proofAsks(constraint, graph, scenario, null).slice(0, 3)
    expect(three.map((ask) => ask.name)).toEqual(['Open when work is waiting', 'Trial: Reviewers 3 at once', 'Trial: Coding agents 7 at once'])
    // Each worked out by the engine as a what-if of its own, as "Prove it" puts them on the stage one after the other.
    const rows: Tried[] = [row({ totals: drawn.totals })]
    for (const [index, ask] of three.entries()) {
      const whatIf = { id: `trial-${index}`, name: ask.name, changes: ask.changes }
      const run = simulate(graph, { ...scenario, whatIfs: [...(scenario.whatIfs ?? []), whatIf] }, { part: 'load', whatIf: whatIf.id })
      rows.push(row({ whatIf: ask.play === null ? null : whatIf.id, name: ask.name, play: ask.play, totals: run.totals, trial: ask.play === null }))
    }
    expect(rows.map((one) => one.totals?.done)).toEqual([108, 308, 149, 107])
    // More at the bottleneck gets more done; more at the second line does not (107, was 108, is the same).
    expect(rows.slice(1).map((one) => gained(one.totals as RunTotals, drawn.totals, 'done'))).toEqual(['more', 'more', 'same'])
    // One more reviewer gained as well as the hours: its hours first, and no "rule, not a shortage"; and not two ways through.
    expect(shownBy(constraint, rows)).toEqual({})
  })
})

describe('with the run’s stations handed in, and rows that say which shape they changed', () => {
  it('lists the other shapes the busiest first', () => {
    const doc = reviewBottleneck()
    const graph = readFactory(doc)
    const scenario = factoryOf(doc).scenarios.find((one) => one.name === 'One pull request in a busy week') as Scenario
    const id = (label: string): string => [...graph.stations.values()].find((one) => one.label === label)?.id ?? ''
    const constraint = { ...NAMED, at: id('Reviewers'), kind: 'hours' as const, second: id('Coding agents'), room: [id('Merge queue')] }
    const run = simulate(graph, scenario, { part: 'load' })
    const asks = proofAsks(constraint, graph, scenario, null, run.stations)
    // The first three are what they are without the stations: the lever, the bottleneck itself, the second line.
    expect(asks.slice(0, 3)).toEqual(proofAsks(constraint, graph, scenario, null).slice(0, 3))
    const others = asks.slice(3)
    expect(others.length).toBeGreaterThan(1)
    expect(others.length).toBeLessThanOrEqual(5)
    const busy = others.map((ask) => run.stations[ask.at]?.busy ?? -1)
    expect(busy).toEqual([...busy].sort((a, b) => b - a))
    // CI pipeline and Merge queue are at work in the busy week, the three reviewer agents' lanes are not: T5.5's table tries those two.
    expect(others.slice(0, 2).map((ask) => ask.name)).toEqual(['Trial: CI pipeline 5 at once', 'Trial: Merge queue 2 at once'])
    // Without the stations the same shapes come in the order work reaches them.
    expect(proofAsks(constraint, graph, scenario, null).slice(3).map((ask) => ask.at).sort()).toEqual(others.map((ask) => ask.at).sort())
  })

  it('reads a trial by the shape it changed, whatever the order of the rows', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers', second: 'agents' })
    const was: RunTotals = { ...ctx.run.totals, done: 433 }
    const done = (n: number): RunTotals => ({ ...was, done: n })
    const hours = { ...ctx.constraint, kind: 'hours' as const }
    const ground = row({ totals: was })
    const here = row({ name: 'Trial: Reviewers 2 at once', trial: true, at: 'reviewers', totals: done(480) })
    const there = row({ name: 'Trial: Coding agents 4 at once', trial: true, at: 'agents', totals: done(498) })
    const elsewhere = row({ name: 'Trial: Publisher 3 at once', trial: true, at: 'publish', totals: done(433) })
    expect(shownBy(hours, [ground, elsewhere, there, here])).toEqual({ both: 'agents' })
    expect(shownBy(hours, [elsewhere, { ...here, totals: done(433) }, there, ground])).toEqual({ rule: true })
    // The second line's trial alone says nothing of the bottleneck: by the order it would have been read as its own.
    expect(shownBy(hours, [ground, there])).toEqual({})
    // Where the own lever is one more at once, its what-if is the trial of the bottleneck.
    const lever = row({ whatIf: 'w1', name: 'One more at once', play: 'oneMore', at: 'reviewers', totals: done(480) })
    expect(shownBy({ ...hours, kind: 'tooFew' }, [ground, elsewhere, lever, there])).toEqual({ both: 'agents' })
    expect(shownBy({ ...hours, kind: 'tooFew' }, [ground, elsewhere, lever])).toEqual({})
  })

  it('does not take a what-if of "One more at once" that changed another shape for the trial of this bottleneck', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers', second: 'agents' })
    const was: RunTotals = { ...ctx.run.totals, done: 108 }
    const hours = { ...ctx.constraint, kind: 'hours' as const }
    const ground = row({ totals: was })
    // An example's own "A second publisher", or the what-if of an earlier round: one more at once, at another shape, and nothing more done.
    const other = row({ whatIf: 'w9', name: 'A second publisher', play: 'oneMore', at: 'publish', totals: was })
    expect(shownBy(hours, [ground, other])).toEqual({})
    // The same row at the bottleneck itself, or one that does not say its shape, is that trial: a rule, not a shortage.
    expect(shownBy(hours, [ground, { ...other, at: 'reviewers' }])).toEqual({ rule: true })
    expect(shownBy(hours, [ground, row({ whatIf: 'w9', name: 'A second reviewer', play: 'oneMore', totals: was })])).toEqual({ rule: true })
    // With the row of another shape beside a trial of this one, the trial is read.
    const here = row({ name: 'Trial: Reviewers 2 at once', trial: true, at: 'reviewers', totals: { ...was, done: 149 } })
    expect(shownBy(hours, [ground, other, here])).toEqual({})
  })
})
