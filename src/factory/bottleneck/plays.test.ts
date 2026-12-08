import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import type { RunTotals, Scenario } from '../../model/types'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { readFactory, readRun, simulate } from '../engine'
import { findingsOf } from '../findings'
import { verdict } from '../simulate'
import { groundOf } from '../waits'
import { gained, inHand, PLAYS, playsFor } from './plays'
import { ADD } from './plays/add'
import { AGAIN } from './plays/again'
import { FIND } from './plays/find'
import { contextOf, KEEPS_UP, makerFeeds, NAMED, overWeekend, twoInARow } from './plays/grounds'
import { MOST } from './plays/most'
import { PACE } from './plays/pace'
import { ALREADY_IN_WHAT_IF } from './plays/reads'
import { gained as rule, LEVER_NAMES, proofAsks } from './proof'
import { THE_FIVE } from './sentences'
import { atReviewer } from './testkit'
import type { PlayContext, Tried } from './types'

/**
 * The playbook (ai-factory-toc.md, T5.2 to T5.4, T3.3 and T9.2): the list, every thing to try asked of a run,
 * what counts as tried, the one rule of a gain, and which of the five is in hand. On records the engine makes.
 */

const row = (over: Partial<Tried>): Tried => ({ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false, ...over })
const totals = (ctx: PlayContext, over: Partial<RunTotals>): RunTotals => ({ ...ctx.run.totals, ...over })

describe('the playbook', () => {
  it('is the five lists of ./plays, in the order of the five headings', () => {
    expect(PLAYS).toEqual([...FIND, ...MOST, ...PACE, ...ADD, ...AGAIN])
    expect(Object.isFrozen(PLAYS)).toBe(true)
    // Every id once, and every thing to try under the heading of its list.
    expect(new Set(PLAYS.map((play) => play.id)).size).toBe(PLAYS.length)
    expect(PLAYS.map((play) => play.of)).toEqual([...PLAYS.map((play) => play.of)].sort())
  })

  it('has rows 14 to 30 of T5.3 in its order, after the thirteen before them', () => {
    const ids = PLAYS.map((play) => play.id)
    const mine = ['startLess', 'takeIn', 'passOn', 'spendLess', 'gauge', 'machinesFirst', 'oldestFirst', 'oneMore', 'slowestPart', 'machines', 'modelLimit', 'buyTime', 'budget', 'takeOut', 'fastLane', 'oldRules', 'guard']
    expect(ids.slice(-mine.length)).toEqual(mine)
    expect(ids.length).toBe(FIND.length + MOST.length + mine.length)
  })

  it('names a thing to try that is a lever of "Prove it" as its trial is named', () => {
    for (const [id, name] of Object.entries(LEVER_NAMES)) {
      const play = PLAYS.find((one) => one.id === id)
      if (play) expect(play.name, id).toBe(name)
    }
    expect(PLAYS.find((one) => one.id === 'oneMore')?.name).toBe(LEVER_NAMES.oneMore)
  })

  it('never says "a play", "the constraint", "throughput", "utilisation", "idle", "station" or "queue" in a name, a why, a watch, a button or a reason', () => {
    const banned = /\b(play|plays|constraint|throughput|utili[sz]ation|idle|station|queue)\b/i
    for (const ctx of [contextOf(makerFeeds(), { at: 'reviewers' }), contextOf(twoInARow(), { at: 'second', second: 'first' }), contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' })]) {
      for (const one of playsFor(ctx)) {
        if (![...PACE, ...ADD, ...AGAIN].includes(one.play)) continue
        const said = [one.play.name, one.not ?? '', one.offer?.why ?? '', one.offer?.watch ?? '', one.offer?.button ?? '', one.offer?.ask ?? ''].join(' | ')
        expect(said, one.play.id).not.toMatch(banned)
      }
    }
  })
})

describe('every thing to try, asked of a run', () => {
  it('answers a row for each, in the playbook’s order: an offer, or the reason it does not fit, never both', () => {
    const rows = playsFor(contextOf(twoInARow(), { at: 'second', second: 'first' }))
    expect(rows.map((one) => one.play)).toEqual([...PLAYS])
    for (const one of rows) {
      expect(one.offer === null, one.play.id).toBe(one.not !== null)
      if (one.not !== null) expect(one.not, one.play.id).toMatch(/\.$/)
      expect(one.tried, one.play.id).toBeNull()
    }
    const fits = rows.filter((one) => one.offer !== null && [...PACE, ...ADD, ...AGAIN].includes(one.play)).map((one) => one.play.id)
    expect(fits).toEqual(['takeIn', 'gauge', 'oneMore'])
  })

  it('offers nothing of 3, 4 and 5 while no bottleneck is named: every row says why', () => {
    const ctx = atReviewer()
    const none = { ...ctx, constraint: { ...ctx.constraint, none: 'unknown' as const, at: null, kind: null, limits: 'leadTime' as const } }
    const rows = playsFor(none).filter((one) => [...PACE, ...ADD, ...AGAIN].includes(one.play))
    expect(rows).toHaveLength(17)
    for (const one of rows) expect(one.offer, one.play.id).toBeNull()
  })

  it('counts a thing to try as tried when a what-if with its `play` has a row with the numbers of a run', () => {
    const ctx = contextOf(twoInARow(), { at: 'second', second: 'first' })
    const scenario = { ...ctx.scenario, whatIfs: [{ id: 'w1', name: 'Two reviewers', play: 'oneMore', changes: [{ target: { node: 'second' }, set: { workers: 5 } }] }] }
    const ran = row({ whatIf: 'w1', name: 'Two reviewers', play: 'oneMore', totals: totals(ctx, { done: 60 }) })
    const of = (tried: Tried[]): Tried | null => playsFor({ ...ctx, scenario, tried }).find((one) => one.play.id === 'oneMore')?.tried ?? null
    expect(of([row({ totals: ctx.run.totals }), ran])).toBe(ran)
    // In the file and not run in this session: not tried. A row of the ground before a keep: not tried on this one.
    expect(of([row({ whatIf: 'w1', name: 'Two reviewers', play: 'oneMore' })])).toBeNull()
    expect(of([{ ...ran, before: 'Before, as drawn:' }])).toBeNull()
  })

  it('counts it as tried when a what-if holds exactly its changes, whoever made it', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers' })
    // The example's own what-if, with no `play`: it holds what "Start no more than it finishes" would change.
    const scenario = { ...ctx.scenario, whatIfs: [{ id: 'w2', name: 'Two agents at once', changes: [{ target: { node: 'agents' }, set: { workers: 2 } }] }] }
    const ran = row({ whatIf: 'w2', name: 'Two agents at once', totals: totals(ctx, { done: 40 }) })
    const rows = playsFor({ ...ctx, scenario, tried: [row({ totals: ctx.run.totals }), ran] })
    expect(rows.find((one) => one.play.id === 'startLess')?.tried).toBe(ran)
    expect(rows.find((one) => one.play.id === 'takeIn')?.tried).toBeNull()
    // One number more or another number: not the same changes.
    const other = { ...ctx.scenario, whatIfs: [{ id: 'w2', name: 'One agent', changes: [{ target: { node: 'agents' }, set: { workers: 1 } }] }] }
    expect(playsFor({ ...ctx, scenario: other, tried: [ran] }).find((one) => one.play.id === 'startLess')?.tried).toBeNull()
  })
})

describe('a what-if nobody marked, while it is on the stage', () => {
  /** What Simulate's "Try: one more at once" leaves at the reviewer of this ground: two at once, where one is drawn. No `play`. */
  const second = { id: 'w', name: 'Reviewers: 2 at once', changes: [{ target: { node: 'reviewers' }, set: { workers: 2 } }] }

  it('stays the what-if of the thing to try whose changes it holds: "One more at once" was tried, on and off the stage', () => {
    const off = contextOf(makerFeeds(), { at: 'reviewers' })
    const scenario = { ...off.scenario, whatIfs: [second] }
    const ran = row({ whatIf: 'w', name: second.name, totals: totals(off, { done: 90 }) })
    const tried = [row({ totals: off.run.totals }), ran]
    // With "No what-if" on the stage it is what "One more at once" would change.
    expect(playsFor({ ...off, scenario, tried }).find((one) => one.play.id === 'oneMore')?.tried).toBe(ran)
    // With itself on the stage the thing offers a third reviewer, on top of the number in force: it was tried all the same.
    const on = { ...contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: second }), tried }
    const oneMore = playsFor(on).find((one) => one.play.id === 'oneMore')
    expect(oneMore?.offer?.changes).toEqual([{ target: { node: 'reviewers' }, set: { workers: 3 } }])
    expect(oneMore?.tried).toBe(ran)
    // No other thing to try takes it for its own.
    expect(playsFor(on).filter((one) => one.tried !== null).map((one) => one.play.id)).toEqual(['oneMore'])
  })

  it('is not asked so of a what-if that a thing to try marked, nor of one that holds other changes', () => {
    const marked = { ...second, play: 'shorter' }
    const on = contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: marked })
    const ran = row({ whatIf: 'w', name: marked.name, play: 'shorter', totals: totals(on, { done: 90 }) })
    expect(playsFor({ ...on, tried: [row({ totals: on.run.totals }), ran] }).filter((one) => one.tried !== null).map((one) => one.play.id)).toEqual(['shorter'])
    const other = { id: 'w', name: 'Reviewers: 5 at once', changes: [{ target: { node: 'reviewers' }, set: { workers: 5 } }] }
    const five = contextOf(makerFeeds(), { at: 'reviewers' }, { whatIf: other })
    expect(playsFor({ ...five, tried: [row({ totals: five.run.totals }), row({ whatIf: 'w', name: other.name, totals: five.run.totals })] }).filter((one) => one.tried !== null)).toEqual([])
  })

  it('stays under its thing where the thing no longer fits the run on the stage: it holds what the bottleneck’s own lever changes on the ground', () => {
    // What Simulate's "Try: works all hours" leaves at the reviewer, with no `play`. With it on the stage nothing waits
    // outside the hours any more, so "Open when work is waiting" does not fit that run and offers no change to compare.
    const hours = { id: 'w', name: 'Reviewer: works all hours', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' as const } }] }
    const bottleneck = { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' as const }
    const ground = contextOf(overWeekend(), bottleneck)
    const staged = contextOf(overWeekend(), { ...KEEPS_UP, at: null, kind: null }, { whatIf: hours })
    const ran = row({ whatIf: 'w', name: hours.name, totals: staged.run.totals, constraint: staged.constraint })
    expect(playsFor(staged).find((one) => one.play.id === 'allHours')?.offer).toBeNull()
    // The trail's row of the run with no what-if says where the bottleneck was on the ground: its lever is works all hours there.
    const tried = [row({ totals: ground.run.totals, constraint: ground.constraint }), ran]
    expect(playsFor({ ...staged, tried }).filter((one) => one.tried !== null).map((one) => [one.play.id, one.tried])).toEqual([['allHours', ran]])
    // Off the stage it is that thing's as ever, by what the thing offers on the ground.
    expect(playsFor({ ...ground, scenario: staged.scenario, tried }).find((one) => one.play.id === 'allHours')?.tried).toBe(ran)
    // With no such row, or a row that does not say where the bottleneck was, nothing says whose it is.
    expect(playsFor({ ...staged, tried: [ran] }).filter((one) => one.tried !== null)).toEqual([])
    expect(playsFor({ ...staged, tried: [row({ totals: ground.run.totals }), ran] }).filter((one) => one.tried !== null)).toEqual([])
    // A what-if that opens the hours of another shape is not the lever of this bottleneck.
    const other = { ...hours, changes: [{ target: { node: 'inbox' }, set: { hours: 'always' as const } }] }
    const elsewhere = contextOf(overWeekend(), { ...KEEPS_UP, at: null, kind: null }, { whatIf: other })
    expect(playsFor({ ...elsewhere, tried: [tried[0], row({ whatIf: 'w', name: other.name, totals: elsewhere.run.totals })] }).filter((one) => one.tried !== null)).toEqual([])
  })
})

describe('exactly its changes', () => {
  /** Two sources that send: "Take in what it can finish" changes both. */
  function twoSources(): PlayContext {
    const ground = makerFeeds()
    return contextOf(
      { ...ground, shapes: [...ground.shapes, { id: 'mail', label: 'Mail', role: 'source', by: 'system', makes: 'task', every: 120, z: 200 }], connectors: [...ground.connectors, { id: 'm', from: 'mail', to: 'agents' }] },
      { at: 'reviewers' },
    )
  }

  it('is every change of the thing to try and no other: a what-if with one of two, or with one more, is not it', () => {
    const ctx = twoSources()
    const changes = playsFor(ctx).find((one) => one.play.id === 'takeIn')?.offer?.changes ?? []
    expect(changes.map((change) => change.target)).toEqual([{ node: 'src' }, { node: 'mail' }])
    const tried = (held: typeof changes): Tried | null => {
      const scenario = { ...ctx.scenario, whatIfs: [{ id: 'w', name: 'Takes in less', changes: held }] }
      const ran = row({ whatIf: 'w', name: 'Takes in less', totals: ctx.run.totals })
      return playsFor({ ...ctx, scenario, tried: [ran] }).find((one) => one.play.id === 'takeIn')?.tried ?? null
    }
    // Both, in any order, with a sentence of its own on one: the same changes.
    expect(tried([{ ...changes[1], say: 'Mail sends less' }, changes[0]])).not.toBeNull()
    expect(tried([changes[0]])).toBeNull()
    expect(tried([...changes, { target: { node: 'agents' }, set: { workers: 2 } }])).toBeNull()
    expect(tried([changes[0], { ...changes[1], set: { every: 1 } }])).toBeNull()
  })
})

describe('what counts as a gain: the one rule', () => {
  const { run } = atReviewer()
  const base = run.totals

  it('is one function, passed on by the playbook', () => {
    expect(gained).toBe(rule)
  })

  it('where a bottleneck limits what gets done, goes by Done: more over 1%, less under it, else the same', () => {
    expect(gained({ ...base, done: 308 }, { ...base, done: 108 }, 'done')).toBe('more')
    expect(gained({ ...base, done: 97 }, { ...base, done: 108 }, 'done')).toBe('less')
    expect(gained({ ...base, done: 108 }, { ...base, done: 108 }, 'done')).toBe('same')
    // 107, was 108: under 1% apart, so nothing more and nothing less.
    expect(gained({ ...base, done: 107 }, { ...base, done: 108 }, 'done')).toBe('same')
    expect(gained({ ...base, done: 1000 }, { ...base, done: 1010 }, 'done')).toBe('same')
    expect(gained({ ...base, done: 1000 }, { ...base, done: 1011 }, 'done')).toBe('less')
  })

  it('does not call a shorter lead time a gain there, nor a line that moved', () => {
    const faster = { ...base, done: 108, leadTime: { typical: 3600, slow: 7200 } }
    const slower = { ...base, done: 108, leadTime: { typical: 86_400, slow: 172_800 }, bottleneck: 'elsewhere' }
    expect(gained(faster, slower, 'done')).toBe('same')
  })

  it('where the run keeps up, goes by the typical lead time, and never by Done', () => {
    const was = { ...base, done: 40, leadTime: { typical: 190_080, slow: 400_000 } }
    expect(gained({ ...was, leadTime: { typical: 103_680, slow: 400_000 } }, was, 'leadTime')).toBe('more')
    expect(gained({ ...was, leadTime: { typical: 250_000, slow: 400_000 } }, was, 'leadTime')).toBe('less')
    expect(gained({ ...was, leadTime: { typical: 189_000, slow: 100_000 } }, was, 'leadTime')).toBe('same')
    expect(gained({ ...was, done: 80 }, was, 'leadTime')).toBe('same')
    // Nothing done has no lead time: against a run that had one it is less, and the other way round more.
    expect(gained({ ...was, leadTime: null }, was, 'leadTime')).toBe('less')
    expect(gained(was, { ...was, leadTime: null }, 'leadTime')).toBe('more')
    expect(gained({ ...was, leadTime: null }, { ...was, leadTime: null }, 'leadTime')).toBe('same')
  })

  it('where the ground kept up, never calls a run that finishes less of its work a gain, whatever its lead time', () => {
    const was = { ...base, started: 40, done: 40, open: 0, leadTime: { typical: 190_080, slow: 400_000 } }
    // The case found on "Month-end close": the run stops moving with 21 of 40 open; the 19 that finished took 1.3 days, was 2.2.
    expect(gained({ ...was, done: 19, open: 21, leadTime: { typical: 112_320, slow: 300_000 } }, was, 'leadTime')).toBe('less')
    // Falls behind where the ground kept up: twice the work arrives and a third of it is left open.
    expect(gained({ ...was, started: 80, done: 54, open: 26, leadTime: { typical: 100_000, slow: 300_000 } }, was, 'leadTime')).toBe('less')
    // Nothing finished.
    expect(gained({ ...was, done: 0, open: 40, leadTime: null }, was, 'leadTime')).toBe('less')
    // As much of its work finished, of half as much that arrived: the lead time decides, as before.
    expect(gained({ ...was, started: 20, done: 20, leadTime: { typical: 100_000, slow: 300_000 } }, was, 'leadTime')).toBe('more')
    // A share that is the same within `THRESHOLDS.differs` is no worse run: 398 of 400 beside 400 of 400.
    const many = { ...was, started: 400, done: 400 }
    expect(gained({ ...many, done: 398, open: 2, leadTime: { typical: 100_000, slow: 300_000 } }, many, 'leadTime')).toBe('more')
    expect(gained({ ...many, done: 390, open: 10, leadTime: { typical: 100_000, slow: 300_000 } }, many, 'leadTime')).toBe('less')
    // A larger share finished is no test there: the lead time is.
    expect(gained({ ...was, leadTime: { typical: 250_000, slow: 400_000 } }, { ...was, done: 30, open: 10 }, 'leadTime')).toBe('less')
  })

  it('with the tried run’s own bottleneck handed in, never calls a worse verdict a gain, whatever the counts say', () => {
    const behind = { limits: 'done', kind: 'tooFew' } as const
    const keeps = { limits: 'leadTime', kind: 'burst' } as const
    const stopped = { limits: 'done', kind: 'never' } as const
    // The case found on the reference's mail, run 11: a filter that drops less leaves a larger share done in less
    // time (14 of 49, was 12), and a line that grows (11 open, was 4). The counts cannot say that it falls behind.
    const was = { ...base, started: 49, done: 12, open: 4, dropped: 33, failed: 0, leadTime: { typical: 6000, slow: 9000 } }
    const now = { ...was, done: 14, open: 11, dropped: 24, leadTime: { typical: 3340, slow: 8000 } }
    expect(gained(now, was, 'leadTime')).toBe('more')
    expect(gained(now, was, 'leadTime', behind)).toBe('less')
    expect(gained(now, was, 'leadTime', stopped)).toBe('less')
    // A run that keeps up as the ground did, and one that does not say, are judged by their counts, as before.
    expect(gained(now, was, 'leadTime', keeps)).toBe('more')
    expect(gained(now, was, 'leadTime', null)).toBe('more')
    expect(gained({ ...now, leadTime: { typical: 9000, slow: 9900 } }, was, 'leadTime', keeps)).toBe('less')
    // Where the ground already fell behind, a bottleneck in the tried run is no worse verdict: Done decides.
    expect(gained({ ...base, done: 308 }, { ...base, done: 108 }, 'done', behind)).toBe('more')
    expect(gained({ ...base, done: 97 }, { ...base, done: 108 }, 'done', behind)).toBe('less')
    // But a run that stopped moving has not gained on any ground: 8 of 10 done and stalled, was 3 of 10 when the time was up.
    const three = { ...base, started: 10, done: 3, open: 7 }
    expect(gained({ ...three, done: 8, open: 2 }, three, 'done')).toBe('more')
    expect(gained({ ...three, done: 8, open: 2 }, three, 'done', stopped)).toBe('same')
    expect(gained({ ...three, done: 1, open: 9 }, three, 'done', stopped)).toBe('less')
    expect(gained({ ...three }, three, 'done', stopped)).toBe('same')
  })
})

describe('which of the five is in hand', () => {
  const pace = (ctx: PlayContext): PlayContext => ({ ...ctx })

  it('is the first, with nothing under it, while no load is read: the lead alone, or no bottleneck named', () => {
    const ctx = contextOf(twoInARow(), { at: 'second' })
    expect(inHand({ ...ctx, run: { ...ctx.run, part: 'lead' } }, [])).toEqual({ of: 1, play: null })
    expect(inHand({ ...ctx, constraint: { ...ctx.constraint, none: 'unknown', at: null, limits: 'leadTime' } }, [])).toEqual({ of: 1, play: null })
    expect(inHand({ ...ctx, constraint: { ...ctx.constraint, none: 'lead', at: null, limits: 'leadTime' } }, ['oneMore'])).toEqual({ of: 1, play: null })
  })

  it('is the lowest of 2 to 4 with a thing to try that fits and was neither tried nor put aside', () => {
    const ctx = pace(contextOf(twoInARow(), { at: 'second', second: 'first' }))
    const rows = playsFor(ctx)
    const fits = (of: number): string[] => rows.filter((one) => one.play.of === of && one.offer !== null).map((one) => one.play.id)
    const two = fits(2)
    const first = inHand(ctx, [])
    // Whatever fits under 2 comes before 3, and 3 before 4, which costs money.
    expect(first).toEqual(two.length > 0 ? { of: 2, play: two[0] } : { of: 3, play: 'takeIn' })
    expect(inHand(ctx, two)).toEqual({ of: 3, play: 'takeIn' })
    expect(inHand(ctx, [...two, 'takeIn'])).toEqual({ of: 3, play: 'gauge' })
    expect(inHand(ctx, [...two, 'takeIn', 'gauge'])).toEqual({ of: 4, play: 'oneMore' })
  })

  it('goes to 5 when nothing is left under 2 to 4', () => {
    const ctx = contextOf(twoInARow(), { at: 'second', second: 'first' })
    const all = playsFor(ctx).map((one) => one.play.id)
    expect(inHand(ctx, all)).toEqual({ of: 5, play: null })
    // "Guard the gain" is what is left under 5 once something was made the drawing's own.
    expect(inHand({ ...ctx, adopted: 'oneMore' }, all.filter((id) => id !== 'guard'))).toEqual({ of: 5, play: 'guard' })
  })

  it('goes to 5 once something that was tried gained, and not for one that only moved the line or got less done', () => {
    const ctx = contextOf(makerFeeds(), { at: 'reviewers' })
    const scenario = {
      ...ctx.scenario,
      whatIfs: [
        { id: 'w1', name: 'One more at once', play: 'oneMore', changes: [{ target: { node: 'reviewers' }, set: { workers: 2 } }] },
        { id: 'w2', name: 'Two agents at once', play: 'startLess', changes: [{ target: { node: 'agents' }, set: { workers: 2 } }] },
      ],
    }
    const ground = row({ totals: ctx.run.totals, constraint: ctx.constraint })
    const more = row({ whatIf: 'w1', name: 'One more at once', play: 'oneMore', totals: totals(ctx, { done: 90 }) })
    const moved = row({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess', totals: totals(ctx, { done: 46 }) })
    const less = row({ whatIf: 'w2', name: 'Two agents at once', play: 'startLess', totals: totals(ctx, { done: 30 }) })
    expect(inHand({ ...ctx, scenario, tried: [ground, more] }, []).of).toBe(5)
    expect(inHand({ ...ctx, scenario, tried: [ground, moved] }, []).of).not.toBe(5)
    expect(inHand({ ...ctx, scenario, tried: [ground, less] }, []).of).not.toBe(5)
    // A thing to try that was tried is not in hand again.
    expect(inHand({ ...ctx, scenario, tried: [ground, moved] }, []).play).not.toBe('startLess')
    // A trial of "Prove it" that is in no file is nothing to keep: it does not move the five on.
    const trial = row({ name: 'Trial: Reviewers 2 at once', trial: true, totals: totals(ctx, { done: 90 }) })
    expect(inHand({ ...ctx, scenario, tried: [ground, trial] }, []).of).not.toBe(5)
  })

  it('where the run keeps up, has the push first for as long as it fits and was not put aside', () => {
    const ctx = contextOf(overWeekend(), { ...KEEPS_UP, at: 'reviewer', seenAt: 'inbox', kind: 'hours' })
    const push = playsFor(ctx).find((one) => one.play.id === 'push')
    const first = inHand(ctx, [])
    if (push?.offer) expect(first).toEqual({ of: 1, play: 'push' })
    else expect(first.of).toBeGreaterThan(1)
    expect(inHand(ctx, ['push']).of).toBeGreaterThan(1)
  })

  it('on a ground that stands on a kept "works all hours", has "Cover the closed hours" first, before the push (T5.6)', () => {
    // The maker and its reviewers, who keep office hours as drawn; the scenario's own change opens them, and the run keeps up.
    const drawn = makerFeeds()
    const office = { ...drawn, shapes: drawn.shapes.map((one) => (one.id === 'reviewers' ? { ...one, hours: 'office' as const } : one)) }
    const changes = [{ target: { node: 'reviewers' }, set: { hours: 'always' as const } }]
    const ground = contextOf(office, { ...KEEPS_UP, at: 'agents', kind: 'tooFew' }, { changes })
    const kept = [{ play: 'allHours', for: 'reviewers', ground: groundOf({ changes }) }]
    // Nothing in the view's store: the change is the scenario's situation, and the push comes first where the run keeps up.
    expect(inHand(ground, [])).toEqual({ of: 1, play: 'push' })
    // Kept by "Keep this change and look for the next bottleneck": the ground stands on what the thing itself calls no plan for a person.
    expect(inHand({ ...ground, kept }, [])).toEqual({ of: 2, play: 'coverHours' })
    // Put aside, kept of another thing, or kept on a ground the scenario no longer stands on: the push again.
    expect(inHand({ ...ground, kept }, ['coverHours'])).toEqual({ of: 1, play: 'push' })
    expect(inHand({ ...ground, kept: [{ ...kept[0], play: 'oneMore' }] }, [])).toEqual({ of: 1, play: 'push' })
    expect(inHand({ ...ground, kept: [{ ...kept[0], ground: groundOf({ changes: [{ target: { node: 'agents' }, set: { workers: 9 } }] }) }] }, [])).toEqual({ of: 1, play: 'push' })
  })
})

describe('on "Review becomes the bottleneck" as it ships (checks 9, 10 and 11 of T12 stand on these)', () => {
  /** The busy week, with the bottleneck as T4.1's table names it for this ground: Reviewers, its hours first; the second line at Coding agents. */
  function busyWeek(whatIfName?: string): PlayContext {
    const doc = reviewBottleneck()
    const graph = readFactory(doc)
    const scenario = factoryOf(doc).scenarios.find((one) => one.name === 'One pull request in a busy week') as Scenario
    const whatIf = whatIfName === undefined ? null : ((scenario.whatIfs ?? []).find((one) => one.name === whatIfName) ?? null)
    const run = simulate(graph, scenario, whatIf ? { part: 'load', whatIf: whatIf.id } : { part: 'load' })
    const reader = readRun(run, graph)
    const id = (label: string): string => [...graph.stations.values()].find((one) => one.label === label)?.id ?? ''
    const constraint = { ...NAMED, at: id('Reviewers'), kind: 'hours' as const, second: id('Coding agents'), closedShare: 0.72, room: [id('Merge queue')] }
    return { run, graph, reader, doc, scenario, whatIf, verdict: verdict(run, graph, reader), constraint, findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null }
  }

  it('"Start no more than it finishes" would change exactly what the example’s own "Two agents at once" holds', () => {
    const ctx = busyWeek()
    const rows = playsFor(ctx)
    const startLess = rows.find((one) => one.play.id === 'startLess')
    const own = (ctx.scenario.whatIfs ?? []).find((one) => one.name === 'Two agents at once')
    expect(startLess?.offer?.why).toBe('Coding agents sends Reviewers 4.6 an hour; 1.2 an hour leave. Fewer at once saves cost and rework. It gets no more done: the line moves.')
    expect(startLess?.offer?.changes).toEqual(own?.changes)
    expect(startLess?.offer?.button).toBe('Try: 2 at once at Coding agents')
    // Once that what-if has the numbers of a run, the thing to try counts as tried, by its changes alone.
    const ran: Tried = row({ whatIf: own?.id ?? null, name: 'Two agents at once', totals: { ...ctx.run.totals, done: 97 } })
    expect(playsFor({ ...ctx, tried: [row({ totals: ctx.run.totals }), ran] }).find((one) => one.play.id === 'startLess')?.tried).toBe(ran)
    // And with it on the stage the change is in force already.
    expect(playsFor(busyWeek('Two agents at once')).find((one) => one.play.id === 'startLess')?.not).toBe(ALREADY_IN_WHAT_IF)
  })

  it('says what fits under 3, 4 and 5 there, and why the rest does not', () => {
    const mine = playsFor(busyWeek()).filter((one) => [...PACE, ...ADD, ...AGAIN].includes(one.play))
    expect(mine.map((one) => [one.play.id, one.offer ? one.offer.button : one.not])).toEqual([
      ['startLess', 'Try: 2 at once at Coding agents'],
      ['takeIn', 'Try: New ticket sends every 38 min'],
      ['passOn', 'No batch and no timer after Reviewers holds work for 10% of the lead time.'],
      ['spendLess', 'No shape that costs by the hour has room here.'],
      ['gauge', 'This scenario already expects Longest wait at Reviewers under 2 days.'],
      ['machinesFirst', 'Reviewers uses no machines.'],
      ['oldestFirst', 'The slow lead time is under 3 times the typical one.'],
      ['oneMore', 'Try: one more at once'],
      ['slowestPart', 'Reviewers waits for no parts, and no join waits for a part from it.'],
      ['machines', 'Reviewers lends no machines and was never held for one.'],
      ['modelLimit', 'Reviewers is no model.'],
      ['buyTime', 'Reviewers is not worked by an agent.'],
      ['budget', 'Most of the work does not fail over a budget in this run.'],
      ['takeOut', 'Reviewers caught 13 of 145: 5% or more.'],
      ['fastLane', 'Reviewers takes one kind of work.'],
      ['oldRules', 'No change of this scenario lowers a number where the factory is held back now.'],
      ['guard', 'This scenario already expects Done over 200.'],
    ])
    // Where it points at one of the five by its number it says the heading's name with it, the one of the five's own table
    // (a bare "2" says nothing where the five are not on the screen).
    expect(mine.find((one) => one.play.id === 'oneMore')?.offer?.why).toBe(`More at the bottleneck is the only more that gets more done. Its hours come first: 2, ${THE_FIVE[2].name}.`)
    expect(THE_FIVE[2].name).toBe('Get the most out of it')
  })

  it('"Prove it" asks for works all hours, one more reviewer and one more coding agent first, each on top of the number in force', () => {
    const ctx = busyWeek()
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null)
    expect(asks.slice(0, 3).map((ask) => [ask.name, ask.play])).toEqual([
      ['Open when work is waiting', 'allHours'],
      ['Trial: Reviewers 3 at once', null],
      ['Trial: Coding agents 7 at once', null],
    ])
    expect(asks.length).toBeLessThanOrEqual(8)
    // The shape the rule found room at comes last of the others.
    expect(asks[asks.length - 1].name).toBe('Trial: Merge queue 2 at once')
  })
})
