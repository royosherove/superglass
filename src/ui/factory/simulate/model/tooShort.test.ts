import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR, scenario as scenarioOf } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import { THRESHOLDS } from '../../../../factory/findings'
import { constraintOf } from '../../../../factory/waits'
import { formatSpan } from '../../../../factory/words'
import { hasLoad, scenariosOf } from '../../../../model/factory'
import type { ArchDocument, Scenario, ScenarioChange } from '../../../../model/types'
import { loadSample, SAMPLES } from '../../../../samples'
import { scorecard } from './score'
import { keepLoadOffered, notes, shapeToChange, thingsToTry, verdict, verdictText, waitsMost } from './verdict'
import type { WhatIf } from './whatIf'

/**
 * The verdict "Too short to tell": a stream whose work takes longer
 * than the run can show. Where over half of what started is still open, nothing stood in line anywhere for a
 * minute, and the run is shorter than twice the typical lead time of what did finish, the verdict names no
 * shape. Every record here is made by the engine from a small factory of this file: an agent that takes seven
 * hours, with no limit, and a ticket every quarter of an hour.
 */

const connectors: ConnectorSpec[] = [
  { id: 'a', from: 'tickets', to: 'agent' },
  { id: 'b', from: 'agent', to: 'done' },
]

/** A source, an agent with no limit that takes seven hours to the minute, an end. */
function agentOf(agent: Partial<ShapeSpec> = {}): ArchDocument {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 900 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 0, takes: 7 * HOUR, varies: 0, ...agent },
      { id: 'done', label: 'Merged', by: 'system' },
    ],
    connectors,
  )
}

/**
 * One ticket in ten goes to a fix of ten minutes, unless another share and another time are said; the others to
 * the agent, for twenty hours. Nothing has a limit.
 */
function forkOf(quick: { share: number; takes: number } = { share: 0.1, takes: 600 }): ArchDocument {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 900 },
      { id: 'sort', label: 'Sort', by: 'system', takes: 0, outcomes: { quick: quick.share, long: 1 - quick.share } },
      { id: 'quick', label: 'Quick fix', by: 'agent', workers: 0, takes: quick.takes, varies: 0 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 0, takes: 20 * HOUR, varies: 0 },
      { id: 'done', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'a', from: 'tickets', to: 'sort' },
      { id: 'q', from: 'sort', to: 'quick', on: 'quick' },
      { id: 'l', from: 'sort', to: 'agent', on: 'long' },
      { id: 'b', from: 'quick', to: 'done' },
      { id: 'c', from: 'agent', to: 'done' },
    ],
  )
}

/** A stream for so long, from a Monday at 09:00, run 1. */
const stream = (lasts: number, more: Partial<Scenario> = {}): Scenario => scenarioOf({ name: 'A working day', load: 'stream', ...more, clock: { lasts } })

/** A load as the runtime runs it, with a what-if of the scenario on the stage when one is named. */
function ran(doc: ArchDocument, told: Scenario, whatIf: WhatIf | null = null) {
  const graph = readFactory(doc)
  const run = simulate(graph, told, whatIf ? { part: 'load', whatIf: whatIf.id, extra: { changes: whatIf.changes } } : { part: 'load' })
  const reader = readRun(run, graph)
  return { doc, graph, run, reader, told, whatIf, said: verdict(run, graph, reader) }
}

/** The three conditions of the rule, read off a run's totals. */
function conditions(run: ReturnType<typeof ran>['run']): { mostlyOpen: boolean; noLine: boolean; short: boolean } {
  const { totals } = run
  const typical = totals.leadTime?.typical ?? null
  return {
    mostlyOpen: totals.open > totals.started * THRESHOLDS.behindOpen,
    noLine: Object.values(run.stations).every((row) => row.longestWait < 60),
    short: typical !== null && run.ended < 2 * typical,
  }
}

const day = stream(8 * HOUR)
const tooShort = ran(agentOf(), day)

describe('"Too short to tell": the verdict of a stream whose work takes longer than the run can show', () => {
  it('says the two times of the run and where to change it, in a plain tone, and names no shape', () => {
    const { run, said } = tooShort
    // An agent of seven hours with no limit, a working day: what started in the first hour is all that finished.
    expect(conditions(run)).toEqual({ mostlyOpen: true, noLine: true, short: true })
    expect(run.totals.leadTime?.typical).toBe(7 * HOUR)
    expect(run.ended).toBe(8 * HOUR)
    expect(said).toEqual({ kind: 'tooShort', tone: 'plain', say: 'Too short to tell', more: 'work takes about 7 h here and the run lasts 8 h. Change "Runs for" under Load.' })
    expect(said.at).toBeUndefined()
    expect(verdictText(said)).toBe('Too short to tell: work takes about 7 h here and the run lasts 8 h. Change "Runs for" under Load.')
  })

  it('says the typical lead time of what did finish, whatever one piece of work took', () => {
    // The agent's time varies by half: the faster pieces of work are those that finished.
    const { run, said } = ran(agentOf({ varies: 0.5 }), day)
    const typical = run.totals.leadTime?.typical ?? 0
    expect(typical).toBeGreaterThan(4 * HOUR)
    expect(typical).toBeLessThan(7 * HOUR)
    expect(said.kind).toBe('tooShort')
    expect(said.more).toMatch(/^work takes about \d(\.\d)? h here and the run lasts 8 h\. /)
  })

  it('is not said where work stood in line: a limit at the agent, and the run falls behind there as before', () => {
    const { run, said } = ran(agentOf({ workers: 2 }), day)
    expect(conditions(run)).toEqual({ mostlyOpen: true, noLine: false, short: true })
    expect(said).toMatchObject({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Coding agent', at: 'agent' })
  })

  it('is not said where half of what started is done: a source that stops after two hours', () => {
    // Five hours of work, and nothing arrives after eleven: all of it is done by four, though the day is shorter than twice five hours.
    const told = stream(8 * HOUR, { changes: [{ target: { node: 'tickets' }, set: { every: 100 * HOUR }, from: 2 * HOUR }] })
    const { run, said } = ran(agentOf({ takes: 5 * HOUR }), told)
    expect(conditions(run)).toEqual({ mostlyOpen: false, noLine: true, short: true })
    expect(said.kind).toBe('keepsUp')
  })

  it('is not said where what did finish took a small part of the run: the row "Falls behind" stands as it was', () => {
    // Most of the work takes longer than the day and a few pieces ten minutes: the typical time of what finished says nothing of the rest.
    const { run, said } = ran(forkOf(), day)
    expect(conditions(run)).toEqual({ mostlyOpen: true, noLine: true, short: false })
    expect(said).toMatchObject({ kind: 'fallsBehind', at: 'agent' })
  })

  it('is said of a run shorter than twice the typical lead time, and not of one that lasts twice as long', () => {
    const shorter = ran(agentOf(), stream(13 * HOUR))
    expect(shorter.said.kind).toBe('tooShort')
    expect(shorter.said.more).toBe('work takes about 7 h here and the run lasts 13 h. Change "Runs for" under Load.')
    const twice = ran(agentOf(), stream(14 * HOUR))
    expect(twice.said.kind).toBe('keepsUp')
  })

  it('holds the number two by itself: with over half open at any length and no line anywhere, a run a little shorter than twice the typical lead time says it, and one of twice that time does not', () => {
    // Four tickets in ten take three hours and are all that finishes; the others take twenty, so over half of what
    // started is open however long the run lasts, and no limit lets a line form: only the third condition is left
    // to answer. (In the test above over half of what started is done after fourteen hours: the first says no there too.)
    const fork = forkOf({ share: 0.4, takes: 3 * HOUR })
    // Five hours and fifty-four minutes.
    const shorter = ran(fork, stream(354 * 60))
    expect(shorter.run.totals.leadTime?.typical).toBe(3 * HOUR)
    expect(conditions(shorter.run)).toEqual({ mostlyOpen: true, noLine: true, short: true })
    expect(verdictText(shorter.said)).toBe('Too short to tell: work takes about 3 h here and the run lasts 5.9 h. Change "Runs for" under Load.')
    // Six hours are twice three, not shorter than twice: the row "Falls behind" stands as it was.
    const twice = ran(fork, stream(6 * HOUR))
    expect(twice.run.totals.leadTime?.typical).toBe(3 * HOUR)
    expect(conditions(twice.run)).toEqual({ mostlyOpen: true, noLine: true, short: false })
    expect(twice.said).toMatchObject({ kind: 'fallsBehind', tone: 'warn', say: 'Falls behind at Coding agent', at: 'agent' })
  })

  it('goes by the typical lead time of what did finish and says that one, not the slow one', () => {
    // The agent's time varies by half, so of what finished the slow lead time is well over the typical one.
    const varied = agentOf({ varies: 0.5 })
    // A working day: the sentence says the typical time.
    const short = ran(varied, day)
    const took = short.run.totals.leadTime
    expect(formatSpan(took?.slow ?? 0)).not.toBe(formatSpan(took?.typical ?? 0))
    expect(short.said.more).toBe(`work takes about ${formatSpan(took?.typical ?? 0)} here and the run lasts 8 h. Change "Runs for" under Load.`)
    // Eleven hours: over twice the typical time and under twice the slow one, with over half still open and no line.
    const longer = ran(varied, stream(11 * HOUR))
    const lead = longer.run.totals.leadTime
    expect(2 * (lead?.typical ?? 0)).toBeLessThan(11 * HOUR)
    expect(2 * (lead?.slow ?? 0)).toBeGreaterThan(11 * HOUR)
    expect(conditions(longer.run)).toEqual({ mostlyOpen: true, noLine: true, short: false })
    expect(longer.said).toMatchObject({ kind: 'fallsBehind', say: 'Falls behind at Coding agent', at: 'agent' })
  })

  it('leaves "Nothing finished" its own row: with no lead time there is nothing to say work takes', () => {
    const { run, said } = ran(agentOf({ takes: 9 * HOUR }), day)
    expect(run.totals.leadTime).toBeNull()
    expect(said).toMatchObject({ kind: 'nothingFinished', tone: 'bad', at: 'agent' })
  })

  it('is a stream\'s: only what is listed says that the time was up', () => {
    const listed = scenarioOf({
      load: 'one',
      starts: [
        { at: { node: 'tickets' }, when: 0, count: 12 },
        { at: { node: 'tickets' }, when: 2 * HOUR, count: 30 },
      ],
      clock: { lasts: 8 * HOUR },
    })
    const { run, said } = ran(agentOf(), listed)
    expect(conditions(run)).toEqual({ mostlyOpen: true, noLine: true, short: true })
    expect(verdictText(said)).toBe('12 of 42 done when the time was up. 30 were still at Coding agent.')
  })
})

describe('what follows from it', () => {
  it('nothing waits, so the card offers nothing to try, names no shape to change, and offers the week', () => {
    const { doc, graph, run, reader, told } = tooShort
    expect(waitsMost(run)).toBeNull()
    expect(shapeToChange(run, graph, reader)).toBeNull()
    expect(thingsToTry(run, graph, { scenario: told, whatIf: null }, reader)).toEqual([])
    const card = scorecard({ run, graph, scenario: told, whatIf: null, compared: null, problems: [], reader, doc })
    expect(card.verdict).toEqual(tooShort.said)
    expect(card.tries).toEqual([])
    expect(card.rows.find((row) => row.id === 'waitsMost')).toMatchObject({ value: 'nothing waits' })
    expect(card.offers).toEqual([{ label: 'Run for a week', action: 'week' }])
    // The two notes of a run that leaves work open say how much the lead time stands on.
    expect(notes(run, graph, false, reader)).toEqual([`${run.totals.open} still open at the end, the oldest for 6.8 h.`, `Lead time counts only the ${run.totals.done} that finished.`])
    expect(card.notes).toEqual(notes(run, graph, false, reader))
  })

  it('offers no week to a run that lasts one already', () => {
    // Four days of work in a working week.
    const { doc, graph, run, reader, told, said } = ran(agentOf({ takes: 4 * DAY, every: 4 * HOUR }), stream(5 * DAY))
    expect(said.kind).toBe('tooShort')
    expect(said.more).toBe('work takes about 4 days here and the run lasts 5 days. Change "Runs for" under Load.')
    expect(scorecard({ run, graph, scenario: told, whatIf: null, compared: null, problems: [], reader, doc }).offers).toEqual([])
  })

  it('the rule that names the bottleneck names none for it (T4.1, row 7)', () => {
    const { graph, run, reader, said } = tooShort
    expect(constraintOf(run, graph, reader, said)).toMatchObject({ none: 'unknown', at: null })
  })

  it('a what-if that sends more work is too short to tell as well, and its load is not offered to keep', () => {
    const twice: WhatIf = { id: 'w', name: 'Twice the work', changes: [{ target: { node: 'tickets' }, set: { every: 450 } }] }
    const told: Scenario = { ...day, whatIfs: [twice] }
    const now = ran(agentOf(), told, twice)
    expect(now.run.totals.started).toBeGreaterThan(1.9 * tooShort.run.totals.started)
    expect(verdict(now.run, now.graph, now.reader, tooShort.run).kind).toBe('tooShort')
    expect(keepLoadOffered(now.run, now.graph, { scenario: told, whatIf: twice }, now.reader)).toBe(false)
    const card = scorecard({ run: now.run, graph: now.graph, scenario: told, whatIf: twice, compared: { ...tooShort.run, name: 'No what-if' }, problems: [], reader: now.reader, doc: now.doc })
    expect(card.offers).toEqual([{ label: 'Run for a week', action: 'week' }])
  })

  it('a run that falls behind is not "still" behind where the run it is compared with was too short to tell', () => {
    const two: WhatIf = { id: 'w', name: 'Two at once', changes: [{ target: { node: 'agent' }, set: { workers: 2 } }] }
    const told: Scenario = { ...day, whatIfs: [two] }
    const now = ran(agentOf(), told, two)
    // Compared with the run as drawn, whose card said "Too short to tell": the line is new.
    expect(verdict(now.run, now.graph, now.reader, tooShort.run)).toMatchObject({ kind: 'fallsBehind', say: 'Falls behind at Coding agent', at: 'agent' })
    // Compared with itself it is "still" behind there, as before.
    expect(verdict(now.run, now.graph, now.reader, now.run).say).toBe('Still falls behind at Coding agent')
  })
})

describe('the examples as they ship (built only if no verdict of theirs moves)', () => {
  it('no load of an example, with no what-if or with one of its own, is too short to tell on the luck it ships with', () => {
    const grounds: string[] = []
    const moved: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) continue
      const graph = readFactory(doc)
      for (const told of scenariosOf(doc)) {
        if (!hasLoad(told)) continue
        for (const whatIf of [null, ...(told.whatIfs ?? [])]) {
          const changes: ScenarioChange[] = whatIf ? whatIf.changes : []
          const run = simulate(graph, told, whatIf ? { part: 'load', whatIf: whatIf.id, extra: { changes } } : { part: 'load' })
          const where = `${id}, "${told.name}", ${whatIf ? whatIf.name : 'No what-if'}`
          grounds.push(where)
          if (verdict(run, graph, readRun(run, graph)).kind === 'tooShort') moved.push(where)
        }
      }
    }
    // Fifty grounds when the verdict was built; an example that gains a scenario or a what-if is tried with the rest.
    expect(grounds.length).toBeGreaterThanOrEqual(50)
    // The old way of building Superglass is meant to be too short to tell in a working day: one piece of work takes 7.7 hours there.
    expect(moved).toEqual(['built-the-old-way, "A working day", No what-if'])
  })
})
