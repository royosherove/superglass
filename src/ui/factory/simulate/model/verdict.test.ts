import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../../../api/ops'
import { readFactory, readRun, simulate, summarize } from '../../../../factory/engine'
import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { lineWithReviewer as lineCase } from '../../../../factory/engine/testcases'
import { DAY, factoryDoc, HOUR, scenario as scenarioOf } from '../../../../factory/engine/testkit'
import { findingsOf, THRESHOLDS } from '../../../../factory/findings'
import { formatAverage, formatCount, formatMoney, formatRates, formatSpan, formatTokens } from '../../../../factory/words'
import { scenariosOf } from '../../../../model/factory'
import type { FactoryRun, Scenario, ScenarioChange } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { itByTheClock, quickestOf } from '../../../../testing/time'
import { batchWithInbox, lineWithReviewer, runOf } from './fixtures'
import { expandPreset } from './presets'
import { keepLoadOffered, middleOf, notes, pushSentence, shapeToChange, thingsToTry, verdict, verdictText, waitsMost, whatChanged } from './verdict'
import { skipSet } from './whatIf'
import type { RunFacts } from './verdict'
import type { WhatIf } from './whatIf'

/**
 * Every sentence of 10.5 (docs/design/ai-factory-spec.md), row by row of its three tables, the later row for
 * work that mostly failed, and the shape to change of 10.3, each on a run the engine made from one of the two small
 * factories of fixtures.ts (the engine's own fixtures); and, for what the walk and the checks name (forty listed
 * at once, the reviewers skipped, a budget that runs out), on the reference as it ships. A sentence is checked
 * by its form and by its numbers against the totals of the run it is about. The figures themselves are written
 * down once, in the snapshots of "the sentences with a number in them, pinned" (14.2, the second pass), and in
 * the two places whose words are fixed by their figures: the line that says over half is still open, and the
 * three averages of how often a person is needed.
 */

type Ran = ReturnType<typeof runOf>

const whatIf = (name: string, changes: ScenarioChange[]): WhatIf => ({ id: 'w1', name, changes })

/** How many pieces of work are in the factory at a moment, from the engine's list of them. */
const insideAt = (ran: Ran, time: number): number => ran.reader.cases().filter((one) => one.born <= time && (one.ended === null || one.ended > time)).length

const line = lineWithReviewer()
const batch = batchWithInbox()

/** The line with a reviewer, a week, run 1: 72 tickets a day arrive, one reviewer reads 24 a day at most. */
const week = runOf(line)
/** The batch with an inbox, a week: the step keeps its four places while it asks. */
const batchWeek = runOf(batch)

const reviewersAllHours: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 4, hours: 'always' } }]
/** The same line with four reviewers who never go home: nothing waits. */
const keeps = runOf(line, { changes: reviewersAllHours })

const secondReviewer = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
const slowerModel = whatIf('A slower model', [{ target: { node: 'model' }, set: { takes: 18 } }])
const twiceTheWork = whatIf('Twice the work', [{ target: { node: 'tickets' }, set: { every: 600 } }])
const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])

/** The batch with the call that lets go: the line stands in the inbox, for the reviewer. */
const batchLetsGo = runOf(batch, {}, letsGo.changes)

/** The batch with a reviewer who takes ten minutes: more is kept than one reviewer reads. The step keeps its places, or lets go. */
const slowReviewer = { changes: [{ target: { node: 'reviewer' }, set: { takes: 600 } }] }
const batchBehind = runOf(batch, slowReviewer)
const batchBehindLetsGo = runOf(batch, slowReviewer, letsGo.changes)

/** The line with no limit anywhere a ticket could stand: no wait reaches a minute. */
const roomyLine: { changes: ScenarioChange[] } = { changes: [{ target: { node: 'reviewer' }, set: { workers: 0, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 0 } }] }
const roomy = runOf(line, roomyLine)

/** Five tickets listed for Wednesday in a run that ends on Tuesday morning: nothing starts. */
const nothingStarts = { load: 'one' as const, starts: [{ at: { node: 'tickets' }, when: 2 * DAY, count: 5 }], clock: { lasts: DAY } }

/** The batch with a reviewer who answers within the minute at any hour, and a filter that keeps every mail: nothing waits, and what the reviewer turns down has no way on at the step. */
const quickReviewer = (rejected: number, filter: Record<string, number> = { kept: 1 }): { changes: ScenarioChange[] } => ({
  changes: [
    { target: { node: 'filter' }, set: { outcomes: filter } },
    // The lead takes the first listed outcome (4.3): a reviewer who turns everything down lists nothing else.
    { target: { node: 'reviewer' }, set: { takes: 60, varies: 0, hours: 'always', outcomes: rejected >= 1 ? { rejected: 1 } : { approved: 1 - rejected, rejected } } },
  ],
})

/** The verdict of a run, with the run it is compared with when there is one. */
function said(ran: Ran, was?: RunFacts | null) {
  return verdict(ran.run, ran.graph, ran.reader, was)
}

describe('verdict: the first table of 10.5, first match wins', () => {
  it('no shape takes part', () => {
    const zones = runOf(factoryDoc([{ id: 'z', kind: 'zone', label: 'Zone' }], []))
    const now = said(zones)
    expect(now).toEqual({ kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing here takes part in a run' })
    expect(verdictText(now)).toBe('Nothing here takes part in a run.')
  })

  it('a run that stalled names the shape with the most open work and how many wait there', () => {
    const stuck = runOf(line, { load: 'one', changes: [{ target: { node: 'reviewer' }, set: { hours: 'closed' } }], clock: { lasts: 0 } })
    expect(stuck.run.stopped).toBe('stalled')
    const now = said(stuck)
    expect(now).toMatchObject({ kind: 'stalled', tone: 'bad', at: 'reviewer', say: 'Stops moving at Reviewer' })
    expect(verdictText(now)).toBe('Stops moving at Reviewer: 1 piece of work waits there for something that never comes.')
  })

  it('a run that stalled at a join says the parts never come', () => {
    const lanes = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', sends: 'all' },
        { id: 'b', label: 'Lane B', by: 'agent', takes: 60 },
        { id: 'c', label: 'Lane C', by: 'agent', takes: 60, hours: 'closed' },
        { id: 'join', label: 'Join', by: 'code', joins: true },
        { id: 'end', label: 'End', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'b' },
        { id: 'e2', from: 'src', to: 'c' },
        { id: 'e3', from: 'b', to: 'join' },
        { id: 'e4', from: 'c', to: 'join' },
        { id: 'e5', from: 'join', to: 'end' },
      ],
    )
    const stuck = runOf(lanes, { load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 12 }], clock: { lasts: 0 } })
    expect(stuck.run.stopped).toBe('stalled')
    expect(stuck.run.totals.open).toBe(12)
    expect(verdictText(said(stuck))).toBe('Stops moving at Join: 12 pieces of work wait there for parts that never come.')
  })

  it('nothing started: one sentence, and no more', () => {
    const silent = runOf(line, nothingStarts)
    expect(silent.run.totals.started).toBe(0)
    const now = said(silent)
    expect(now).toEqual({ kind: 'nothingArrives', tone: 'plain', say: 'Nothing arrives in this scenario' })
    expect(verdictText(now)).toBe('Nothing arrives in this scenario.')
  })

  it('nothing was done: where the first piece of work still is, after the length of the run', () => {
    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(slow.run.totals.done).toBe(0)
    expect(slow.run.totals.open).toBeGreaterThan(0)
    const now = said(slow)
    expect(now).toMatchObject({ kind: 'nothingFinished', tone: 'bad', at: 'agent', say: 'Nothing finished in this run' })
    expect(verdictText(now)).toBe(`Nothing finished in this run. The first piece of work is still at Coding agent after ${formatSpan(slow.run.ended)}.`)
    expect(verdictText(now)).toContain('after 8 h.')
  })

  it('nothing was done and nothing is open: how it all ended, never a shape the work is "still" at', () => {
    const rejects = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 12 }], clock: { lasts: 0 }, changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 } } }] })
    expect(rejects.run.totals).toMatchObject({ started: 12, done: 0, failed: 12, open: 0 })
    expect(verdictText(said(rejects))).toBe('Nothing finished in this run. 12 failed.')
  })

  it('nothing was done and the first piece of work is gone: the oldest one still open, after its own time', () => {
    // The reviewer turns everything down until Monday noon, then reads on: what is open then came later.
    const late = runOf(line, { clock: { lasts: 4 * HOUR }, changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 }, takes: 60, varies: 0 }, until: 3 * HOUR }, { target: { node: 'reviewer' }, set: { takes: 4 * HOUR, varies: 0 }, from: 3 * HOUR }] })
    const { totals } = late.run
    expect(totals.done).toBe(0)
    expect(totals.failed).toBeGreaterThan(0)
    expect(totals.open).toBeGreaterThan(0)
    const oldest = Math.min(...late.reader.cases().filter((one) => one.fate === 'open').map((one) => one.born))
    const now = said(late)
    expect(verdictText(now)).toBe(`Nothing finished in this run. The oldest piece of work still open is at ${late.graph.stations.get(now.at ?? '')?.label} after ${formatSpan(late.run.ended - oldest)}.`)
  })

  it('only what is listed, and all of it ended: how many and how long, and the sentence ends there', () => {
    const all = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 12 }], clock: { lasts: 0 } })
    expect(all.run.totals).toMatchObject({ started: 12, done: 12, open: 0 })
    const now = said(all)
    expect(now).toEqual({ kind: 'allDone', tone: 'good', say: `All 12 done in ${formatSpan(all.run.ended)}` })
    expect(verdictText(now)).toBe(`All 12 done in ${formatSpan(all.run.ended)}.`)
    // No day and no hour after it.
    expect(verdictText(now)).toMatch(/^All 12 done in [\d.,]+ (s|min|h|days?)\.$/)
    // One piece of work is not "all 1".
    const one = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0 }], clock: { lasts: 0 } })
    expect(one.run.totals).toMatchObject({ started: 1, done: 1 })
    expect(verdictText(said(one))).toBe(`Done in ${formatSpan(one.run.ended)}.`)
  })

  it('only what is listed, with failures', () => {
    const some = runOf(line, {
      load: 'one',
      starts: [
        { at: { node: 'tickets' }, when: 0, count: 6 },
        { at: { node: 'tickets' }, when: 2 * DAY, count: 6 },
      ],
      // From Tuesday morning the reviewer turns everything down, and nothing takes what is rejected.
      changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 } }, from: DAY }],
      clock: { lasts: 0 },
    })
    expect(some.run.totals).toMatchObject({ started: 12, done: 6, failed: 6, open: 0 })
    const now = said(some)
    expect(now).toMatchObject({ kind: 'allDone', tone: 'warn' })
    expect(verdictText(now)).toBe(`6 of 12 done, 6 failed, in ${formatSpan(some.run.ended)}.`)
  })

  it('only what is listed, and some of it was still open when the time was up: how many, and where most of them are', () => {
    const cut = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: DAY } })
    const { totals } = cut.run
    expect(cut.run.stopped).toBe('timeUp')
    expect(totals.open).toBeGreaterThan(0)
    expect(totals.done).toBeGreaterThan(0)
    const now = said(cut)
    // Every open ticket stands in the reviewer's line by the end of the day.
    const there = cut.reader.cases().filter((one) => one.fate === 'open' && one.at === 'reviewer').length
    expect(there).toBeGreaterThan(1)
    expect(now).toEqual({ kind: 'timeUp', tone: 'warn', say: `${totals.done} of 40 done when the time was up`, more: `${there} were still at Reviewer.`, at: 'reviewer' })
    expect(verdictText(now)).toBe(`${totals.done} of 40 done when the time was up. ${there} were still at Reviewer.`)
    expect(verdictText(now)).not.toContain('Keeps up')
  })

  it('the time was up with one piece of work open: "1 was still at …"; work that asks is where it asked from, as the findings have it', () => {
    const one = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }], clock: { lasts: DAY }, changes: [{ target: { node: 'reviewer' }, set: { takes: 9 * HOUR, varies: 0, hours: 'always' } }] })
    expect(one.run.totals).toMatchObject({ started: 3, done: 2, open: 1 })
    expect(verdictText(said(one))).toBe('2 of 3 done when the time was up. 1 was still at Reviewer.')
    // Forty mails at once, and an hour: the step keeps its places while it asks, so most of what is open stands before the step.
    const hour = { load: 'one' as const, starts: [{ at: { node: 'mails' }, when: 0, count: 40 }], clock: { lasts: HOUR } }
    const keepsPlace = runOf(batch, hour)
    expect(keepsPlace.run.totals.open).toBeGreaterThan(0)
    expect(said(keepsPlace)).toMatchObject({ kind: 'timeUp', at: 'step' })
    // The call lets go: its request waits in the inbox, and the piece of work is still at the step that asked. The
    // verdict says where the work is, and how many, as the engine's list and the finding under it do.
    const waitsInInbox = runOf(batch, hour, letsGo.changes)
    const now = said(waitsInInbox)
    const open = waitsInInbox.reader.cases().filter((one) => one.fate === 'open')
    expect(open.length).toBeGreaterThan(1)
    expect(new Set(open.map((one) => one.at))).toEqual(new Set(['step']))
    expect(now).toMatchObject({ kind: 'timeUp', tone: 'warn', at: 'step', more: `${open.length} were still at Explain the exceptions.` })
    const stillOpen = findingsOf(waitsInInbox.run, waitsInInbox.graph, waitsInInbox.reader).find((one) => one.code === 'stillOpen')
    expect(stillOpen?.at).toBe(now.at)
    expect(stillOpen?.say).toContain('at Explain the exceptions.')
    // Where the line is seen is the row's and the shape to change's to say: the inbox, for the reviewer.
    expect(waitsMost(waitsInInbox.run)).toBe('inbox')
    expect(shapeToChange(waitsInInbox.run, waitsInInbox.graph, waitsInInbox.reader)).toBe('reviewer')
  })

  it('a run that stalled behind a call that lets go: the shape the work is held at, the one the finding names', () => {
    // Twelve mails, a reviewer who never opens: every piece of work is held at the step for an answer that never comes.
    const closed = { load: 'one' as const, starts: [{ at: { node: 'mails' }, when: 0, count: 12 }], clock: { lasts: 0 }, changes: [{ target: { node: 'reviewer' }, set: { hours: 'closed' as const } }, { target: { node: 'filter' }, set: { outcomes: { kept: 1 } } }] }
    for (const changes of [[], letsGo.changes]) {
      const stuck = runOf(batch, closed, changes)
      expect(stuck.run.stopped).toBe('stalled')
      const now = said(stuck)
      expect(now).toMatchObject({ kind: 'stalled', tone: 'bad', at: 'step' })
      expect(verdictText(now)).toBe('Stops moving at Explain the exceptions: 12 pieces of work wait there for something that never comes.')
      const stopped = findingsOf(stuck.run, stuck.graph, stuck.reader).find((one) => one.code === 'stopped')
      expect(stopped?.at).toBe(now.at)
    }
  })

  it('a stream in which over half of what started ended failed: how many, and the one shape all of it failed at', () => {
    const fails = runOf(batch, quickReviewer(0.7))
    const { totals } = fails.run
    expect(totals.done).toBeGreaterThan(0)
    // The rule of thumb is the findings' own, as every other of the verdict.
    expect(THRESHOLDS.mostFails).toBe(0.5)
    expect(totals.failed).toBeGreaterThan(totals.started * THRESHOLDS.mostFails)
    // Every piece of work that failed ended at the step, which has no way on for what the reviewer turns down.
    expect(new Set(fails.reader.cases().filter((one) => one.fate === 'failed').map((one) => one.at))).toEqual(new Set(['step']))
    const now = said(fails)
    expect(now).toEqual({ kind: 'mostFails', tone: 'bad', say: 'Most of the work fails', more: `${totals.failed} of ${totals.started} failed, all at Explain the exceptions.`, at: 'step' })
    expect(verdictText(now)).toBe(`Most of the work fails: ${totals.failed} of ${totals.started} failed, all at Explain the exceptions.`)
    // That shape is the shape to change, whatever waits elsewhere; with the reader, off the record, and through the things to try.
    expect(shapeToChange(fails.run, fails.graph, fails.reader)).toBe('step')
    expect(shapeToChange(fails.run, fails.graph)).toBe('step')
    for (const one of thingsToTry(fails.run, fails.graph, { scenario: fails.scenario, whatIf: null })) expect(one.above ?? '').not.toContain('takes what waits in')
  })

  it('most of the work fails, at several shapes: "most of them at" the shape most of it failed at', () => {
    // The filter also fails one mail in five, with no way on for it.
    const fails = runOf(batch, quickReviewer(0.7, { kept: 0.8, failed: 0.2 }))
    const { totals } = fails.run
    expect(totals.failed).toBeGreaterThan(totals.started / 2)
    const where = new Map<string, number>()
    for (const one of fails.reader.cases()) if (one.fate === 'failed') where.set(one.at, (where.get(one.at) ?? 0) + 1)
    expect([...where.keys()].sort()).toEqual(['filter', 'step'])
    expect(where.get('step')).toBeGreaterThan(where.get('filter') ?? 0)
    const now = said(fails)
    expect(now).toMatchObject({ kind: 'mostFails', tone: 'bad', at: 'step' })
    expect(verdictText(now)).toBe(`Most of the work fails: ${totals.failed} of ${totals.started} failed, most of them at Explain the exceptions.`)
  })

  it('a stream that fails a third of its work still keeps up; dropped work is not failed work', () => {
    const third = runOf(batch, quickReviewer(1 / 3))
    const { totals } = third.run
    expect(totals.failed).toBeGreaterThan(totals.started / 5)
    expect(totals.failed).toBeLessThan(totals.started / 2)
    expect(said(third)).toEqual({ kind: 'keepsUp', tone: 'good', say: 'Keeps up' })
    // The filter drops two in three and the reviewer turns down two in three of the rest: most of the work does not get done, and under half of it failed.
    const dropped = runOf(batch, quickReviewer(2 / 3, { kept: 1 / 3, dropped: 2 / 3 }))
    expect(dropped.run.totals.failed + dropped.run.totals.dropped).toBeGreaterThan(dropped.run.totals.started / 2)
    expect(dropped.run.totals.failed).toBeLessThan(dropped.run.totals.started / 2)
    expect(said(dropped).kind).not.toBe('mostFails')
  })

  it('"Nothing finished" comes before it, and a run of only what is listed keeps its own rows', () => {
    // A stream in which everything the reviewer sees is turned down: nothing was done, which is said first.
    const none = runOf(batch, quickReviewer(1))
    expect(none.run.totals.done).toBe(0)
    expect(none.run.totals.failed).toBeGreaterThan(none.run.totals.started / 2)
    expect(said(none).kind).toBe('nothingFinished')
    // Twelve listed, nine of them after the reviewer began to turn everything down.
    const listed = runOf(line, {
      load: 'one',
      starts: [
        { at: { node: 'tickets' }, when: 0, count: 3 },
        { at: { node: 'tickets' }, when: 2 * DAY, count: 9 },
      ],
      changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 } }, from: DAY }],
      clock: { lasts: 0 },
    })
    expect(listed.run.totals).toMatchObject({ started: 12, done: 3, failed: 9, open: 0 })
    const now = said(listed)
    expect(now).toMatchObject({ kind: 'allDone', tone: 'warn' })
    expect(verdictText(now)).toBe(`3 of 12 done, 9 failed, in ${formatSpan(listed.run.ended)}.`)
    // The shape to change of a listed run goes by where work waited, as before.
    expect(shapeToChange(listed.run, listed.graph, listed.reader)).toBe(waitsMost(listed.run))
  })

  it('a stream falls behind: the shape with most work in line at the end, and its two rates from arrived and finished', () => {
    const { run } = week
    const { totals } = run
    // The three conditions of the table, on this run, by the rules of thumb the findings share. The middle of a week is read at 09:00, as its end is.
    expect(middleOf(run)).toBe(2 * DAY)
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindShare)
    expect(totals.open).toBeGreaterThan(THRESHOLDS.behindMin)
    expect(totals.open).toBeGreaterThanOrEqual(THRESHOLDS.behindGrowth * insideAt(week, middleOf(run)))

    const now = said(week)
    const row = run.stations.reviewer
    const [arrive, leave] = formatRates(row.arrived, row.finished, run.ended)
    expect(now).toEqual({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Reviewer', more: `${arrive} arrive there, ${leave} leave.`, at: 'reviewer' })
    // Both rates carry the unit, and it is the same one; more arrive than leave.
    expect(verdictText(now)).toMatch(/^Falls behind at Reviewer: [\d.]+ a day arrive there, [\d.]+ a day leave\.$/)
    expect(row.arrived).toBeGreaterThan(2 * row.finished)
  })

  it('the shape is where the line is at the end, not where a caller waits for its answer', () => {
    expect(said(batchBehind)).toMatchObject({ kind: 'fallsBehind', at: 'step', say: 'Falls behind at Explain the exceptions' })
    expect(said(batchBehindLetsGo)).toMatchObject({ kind: 'fallsBehind', at: 'inbox', say: 'Falls behind at Inbox' })
  })

  it('open work that is no more than was inside at the middle of the run is not falling behind', () => {
    // 200 tickets at once on Monday morning, then the stream: a quick reviewer who never goes home works the pile down.
    const pile = runOf(line, { starts: [{ at: { node: 'tickets' }, when: 0, count: 200 }], changes: [{ target: { node: 'reviewer' }, set: { hours: 'always', takes: 900 } }] })
    const { totals } = pile.run
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindShare)
    expect(totals.open).toBeGreaterThan(THRESHOLDS.behindMin)
    expect(totals.open).toBeLessThan(THRESHOLDS.behindGrowth * insideAt(pile, middleOf(pile.run)))
    // And it is not over half of what started: neither way of the row's third condition holds.
    expect(totals.open).toBeLessThanOrEqual(totals.started * THRESHOLDS.behindOpen)
    expect(['keepsUp', 'littleToSpare']).toContain(said(pile).kind)
  })

  /** A working day of the line with tickets on the table at nine, beside the stream: the pile is inside at one o'clock too, so the end is never one and a half times the middle. */
  const dayWithPile = (count: number, reviewers: number): Ran =>
    runOf(line, { clock: { lasts: 8 * HOUR }, starts: [{ at: { node: 'tickets' }, when: 0, count }], changes: [{ target: { node: 'reviewer' }, set: { workers: reviewers } }] })

  it('over half of what started still open at the end falls behind, whatever was inside at the middle of the run', () => {
    // The rule of thumb is the findings' own, as every other of the verdict.
    expect(THRESHOLDS.behindOpen).toBe(0.5)
    // Twenty at nine and one reviewer: most of the day's work is still open at five.
    const behind = dayWithPile(20, 1)
    const { totals } = behind.run
    expect(middleOf(behind.run)).toBe(4 * HOUR)
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindShare)
    expect(totals.open).toBeGreaterThan(THRESHOLDS.behindMin)
    // Not by the first way: what is open is under one and a half times what was inside at one o'clock…
    expect(totals.open).toBeLessThan(THRESHOLDS.behindGrowth * insideAt(behind, middleOf(behind.run)))
    // …but by the second: it is over half of what started.
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindOpen)
    const row = behind.run.stations.reviewer
    expect(row.busy).toBeGreaterThan(THRESHOLDS.busy)
    const [arrive, leave] = formatRates(row.arrived, row.finished, behind.run.ended)
    const now = said(behind)
    expect(now).toEqual({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Reviewer', more: `${arrive} arrive there, ${leave} leave.`, at: 'reviewer' })
    expect(verdictText(now)).toMatch(/^Falls behind at Reviewer: [\d.]+ an hour arrive there, [\d.]+ an hour leave\.$/)
    // The note of a run that falls behind goes with it. The card's offer to keep a load reads the same condition:
    // were this day what a load what-if sent, it would be offered.
    expect(notes(behind.run, behind.graph, false, behind.reader)[1]).toBe(`Lead time counts only the ${totals.done} that finished.`)
    expect(keepLoadOffered(behind.run, behind.graph, { scenario: behind.scenario, whatIf: twiceTheWork }, behind.reader)).toBe(true)
  })

  it('open work that is neither one and a half times the middle nor over half of what started keeps up, however busy the reviewers', () => {
    let found = 0
    for (const count of [30, 40, 60]) {
      const two = dayWithPile(count, 2)
      const { totals } = two.run
      const name = `${count} at nine, two reviewers: ${totals.open} of ${totals.started} open`
      // The first two conditions hold, and neither way of the third.
      if (!(totals.open > totals.started * THRESHOLDS.behindShare && totals.open > THRESHOLDS.behindMin)) continue
      if (totals.open >= THRESHOLDS.behindGrowth * insideAt(two, middleOf(two.run)) || totals.open > totals.started * THRESHOLDS.behindOpen) continue
      found++
      expect(two.run.stations.reviewer.busy, name).toBeGreaterThan(THRESHOLDS.busy)
      expect(said(two), name).toMatchObject({ kind: 'littleToSpare', tone: 'good', at: 'reviewer' })
    }
    expect(found).toBeGreaterThan(0)
  })

  it('"over half" is more than half: a day that ends with exactly half of its work open keeps up, and with one more open it falls behind', () => {
    // Two reviewers read as many tickets in the day whatever lies on the table at nine, so every ticket more at
    // nine is one more open at five: the days below cross the half one piece of work at a time.
    const seen = { under: 0, exactly: 0, over: 0 }
    for (let count = 57; count <= 65; count++) {
      const day = dayWithPile(count, 2)
      const { totals } = day.run
      const name = `${count} at nine, two reviewers: ${totals.open} of ${totals.started} open`
      // The first two conditions hold and the first way of the third does not: the half alone decides.
      expect(totals.open, name).toBeGreaterThan(totals.started * THRESHOLDS.behindShare)
      expect(totals.open, name).toBeGreaterThan(THRESHOLDS.behindMin)
      expect(totals.open, name).toBeLessThan(THRESHOLDS.behindGrowth * insideAt(day, middleOf(day.run)))
      const half = totals.started * THRESHOLDS.behindOpen
      const now = said(day)
      const second = notes(day.run, day.graph, false, day.reader)[1]
      const offered = keepLoadOffered(day.run, day.graph, { scenario: day.scenario, whatIf: twiceTheWork }, day.reader)
      if (totals.open > half) {
        seen.over++
        expect(now, name).toMatchObject({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Reviewer', at: 'reviewer' })
        expect(second, name).toBe(`Lead time counts only the ${totals.done} that finished.`)
        expect(offered, name).toBe(true)
      } else {
        if (totals.open === half) seen.exactly++
        else seen.under++
        expect(now, name).toMatchObject({ kind: 'littleToSpare', tone: 'good', say: 'Keeps up, with little to spare', at: 'reviewer' })
        // Nothing that goes with falling behind is said either: the note and the card's offer read the same condition.
        expect(second, name).toBe('Few pieces of work: different chances change this a good deal.')
        expect(offered, name).toBe(false)
      }
    }
    // The half itself is among them, and a day on each side of it.
    expect(seen.exactly).toBeGreaterThan(0)
    expect(seen.over).toBeGreaterThan(0)
    expect(seen.under).toBeGreaterThan(0)
  })

  it('the line the rule was made on, the skill\'s worked example as a stream for a working day: "5 of 20 done" with "14 still open at the end" falls behind', () => {
    // skills/superglass/examples/ticket-line.ops.json, made by the operations the skill ships: a ticket every 30 minutes, a
    // coding agent 2 at once, CI, one reviewer who takes 30 minutes in office hours; everything else is a usual number.
    const ops = JSON.parse(readFileSync(new URL('../../../../../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8')) as unknown[]
    const day = runOf(createFromOps('Ticket line', ops).doc, { clock: { lasts: 8 * HOUR } })
    const { totals } = day.run
    expect(totals).toMatchObject({ started: 20, done: 5, open: 14 })
    // Twelve were inside at one o'clock, so fourteen is not one and a half times the middle: it said "Keeps up,
    // with little to spare: Reviewer is busy 96% of the time." over a card with 14 in line.
    expect(insideAt(day, middleOf(day.run))).toBe(12)
    expect(totals.open).toBeLessThan(THRESHOLDS.behindGrowth * insideAt(day, middleOf(day.run)))
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindOpen)
    const now = said(day)
    const reviewer = [...day.graph.stations.values()].find((station) => station.label === 'Reviewer')
    expect(now).toMatchObject({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Reviewer', at: reviewer?.id })
    expect([verdictText(now), ...notes(day.run, day.graph, false, day.reader)]).toMatchInlineSnapshot(`
      [
        "Falls behind at Reviewer: 2.9 an hour arrive there, 1.3 an hour leave.",
        "14 still open at the end, the oldest for 7.9 h.",
        "Lead time counts only the 5 that finished.",
      ]
    `)
    expect(shapeToChange(day.run, day.graph, day.reader)).toBe(reviewer?.id)
  })

  it('a night\'s arrivals open at the end of a week are not falling behind: a night is compared with a night', () => {
    // Five reviewers clear the line by early afternoon every day. The week ends on Saturday at 09:00, with
    // what came since Friday at 17:00 still open; at the plain middle (Wednesday 21:00) four hours' worth is inside.
    const five = runOf(line, {}, [{ target: { node: 'reviewer' }, set: { workers: 5 } }])
    const { totals } = five.run
    expect(five.run.stations.reviewer.busy).toBeLessThan(THRESHOLDS.busy)
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindShare)
    expect(totals.open).toBeGreaterThan(THRESHOLDS.behindMin)
    expect(totals.open).toBeGreaterThanOrEqual(THRESHOLDS.behindGrowth * insideAt(five, five.run.ended / 2))
    expect(totals.open).toBeLessThan(THRESHOLDS.behindGrowth * insideAt(five, middleOf(five.run)))
    expect(said(five)).toEqual({ kind: 'keepsUp', tone: 'good', say: 'Keeps up' })
    // Eight reviewers change nothing about the night: with the plain middle this too would "fall behind".
    const eight = runOf(line, {}, [{ target: { node: 'reviewer' }, set: { workers: 8 } }])
    expect(eight.run.totals.open).toBeGreaterThanOrEqual(THRESHOLDS.behindGrowth * insideAt(eight, eight.run.ended / 2))
    expect(said(eight).kind).toBe('keepsUp')
    // What is open is still said, under the rows.
    expect(notes(five.run, five.graph, false)[0]).toMatch(/^\d+ still open at the end, the oldest for \d+ h\.$/)
  })

  it('the middle of a run: the same hour as its end for a run of days, the plain middle for a short one', () => {
    const lasting = (lasts: number) => middleOf(runOf(line, { clock: { lasts } }).run)
    expect(lasting(5 * DAY)).toBe(2 * DAY)
    expect(lasting(7 * DAY)).toBe(3 * DAY)
    expect(lasting(30 * DAY)).toBe(15 * DAY)
    expect(lasting(2 * DAY)).toBe(DAY)
    expect(lasting(DAY)).toBe(DAY / 2)
    expect(lasting(8 * HOUR)).toBe(4 * HOUR)
  })

  it('a stream with a few pieces of work open at the end keeps up', () => {
    expect(keeps.run.totals.open).toBeLessThanOrEqual(THRESHOLDS.behindMin)
    expect(said(keeps)).toEqual({ kind: 'keepsUp', tone: 'good', say: 'Keeps up' })
    expect(verdictText(said(keeps))).toBe('Keeps up.')
  })

  it('keeps up with little to spare when the busiest shape with a limit is busy over 85%: a kind of its own', () => {
    const tight = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }, { target: { node: 'tickets' }, set: { every: 1500 } }] })
    const busy = tight.run.stations.reviewer.busy ?? 0
    expect(busy).toBeGreaterThan(THRESHOLDS.busy)
    const now = said(tight)
    expect(now).toEqual({ kind: 'littleToSpare', tone: 'good', at: 'reviewer', say: 'Keeps up, with little to spare', more: `Reviewer is busy ${Math.round(busy * 100)}% of the time.` })
    expect(verdictText(now)).toBe(`Keeps up, with little to spare: Reviewer is busy ${Math.round(busy * 100)}% of the time.`)
  })

  it('says "Still" when the run it is compared with fell behind at the same shape: a record, or a kept summary', () => {
    const second = runOf(line, {}, secondReviewer.changes)
    expect(said(second).say).toBe('Falls behind at Reviewer')
    expect(said(second, week.run).say).toBe('Still falls behind at Reviewer')
    const kept = summarize(week.run, 'Before', '2026-11-23T10:00:00.000Z')
    expect(said(second, { totals: kept.totals, stations: kept.stations }).say).toBe('Still falls behind at Reviewer')
    // The other run kept up, or fell behind somewhere else: no "Still".
    expect(said(week, keeps.run).say).toBe('Falls behind at Reviewer')
    expect(said(batchBehindLetsGo, batchBehind.run).say).toBe('Falls behind at Inbox')
    // No run to compare with, said as null.
    expect(said(second, null).say).toBe('Falls behind at Reviewer')
  })

  it('says "Still" against a kept run that had over half of its work open, though its reviewers were not busy all day', () => {
    // Two reviewers and sixty tickets at three in the afternoon: at five most of the day's work is open, and the
    // reviewers stood idle for part of the morning.
    const late = { clock: { lasts: 8 * HOUR }, starts: [{ at: { node: 'tickets' }, when: 6 * HOUR, count: 60 }], changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const before = runOf(line, late)
    const { totals } = before.run
    expect(totals.open).toBeGreaterThan(totals.started * THRESHOLDS.behindOpen)
    expect(before.run.stations.reviewer.busy).toBeLessThan(0.95)
    expect(said(before)).toMatchObject({ kind: 'fallsBehind', at: 'reviewer' })
    const now = runOf(line, late, slowerModel.changes)
    expect(said(now).say).toBe('Falls behind at Reviewer')
    expect(said(now, before.run).say).toBe('Still falls behind at Reviewer')
    // A kept summary cannot say what was inside at the middle; that over half was open it can.
    const kept = summarize(before.run, 'Before', '2026-11-23T10:00:00.000Z')
    expect(said(now, { totals: kept.totals, stations: kept.stations }).say).toBe('Still falls behind at Reviewer')
  })
})

describe('shapeToChange (10.3): where a click on "Waits most", Shift+Y and the things to try go', () => {
  it('is the shape work waited at longest when that is no waiting place', () => {
    expect(week.run.totals.bottleneck).toBe('reviewer')
    expect(shapeToChange(week.run, week.graph, week.reader)).toBe('reviewer')
    expect(batchWeek.run.totals.bottleneck).toBe('step')
    expect(shapeToChange(batchWeek.run, batchWeek.graph, batchWeek.reader)).toBe('step')
  })

  it('is whoever serves it when the line is seen in an inbox', () => {
    expect(batchLetsGo.run.totals.bottleneck).toBe('inbox')
    expect(waitsMost(batchLetsGo.run)).toBe('inbox')
    expect(shapeToChange(batchLetsGo.run, batchLetsGo.graph, batchLetsGo.reader)).toBe('reviewer')
    // A kept run says the same: what each shape came to is all it reads.
    const kept = summarize(batchLetsGo.run, 'Kept', '2026-11-23T10:00:00.000Z')
    expect(shapeToChange({ totals: kept.totals, stations: kept.stations }, batchLetsGo.graph)).toBe('reviewer')
  })

  it('of several that serve a waiting place, is the one that took most of the work', () => {
    const two = factoryDoc(
      [
        { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'few', label: 'Partner', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office' },
        { id: 'many', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office' },
        { id: 'end', label: 'Filed', by: 'system' },
      ],
      [
        { id: 'in', from: 'src', to: 'inbox' },
        { id: 'toFew', from: 'inbox', to: 'few', share: 20 },
        { id: 'toMany', from: 'inbox', to: 'many', share: 80 },
        { id: 'fewEnd', from: 'few', to: 'end' },
        { id: 'manyEnd', from: 'many', to: 'end' },
      ],
    )
    const ran = runOf(two)
    const { stations, totals } = ran.run
    expect(ran.graph.stations.get(totals.bottleneck ?? '')?.role).toBe('wait')
    expect(stations.many.arrived).toBeGreaterThan(stations.few.arrived)
    expect(shapeToChange(ran.run, ran.graph, ran.reader)).toBe('many')
  })

  it('two waiting places in a row: whichever of them the line is seen in, the shape to change is the one that works behind them', () => {
    const chain = factoryDoc(
      [
        { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
        { id: 'queue', label: 'Queue', role: 'wait', by: 'system' },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office' },
        { id: 'end', label: 'Filed', by: 'system' },
      ],
      [
        { id: 'in', from: 'src', to: 'queue' },
        { id: 'on', from: 'queue', to: 'inbox' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'out', from: 'reviewer', to: 'end' },
      ],
    )
    const ran = runOf(chain)
    const at = ran.run.totals.bottleneck
    // The line is seen in a waiting place (the engine holds it in the last one before the reviewer; were it the
    // first, whoever serves it is asked again until a shape that works answers).
    expect(ran.graph.stations.get(at ?? '')?.role).toBe('wait')
    expect(shapeToChange(ran.run, ran.graph, ran.reader)).toBe('reviewer')
    // One more at once is the reviewer's, and the button says whose line it is.
    const [first] = thingsToTry(ran.run, ran.graph, { scenario: ran.scenario, whatIf: null })
    expect(first).toMatchObject({ id: 'oneMore', above: `Reviewer takes what waits in ${ran.graph.stations.get(at ?? '')?.label}.`, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
  })

  it('is null when no wait reached a minute', () => {
    expect(Math.max(...Object.values(roomy.run.stations).map((row) => row.longestWait))).toBeLessThan(60)
    expect(waitsMost(roomy.run)).toBeNull()
    expect(shapeToChange(roomy.run, roomy.graph, roomy.reader)).toBeNull()
    expect(thingsToTry(roomy.run, roomy.graph, { scenario: roomy.scenario, whatIf: null })).toEqual([])
  })

  it('a scenario that lists forty: "All 40 done in …", and with the line in the inbox the shape to change is the reviewer', () => {
    // As the reference's month-end close has it: forty at once, a step that asks an inbox, a reviewer who serves it.
    const forty = runOf(
      batch,
      { load: 'one', starts: [{ at: { node: 'mails' }, when: 0, count: 40 }], clock: { lasts: 0 }, changes: [{ target: { node: 'filter' }, set: { outcomes: { kept: 1 } } }, { target: { node: 'reviewer' }, set: { outcomes: { approved: 1 } } }] },
      letsGo.changes,
    )
    expect(forty.run.totals).toMatchObject({ started: 40, done: 40, open: 0 })
    expect(verdictText(said(forty))).toBe(`All 40 done in ${formatSpan(forty.run.ended)}.`)
    expect(forty.run.totals.bottleneck).toBe('inbox')
    expect(shapeToChange(forty.run, forty.graph, forty.reader)).toBe('reviewer')
  })

  /** The reference (7.4, A) as it stands in the tree: its scenario that lists forty at once, when the drawing has one. */
  const reference = loadSample('agent-platform-2027')
  const monthEnd = reference ? scenariosOf(reference).find((one) => one.name === 'Month-end close' && one.starts.some((start) => (start.count ?? 1) === 40)) : undefined

  const budget = reference ? scenariosOf(reference).find((one) => one.name === 'A budget runs out' && one.load === 'stream') : undefined

  it('the reference ships "Month-end close" with forty listed at once, and the stream "A budget runs out"', () => {
    // The tests below stand on them: were one gone they would be skipped, and this one says so.
    expect(reference).toBeTruthy()
    expect(monthEnd).toBeTruthy()
    expect(budget).toBeTruthy()
  })

  it.skipIf(!reference || !budget)('on the reference, "A budget runs out": most of the work fails, at the shape most of it ended at', () => {
    if (!reference || !budget) return
    const graph = readFactory(reference)
    const run = simulate(graph, budget, { part: 'load' })
    const reader = readRun(run, graph)
    const { totals } = run
    expect(totals.failed).toBeGreaterThan(totals.started / 2)
    expect(totals.done).toBeGreaterThan(0)
    // Mine: where the failed pieces of work ended, counted from the engine's list.
    const where = new Map<string, number>()
    for (const one of reader.cases()) if (one.fate === 'failed') where.set(one.at, (where.get(one.at) ?? 0) + 1)
    const [[most]] = [...where].sort((a, b) => b[1] - a[1])
    const now = verdict(run, graph, reader)
    expect(now).toMatchObject({ kind: 'mostFails', tone: 'bad', at: most })
    expect(verdictText(now)).toBe(`Most of the work fails: ${totals.failed} of ${totals.started} failed, ${where.size === 1 ? 'all' : 'most of them'} at ${graph.stations.get(most)?.label}.`)
    expect(verdictText(now)).not.toContain('Keeps up')
    expect(shapeToChange(run, graph, reader)).toBe(most)
    // Read off the record, with no reader at hand: the same shape.
    expect(shapeToChange(run, graph)).toBe(most)
  })

  it.skipIf(!reference || !monthEnd)('on the reference, "Month-end close": "All 40 done in …", the line is seen in the inbox and the shape to change is the reviewer', () => {
    if (!reference || !monthEnd) return
    const graph = readFactory(reference)
    const run = simulate(graph, monthEnd, { part: 'load' })
    const reader = readRun(run, graph)
    expect(run.totals.started).toBe(40)
    expect(verdictText(verdict(run, graph, reader))).toBe(`All 40 done in ${formatSpan(run.ended)}.`)
    // The walk, step (e): the row says "Inbox, for Reviewer", and Shift+Y goes to Reviewer.
    const line = graph.stations.get(run.totals.bottleneck ?? '')
    expect(line).toMatchObject({ label: 'Inbox', role: 'wait' })
    const at = shapeToChange(run, graph, reader)
    expect(graph.stations.get(at ?? '')).toMatchObject({ label: 'Reviewer', by: 'person' })
    expect(graph.stations.get(at ?? '')?.role).not.toBe('wait')
    // Whatever is offered there changes the reviewer, and the first button says whose line it is.
    const offered = thingsToTry(run, graph, { scenario: monthEnd, whatIf: null })
    for (const one of offered.filter((try_) => try_.id !== 'letGo')) expect(one.changes.every((change) => 'node' in change.target && change.target.node === graph.stations.get(at ?? '')?.nodeId)).toBe(true)
    if (offered.length > 0 && offered[0].id !== 'letGo') expect(offered[0].above).toBe('Reviewer takes what waits in Inbox.')
  })

  it.skipIf(!reference || !monthEnd)('on the reference, with the reviewers skipped: no person sees the work any more, and more flawed work escapes (check 18)', () => {
    if (!reference || !monthEnd) return
    const graph = readFactory(reference)
    const noReview = (monthEnd.whatIfs ?? []).find((one) => one.name === 'No human review')
    expect(noReview).toBeTruthy()
    if (!noReview) return
    const was = simulate(graph, monthEnd, { part: 'load' })
    const now = simulate(graph, monthEnd, { part: 'load', whatIf: noReview.id, extra: { changes: noReview.changes } })
    const text = whatChanged(now, was, graph, { scenario: monthEnd, whatIf: noReview })
    expect(text).toBe(`No person sees the work any more: ${now.totals.escaped} flawed pieces of work escaped, was ${was.totals.escaped}.`)
    expect(now.totals.escaped).toBeGreaterThan(was.totals.escaped)
    // And with a second reviewer every row of the card has something to say "was" of: a measure, and both numbers.
    const second = (monthEnd.whatIfs ?? []).find((one) => one.name === 'A second reviewer')
    if (!second) return
    const withTwo = simulate(graph, monthEnd, { part: 'load', whatIf: second.id, extra: { changes: second.changes } })
    expect(verdictText(verdict(withTwo, graph, readRun(withTwo, graph), was))).toBe(`All 40 done in ${formatSpan(withTwo.ended)}.`)
    expect(whatChanged(withTwo, was, graph, { scenario: monthEnd, whatIf: second })).toMatch(/^(Nothing changes that can be measured\.|Now .+ waits most\.|Now nothing waits\.|Same lead time, .+\.|(Done|Lead time|Lead time of the slow ones|People's time|Cost for each one done) .+, was .+\.)/)
  })
})

describe('whatChanged: the second table of 10.5, first match wins', () => {
  it('no measure of the card differs by more than 1%: "Nothing changes that can be measured." and the time at the changed shape', () => {
    const slow = runOf(line, {}, slowerModel.changes)
    // The reviewer sets the pace: no number of the card moves.
    expect(slow.run.totals.done).toBe(week.run.totals.done)
    expect(slow.run.stations.reviewer.longestLine).toBe(week.run.stations.reviewer.longestLine)
    const now = whatChanged(slow.run, week.run, slow.graph, { scenario: week.scenario, whatIf: slowerModel })
    const lead = slow.run.totals.leadTime
    expect(lead).not.toBeNull()
    expect(now).toMatch(/^Nothing changes that can be measured\. A piece of work spends .+ of its .+ at the shape this what-if changes\.$/)
    expect(now).toContain(`of its ${formatSpan(lead?.typical ?? 0)} at`)
  })

  it('the reason is a part of a whole: the typical time at the changed shape, of the typical lead time of the same pieces of work', () => {
    // Two reviewers are in the scenario already, and the what-if says two as well: no number moves.
    const two = { changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const base = runOf(line, two)
    const same = whatIf('Reviewer: 2 at once', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(line, two, same.changes)
    const lead = now.run.totals.leadTime
    if (!lead) throw new Error('nothing finished')
    // Mine: the time each piece of work that was done spent at the reviewer, then the median, as the lead time's.
    const done = now.reader.cases().filter((one) => one.fate === 'done')
    const there = new Map<number, number>()
    for (const span of now.run.spans) if (span.at === 'reviewer' && span.kind !== 'move') there.set(span.case, (there.get(span.case) ?? 0) + span.end - span.start)
    const times = done.map((one) => there.get(one.case) ?? 0).sort((x, y) => x - y)
    const middle = times.length >> 1
    const typical = times.length % 2 === 1 ? times[middle] : (times[middle - 1] + times[middle]) / 2
    // Most of a piece of work's time is its wait for a reviewer: a large part, and never more than the whole.
    expect(typical).toBeGreaterThan(lead.typical / 2)
    expect(typical).toBeLessThanOrEqual(lead.typical)
    for (const one of done) expect(there.get(one.case) ?? 0).toBeLessThanOrEqual((one.ended ?? 0) - one.born + 1e-6)
    expect(whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: same })).toBe(
      `Nothing changes that can be measured. A piece of work spends ${formatSpan(typical)} of its ${formatSpan(lead.typical)} at the shape this what-if changes.`,
    )
  })

  it('no reason is given when a piece of work typically spends no time at the changed shape', () => {
    // Nothing waits or is worked on for any time at "Merged": "0 s of its 1.5 days" is no reason to read.
    const idle = whatIf('Merged: 2 at once', [{ target: { node: 'merged' }, set: { workers: 2 } }])
    const now = runOf(line, {}, idle.changes)
    expect(now.run.totals).toEqual(week.run.totals)
    expect(whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: idle })).toBe('Nothing changes that can be measured.')
  })

  it('a unit in use is time at the shape that lends it: fewer computers than are ever needed get their reason, and no moment is counted twice', () => {
    // The line with ten computers the coding agent works on: no hand-off leads to them, a ticket has one for as long as the agent works on it.
    const spec = lineCase()
    const doc = factoryDoc(
      [...spec.shapes, { id: 'computers', label: 'Cloud computers', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 }],
      [...spec.connectors, { id: 'onComputer', from: 'agent', to: 'computers', role: 'uses' }],
    )
    const base = runOf(doc)
    const lead = base.run.totals.leadTime
    if (!lead) throw new Error('nothing finished')
    // All the time the record has at the computers is units in use.
    const there = base.run.spans.filter((span) => span.at === 'computers')
    expect(there.length).toBeGreaterThan(0)
    expect(there.every((span) => span.kind === 'work' && span.via === 'onComputer')).toBe(true)
    // Mine: for each ticket that was done, how long it had a computer, then the median, as the lead time's.
    const done = base.reader.cases().filter((one) => one.fate === 'done')
    const inUse = new Map<number, number>()
    for (const span of there) inUse.set(span.case, (inUse.get(span.case) ?? 0) + span.end - span.start)
    const times = done.map((one) => inUse.get(one.case) ?? 0).sort((x, y) => x - y)
    const middle = times.length >> 1
    const typical = times.length % 2 === 1 ? times[middle] : (times[middle - 1] + times[middle]) / 2
    expect(typical).toBeGreaterThan(60)
    expect(typical).toBeLessThan(lead.typical / 100)

    // Four agents never need more than four computers: with five nothing moves.
    const half = whatIf('Half the computers', [{ target: { node: 'computers' }, set: { workers: 5 } }])
    const now = runOf(doc, {}, half.changes)
    expect(now.run.totals).toEqual(base.run.totals)
    const reason = `A piece of work spends ${formatSpan(typical)} of its ${formatSpan(lead.typical)} at the shape this what-if changes.`
    expect(whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: half })).toBe(`Nothing changes that can be measured. ${reason}`)

    // The agent and its computers changed to what they are: the agent's visit and the computer it has are one stretch of time, not two.
    const both = whatIf('The agents and their computers', [{ target: { node: 'computers' }, set: { workers: 10 } }, { target: { node: 'agent' }, set: { workers: 4 } }])
    const agentOnly = whatIf('The agents', [{ target: { node: 'agent' }, set: { workers: 4 } }])
    const withBoth = runOf(doc, {}, both.changes)
    const atAgent = whatChanged(runOf(doc, {}, agentOnly.changes).run, base.run, base.graph, { scenario: base.scenario, whatIf: agentOnly })
    expect(atAgent).toMatch(/^Nothing changes that can be measured\. A piece of work spends .+ of its .+ at the shape this what-if changes\.$/)
    expect(whatChanged(withBoth.run, base.run, withBoth.graph, { scenario: base.scenario, whatIf: both })).toBe(atAgent?.replace('the shape this', 'the shapes this'))
  })

  it('the reason is the waiting place when only one request at a time reaches it', () => {
    const oneAtATime: ScenarioChange[] = [{ target: { node: 'step' }, set: { workers: 1 } }]
    const before = runOf(batch, { changes: oneAtATime })
    const two = whatIf('Reviewer: 2 at once', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(batch, { changes: oneAtATime }, two.changes)
    expect(now.run.stations.inbox.longestLine).toBeLessThanOrEqual(1)
    expect(whatChanged(now.run, before.run, now.graph, { scenario: before.scenario, whatIf: two })).toBe('Nothing changes that can be measured. Only one request at a time reaches Inbox.')
  })

  it('two runs that are the same, with no what-if between them, have nothing to say', () => {
    expect(whatChanged(week.run, week.run, week.graph, { scenario: week.scenario, whatIf: null })).toBeNull()
    // What an edit of the same what-if did is 5.4's to say: no "A second adds nothing" here.
    const second = runOf(line, {}, secondReviewer.changes)
    const third = runOf(line, {}, [{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    const now = whatChanged(third.run, second.run, third.graph, { scenario: week.scenario, whatIf: whatIf('Reviewer: 3 at once', [{ target: { node: 'reviewer' }, set: { workers: 3 } }]) })
    expect(now).not.toBeNull()
    expect(now).not.toContain('adds nothing')
  })

  it('a run in which nothing arrives says nothing more than its verdict', () => {
    const before = runOf(line, { ...nothingStarts, clock: { lasts: 3 * DAY } })
    expect(before.run.totals.started).toBe(5)
    const now = runOf(line, nothingStarts, secondReviewer.changes)
    expect(now.run.totals.started).toBe(0)
    expect(verdictText(said(now, before.run))).toBe('Nothing arrives in this scenario.')
    expect(whatChanged(now.run, before.run, now.graph, { scenario: now.scenario, whatIf: secondReviewer })).toBeNull()
  })

  it('a shape worked by a person is skipped, and no flawed work was about: "No person sees the work any more."', () => {
    const noReview = whatIf('No human review', [{ target: { node: 'reviewer' }, set: skipSet(week.graph.stations.get('reviewer') as never) }])
    const now = runOf(line, {}, noReview.changes)
    expect(now.run.totals.peopleTime).toBe(0)
    expect(now.run.totals.touches).toBe(0)
    expect(now.run.totals.escaped).toBe(0)
    expect(week.run.totals.escaped).toBe(0)
    expect(verdictText(said(now, week.run))).toBe('Keeps up.')
    expect(whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: noReview })).toBe('No person sees the work any more.')
  })

  it('a person who takes no time is still reached: "No person sees the work any more" is not said beside "People: 0 s"', () => {
    // The reference's working day with the reviewers skipped: Partner takes no time and is still asked.
    const doc = loadSample('agent-platform-2027')
    const day = doc ? scenariosOf(doc).find((one) => one.name === 'A working day') : undefined
    expect(day).toBeTruthy()
    if (!doc || !day) return
    const graph = readFactory(doc)
    const noReview = whatIf('No human review', expandPreset('No human review', graph))
    expect(noReview.changes.length).toBeGreaterThan(0)
    const was = simulate(graph, day, { part: 'load' })
    const now = simulate(graph, day, { part: 'load', extra: { changes: noReview.changes } })
    expect(now.totals.peopleTime).toBe(0)
    expect(now.totals.touches).toBeGreaterThan(0)
    const text = whatChanged(now, was, graph, { scenario: day, whatIf: noReview })
    expect(text).not.toBeNull()
    expect(text).not.toContain('No person sees the work')
    // A row below says it: another shape waits most now that nothing stands in the reviewers' line, or a measure moved.
    const most = waitsMost(now)
    if (most !== waitsMost(was)) expect(text).toBe(most === null ? 'Now nothing waits.' : `Now ${graph.stations.get(most)?.label} waits most.`)
    else expect(text).toMatch(/^(Same lead time, .+\.|.+, was .+\.)$/)
  })

  /**
   * The line with an agent that makes one piece of work in five flawed, and a reviewer who catches nine in ten of
   * those and sends them back to the agent (4.5).
   */
  const flawedLine = (): ReturnType<typeof lineWithReviewer> => {
    const spec = lineCase()
    const shapes = spec.shapes.map((shape) =>
      shape.id === 'agent' ? { ...shape, flaws: 0.2 } : shape.id === 'reviewer' ? { ...shape, catches: 0.9, outcomes: { approved: 0.95, changed: 0.05 } } : shape,
    )
    return factoryDoc(shapes, [...spec.connectors, { id: 'sentBack', from: 'reviewer', to: 'agent', on: 'changed' }])
  }

  it('a shape worked by a person is skipped, and flawed work escapes: how many, and how many before', () => {
    const doc = flawedLine()
    // Four reviewers, so that work is read at all: what they catch goes back to the agent.
    const four = { changes: [{ target: { node: 'reviewer' }, set: { workers: 4 } }] }
    const base = runOf(doc, four)
    const noReview = whatIf('No human review', [{ target: { node: 'reviewer' }, set: skipSet(base.graph.stations.get('reviewer') as never) }])
    const now = runOf(doc, four, noReview.changes)
    const a = now.run.totals
    const b = base.run.totals
    expect(a.peopleTime).toBe(0)
    // Nobody catches anything any more: more flawed work ends as done than with the reviewers.
    expect(base.run.stations.reviewer.caught).toBeGreaterThan(0)
    expect(a.escaped).toBeGreaterThan(b.escaped)
    expect(a.escaped).toBeGreaterThan(1)
    expect(whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: noReview })).toBe(`No person sees the work any more: ${a.escaped} flawed pieces of work escaped, was ${b.escaped}.`)
  })

  it('escaped differs by more than one, and a person still sees the work: "{n} flawed pieces of work escaped, was {m}."', () => {
    const doc = flawedLine()
    const four = { changes: [{ target: { node: 'reviewer' }, set: { workers: 4 } }] }
    const base = runOf(doc, four)
    // The reviewers read on, and catch nothing.
    const blind = whatIf('Reviewer: catches nothing', [{ target: { node: 'reviewer' }, set: { catches: 0 } }])
    const now = runOf(doc, four, blind.changes)
    const a = now.run.totals
    const b = base.run.totals
    expect(a.peopleTime).toBeGreaterThan(0)
    expect(a.escaped - b.escaped).toBeGreaterThan(1)
    expect(whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: blind })).toBe(`${a.escaped} flawed pieces of work escaped, was ${b.escaped}.`)
  })

  it('the load grew and done grew by less than a tenth of it: what is extra waits, with the line now and before', () => {
    const now = runOf(line, {}, twiceTheWork.changes)
    const { totals, stations } = now.run
    expect(totals.started).toBeGreaterThan(1.8 * week.run.totals.started)
    // Done grew by less than a tenth of the growth in load, each as a share of what it was.
    expect(totals.done / week.run.totals.done - 1).toBeLessThan((totals.started / week.run.totals.started - 1) / 10)
    const head = totals.done > week.run.totals.done ? 'Hardly more gets done' : 'Nothing more gets done'
    expect(whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: twiceTheWork })).toBe(
      `${head}: ${totals.done}, was ${week.run.totals.done}. What is extra waits at Reviewer: ${stations.reviewer.longestLine} in line, was ${week.run.stations.reviewer.longestLine}.`,
    )
  })

  it('"nothing more" never stands before a larger number: a little more is "Hardly more gets done"', () => {
    const heads = new Set<string>()
    for (const every of [600, 400, 300, 200, 150]) {
      const more = whatIf('More work', [{ target: { node: 'tickets' }, set: { every } }])
      const now = runOf(line, {}, more.changes)
      const text = whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: more }) ?? ''
      const match = /^(Nothing|Hardly) more gets done: ([\d,]+), was ([\d,]+)\./.exec(text)
      expect(match, text).not.toBeNull()
      if (!match) continue
      heads.add(match[1])
      const [n, m] = [Number(match[2].replace(/,/g, '')), Number(match[3].replace(/,/g, ''))]
      expect(match[1], text).toBe(n > m ? 'Hardly' : 'Nothing')
    }
    expect(heads.size).toBeGreaterThan(0)
  })

  it('a load what-if that gets several times as much done is never "nothing more", however much more it sends', () => {
    // A ticket every four hours: one reviewer keeps up. Sixty-four times that is far more than one reviewer reads.
    const trickle = { changes: [{ target: { node: 'tickets' }, set: { every: 4 * HOUR } }] }
    const base = runOf(line, trickle)
    const push = whatIf('64 times the work', [{ target: { node: 'tickets' }, set: { every: (4 * HOUR) / 64 } }])
    const now = runOf(line, trickle, push.changes)
    const a = now.run.totals
    const b = base.run.totals
    expect(a.started).toBeGreaterThan(40 * b.started)
    // Counted in pieces of work, done grew by less than a tenth of what was sent more. As a share it grew several times over.
    expect(a.done - b.done).toBeLessThan((a.started - b.started) / 10)
    expect(a.done).toBeGreaterThan(2 * b.done)
    const text = whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: push })
    expect(text).not.toBeNull()
    expect(text).not.toContain('more gets done')
  })

  it('a load what-if that gets more done, though less than it sent, is said by the rows below', () => {
    // Four reviewers read 96 a day and 72 arrive: twice the work is more than they read, and they do read more.
    const four = { changes: [{ target: { node: 'reviewer' }, set: { workers: 4 } }] }
    const base = runOf(line, four)
    const now = runOf(line, four, twiceTheWork.changes)
    const grew = now.run.totals.done / base.run.totals.done - 1
    expect(grew).toBeGreaterThan(0.1)
    expect(grew).toBeLessThan(now.run.totals.started / base.run.totals.started - 1)
    const text = whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: twiceTheWork })
    expect(text).not.toBeNull()
    expect(text).not.toContain('more gets done')
  })

  it('the same lead time at another cost: half, twice, or a percentage', () => {
    const say = (name: string, changes: ScenarioChange[]): string | null => {
      const now = runOf(line, {}, changes)
      return whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: whatIf(name, changes) })
    }
    expect(say('Half the price', [{ target: { node: 'agent' }, set: { cost: 0.45 } }, { target: { node: 'model' }, set: { cost: 0.015 } }])).toBe('Same lead time, half the cost.')
    expect(say('Twice the price', [{ target: { node: 'agent' }, set: { cost: 1.8 } }, { target: { node: 'model' }, set: { cost: 0.06 } }])).toBe('Same lead time, twice the cost.')
    // The agent at a third of its price: every piece of work is one visit to the agent and three calls of the model.
    const share = Math.round(((0.3 + 3 * 0.03) / (0.9 + 3 * 0.03)) * 100)
    expect(say('A cheaper agent', [{ target: { node: 'agent' }, set: { cost: 0.3 } }])).toBe(`Same lead time, ${share}% of the cost.`)
  })

  it('the same lead time at another cost, and the line moved', () => {
    const cheaper = whatIf('Lets go, at half the price', [{ target: { edge: 'ask' }, set: { parks: true } }, { target: { node: 'step' }, set: { cost: 0.15 } }])
    const now = runOf(batch, {}, cheaper.changes)
    expect(whatChanged(now.run, batchWeek.run, now.graph, { scenario: batchWeek.scenario, whatIf: cheaper })).toBe(`Same lead time, half the cost. The work now waits in Inbox: ${now.run.stations.inbox.longestLine} in line.`)
  })

  it('the shape that waits most is another one', () => {
    expect(batchWeek.run.totals.bottleneck).toBe('step')
    expect(batchLetsGo.run.totals.bottleneck).toBe('inbox')
    expect(whatChanged(batchLetsGo.run, batchWeek.run, batchLetsGo.graph, { scenario: batchWeek.scenario, whatIf: letsGo })).toBe('Now Inbox waits most.')
  })

  it('otherwise the measure of the card that changed most, in the words of MEASURES, with both numbers', () => {
    const now = runOf(line, {}, secondReviewer.changes)
    const a = now.run.totals
    const b = week.run.totals
    // The five numbers the rows lead with, and how many times each grew or shrank.
    const rows: Array<[string, number, number, (value: number) => string]> = [
      ['Done', a.done, b.done, String],
      ['Lead time', a.leadTime?.typical ?? 0, b.leadTime?.typical ?? 0, formatSpan],
      ['Lead time of the slow ones', a.leadTime?.slow ?? 0, b.leadTime?.slow ?? 0, formatSpan],
      ["People's time", a.peopleTime, b.peopleTime, formatSpan],
      ['Cost for each one done', a.costPerDone ?? 0, b.costPerDone ?? 0, formatMoney],
    ]
    const most = [...rows].sort((x, y) => Math.abs(Math.log(y[1] / y[2])) - Math.abs(Math.log(x[1] / x[2])))[0]
    expect(Math.abs(Math.log(most[1] / most[2]))).toBeGreaterThan(0.5)
    const text = whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: secondReviewer })
    expect(text).toBe(`${most[0]} ${most[3](most[1])}, was ${most[3](most[2])}.`)
    expect(text).toMatch(/^(Done|Lead time|Lead time of the slow ones|People's time|Cost for each one done) .+, was .+\.$/)
  })
})

describe('whatChanged: with a what-if one row always holds, the first or the last, and the last never says one number twice', () => {
  type Pair = [name: string, now: number | null, was: number | null, words: (value: number) => string]

  /** Mine: of some numbers of two runs, the one that changed most among those over 1% apart that read differently, as its sentence. */
  const mostChanged = (pairs: Pair[]): string | null => {
    let best: { say: string; by: number } | null = null
    for (const [name, x, y, words] of pairs) {
      if (x === null || y === null || Math.abs(x - y) <= THRESHOLDS.differs * Math.max(Math.abs(x), Math.abs(y)) || words(x) === words(y)) continue
      const by = x > 0 && y > 0 ? Math.abs(Math.log(x / y)) : Infinity
      if (best === null || by > best.by) best = { say: `${name === '' ? '' : `${name} `}${words(x)}, was ${words(y)}.`, by }
    }
    return best ? best.say : null
  }

  /** The five numbers the card's rows lead with. */
  const leading = (now: FactoryRun, was: FactoryRun): Pair[] => [
    ['Done', now.totals.done, was.totals.done, formatCount],
    ['Lead time', now.totals.leadTime?.typical ?? null, was.totals.leadTime?.typical ?? null, formatSpan],
    ['Lead time of the slow ones', now.totals.leadTime?.slow ?? null, was.totals.leadTime?.slow ?? null, formatSpan],
    ["People's time", now.totals.peopleTime, was.totals.peopleTime, formatSpan],
    ['Cost for each one done', now.totals.costPerDone, was.totals.costPerDone, formatMoney],
  ]

  /** How many times a person was needed for each piece of work that was done; null when none was. */
  const timesEach = (run: FactoryRun): number | null => (run.totals.done > 0 ? run.totals.touches / run.totals.done : null)

  /** What the card shows beside them: the line and the wait of the shape that waits most in both runs, the times a person was needed, the whole cost, the tokens, escaped. */
  const beside = (now: FactoryRun, was: FactoryRun, graph: FactoryGraph): Pair[] => {
    const at = waitsMost(now)
    const pairs: Pair[] = []
    if (at !== null && at === waitsMost(was)) {
      const name = graph.stations.get(at)?.label ?? ''
      pairs.push([`Longest line at ${name}`, now.stations[at].longestLine, was.stations[at].longestLine, formatCount])
      pairs.push([`Longest wait at ${name}`, now.stations[at].longestWait, was.stations[at].longestWait, formatSpan])
    }
    pairs.push(['Times a person was needed for each one done', timesEach(now), timesEach(was), formatAverage])
    pairs.push(['Cost', now.totals.cost, was.totals.cost, formatMoney], ['', now.totals.tokens, was.totals.tokens, (value) => formatTokens(value)], ['Escaped', now.totals.escaped, was.totals.escaped, formatCount])
    return pairs
  }

  const NOTHING = /^Nothing changes that can be measured\.( Only one request at a time reaches .+\.| A piece of work spends .+ of its .+ at the shapes? this what-if changes\.)?$/
  /** "{Measure} {n}, was {m}." with n and m the same words. */
  const twice = (text: string | null): boolean => {
    const pair = /^(?:.+ )?(\S+(?: (?:s|min|h|days?|tokens))?), was (\S+(?: (?:s|min|h|days?|tokens))?)\.$/.exec(text ?? '')
    return pair !== null && pair[1] === pair[2]
  }

  it('a model or an agent that is a little slower: a number the rows lead with, else the wait at the shape that waits most, never nothing', () => {
    const tries: Array<[string, ScenarioChange[]]> = []
    for (const takes of [8, 10, 12, 14, 18, 24]) tries.push([`Model: takes ${takes} s`, [{ target: { node: 'model' }, set: { takes } }]])
    for (const takes of [610, 620, 630, 640, 660]) tries.push([`Coding agent: takes ${takes} s`, [{ target: { node: 'agent' }, set: { takes } }]])
    const said = { leading: 0, beside: 0 }
    for (const [name, changes] of tries) {
      const now = runOf(line, { changes: reviewersAllHours }, changes)
      const text = whatChanged(now.run, keeps.run, now.graph, { scenario: keeps.scenario, whatIf: whatIf(name, changes) })
      expect(text, name).not.toBeNull()
      expect(twice(text), `${name}: ${text}`).toBe(false)
      // The same shape waits most, and neither the load nor a cost moved: the first row or the last.
      expect(waitsMost(now.run), name).toBe(waitsMost(keeps.run))
      const first = mostChanged(leading(now.run, keeps.run))
      const second = mostChanged(beside(now.run, keeps.run, now.graph))
      if (first !== null) {
        said.leading++
        expect(text, name).toBe(first)
      } else if (second !== null) {
        said.beside++
        expect(text, name).toBe(second)
        expect(text, name).toMatch(/^Longest (wait|line) at Reviewer .+, was .+\.$/)
      } else {
        expect(text, name).toMatch(NOTHING)
      }
    }
    // Both kinds are among them: a lead time that reads another minute, and a wait at the reviewer under a lead time that does not.
    expect(said.leading).toBeGreaterThan(0)
    expect(said.beside).toBeGreaterThan(0)
  })

  it('a lead time over 1% apart that reads the same is no pair to say: nothing changes that can be measured, with the reason', () => {
    // Nothing waits anywhere, so the lead time is the one number that can move, by a few seconds in half an hour.
    let found = 0
    for (const takes of [9, 10, 11, 12, 13, 14, 15, 16]) {
      const slower = whatIf(`Model: takes ${takes} s`, [{ target: { node: 'model' }, set: { takes } }])
      const now = runOf(line, roomyLine, slower.changes)
      const a = now.run.totals.leadTime
      const b = roomy.run.totals.leadTime
      if (!a || !b) throw new Error('nothing finished')
      const text = whatChanged(now.run, roomy.run, now.graph, { scenario: roomy.scenario, whatIf: slower })
      expect(text, slower.name).not.toBeNull()
      expect(twice(text), `${slower.name}: ${text}`).toBe(false)
      const apart = Math.abs(a.typical - b.typical) > THRESHOLDS.differs * Math.max(a.typical, b.typical)
      if (!apart || mostChanged(leading(now.run, roomy.run)) !== null || mostChanged(beside(now.run, roomy.run, now.graph)) !== null) continue
      found++
      expect(formatSpan(a.typical)).toBe(formatSpan(b.typical))
      expect(text).toMatch(/^Nothing changes that can be measured\. A piece of work spends .+ of its .+ at the shape this what-if changes\.$/)
      expect(text).toContain(`of its ${formatSpan(a.typical)} at`)
    }
    expect(found).toBeGreaterThan(0)
  })

  it('one flawed piece of work more escaped and no leading number moved: "Escaped {n}, was {m}."', () => {
    let found = 0
    for (let flaws = 0.001; flaws < 0.0305 && found === 0; flaws += 0.001) {
      const little = whatIf('A little flawed', [{ target: { node: 'agent' }, set: { flaws } }])
      const now = runOf(line, { changes: reviewersAllHours }, little.changes)
      if (now.run.totals.escaped - keeps.run.totals.escaped !== 1 || mostChanged(leading(now.run, keeps.run)) !== null) continue
      found++
      expect(whatChanged(now.run, keeps.run, now.graph, { scenario: keeps.scenario, whatIf: little })).toBe(`Escaped ${now.run.totals.escaped}, was ${keeps.run.totals.escaped}.`)
    }
    expect(found).toBe(1)
  })

  it('only how often a person is needed moves: the average in the words the card\'s row "People" writes it in, "2", "0.5", "1.2"', () => {
    // The batch with a filter that keeps every mail and a reviewer who answers at once, at any hour, and approves:
    // every mail is done, and people's time is 0 however often the step asks.
    const quiet: { changes: ScenarioChange[] } = { changes: [{ target: { node: 'filter' }, set: { outcomes: { kept: 1 } } }, { target: { node: 'reviewer' }, set: { takes: 0, varies: 0, hours: 'always', outcomes: { approved: 1 } } }] }
    const base = runOf(batch, quiet)
    expect(base.run.totals).toMatchObject({ peopleTime: 0, open: 0, failed: 0 })
    // As drawn the step asks once for each mail.
    expect(base.run.totals.touches).toBe(base.run.totals.done)
    const asking = (set: ScenarioChange['set']): { text: string | null; now: Ran } => {
      const asks = whatIf('The step asks otherwise', [{ target: { edge: 'ask' }, set }])
      const now = runOf(batch, quiet, asks.changes)
      return { now, text: whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: asks }) }
    }
    // Twice for each mail; for one mail in two; twice, for three mails in five.
    const everyMailTwice = asking({ times: 2 })
    const oneMailInTwo = asking({ share: 0.5 })
    const twiceForThreeInFive = asking({ times: 2, share: 0.6 })
    expect(everyMailTwice.now.run.totals.touches).toBe(2 * everyMailTwice.now.run.totals.done)
    for (const { now, text } of [everyMailTwice, oneMailInTwo, twiceForThreeInFive]) {
      // Everything is done as before and no person takes any time: none of the five numbers the rows lead with moved.
      expect(now.run.totals.done).toBe(base.run.totals.done)
      expect(now.run.totals.peopleTime).toBe(0)
      expect(mostChanged(leading(now.run, base.run))).toBeNull()
      // Mine: the two averages, each said by the words module as the card's row says it.
      expect(text).toBe(`Times a person was needed for each one done ${formatAverage(now.run.totals.touches / now.run.totals.done)}, was ${formatAverage(base.run.totals.touches / base.run.totals.done)}.`)
      expect(text).toBe(mostChanged(beside(now.run, base.run, now.graph)))
    }
    // To the figure, as the rule gives the words: a whole number has no decimal, anything else has one.
    expect([everyMailTwice.text, oneMailInTwo.text, twiceForThreeInFive.text]).toMatchInlineSnapshot(`
      [
        "Times a person was needed for each one done 2, was 1.",
        "Times a person was needed for each one done 0.5, was 1.",
        "Times a person was needed for each one done 1.2, was 1.",
      ]
    `)
  })

  it('only the tokens move, or only the whole cost with nothing done to divide it by: the row "Cost" in a sentence', () => {
    // The fixture's model is drawn with 4,000 tokens a call.
    const moreTokens = whatIf('The model uses twice the tokens', [{ target: { node: 'model' }, set: { tokens: 8000 } }])
    const now = runOf(line, {}, moreTokens.changes)
    expect(now.run.totals.tokens).toBeGreaterThan(week.run.totals.tokens)
    expect(mostChanged(leading(now.run, week.run))).toBeNull()
    expect(whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: moreTokens })).toBe(`${formatTokens(now.run.totals.tokens)}, was ${formatTokens(week.run.totals.tokens)}.`)

    // Six hours of an agent that takes nine: nothing is done, so there is no cost for each one done to say.
    const nothingDone = { clock: { lasts: 6 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 9 * HOUR, varies: 0 } }] }
    const base = runOf(line, nothingDone)
    const dearer = whatIf('The model costs twice', [{ target: { node: 'model' }, set: { cost: 0.06 } }])
    const twiceThePrice = runOf(line, nothingDone, dearer.changes)
    expect(base.run.totals.done).toBe(0)
    expect(twiceThePrice.run.totals.cost).toBeGreaterThan(base.run.totals.cost)
    expect(whatChanged(twiceThePrice.run, base.run, base.graph, { scenario: base.scenario, whatIf: dearer })).toBe(`Cost ${formatMoney(twiceThePrice.run.totals.cost)}, was ${formatMoney(base.run.totals.cost)}.`)
  })

  it('fewer started and nothing else moved: how many, as the row "Done" writes it', () => {
    // The filter drops every mail, so that what arrives changes nothing but how many started.
    const dropsAll = { changes: [{ target: { node: 'filter' }, set: { outcomes: { dropped: 1 } } }] }
    const base = runOf(batch, dropsAll)
    const fewer = whatIf('Half the mail', [{ target: { node: 'mails' }, set: { every: 1200 } }])
    const now = runOf(batch, dropsAll, fewer.changes)
    const a = now.run.totals
    const b = base.run.totals
    expect(a.started).toBeLessThan(b.started)
    expect(mostChanged(leading(now.run, base.run))).toBeNull()
    expect(mostChanged(beside(now.run, base.run, now.graph))).toBeNull()
    expect(whatChanged(now.run, base.run, now.graph, { scenario: base.scenario, whatIf: fewer })).toBe(`Done ${a.done} of ${a.started}, was ${b.done} of ${b.started}.`)
  })

  it('on the examples as they ship, the five ready-made what-ifs and each scenario\'s own: a second sentence follows every verdict', () => {
    const names = ['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people']
    let tried = 0
    for (const id of ['alarm-at-night', 'agent-platform-2027']) {
      const doc = loadSample(id)
      expect(doc, id).toBeTruthy()
      if (!doc) continue
      const graph = readFactory(doc)
      for (const scenario of scenariosOf(doc)) {
        const was = simulate(graph, scenario, { part: 'load' })
        if (was.totals.started < 2) continue
        const all: WhatIf[] = [...(scenario.whatIfs ?? [])]
        for (const name of names) {
          const changes = expandPreset(name, graph)
          if (changes.length > 0 && !all.some((one) => one.name === name)) all.push({ id: `ready:${name}`, name, changes })
        }
        for (const one of all) {
          const own = (scenario.whatIfs ?? []).some((other) => other.id === one.id)
          const now = own ? simulate(graph, scenario, { part: 'load', whatIf: one.id }) : simulate(graph, scenario, { part: 'load', extra: { changes: one.changes } })
          if (now.totals.started === 0) continue
          tried++
          const where = `${id} / ${scenario.name} / ${one.name}`
          const text = whatChanged(now, was, graph, { scenario, whatIf: one })
          expect(text, where).not.toBeNull()
          expect(twice(text), `${where}: ${text}`).toBe(false)
          // When no leading number can be said and the same shape waits most, the card's own rows are what is said.
          if (text !== null && NOTHING.test(text)) {
            expect(mostChanged(leading(now, was)), where).toBeNull()
            expect(waitsMost(now), where).toBe(waitsMost(was))
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(10)
  }, 60_000)
})

describe('the sentences with a number in them, pinned (14.2, the second pass)', () => {
  /**
   * Every other test here takes its numbers from the run it is about. These write them down, as the engine gives
   * them with run 1 (read from the engine on 23 November at 16:50, after its last change of what a run comes
   * to; `ENGINE_VERSION` 2). The first is on the two fixtures alone, where every run property is spelled out on
   * the shapes: it moves only when a rule of the engine does. The second is on the examples as they ship: it
   * moves also when an example's drawing or a usual number does, and is then the list of what the card says
   * otherwise. When either moves on purpose, read the difference and pin again
   * (`npx vitest run src/ui/factory/simulate/model/verdict.test.ts -u`).
   */
  it('the line with a reviewer and the batch with an inbox: the verdict, what changed and the notes, to the figure', () => {
    const second = runOf(line, {}, secondReviewer.changes)
    const twice = runOf(line, {}, twiceTheWork.changes)
    const slow = runOf(line, {}, slowerModel.changes)
    const slowAtAllHours = runOf(line, { changes: reviewersAllHours }, [{ target: { node: 'model' }, set: { takes: 10 } }])
    const listed = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 12 }], clock: { lasts: 0 } })
    const cut = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: DAY } })
    // The two sides of "over half": over half of what started open at five, and just not over half.
    const pile = (count: number, reviewers: number): Ran => runOf(line, { clock: { lasts: 8 * HOUR }, starts: [{ at: { node: 'tickets' }, when: 0, count }], changes: [{ target: { node: 'reviewer' }, set: { workers: reviewers } }] })
    const pileOfTwenty = pile(20, 1)
    const pileOfSixty = pile(60, 2)
    // The other rows of the first table that say a figure: failures among what is listed, nothing done, most of the work failing.
    const sixTurnedDown = runOf(line, {
      load: 'one',
      starts: [
        { at: { node: 'tickets' }, when: 0, count: 6 },
        { at: { node: 'tickets' }, when: 2 * DAY, count: 6 },
      ],
      changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 } }, from: DAY }],
      clock: { lasts: 0 },
    })
    const nothingDone = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    const mostFail = runOf(batch, quickReviewer(0.7))
    const mostFailAtTwo = runOf(batch, quickReviewer(0.7, { kept: 0.8, failed: 0.2 }))
    const changed = (now: Ran, was: Ran, by: WhatIf): string | null => whatChanged(now.run, was.run, now.graph, { scenario: was.scenario, whatIf: by })
    expect({
      'the line, a week': [verdictText(said(week)), ...notes(week.run, week.graph, false, week.reader)],
      'the line, a second reviewer': [verdictText(said(second, week.run)), changed(second, week, secondReviewer)],
      'the line, twice the work': [verdictText(said(twice, week.run)), changed(twice, week, twiceTheWork)],
      'the line, a slower model': changed(slow, week, slowerModel),
      'the line, four reviewers at all hours': verdictText(said(keeps)),
      'the line, four reviewers at all hours, a model that takes 10 s': changed(slowAtAllHours, keeps, whatIf('Model: takes 10 s', [{ target: { node: 'model' }, set: { takes: 10 } }])),
      'the line, twelve listed': verdictText(said(listed)),
      'the line, forty listed and a day': verdictText(said(cut)),
      'the line, a working day with twenty at nine': [verdictText(said(pileOfTwenty)), ...notes(pileOfTwenty.run, pileOfTwenty.graph, false, pileOfTwenty.reader)],
      'the line, a working day with sixty at nine and two reviewers': [verdictText(said(pileOfSixty)), ...notes(pileOfSixty.run, pileOfSixty.graph, false, pileOfSixty.reader)],
      'the line, twelve listed, six of them turned down': verdictText(said(sixTurnedDown)),
      'the line, a working day of an agent that takes ten hours': [verdictText(said(nothingDone)), ...notes(nothingDone.run, nothingDone.graph, false, nothingDone.reader)],
      'the batch, a reviewer who turns down seven in ten': [verdictText(said(mostFail)), ...notes(mostFail.run, mostFail.graph, false, mostFail.reader)],
      'the batch, a reviewer who turns down seven in ten and a filter that fails one in five': verdictText(said(mostFailAtTwo)),
      'the batch, a week': [verdictText(said(batchWeek)), ...notes(batchWeek.run, batchWeek.graph, false, batchWeek.reader)],
      'the batch, the call lets go': [verdictText(said(batchLetsGo, batchWeek.run)), changed(batchLetsGo, batchWeek, letsGo)],
      'the batch, a slow reviewer': [verdictText(said(batchBehind)), ...notes(batchBehind.run, batchBehind.graph, false, batchBehind.reader)],
      'the batch, a slow reviewer, the call lets go': [verdictText(said(batchBehindLetsGo, batchBehind.run)), changed(batchBehindLetsGo, batchBehind, letsGo)],
    }).toMatchInlineSnapshot(`
      {
        "the batch, a reviewer who turns down seven in ten": [
          "Most of the work fails: 508 of 726 failed, all at Explain the exceptions.",
        ],
        "the batch, a reviewer who turns down seven in ten and a filter that fails one in five": "Most of the work fails: 551 of 726 failed, most of them at Explain the exceptions.",
        "the batch, a slow reviewer": [
          "Falls behind at Explain the exceptions: 87 a day arrive there, 42 a day leave.",
          "228 still open at the end, the oldest for 2.7 days.",
          "Lead time counts only the 187 that finished.",
        ],
        "the batch, a slow reviewer, the call lets go": [
          "Falls behind at Inbox: 87 a day arrive there, 42 a day leave.",
          "Now Inbox waits most.",
        ],
        "the batch, a week": [
          "Keeps up, with little to spare: Explain the exceptions is busy 91% of the time.",
          "64 still open at the end, the oldest for 17 h.",
        ],
        "the batch, the call lets go": [
          "Keeps up, with little to spare: Reviewer is busy 85% of the time.",
          "Now Inbox waits most.",
        ],
        "the line, a second reviewer": [
          "Still falls behind at Reviewer: 78 a day arrive there, 40 a day leave.",
          "People's time 3.2 days, was 1.7 days.",
        ],
        "the line, a slower model": "Nothing changes that can be measured. A piece of work spends 59 s of its 1.5 days at the shape this what-if changes.",
        "the line, a week": [
          "Falls behind at Reviewer: 78 a day arrive there, 23 a day leave.",
          "276 still open at the end, the oldest for 3.5 days.",
          "Lead time counts only the 113 that finished.",
        ],
        "the line, a working day of an agent that takes ten hours": [
          "Nothing finished in this run. The first piece of work is still at Coding agent after 8 h.",
          "32 still open at the end, the oldest for 8 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "the line, a working day with sixty at nine and two reviewers": [
          "Keeps up, with little to spare: Reviewer is busy 98% of the time.",
          "45 still open at the end, the oldest for 8 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "the line, a working day with twenty at nine": [
          "Falls behind at Reviewer: 6.4 an hour arrive there, 3 an hour leave.",
          "27 still open at the end, the oldest for 7.7 h.",
          "Lead time counts only the 24 that finished.",
        ],
        "the line, forty listed and a day": "27 of 40 done when the time was up. 13 were still at Reviewer.",
        "the line, four reviewers at all hours": "Keeps up.",
        "the line, four reviewers at all hours, a model that takes 10 s": "Longest wait at Reviewer 2.2 min, was 2.1 min.",
        "the line, twelve listed": "All 12 done in 3.9 h.",
        "the line, twelve listed, six of them turned down": "6 of 12 done, 6 failed, in 2.1 days.",
        "the line, twice the work": [
          "Still falls behind at Reviewer: 6.3 an hour arrive there, 0.94 an hour leave.",
          "Nothing more gets done: 113, was 113. What is extra waits at Reviewer: 639 in line, was 275.",
        ],
      }
    `)
  })

  /** The examples of 7.4 that play as factories, A to G (H is made with gaps, to finish). */
  const EXAMPLES = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'ai-software-factory', 'workflow-3d', 'dev-workflow', 'whiteboard-workflow']

  /**
   * The calls the face publishes without a reader (`notes` with three arguments, `shapeToChange` with two,
   * `keepLoadOffered` with three) read the pieces of work off the record, where the card hands over the engine's
   * own list: on every run of the examples the two say the same.
   */
  const sameOffTheRecord = (run: FactoryRun, graph: FactoryGraph, reader: RunReader, context: { scenario: Scenario; whatIf: WhatIf | null }, where: string): void => {
    expect(notes(run, graph, false), where).toEqual(notes(run, graph, false, reader))
    expect(shapeToChange(run, graph), where).toBe(shapeToChange(run, graph, reader))
    expect(keepLoadOffered(run, graph, context), where).toBe(keepLoadOffered(run, graph, context, reader))
  }

  it('the examples as they ship (7.4, A to G): every load as drawn, its verdict and its notes, and with each of the scenario\'s own what-ifs the verdict and what changed', () => {
    const cards: Record<string, string[]> = {}
    for (const id of EXAMPLES) {
      const doc = loadSample(id)
      expect(doc, id).toBeTruthy()
      if (!doc) continue
      const graph = readFactory(doc)
      for (const scenario of scenariosOf(doc)) {
        const was = simulate(graph, scenario, { part: 'load' })
        // One piece of work, or a tour: Simulate's card says no verdict of it (10.3).
        if (was.totals.started < 2) continue
        const reader = readRun(was, graph)
        sameOffTheRecord(was, graph, reader, { scenario, whatIf: null }, `${id} / ${scenario.name}`)
        const lines = [verdictText(verdict(was, graph, reader)), ...notes(was, graph, false, reader)]
        for (const one of scenario.whatIfs ?? []) {
          const now = simulate(graph, scenario, { part: 'load', whatIf: one.id })
          const nowReader = readRun(now, graph)
          sameOffTheRecord(now, graph, nowReader, { scenario, whatIf: one }, `${id} / ${scenario.name} / ${one.name}`)
          lines.push(`What if ${one.name}: ${verdictText(verdict(now, graph, nowReader, was))} ${whatChanged(now, was, graph, { scenario, whatIf: one }) ?? ''}`.trim())
        }
        cards[`${id} / ${scenario.name}`] = lines
      }
    }
    // 7.4, "It keeps up": as drawn every example's verdict begins "Keeps up" or "All", but for the one whose name is
    // its verdict; and the reference's "A budget runs out", which the first build added and a later row answers.
    for (const [name, [first]] of Object.entries(cards)) {
      if (name.startsWith('review-bottleneck / ')) expect(first, name).toMatch(/^Falls behind at /)
      else if (name === 'agent-platform-2027 / A budget runs out') expect(first, name).toMatch(/^Most of the work fails: /)
      else expect(first, name).toMatch(/^(Keeps up|All [\d,]+ done in )/)
    }
    expect(cards).toMatchInlineSnapshot(`
      {
        "agent-platform-2027 / A budget runs out": [
          "Most of the work fails: 38 of 51 failed, most of them at Mail stream.",
          "1 still open at the end, for 8 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "agent-platform-2027 / A kill switch stops the swarm": [
          "All 40 done in 1.3 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "agent-platform-2027 / A thousand agents on a hundred computers": [
          "All 1,000 done in 2.4 h.",
          "What if A computer for each agent: All 1,000 done in 57 min. Now AWS Bedrock waits most.",
          "What if Sixteen agents: All 1,000 done in 13 h. Now Task board waits most.",
        ],
        "agent-platform-2027 / A working day": [
          "Keeps up.",
          "4 still open at the end, the oldest for 8 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "agent-platform-2027 / Every email, then in batches": [
          "Keeps up.",
          "1 still open at the end, for 1.2 min.",
          "Few pieces of work: different chances change this a good deal.",
          "What if In batches of twenty: Keeps up. Now nothing waits.",
          "What if The filter keeps half: Falls behind at Inbox: 3.1 an hour arrive there, 2.3 an hour leave. 3 flawed pieces of work escaped, was 1.",
          "What if Ten times the mail: Falls behind at Inbox: 13 an hour arrive there, 2.3 an hour leave. Lead time of the slow ones 6.6 h, was 1.3 h.",
        ],
        "agent-platform-2027 / Month-end close": [
          "All 40 done in 3.3 days.",
          "Few pieces of work: different chances change this a good deal.",
          "What if A second reviewer: All 40 done in 3 days. Lead time 1.3 days, was 2.2 days.",
          "What if Clients upload within the hour: All 40 done in 3 days. Lead time 1.3 days, was 2.2 days.",
          "What if Half the computers: All 40 done in 3.3 days. Nothing changes that can be measured. A piece of work spends 5.5 min of its 2.2 days at the shape this what-if changes.",
          "What if No human review: All 40 done in 2.5 days. No person sees the work any more: 4 flawed pieces of work escaped, was 1.",
        ],
        "ai-software-factory / A chat message becomes a release": [
          "Keeps up.",
          "2 still open at the end, the oldest for 38 min.",
          "Few pieces of work: different chances change this a good deal.",
          "What if Twice the work: Keeps up. Now Deploy pipeline, inside: Approval waits most.",
          "What if A slower model: Keeps up. Lead time of the slow ones 1.5 h, was 1.4 h.",
        ],
        "ai-software-factory / A working day": [
          "Keeps up.",
          "2 still open at the end, the oldest for 38 min.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "alarm-at-night / A working day": [
          "Keeps up.",
          "2 still open at the end, the oldest for 14 min.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "alarm-at-night / An alarm at 2 a.m.": [
          "All 30 done in 6.2 h.",
          "Few pieces of work: different chances change this a good deal.",
          "What if Nobody is on call at night: All 30 done in 11 h. Now Inbox waits most.",
          "What if Keeps its sandbox while it waits: All 30 done in 9.9 h. Lead time 5 h, was 3 h.",
        ],
        "dev-workflow / A working day": [
          "Keeps up.",
          "1 still open at the end, for 1 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "emails-filtered / A working day": [
          "Keeps up.",
          "6 still open at the end, the oldest for 19 min.",
        ],
        "emails-filtered / Every email, filtered, answered": [
          "Keeps up.",
          "6 still open at the end, the oldest for 19 min.",
          "What if In batches of twenty: Keeps up. Now nothing waits.",
          "What if The filter keeps half: Keeps up. 11 flawed pieces of work escaped, was 6.",
          "What if Free its place while it waits: Keeps up. Same lead time, 89% of the cost.",
        ],
        "review-bottleneck / A working day": [
          "Falls behind at Coding agents: 9 an hour arrive there, 5.6 an hour leave.",
          "44 still open at the end, the oldest for 6.6 h.",
          "Lead time counts only the 13 that finished.",
        ],
        "review-bottleneck / One pull request in a busy week": [
          "Falls behind at Reviewers: 4.6 an hour arrive there, 1.2 an hour leave.",
          "596 still open at the end, the oldest for 4.9 days.",
          "Lead time counts only the 108 that finished.",
          "What if Six reviewers: Falls behind at Coding agents: 8.1 an hour arrive there, 6.1 an hour leave. 12 flawed pieces of work escaped, was 5.",
          "What if Reviewer agents take the routine ones: Still falls behind at Reviewers: 67 a day arrive there, 25 a day leave. 12 flawed pieces of work escaped, was 5.",
          "What if Two agents at once: Falls behind at Coding agents: 6.6 an hour arrive there, 2.1 an hour leave. Now Coding agents waits most.",
          "What if Nothing goes to people first: Falls behind at Coding agents: 7.6 an hour arrive there, 6 an hour leave. 13 flawed pieces of work escaped, was 5.",
        ],
        "ticket-to-pull-request / A ticket becomes a merged pull request": [
          "Keeps up.",
          "7 still open at the end, the oldest for 19 h.",
          "Few pieces of work: different chances change this a good deal.",
          "What if Twice the tickets: Falls behind at Reviewer: 40 a day arrive there, 31 a day leave. Lead time 1 day, was 2.1 h.",
          "What if A second reviewer: Keeps up. Lead time 1.3 h, was 2.1 h.",
          "What if No human review: Keeps up. No person sees the work any more: 5 flawed pieces of work escaped, was 3.",
          "What if A slower model: Keeps up. Lead time 2.3 h, was 2.1 h.",
        ],
        "ticket-to-pull-request / A working day": [
          "Keeps up.",
          "4 still open at the end, the oldest for 22 min.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "whiteboard-workflow / A working day": [
          "Keeps up.",
          "1 still open at the end, for 19 min.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "workflow-3d / A working day": [
          "Keeps up.",
          "1 still open at the end, for 1 h.",
          "Few pieces of work: different chances change this a good deal.",
        ],
      }
    `)
  }, 60_000)

  it('what the snapshot above leaves out: the scenarios of A to G that send one piece of work or none, and the line to finish (H) as it ships, with its gaps', () => {
    // A scenario of one piece of work has its verdict under the card's "One piece of work" and in what the chat is
    // told (10.3); H is "made with gaps", and its working day is what a person sees before they close them.
    const cards: Record<string, string[]> = {}
    for (const id of [...EXAMPLES, 'line-to-finish']) {
      const doc = loadSample(id)
      expect(doc, id).toBeTruthy()
      if (!doc) continue
      const graph = readFactory(doc)
      for (const scenario of scenariosOf(doc)) {
        const was = simulate(graph, scenario, { part: 'load' })
        const load = was.totals.started >= 2
        // The loads of A to G are in the snapshot above.
        if (load && id !== 'line-to-finish') continue
        const reader = readRun(was, graph)
        sameOffTheRecord(was, graph, reader, { scenario, whatIf: null }, `${id} / ${scenario.name}`)
        const lines = [verdictText(verdict(was, graph, reader)), ...notes(was, graph, false, reader)]
        for (const one of scenario.whatIfs ?? []) {
          const now = simulate(graph, scenario, { part: 'load', whatIf: one.id })
          const nowReader = readRun(now, graph)
          sameOffTheRecord(now, graph, nowReader, { scenario, whatIf: one }, `${id} / ${scenario.name} / ${one.name}`)
          // What changed is said of a load: the card of one piece of work says its verdict alone (10.3).
          const changed = load ? (whatChanged(now, was, graph, { scenario, whatIf: one }) ?? '') : ''
          lines.push(`What if ${one.name}: ${verdictText(verdict(now, graph, nowReader, was))} ${changed}`.trim())
        }
        cards[`${id} / ${scenario.name}`] = lines
      }
    }
    // One piece of work that ends is "Done in …": never "All 1 done", and no note about luck or about what is open.
    for (const [name, [first, ...rest]] of Object.entries(cards)) {
      if (name.startsWith('line-to-finish / ') || first === 'Nothing arrives in this scenario.') continue
      expect(first, name).toMatch(/^Done in [\d.,]+ (s|min|h|days?)\.$/)
      for (const line of rest) expect(line, name).toMatch(/^What if .+: Done in [\d.,]+ (s|min|h|days?)\.$/)
    }
    expect(cards).toMatchInlineSnapshot(`
      {
        "agent-platform-2027 / A durable workflow survives a crash": [
          "Done in 1 day.",
        ],
        "agent-platform-2027 / An approval that waits over a weekend": [
          "Done in 2.6 days.",
          "What if Free its place while it waits: Done in 2.6 days.",
        ],
        "agent-platform-2027 / The platform, part by part": [
          "Nothing arrives in this scenario.",
        ],
        "agent-platform-2027 / What people see, what the agents did": [
          "Done in 11 min.",
        ],
        "ai-software-factory / A routine files its own task": [
          "Done in 0 s.",
        ],
        "emails-filtered / A reply that waits over the weekend": [
          "Done in 2.6 days.",
          "What if Free its place while it waits: Done in 2.6 days.",
        ],
        "line-to-finish / A working day": [
          "Keeps up, with little to spare: Reviewer is busy 88% of the time.",
          "4 still open at the end, the oldest for 22 min.",
          "Few pieces of work: different chances change this a good deal.",
        ],
        "review-bottleneck / A routine change, three reviewer agents": [
          "Done in 1.2 h.",
        ],
        "ticket-to-pull-request / …and CI goes red once": [
          "Done in 54 min.",
        ],
      }
    `)
  }, 60_000)
})

describe('pushSentence: after pushing the load (kept from the first wave; it names no key any more)', () => {
  it('absorbed: the busiest shape and how busy', () => {
    const now = runOf(line, { changes: reviewersAllHours }, twiceTheWork.changes)
    const busy = now.run.stations.reviewer.busy ?? 0
    expect(pushSentence(now.run, now.graph, 2, now.reader)).toBe(`Twice the work is absorbed: the busiest shape is Reviewer, busy ${Math.round(busy * 100)}% of the time.`)
    expect(pushSentence(now.run, now.graph, 4, now.reader)).toMatch(/^4 times the work is absorbed: the busiest shape is Reviewer, busy \d+% of the time\.$/)
    for (const factor of [2, 4, 64]) expect(pushSentence(now.run, now.graph, factor, now.reader)).not.toMatch(/Shift|\+7/)
  })

  it('not absorbed: the verdict, and that it is the first shape to fill up', () => {
    const now = runOf(line, {}, twiceTheWork.changes)
    const text = pushSentence(now.run, now.graph, 2, now.reader)
    expect(text).toBe(`${verdictText(verdict(now.run, now.graph, now.reader))} It is the first shape to fill up.`)
    expect(text).toMatch(/^Falls behind at Reviewer: [\d.]+ an hour arrive there, [\d.]+ an hour leave\. It is the first shape to fill up\.$/)
  })
})

describe('thingsToTry: the third table of 10.5, at most two, from the shape to change', () => {
  const tries = (ran: Ran, on: WhatIf | null = null, scenario = ran.scenario) => thingsToTry(ran.run, ran.graph, { scenario, whatIf: on })

  it('it has a limit and is busy over 85%: one more at once, on top of what is in force', () => {
    expect(week.run.stations.reviewer.busy).toBeGreaterThan(THRESHOLDS.busy)
    expect(tries(week)[0]).toEqual({ id: 'oneMore', label: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    const second = runOf(line, {}, secondReviewer.changes)
    expect(tries(second, secondReviewer)[0]).toEqual({ id: 'oneMore', label: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }] })
  })

  it('it is worked by a person and over half of the waiting at it is outside its hours: works all hours', () => {
    const row = week.run.stations.reviewer
    // A ticket arrives day and night, and the reviewer reads eight hours a day: most of the waiting is outside those hours.
    expect(row.waitedClosed).toBeGreaterThan(row.waited / 2)
    expect(tries(week)).toEqual([
      { id: 'oneMore', label: 'Try: one more at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      { id: 'allHours', label: 'Try: works all hours', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] },
    ])
    // A reviewer who already works all hours is not offered it; neither is a shape no person works at.
    const always = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] })
    expect(tries(always).map((one) => one.id)).not.toContain('allHours')
    expect(tries(batchWeek).map((one) => one.id)).not.toContain('allHours')
  })

  it('the waiting is read where the line is seen: an inbox, for the reviewer who serves it', () => {
    const inbox = batchLetsGo.run.stations.inbox
    const offered = tries(batchLetsGo, letsGo)
    // The line is in the inbox and the changes are the reviewer's: the first button says whose line it is.
    expect(offered[0]).toEqual({ id: 'oneMore', label: 'Try: one more at once', above: 'Reviewer takes what waits in Inbox.', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    expect(offered.map((one) => one.id)).toEqual(inbox.waitedClosed > inbox.waited / 2 ? ['oneMore', 'allHours'] : ['oneMore'])
    expect(offered.every((one) => one.changes.every((change) => 'node' in change.target && change.target.node === 'reviewer'))).toBe(true)
    expect(offered[1]?.above).toBeUndefined()
  })

  it('it makes a call that keeps its place while it asks a waiting place: let go, with the line above the button', () => {
    expect(tries(batchWeek)).toEqual([
      { id: 'oneMore', label: 'Try: one more at once', changes: [{ target: { node: 'step' }, set: { workers: 5 } }] },
      { id: 'letGo', label: 'Try: free its place while it waits', above: 'It keeps its place while it asks Inbox.', changes: [{ target: { edge: 'ask' }, set: { parks: true } }] },
    ])
    // A call that already lets go is not offered again.
    expect(tries(batchLetsGo, letsGo).map((one) => one.id)).not.toContain('letGo')
  })

  it('every one of them makes a what-if: each has its changes, and there are two at most', () => {
    const pushed = runOf(batch, {}, [{ target: { node: 'mails' }, set: { every: 300 } }])
    for (const ran of [week, batchWeek, batchLetsGo, keeps, pushed]) {
      const offered = tries(ran)
      expect(offered.length).toBeLessThanOrEqual(2)
      for (const one of offered) {
        expect(['oneMore', 'allHours', 'letGo']).toContain(one.id)
        expect(one.changes.length).toBeGreaterThan(0)
      }
    }
  })

  it('"Keep this load and try fixes" is no Try: when the card offers it is said beside them', () => {
    const now = runOf(line, {}, twiceTheWork.changes)
    const context = { scenario: week.scenario, whatIf: twiceTheWork }
    expect(thingsToTry(now.run, now.graph, context).map((one) => one.id)).toEqual(['oneMore', 'allHours'])
    expect(keepLoadOffered(now.run, now.graph, context)).toBe(true)
    // The same from the reader's list of pieces of work.
    expect(keepLoadOffered(now.run, now.graph, context, now.reader)).toBe(true)
    // No load what-if on the stage, or a load that is kept up with: not offered.
    expect(keepLoadOffered(week.run, week.graph, { scenario: week.scenario, whatIf: null })).toBe(false)
    expect(keepLoadOffered(week.run, week.graph, { scenario: week.scenario, whatIf: secondReviewer })).toBe(false)
    const absorbed = runOf(line, { changes: reviewersAllHours }, twiceTheWork.changes)
    expect(keepLoadOffered(absorbed.run, absorbed.graph, { scenario: absorbed.scenario, whatIf: twiceTheWork })).toBe(false)
  })

  it('nothing to try where nothing waits', () => {
    expect(tries(keeps)).toEqual([])
  })
})

describe('notes: the first two that apply', () => {
  it('work still open in a stream, then lead time counting only what finished when the run falls behind', () => {
    const { run, graph, reader } = week
    const oldest = Math.min(...reader.cases().filter((one) => one.fate === 'open').map((one) => one.born))
    const two = [`${run.totals.open} still open at the end, the oldest for ${formatSpan(run.ended - oldest)}.`, `Lead time counts only the ${run.totals.done} that finished.`]
    expect(notes(run, graph, false)).toEqual(two)
    // The same from the reader's list of pieces of work.
    expect(notes(run, graph, false, reader)).toEqual(two)
  })

  it('comparing two runs adds no note about luck', () => {
    const alone = notes(week.run, week.graph, false)
    expect(notes(week.run, week.graph, true)).toEqual(alone)
    expect(alone.join(' ')).not.toContain('may be luck')
  })

  it('few pieces of work under 100 started; one open piece is said without "the oldest"', () => {
    const day = runOf(line, { clock: { lasts: 8 * HOUR }, changes: reviewersAllHours })
    expect(day.run.totals.started).toBeLessThan(100)
    expect(notes(day.run, day.graph, false)).toContain('Few pieces of work: different chances change this a good deal.')
    // One ticket on Monday morning into a stream whose source sends nothing, and an agent that needs ten hours.
    const single = runOf(line, { clock: { lasts: 8 * HOUR }, starts: [{ at: { node: 'tickets' }, when: 0 }], changes: [{ target: { node: 'tickets' }, set: { every: 0 } }, { target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(single.run.totals).toMatchObject({ started: 1, open: 1 })
    expect(notes(single.run, single.graph, false)).toEqual(['1 still open at the end, for 8 h.'])
    // 100 or more started: no such note.
    expect(week.run.totals.started).toBeGreaterThanOrEqual(100)
    expect(notes(week.run, week.graph, false)).not.toContain('Few pieces of work: different chances change this a good deal.')
  })

  it('a run that keeps up with nothing open has no note', () => {
    const all = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 120 }], clock: { lasts: 0 }, changes: reviewersAllHours })
    expect(all.run.totals.open).toBe(0)
    expect(notes(all.run, all.graph, false)).toEqual([])
  })

  it('a run that outgrew a limit says which and on which day, and that note is never crowded out', () => {
    const graph = readFactory(line)
    const stream = scenarioOf({ load: 'stream', clock: { lasts: 5 * DAY } })
    const spans = simulate(graph, stream, { limits: { spans: 500 } })
    expect(spans.stopped).toBe('tooBig')
    // Work is open, and under 100 started: two notes come before it in the table's order. It has the second place.
    expect(spans.totals.open).toBeGreaterThan(0)
    expect(spans.totals.started).toBeLessThan(100)
    expect(notes(spans, graph, false)).toEqual([expect.stringMatching(/^\d+ still open at the end, the oldest for .+\.$/), 'Stopped at its limit of 500 spans, on day 1.'])
    const items = simulate(graph, stream, { limits: { items: 100 } })
    expect(notes(items, graph, false)[1]).toBe('Stopped at its limit of 100 pieces of work and calls, on day 1.')
    // A limit of the engine's own, on a later day.
    const moments = simulate(graph, stream, { limits: { events: 4000 } })
    expect(moments.stopped).toBe('tooBig')
    expect(moments.ended).toBeGreaterThan(DAY)
    expect(notes(moments, graph, false)[1]).toBe(`Stopped at its limit of 4,000 moments, on day ${Math.floor(moments.ended / DAY) + 1}.`)
  })

  it('a run that ended at the count of work under way at once says that count in its note', () => {
    const graph = readFactory(line)
    const piled = simulate(graph, scenarioOf({ load: 'stream', clock: { lasts: 5 * DAY } }), { limits: { alive: 2 } })
    expect(piled.stopped).toBe('tooBig')
    expect(notes(piled, graph, false)).toContain('Stopped at its limit of 2 pieces of work and calls under way at once, on day 1.')
  })

  it('and says with the count at which shape most of that work waits', () => {
    const graph = readFactory(line)
    const piled = simulate(graph, scenarioOf({ load: 'stream', clock: { lasts: 5 * DAY } }), { limits: { alive: 10 } })
    expect(notes(piled, graph, false)).toContain('Stopped at its limit of 10 pieces of work and calls under way at once, on day 1: most of them waiting at Reviewer (7).')
  })

  it('a run that ended at the count of held work says that count and the shape that held the most in its note', () => {
    const graph = readFactory(factoryDoc([{ id: 'in', role: 'source', every: 60 }, { id: 'pack', label: 'Pack', takes: 30, gathers: 50 }, { id: 'end' }], [{ id: 'e1', from: 'in', to: 'pack' }, { id: 'e2', from: 'pack', to: 'end' }]))
    const held = simulate(graph, scenarioOf({ load: 'stream', clock: { lasts: 5 * DAY } }), { limits: { held: 120 } })
    expect(held.stopped).toBe('tooBig')
    expect(notes(held, graph, false)).toContain('Stopped at its limit of 120 pieces of work held, on day 1: most of them at Pack (120).')
  })

  it('a run that ended at its working time says so in its note', () => {
    const graph = readFactory(line)
    const slow = simulate(graph, scenarioOf({ load: 'stream', clock: { lasts: 5 * DAY } }), { workingTime: { most: 10, spent: () => 11 } })
    expect(slow.stopped).toBe('tooBig')
    expect(notes(slow, graph, false)).toContain('Stopped on day 1: it takes more than 10 seconds to work out here.')
  })

  it('a run that a circle stopped says so in the engine\'s words, not "a limit"', () => {
    // Two shapes that hand the work to each other and take no time: the second piece of work never leaves the circle.
    const doc = factoryDoc(
      [{ id: 'src', label: 'New ticket', role: 'source', by: 'system' }, { id: 'a', label: 'A', by: 'code' }, { id: 'b', label: 'B', by: 'code' }],
      [{ id: 'in', from: 'src', to: 'a' }, { id: 'ab', from: 'a', to: 'b' }, { id: 'ba', from: 'b', to: 'a' }],
    )
    const round = runOf(doc, { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] })
    expect(round.run.stopped).toBe('tooBig')
    expect(round.run.marks.some((mark) => mark.say.includes('goes round in a circle without taking any time'))).toBe(true)
    const said = notes(round.run, round.graph, false, round.reader)
    expect(said[said.length - 1]).toBe(`Stopped on day ${Math.floor(round.run.ended / DAY) + 1}: a piece of work goes round in a circle without taking any time.`)
    expect(said.join(' ')).not.toContain('a limit')
  })

  it('a run worked out in light detail says so, when its record says how it was worked out', () => {
    const light = 'Worked out without each call, so models and tools never run short here.'
    const all = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 120 }], clock: { lasts: 0 }, changes: reviewersAllHours })
    expect(notes({ ...all.run, detail: 'light' }, all.graph, false)).toEqual([light])
    expect(notes({ ...all.run, detail: 'full' }, all.graph, false)).toEqual([])
    // It is the fourth of the five: where two come before it, they have the two places.
    expect(notes({ ...week.run, detail: 'light' }, week.graph, false)).toEqual(notes(week.run, week.graph, false))
    // A run the engine itself worked out in light detail says it.
    const graph = readFactory(line)
    const run = simulate(graph, scenarioOf({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 120 }], changes: reviewersAllHours }), { detail: 'light' })
    if (run.detail === 'light') expect(notes(run, graph, false)).toEqual([light])
  })
})

describe('what it may cost (5.5): the verdict of a run in 2 ms, of a week\'s run in 20 ms', () => {
  /** The quickest of a few goes, each on a copy of the record that nothing has read yet: the machine is shared. */
  const quickest = (ran: Ran, ask: (run: FactoryRun, graph: FactoryGraph, reader: RunReader) => void): number => {
    const unread = Array.from({ length: 7 }, () => {
      const run = { ...ran.run }
      const reader = readRun(run, ran.graph)
      // The list of pieces of work has a row of its own in 5.5: it is worked out before the clock starts.
      reader.cases()
      return { run, reader }
    })
    return quickestOf(unread.length, (go) => ask(unread[go].run, ran.graph, unread[go].reader))
  }
  const sentences = (run: FactoryRun, graph: FactoryGraph, reader: RunReader): void => {
    verdict(run, graph, reader)
    shapeToChange(run, graph, reader)
    thingsToTry(run, graph, { scenario: run.scenario, whatIf: null })
    notes(run, graph, false, reader)
  }

  it('a working day of the line', () => {
    const day = runOf(line, { clock: { lasts: 8 * HOUR } })
    expect(quickest(day, sentences)).toBeLessThan(2)
  })

  /** A week of the line with five times the work. */
  const heavyWeek = () => runOf(line, {}, [{ target: { node: 'tickets' }, set: { every: 240 } }])

  it('a week of five times the work starts over 1,500 pieces of work', () => {
    expect(heavyWeek().run.totals.started).toBeGreaterThan(1500)
  })

  itByTheClock('a week of the line, and a week of five times the work', () => {
    expect(quickest(week, sentences)).toBeLessThan(20)
    // Without a reader the notes read the pieces of work off the record: within the same budget.
    expect(quickest(week, (run, graph) => void notes(run, graph, false))).toBeLessThan(20)
    expect(quickest(heavyWeek(), sentences)).toBeLessThan(20)
  })
})
