import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, Scenario, ScenarioChange, StationId } from '../../model/types'
import { loadSample } from '../../samples/index'
import { countingList } from '../../testing/countingList'
import { readFactory, readRun, shiftsOf, simulate, usesOf, workersAt } from '../engine'
import type { FactoryGraph, RunReader, SimulateOptions } from '../engine'
import { askKeepsPlace, askLetsGo, heldByTimer, machineStarts, neverComes, twoFullInARow, waitForMachine, waitForParts, waitingPlace, waitInLine } from '../engine/testcases'
import type { WaitCase } from '../engine/testcases'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { findingsOf, THRESHOLDS } from '../findings'
import { verdict } from '../simulate'
import { waitingAt } from './chain'
import { cannotSay, constraintOf, KIND_WORDS, sayConstraint, sayFurtherOn, sayKind, sayPace } from './constraint'
import { lineAtReviewer } from './testkit'
import type { Constraint } from './types'

/**
 * Finding the bottleneck (ai-factory-toc.md, T4.1, T6.1 and T6.4): the rule row by row, on records the product's
 * engine makes, with Simulate's own verdict handed in; the six grounds of T4.1's table, each with its two trials;
 * the two cases of a join that holds work for its other parts; and every sentence, word for word.
 */

interface Read {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
  c: Constraint
  /** Simulate's verdict of the run: its kind and the shape it names, by name. */
  kind: string
  at: string | null
  /** A shape's name, as it is written on it. */
  name(id: StationId | null): string | null
  /** The shape with that name. */
  id(label: string): StationId
  says: string
}

function read(doc: ArchDocument, told: Scenario, opts: SimulateOptions = {}): Read {
  const graph = readFactory(doc)
  const run = simulate(graph, told, { part: 'load', ...opts })
  const reader = readRun(run, graph)
  const said = verdict(run, graph, reader, null)
  const c = constraintOf(run, graph, reader, said)
  const name = (id: StationId | null): string | null => (id === null ? null : (graph.stations.get(id)?.label ?? id))
  const id = (label: string): StationId => {
    const found = [...graph.stations.values()].find((station) => station.label === label)
    if (!found) throw new Error(`no shape is called ${label}`)
    return found.id
  }
  return { run, graph, reader, c, kind: said.kind, at: name(said.at ?? null), name, id, says: sayConstraint(c, run, graph) }
}

/** A scenario of an example as it ships, by its name. */
function shipped(sample: string, name: string): { doc: ArchDocument; told: Scenario } {
  const doc = loadSample(sample, CLASSIC_THEME)
  const told = doc ? scenariosOf(doc).find((one) => one.name === name) : undefined
  if (!doc || !told) throw new Error(`the example "${sample}" ships with the scenario "${name}"`)
  return { doc, told }
}

/** The changes of a what-if of the scenario, by its name. */
function whatIfOf(told: Scenario, name: string): ScenarioChange[] {
  const found = (told.whatIfs ?? []).find((one) => one.name === name)
  if (!found) throw new Error(`the scenario has no what-if "${name}"`)
  return found.changes
}

/** The scenario with one what-if more, made of a ground and what is tried on top of it; a later change of the same shape wins. */
function tried(told: Scenario, ground: readonly ScenarioChange[], more: readonly ScenarioChange[]): { told: Scenario; whatIf: string } {
  return { told: { ...told, whatIfs: [...(told.whatIfs ?? []), { id: 'trial', name: 'Trial', changes: [...ground, ...more] }] }, whatIf: 'trial' }
}

const fixture = (spec: WaitCase, told: Scenario = scenario(spec.scenario)): Read => read(factoryDoc(spec.shapes, spec.connectors, spec.inner), told)

/* ------------------------------------------------------ rows 1, 2 and 7: none */

describe('no bottleneck is said (T4.1, rows 1, 2 and 7)', () => {
  it('of the lead alone: one piece of work never stands behind other work', () => {
    const { doc, scenario: busy } = lineAtReviewer()
    const graph = readFactory(doc)
    const run = simulate(graph, busy, { part: 'lead' })
    const reader = readRun(run, graph)
    const c = constraintOf(run, graph, reader, verdict(run, graph, reader, null))
    expect(c).toEqual({ none: 'lead', at: null, seenAt: null, kind: null, rule: false, limits: 'leadTime', share: 0, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false })
    expect(sayConstraint(c, run, graph)).toBe('One piece of work shows what holds it, not what holds the factory back.')
    expect(sayKind(c, run, graph)).toBe('')
    expect(sayFurtherOn(c, graph)).toBe('')
    expect(sayPace(c, 'reviewer', graph, { key: 'Alt+Shift+5' })).toBeNull()
  })

  it('where nothing takes part, and where nothing arrives: the scenario sets the limit', () => {
    // A drawing in which nothing takes part: Simulate's own verdict says so.
    const graph = readFactory(factoryDoc([], []))
    const run = simulate(graph, scenario(), { part: 'load' })
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader, null)
    expect(said.kind).toBe('nothingTakesPart')
    const c = constraintOf(run, graph, reader, said)
    expect(c.none).toBe('nothing')
    expect(c.limits).toBe('leadTime')
    expect(sayConstraint(c, run, graph)).toBe('The scenario sets the limit, not the factory.')
    // The same row for the verdict "Nothing arrives in this scenario", whatever the drawing.
    const line = lineAtReviewer()
    const none = constraintOf(line.run, line.graph, line.reader, { kind: 'nothingArrives' })
    expect(none.none).toBe('nothing')
    expect(sayConstraint(none, line.run, line.graph)).toBe('The scenario sets the limit, not the factory.')
  })

  it('of a verdict the rule does not know: none is named, and nothing is said', () => {
    const { run, graph, reader } = lineAtReviewer()
    const c = constraintOf(run, graph, reader, { kind: 'somethingNew', at: 'reviewer' })
    expect(c.none).toBe('unknown')
    expect(c.at).toBeNull()
    expect(sayConstraint(c, run, graph)).toBe('')
    expect(sayKind(c, run, graph, 'short')).toBe('')
  })
})

/* -------------------------------------------- row 5: the run falls behind */

describe('a run that falls behind (T4.1, row 5)', () => {
  it('names the shape the line grows in front of: too few at once', () => {
    const { run, graph, reader } = lineAtReviewer()
    const said = verdict(run, graph, reader, null)
    expect(said).toMatchObject({ kind: 'fallsBehind', at: 'reviewer' })
    const c = constraintOf(run, graph, reader, said)
    expect(c).toMatchObject({ none: null, at: 'reviewer', seenAt: null, kind: 'tooFew', rule: false, limits: 'done', second: null, also: null, room: [] })
    // The line grew to the end: the worst moment is in the last minutes of the run (the end of the slice with the most waiting, of 120).
    expect(c.moment).toBeGreaterThan(4 * HOUR - 300)
    expect(c.moment).toBeLessThanOrEqual(4 * HOUR)
    expect(c.share).toBeGreaterThan(0.5)
    expect(c.closedShare).toBe(0)
    expect(sayConstraint(c, run, graph)).toBe('The bottleneck is Reviewer: too few at once. It is busy 100% of the time and its line still grows.')
    expect(sayKind(c, run, graph)).toBe('It is busy 100% of the time and its line still grows.')
    expect(sayKind(c, run, graph, 'named')).toBe('Reviewer is busy 100% of the time and its line still grows.')
    expect(sayKind(c, run, graph, 'short')).toBe('Too few at once.')
    expect(sayFurtherOn(c, graph)).toBe('What gets done is set at Reviewer.')
  })

  it('goes on toward done: of two full shapes in a row the longest line stands in front of the first, and the later one is the bottleneck', () => {
    const { c, kind, at, name, run, says } = fixture(twoFullInARow())
    // Simulate's verdict names the shape with the longest line; the row "Waits most" stays there.
    expect([kind, at]).toEqual(['fallsBehind', 'Coding agent'])
    expect(run.stations.first.longestLine).toBeGreaterThan(run.stations.second.longestLine)
    expect(name(c.at)).toBe('Reviewer')
    expect(name(c.second)).toBe('Coding agent')
    expect(c).toMatchObject({ none: null, seenAt: null, kind: 'tooFew', limits: 'done' })
    expect(says).toBe('The line is longest at Coding agent, where work waits to be started. What gets done is set further on, at Reviewer: too few at once.')
  })

  it('names who serves a waiting place, and says where the line is seen', () => {
    const { doc, told } = shipped('agent-platform-2027', 'Every email, then in batches')
    const { c, kind, at, name, says } = read(doc, tried(told, whatIfOf(told, 'Ten times the mail'), []).told, { whatIf: 'trial' })
    expect([kind, at]).toEqual(['fallsBehind', 'Inbox'])
    expect(name(c.at)).toBe('Reviewer')
    expect(name(c.seenAt)).toBe('Inbox')
    expect(c.kind).toBe('tooFew')
    expect(says).toBe('The bottleneck is Reviewer: too few at once. It is busy 100% of the time and its line still grows. Reviewer takes what waits in Inbox.')
  })

  it('asks the one reader also of work that has stood still for less than its minute: once more, with no bar', () => {
    // Tickets every five seconds for fifty seconds, and one reviewer who takes five minutes: when the run ends ten
    // stand in line, none of them for a minute. The reader tells no wait there at its usual bar and tells it with
    // none; the rule keeps no reading of its own of what that work waits for (T11, "One reader").
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 5 },
        { id: 'reviewer', label: 'Reviewer', role: 'work', by: 'person', workers: 1, takes: 300, hours: 'always' },
      ],
      [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
    )
    const { run, graph, reader, c, kind, at, says } = read(doc, scenario({ load: 'stream', clock: { lasts: 50 } }))
    expect([kind, at]).toEqual(['nothingFinished', 'Reviewer'])
    const there = (least?: number) => waitingAt(run, graph, reader, run.ended, least === undefined ? undefined : { least }).waits.filter((wait) => wait.at === 'reviewer')
    expect(there()).toEqual([])
    expect(there(0).map((wait) => [wait.cause, wait.line, wait.cases.length, wait.end])).toEqual([['full', true, 10, 'reviewer']])
    expect(c).toMatchObject({ none: null, at: 'reviewer', seenAt: null, kind: 'tooFew', limits: 'done', second: null })
    expect(says).toBe('The bottleneck is Reviewer: too few at once. It is busy 100% of the time and its line still grows.')
  })

  it('says "further on" only of a bottleneck that lies further on from the longest line: a second line after the bottleneck is no such case', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    // The luck it ships with: the rule moved on from Coding agents to Reviewers, and the sentence says so.
    const ships = read(doc, told)
    expect([ships.name(ships.c.at), ships.name(ships.c.second)]).toEqual(['Reviewers', 'Coding agents'])
    expect(ships.says).toBe('The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: too few at once.')
    // Run 49: the longer line of the two stood at Reviewers, which is AFTER Coding agents on the way to done. The
    // rule names Reviewers there (one more reviewer gets 25 done, was 22; one more
    // coding agent 22), and says it plainly: its own line is the longest.
    const { c, kind, at, name, run, graph, says } = read(doc, told, { seed: 49 })
    expect([kind, at]).toEqual(['fallsBehind', 'Coding agents'])
    expect([name(c.at), name(c.second), c.kind]).toEqual(['Reviewers', 'Coding agents', 'tooFew'])
    expect(run.stations[c.at ?? ''].longestLine).toBeGreaterThan(run.stations[c.second ?? ''].longestLine)
    expect(says).toBe('The bottleneck is Reviewers: too few at once. It is busy over 85% of the time since work first stood in line for it and its line still grows.')
    // A bottleneck at Coding agents with that longer line at Reviewers as its second line (what the rule answered
    // on this luck before that rule): nothing is "set further on" there, and the bottleneck is said plainly.
    const before: Constraint = { ...c, at: c.second, second: c.at }
    expect(sayConstraint(before, run, graph)).toBe('The bottleneck is Coding agents: too few at once. It is busy 85% of the time and its line still grows.')
  })

  /**
   * The rule against trials on other lucks than the one that ships (T4.1, "The only test is a trial").
   * For step (b) a shape is busy when it was busy over the bar of the time it was open since a line
   * first stood in front of it, and its line grew to the end when one or more wait in the last quarter; a shape
   * step (b) moved on to is "too few at once". On runs 1 to 200 the rule stayed at Coding agents on 95 before,
   * where one more reviewer got more done on 49 of them (by 3 or more on 26); now on 48, 14 and 2.
   */
  describe('holds against its trials on other lucks of "A working day"', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    const graph = readFactory(doc)
    const reviewers = [...graph.stations.values()].find((station) => station.label === 'Reviewers')
    const agents = [...graph.stations.values()].find((station) => station.label === 'Coding agents')
    if (!reviewers || !agents) throw new Error('the example has Reviewers and Coding agents')
    /** What gets done on that luck with one more at once at a shape. */
    const oneMore = (station: typeof reviewers, seed: number): number => {
      const more = tried(told, [], [{ target: { node: station.nodeId }, set: { workers: station.workers + 1 } }])
      return read(doc, more.told, { whatIf: more.whatIf, seed }).run.totals.done
    }

    it('run 10: the line stands at Coding agents, one more there gets less done, and the rule goes on to Reviewers: too few at once', () => {
      const base = read(doc, told, { seed: 10 })
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Coding agents'])
      expect([base.name(base.c.at), base.name(base.c.second)]).toEqual(['Reviewers', 'Coding agents'])
      expect(base.c).toMatchObject({ none: null, seenAt: null, kind: 'tooFew', rule: false, limits: 'done' })
      // The trials: 15 done; one more reviewer 20; one more coding agent 14.
      expect([base.run.totals.done, oneMore(reviewers, 10), oneMore(agents, 10)]).toEqual([15, 20, 14])
      // Reviewers is busy 70% of the whole day, and over the bar only since a line first stood in front of it:
      // the card has no figure, and the kind's sentence says the reading it was read from.
      expect(base.run.stations[reviewers.id].busy).toBeLessThan(THRESHOLDS.busy)
      expect(base.says).toBe('The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: too few at once.')
      expect(sayKind(base.c, base.run, base.graph)).toBe('It is busy over 85% of the time since work first stood in line for it and its line still grows.')
      expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('Reviewers is busy over 85% of the time since work first stood in line for it and its line still grows.')
      expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('Too few at once.')
      expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Reviewers.')
    })

    it('run 4: one more reviewer gets 28 done, was 20, one more coding agent 21: Reviewers, busy over the bar of the whole day', () => {
      const base = read(doc, told, { seed: 4 })
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Coding agents'])
      expect([base.name(base.c.at), base.name(base.c.second), base.c.kind]).toEqual(['Reviewers', 'Coding agents', 'tooFew'])
      expect([base.run.totals.done, oneMore(reviewers, 4), oneMore(agents, 4)]).toEqual([20, 28, 21])
      // One or more wait in the last quarter and the line was longer before (0.1, 6.4, 12.3 and 9.9 waiting in the
      // four quarters of the day): it stands to the end of the run, it does not grow.
      expect(base.says).toBe('The bottleneck is Reviewers: too few at once. It is busy 85% of the time and its line stands to the end of the run.')
    })

    it('run 11: the rule stays at Coding agents where its own trial gains more (24 done, was 19; one more reviewer 21)', () => {
      const base = read(doc, told, { seed: 11 })
      expect([base.name(base.c.at), base.name(base.c.second), base.c.kind]).toEqual(['Coding agents', 'Reviewers', 'tooFew'])
      expect([base.run.totals.done, oneMore(reviewers, 11), oneMore(agents, 11)]).toEqual([19, 21, 24])
      expect(base.says).toBe('The bottleneck is Coding agents: too few at once. It is busy 91% of the time and its line still grows.')
    })

    it('runs 1 to 40: the other trial gains 3 or more than the trial of the shape the rule names on run 20 alone', () => {
      // Before that rule: on runs 4, 10, 15, 20 and 36.
      const clear: number[] = []
      for (let seed = 1; seed <= 40; seed++) {
        const base = read(doc, told, { seed })
        if (base.c.none !== null || base.c.at === null) continue
        const own = oneMore(base.c.at === reviewers.id ? reviewers : agents, seed)
        const other = oneMore(base.c.at === reviewers.id ? agents : reviewers, seed)
        if (other - own >= 3) clear.push(seed)
      }
      expect(clear).toEqual([20])
    })
  })

  it('says the figure the kind was read from: busy since work first reached the shape, where the whole run\'s figure is under the bar', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    const { c, name, run, graph } = read(doc, told)
    // Reviewers is busy 83% of the working day and all of it once work arrives: the kind
    // is "too few at once", and "busy 83% of the time" beside it would say the opposite.
    expect([name(c.at), c.kind]).toEqual(['Reviewers', 'tooFew'])
    expect(run.stations[c.at ?? ''].busy).toBeLessThan(THRESHOLDS.busy)
    expect(sayKind(c, run, graph)).toBe('It is busy over 85% of the time since work first reached it and its line still grows.')
    expect(sayKind(c, run, graph, 'named')).toBe('Reviewers is busy over 85% of the time since work first reached it and its line still grows.')
    expect(sayKind({ ...c, none: 'keepsUp', limits: 'leadTime' }, run, graph)).toBe('It is busy over 85% of the time since work first reached it.')
  })

  it('says that a line stands to the end of the run where it was longer before the last quarter, and that it still grows where the last quarter is its longest', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    /** How many waited at the shape the rule names in each quarter of the day, to one place. */
    const quarters = (base: Read): number[] => base.reader.series('waiting', base.c.at ?? '', 4).map((waiting) => Number(waiting.toFixed(1)))
    // Run 4: one or more wait at Reviewers in the last quarter, and more waited in the quarter before.
    const four = read(doc, told, { seed: 4 })
    expect([four.name(four.c.at), four.c.kind, four.c.limits]).toEqual(['Reviewers', 'tooFew', 'done'])
    expect(quarters(four)).toEqual([0.1, 6.4, 12.3, 9.9])
    expect(sayKind(four.c, four.run, four.graph)).toBe('It is busy 85% of the time and its line stands to the end of the run.')
    expect(sayKind(four.c, four.run, four.graph, 'named')).toBe('Reviewers is busy 85% of the time and its line stands to the end of the run.')
    // The plate says nothing of the line; where the run keeps up no line is said at all, as before.
    expect(sayKind(four.c, four.run, four.graph, 'short')).toBe('Too few at once.')
    expect(sayKind({ ...four.c, none: 'keepsUp', limits: 'leadTime' }, four.run, four.graph)).toBe('It is busy 85% of the time.')
    // A record with no spans cannot say how its line went: the sentence stays as it was.
    expect(sayKind(four.c, { ...four.run, spans: [] }, four.graph)).toBe('It is busy 85% of the time and its line still grows.')
    // With each of the two readings of "busy": run 7 (since work first reached it), run 15 (since work first stood in line for it).
    const seven = read(doc, told, { seed: 7 })
    expect(quarters(seven)).toEqual([0, 2, 1.5, 1.1])
    expect(sayKind(seven.c, seven.run, seven.graph)).toBe('It is busy over 85% of the time since work first reached it and its line stands to the end of the run.')
    const fifteen = read(doc, told, { seed: 15 })
    expect(quarters(fifteen)).toEqual([0, 0.8, 9, 8])
    expect(sayKind(fifteen.c, fifteen.run, fifteen.graph, 'named')).toBe('Reviewers is busy over 85% of the time since work first stood in line for it and its line stands to the end of the run.')
    // Run 11: the last quarter of the line at Coding agents is its longest, and it still grows.
    const eleven = read(doc, told, { seed: 11 })
    expect(eleven.name(eleven.c.at)).toBe('Coding agents')
    expect(quarters(eleven)[3]).toBeGreaterThan(Math.max(...quarters(eleven).slice(0, 3)))
    expect(sayKind(eleven.c, eleven.run, eleven.graph)).toBe('It is busy 91% of the time and its line still grows.')
    // Of runs 1 to 40 the line stands and does not grow on four.
    const stands: number[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const base = read(doc, told, { seed })
      if (sayKind(base.c, base.run, base.graph).endsWith('and its line stands to the end of the run.')) stands.push(seed)
    }
    expect(stands).toEqual([4, 7, 15, 36])
  })

  it('a burst whose figure rounds up to the bar is said as under it', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    const { c, name, run, says } = read(doc, told, { seed: 70 })
    expect([name(c.at), c.kind]).toEqual(['Coding agents', 'burst'])
    const busy = run.stations[c.at ?? ''].busy ?? 0
    expect(busy).toBeGreaterThanOrEqual(0.845)
    expect(busy).toBeLessThan(THRESHOLDS.busy)
    expect(says).toBe('The bottleneck is Coding agents: a burst. 21 stood in line there at once, though it is busy just under 85% of the time.')
  })

  /**
   * A factory that falls behind for want of machines (the second check's three drawings):
   * tasks to an agent that uses computers, for two hours. The line stands in front of Agent, whose places are kept
   * by work held for a computer: one more place there gets nothing more done, one more computer does. Step (b)
   * names nothing, and the hold is followed to the shape that lends the machines, which is busy all of the time.
   */
  describe('falls behind for want of machines: the shape that lends them is the bottleneck, seen at the shape that uses them', () => {
    const drawing = (places: number, units: number, every: number): ArchDocument =>
      factoryDoc(
        [
          { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task', every },
          { id: 'agent', label: 'Agent', by: 'agent', workers: places, takes: 100 },
          { id: 'pool', label: 'Computers', by: 'system', workers: units },
          { id: 'out', label: 'Done', by: 'system' },
        ],
        [
          { id: 'a', from: 'src', to: 'agent' },
          { id: 'u', from: 'agent', to: 'pool', role: 'uses' },
          { id: 'b', from: 'agent', to: 'out' },
        ],
      )
    const twoHours = scenario({ load: 'stream', clock: { lasts: 2 * HOUR } })
    /** What gets done with that many at once at a shape. */
    const withAtOnce = (doc: ArchDocument, node: string, workers: number): number => {
      const more = tried(twoHours, [], [{ target: { node }, set: { workers } }])
      return read(doc, more.told, { whatIf: more.whatIf }).run.totals.done
    }

    it.each([
      { places: 3, units: 1, every: 60, done: 72, morePlaces: 72, moreComputers: 120 },
      { places: 6, units: 2, every: 40, done: 144, morePlaces: 144, moreComputers: 179 },
      { places: 10, units: 4, every: 20, done: 286, morePlaces: 286, moreComputers: 357 },
    ])('$places places on $units computers, a task every $every s: $done done, one more place $morePlaces, one more computer $moreComputers', ({ places, units, every, done, morePlaces, moreComputers }) => {
      const doc = drawing(places, units, every)
      const base = read(doc, twoHours)
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Agent'])
      // The agent's places are under half busy, and the computers are busy all of the time.
      expect(base.run.stations.agent.busy).toBeLessThan(0.5)
      expect(base.run.stations.pool.busy).toBeGreaterThan(0.99)
      // The one reader, with no bar: work that keeps a place at Agent is held for a machine, and its chain ends at Computers.
      const held = waitingAt(base.run, base.graph, base.reader, base.run.ended, { least: 0 }).waits.filter((wait) => wait.at === 'agent' && wait.cause === 'machine')
      expect([...new Set(held.map((wait) => wait.end))]).toEqual(['pool'])
      expect(base.c).toMatchObject({ none: null, at: 'pool', seenAt: 'agent', kind: 'tooFew', rule: false, limits: 'done', second: null, also: null })
      // The trials: one more at once at Agent gets nothing more done, one more computer does.
      expect([base.run.totals.done, withAtOnce(doc, 'agent', places + 1), withAtOnce(doc, 'pool', units + 1)]).toEqual([done, morePlaces, moreComputers])
      expect(base.says).toBe('The bottleneck is Computers: too few at once. It is busy 100% of the time and its line still grows.')
      expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('Computers is busy 100% of the time and its line still grows.')
      expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('Too few at once.')
      expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Computers.')
    })

    it('where no place is kept by work held for a machine the line is the shape\'s own: a computer for every place', () => {
      const base = read(drawing(3, 3, 20), twoHours)
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Agent'])
      expect(waitingAt(base.run, base.graph, base.reader, base.run.ended, { least: 0 }).waits.filter((wait) => wait.cause === 'machine')).toEqual([])
      expect(base.c).toMatchObject({ none: null, at: 'agent', seenAt: null, kind: 'tooFew', limits: 'done', second: null })
      expect(base.says).toBe('The bottleneck is Agent: too few at once. It is busy 100% of the time and its line still grows.')
    })

    /** Agent, which uses Computers, with a waiting place in front of it or a shape before it. */
    const round = (places: number, units: number, every: number, more: { inbox?: true; prep?: { workers: number; takes: number } }): ArchDocument => {
      const first: ShapeSpec[] = more.inbox ? [{ id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' }] : more.prep ? [{ id: 'prep', label: 'Prep', by: 'agent', workers: more.prep.workers, takes: more.prep.takes }] : []
      const ways: ConnectorSpec[] = more.inbox
        ? [
            { id: 'a0', from: 'src', to: 'inbox' },
            { id: 'a', from: 'inbox', to: 'agent' },
          ]
        : more.prep
          ? [
              { id: 'a', from: 'src', to: 'prep' },
              { id: 'p', from: 'prep', to: 'agent' },
            ]
          : [{ id: 'a', from: 'src', to: 'agent' }]
      return factoryDoc(
        [
          { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task', every },
          ...first,
          { id: 'agent', label: 'Agent', by: 'agent', workers: places, takes: 100 },
          { id: 'pool', label: 'Computers', by: 'system', workers: units },
          { id: 'out', label: 'Done', by: 'system' },
        ],
        [...ways, { id: 'u', from: 'agent', to: 'pool', role: 'uses' }, { id: 'b', from: 'agent', to: 'out' }],
      )
    }
    /** How many at Agent are held for a machine at a moment, as the one reader tells it with no bar. */
    const heldAt = (base: Read, time: number): number =>
      waitingAt(base.run, base.graph, base.reader, time, { least: 0 })
        .waits.filter((wait) => wait.at === 'agent' && wait.cause === 'machine')
        .reduce((count, wait) => count + wait.cases.length, 0)
    /** How many waited at a shape in each quarter of the run, to one place. */
    const quarters = (base: Read, at: string): number[] => base.reader.series('waiting', at, 4).map((waiting) => Number(waiting.toFixed(1)))
    /** The findings a bottleneck adds to the eight, each as "code: sentence". */
    const added = (base: Read): string[] =>
      findingsOf(base.run, base.graph, base.reader, { constraint: base.c })
        .slice(findingsOf(base.run, base.graph, base.reader).length)
        .map((finding) => `${finding.code}: ${finding.say}`)

    it.each([
      { places: 3, units: 2, every: 20, done: 144, morePlaces: 144, moreComputers: 215 },
      { places: 2, units: 1, every: 60, done: 72, morePlaces: 72, moreComputers: 120 },
    ])(
      'every computer comes free at the moment the run ends: the hold is read once more at the start of the run\'s last 120th: $places places on $units, a task every $every s',
      ({ places, units, every, done, morePlaces, moreComputers }) => {
        const doc = drawing(places, units, every)
        const base = read(doc, twoHours)
        expect([base.kind, base.at]).toEqual(['fallsBehind', 'Agent'])
        // Times that do not vary and divide the run evenly: nobody is held for a machine at the very end, one is just before it.
        expect([heldAt(base, base.run.ended), heldAt(base, base.run.ended - base.run.ended / 120)]).toEqual([0, 1])
        expect(base.c).toMatchObject({ none: null, at: 'pool', seenAt: 'agent', kind: 'tooFew', rule: false, limits: 'done', second: null })
        expect([base.run.totals.done, withAtOnce(doc, 'agent', places + 1), withAtOnce(doc, 'pool', units + 1)]).toEqual([done, morePlaces, moreComputers])
        // Never "The bottleneck is Agent: a burst. 216 stood in line there at once, though it is busy 67% of the time."
        expect(base.says).toBe('The bottleneck is Computers: too few at once. It is busy 100% of the time and its line still grows.')
        expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Computers.')
      },
    )

    it('a waiting place in front of the shape that uses the machines: the line that grows there is the bottleneck\'s, and the sentence says that it grows', () => {
      const doc = round(3, 1, 60, { inbox: true })
      const base = read(doc, twoHours)
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Inbox'])
      expect(base.c).toMatchObject({ none: null, at: 'pool', seenAt: 'agent', kind: 'tooFew', limits: 'done', second: null })
      // What is held for a machine at Agent is as many as the places it keeps, whatever arrives; the line in front
      // of them, in Inbox, grew in every quarter.
      expect([quarters(base, 'agent'), quarters(base, 'inbox')]).toEqual([
        [2, 2, 2, 2],
        [5, 17, 29, 41],
      ])
      expect(base.says).toBe('The bottleneck is Computers: too few at once. It is busy 100% of the time and its line still grows.')
      expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('Computers is busy 100% of the time and its line still grows.')
      expect([base.run.totals.done, withAtOnce(doc, 'agent', 4), withAtOnce(doc, 'pool', 2)]).toEqual([72, 72, 120])
      // And where every computer comes free at the moment the run ends: 3 places on 2 computers, a task every 20 s.
      const even = read(round(3, 2, 20, { inbox: true }), twoHours)
      expect([even.at, even.c.at, even.c.seenAt, even.c.kind]).toEqual(['Inbox', 'pool', 'agent', 'tooFew'])
      expect([quarters(even, 'agent'), quarters(even, 'inbox')]).toEqual([
        [1, 1, 1, 1],
        [26.5, 80.5, 134.5, 188.5],
      ])
      expect(even.says).toBe('The bottleneck is Computers: too few at once. It is busy 100% of the time and its line still grows.')
    })

    it('names a second line beside the shape that lends the machines: another shape whose line grew to the end of the run (T4.1)', () => {
      // A task every 30 s; Prep 1 at once, 45 s; Agent 3 places on 1 computer: the verdict names Agent.
      const doc = round(3, 1, 30, { prep: { workers: 1, takes: 45 } })
      const base = read(doc, twoHours)
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Agent'])
      expect(base.c).toMatchObject({ none: null, at: 'pool', seenAt: 'agent', kind: 'tooFew', limits: 'done', second: 'prep', room: [] })
      expect(quarters(base, 'prep')).toEqual([11, 31, 51, 71])
      expect(base.says).toBe('The bottleneck is Computers: too few at once. It is busy 99% of the time and its line still grows.')
      expect(added(base)).toEqual(['secondLine: A second line grows at Prep: 80 in line at the end.', 'hourWorth: The factory got 36 tasks done for each hour Computers was open.'])
      expect([base.run.totals.done, withAtOnce(doc, 'prep', 2), withAtOnce(doc, 'agent', 4), withAtOnce(doc, 'pool', 2)]).toEqual([71, 71, 71, 142])
    })

    it.each([
      { every: 20, prep: { workers: 2, takes: 60 }, places: 4, units: 2, line: 119, hour: 71, done: 142, moreComputers: 212 },
      { every: 30, prep: { workers: 1, takes: 40 }, places: 6, units: 2, line: 60, hour: 71, done: 142, moreComputers: 177 },
    ])(
      'two full shapes in a row, the later one full for want of machines: what gets done is set by the later one (T4.1, row 5 b): $places places on $units behind Prep, a task every $every s',
      ({ every, prep, places, units, line, hour, done, moreComputers }) => {
        const doc = round(places, units, every, { prep })
        const base = read(doc, twoHours)
        // The longest line stands in front of the first of the two, and the verdict names it.
        expect([base.kind, base.at]).toEqual(['fallsBehind', 'Prep'])
        // Agent's places are under half busy: they are kept by work held for a computer, and its own line grew to the end.
        expect(base.run.stations.agent.busy).toBeLessThan(0.5)
        expect(heldAt(base, base.run.ended)).toBeGreaterThan(0)
        expect(base.c).toMatchObject({ none: null, at: 'pool', seenAt: 'agent', kind: 'tooFew', rule: false, limits: 'done', second: 'prep', room: [] })
        // The trials: one more at once at Prep and one more place at Agent get nothing more done, one more computer does.
        expect([base.run.totals.done, withAtOnce(doc, 'prep', prep.workers + 1), withAtOnce(doc, 'agent', places + 1), withAtOnce(doc, 'pool', units + 1)]).toEqual([done, done, done, moreComputers])
        expect(base.says).toBe('The bottleneck is Computers: too few at once. It is busy 99% of the time and its line still grows.')
        expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Computers.')
        // Prep is the second line, and Agent is never said to have room.
        expect(added(base)).toEqual([`secondLine: A second line grows at Prep: ${line} in line at the end.`, `hourWorth: The factory got ${hour} tasks done for each hour Computers was open.`])
      },
    )

    it('a shape further on that is not held for machines is not full: the first of the two stays the bottleneck', () => {
      // A computer for every place; and two computers for four places, busy 82% of the time.
      for (const [places, units, prepTakes, done, morePrep] of [
        [3, 3, 45, 157, 213],
        [4, 2, 60, 118, 142],
      ] as const) {
        const doc = round(places, units, 30, { prep: { workers: 1, takes: prepTakes } })
        const base = read(doc, twoHours)
        expect([base.kind, base.at]).toEqual(['fallsBehind', 'Prep'])
        expect(base.c).toMatchObject({ none: null, at: 'prep', seenAt: null, kind: 'tooFew', limits: 'done', second: null })
        expect([base.run.totals.done, withAtOnce(doc, 'prep', 2), withAtOnce(doc, 'agent', places + 1), withAtOnce(doc, 'pool', units + 1)]).toEqual([done, morePrep, done, done])
        expect(base.says).toBe('The bottleneck is Prep: too few at once. It is busy 100% of the time and its line still grows.')
      }
    })
  })

  /**
   * The six grounds of T4.1's table, on "Review becomes the bottleneck", the busy week, the luck it ships with:
   * the shape the verdict names, the shape the rule names, and the two trials, one more at once on top of the
   * number in force at Reviewers and at Coding agents. The figures are the engine's on the example as it ships,
   * and they are the table's.
   */
  describe('the six grounds of T4.1, rule against trial', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const graph = readFactory(doc)
    const reviewers = [...graph.stations.values()].find((station) => station.label === 'Reviewers')
    const agents = [...graph.stations.values()].find((station) => station.label === 'Coding agents')
    if (!reviewers || !agents) throw new Error('the example has Reviewers and Coding agents')
    const allHours: ScenarioChange = { target: { node: reviewers.nodeId }, set: { hours: 'always' } }

    const grounds: Array<{
      ground: string
      changes: ScenarioChange[]
      done: number
      verdictAt: string
      at: string
      kind: Constraint['kind']
      second: string
      oneMoreReviewer: number
      oneMoreAgent: number
      says: string
    }> = [
      { ground: 'As drawn', changes: [], done: 108, verdictAt: 'Reviewers', at: 'Reviewers', kind: 'hours', second: 'Coding agents', oneMoreReviewer: 149, oneMoreAgent: 107, says: 'The bottleneck is Reviewers. Its hours first: 72% of the waiting for it fell outside them.' },
      {
        ground: 'Six reviewers',
        changes: whatIfOf(told, 'Six reviewers'),
        done: 318,
        verdictAt: 'Coding agents',
        at: 'Reviewers',
        kind: 'hours',
        second: 'Coding agents',
        oneMoreReviewer: 354,
        oneMoreAgent: 318,
        says: 'The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: its hours first.',
      },
      {
        ground: 'Two agents at once',
        changes: whatIfOf(told, 'Two agents at once'),
        done: 97,
        verdictAt: 'Coding agents',
        at: 'Reviewers',
        kind: 'hours',
        second: 'Coding agents',
        oneMoreReviewer: 117,
        oneMoreAgent: 101,
        says: 'The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: its hours first.',
      },
      {
        ground: 'Reviewers: works all hours',
        changes: [allHours],
        done: 308,
        verdictAt: 'Coding agents',
        at: 'Reviewers',
        kind: 'tooFew',
        second: 'Coding agents',
        oneMoreReviewer: 430,
        oneMoreAgent: 302,
        says: 'The line is longest at Coding agents, where work waits to be started. What gets done is set further on, at Reviewers: too few at once.',
      },
      {
        ground: 'Reviewer agents take the routine ones',
        changes: whatIfOf(told, 'Reviewer agents take the routine ones'),
        done: 306,
        verdictAt: 'Reviewers',
        at: 'Reviewers',
        kind: 'hours',
        second: 'Coding agents',
        oneMoreReviewer: 365,
        oneMoreAgent: 345,
        says: 'The bottleneck is Reviewers. Its hours first: 72% of the waiting for it fell outside them.',
      },
      {
        ground: 'Nothing goes to people first',
        changes: whatIfOf(told, 'Nothing goes to people first'),
        done: 433,
        verdictAt: 'Coding agents',
        at: 'Coding agents',
        kind: 'tooFew',
        second: 'Reviewers',
        oneMoreReviewer: 480,
        oneMoreAgent: 498,
        says: 'The bottleneck is Coding agents: too few at once. It is busy 99% of the time and its line still grows.',
      },
    ]

    for (const row of grounds) {
      it(`${row.ground} (${row.done} done): the verdict falls behind at ${row.verdictAt}, the rule names ${row.at}`, () => {
        const on = tried(told, row.changes, [])
        const base = read(doc, on.told, { whatIf: on.whatIf })
        expect(base.run.totals.done).toBe(row.done)
        expect([base.kind, base.at]).toEqual(['fallsBehind', row.verdictAt])
        expect(base.name(base.c.at)).toBe(row.at)
        expect(base.name(base.c.second)).toBe(row.second)
        expect(base.c).toMatchObject({ none: null, seenAt: null, kind: row.kind, rule: false, limits: 'done' })
        expect(base.says).toBe(row.says)
        // The trials: one more at once on top of the number in force.
        const oneMore = (station: typeof reviewers): number => {
          const now = workersAt(station, shiftsOf(station, base.run), 0)
          const more = tried(told, row.changes, [{ target: { node: station.nodeId }, set: { workers: now + 1 } }])
          return read(doc, more.told, { whatIf: more.whatIf }).run.totals.done
        }
        expect(oneMore(reviewers)).toBe(row.oneMoreReviewer)
        expect(oneMore(agents)).toBe(row.oneMoreAgent)
        // More at the shape the rule names gets more done, on every ground.
        expect(row.at === 'Reviewers' ? row.oneMoreReviewer : row.oneMoreAgent).toBeGreaterThan(row.done)
      })
    }

    it('says that the hours come first where over half of the waiting fell outside them: never "a rule, not a shortage" before a trial has shown it', () => {
      const base = read(doc, told)
      expect(base.c.closedShare).toBeGreaterThan(0.7)
      expect(base.c.rule).toBe(false)
      expect(sayKind(base.c, base.run, base.graph)).toBe('Its hours first: 72% of the waiting for it fell outside them.')
      expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('Its hours first: 72% of the waiting for Reviewers fell outside them.')
      expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('Its hours first.')
      // Once a trial showed that one more at once there gains nothing.
      expect(sayConstraint(base.c, base.run, base.graph, { rule: true })).toBe('The bottleneck is Reviewers. A rule, not a shortage: 72% of the waiting for it fell outside its hours.')
      // A trial in which both gained.
      expect(sayConstraint(base.c, base.run, base.graph, { both: agents.id })).toBe('Two ways through this drawing, each with its own: Reviewers and Coding agents.')
      expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Reviewers.')
      // After it on the way to done, a shape with a limit that is busy under a third has room.
      expect(base.c.room.map(base.name)).toEqual(['Merge queue'])
      // The line only grew: the worst moment is the end of the week.
      expect(base.c.moment).toBe(base.run.ended)
      // Somebody set the reviewers' number.
      expect(base.c.usual).toBe(false)
    })

    it('counts how busy a shape further on was from the moment work first reached it: a working day', () => {
      const day = shipped('review-bottleneck', 'A working day')
      const base = read(day.doc, day.told)
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'Coding agents'])
      // Busy 83% of the whole day, and all of it once the first pull request has come through.
      expect(base.run.stations[reviewers.id].busy).toBeLessThan(0.85)
      expect(base.name(base.c.at)).toBe('Reviewers')
      expect(base.name(base.c.second)).toBe('Coding agents')
      expect(base.c.kind).toBe('tooFew')
      const oneMore = (station: typeof reviewers): number => {
        const more = tried(day.told, [], [{ target: { node: station.nodeId }, set: { workers: station.workers + 1 } }])
        return read(day.doc, more.told, { whatIf: more.whatIf }).run.totals.done
      }
      expect(oneMore(reviewers)).toBeGreaterThan(base.run.totals.done)
      expect(oneMore(agents)).toBe(base.run.totals.done)
    })
  })
})

/* ----------------------- no bottleneck names a shape where nothing waits */

describe('no bottleneck names a shape where nothing waits', () => {
  it('a shape that waits for every part is never where a factory falls behind: "All green?" inside CI pipeline', () => {
    const { doc, told } = shipped('ai-software-factory', 'A chat message becomes a release')
    const twice = (told.whatIfs ?? []).find((one) => one.name === 'Twice the work')
    if (!twice) throw new Error('the scenario ships with "Twice the work"')
    let seen = 0
    for (const [whatIf, seed] of [[twice.id, 9], [twice.id, 14], [twice.id, 18], [null, 220]] as Array<[string | null, number]>) {
      const base = read(doc, told, { whatIf, seed })
      // The verdict names the join: "13 an hour arrive there, 4.3 an hour leave" is true of the parts.
      expect([base.kind, base.at]).toEqual(['fallsBehind', 'All green?'])
      expect(base.graph.stations.get(base.id('All green?'))?.joins).toBe(true)
      // Nothing stands still for the join, and no line grew anywhere: none is named, and nothing is said.
      expect(base.c.none).toBe('unknown')
      expect(base.c.at).toBeNull()
      expect(base.says).toBe('')
      seen++
    }
    expect(seen).toBe(4)
  })

  it('a join is not where most of the waiting is either: what it holds waits for the other parts', () => {
    const { doc, told } = shipped('ai-software-factory', 'A chat message becomes a release')
    const base = read(doc, told)
    expect(base.kind).toBe('keepsUp')
    expect(base.run.stations[base.id('All green?')].held).toBeGreaterThan(0)
    expect(base.c).toMatchObject({ none: 'keepsUp', at: null, limits: 'leadTime' })
    expect(base.says).toBe('No bottleneck: it finishes what arrives, and no wait is a tenth of the lead time. What arrives sets the pace.')
  })

  it('a stream whose work takes longer than the run lasts is too short to tell: the verdict names no shape, and none is named', () => {
    // An agent of seven hours in a working day, with no limit anywhere: nothing ever stands in line. By the
    // letter of "Falls behind" the verdict named the agent; now Simulate
    // says "Too short to tell: …" and names no shape. The rule does not know that verdict (row 7 of T4.1).
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 900 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 0, takes: 7 * HOUR },
        { id: 'done', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'a', from: 'tickets', to: 'agent' },
        { id: 'b', from: 'agent', to: 'done' },
      ],
    )
    const base = read(doc, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))
    expect([base.kind, base.at]).toEqual(['tooShort', null])
    expect(base.run.stations.agent.longestLine).toBe(0)
    expect(base.c.none).toBe('unknown')
    expect(base.c.at).toBeNull()
    expect(base.says).toBe('')
    expect(sayPace(base.c, 'agent', base.graph, { key: 'Alt+Shift+5' })).toBeNull()
    // And were the verdict still to name the agent, as it did by the letter: nothing waits there, none is named.
    const byTheLetter = constraintOf(base.run, base.graph, base.reader, { kind: 'fallsBehind', at: 'agent' })
    expect(byTheLetter).toMatchObject({ none: 'unknown', at: null, limits: 'leadTime' })
    expect(sayConstraint(byTheLetter, base.run, base.graph)).toBe('')
  })
})

/* -------------------------------------------- rows 3 and 4: stalled; fails */

describe('a run that stalled, and one in which most of the work fails (T4.1, rows 3 and 4)', () => {
  it('the run stalled: the shape where the open work stands; it never ends', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 60, hours: 'closed' },
        { id: 'end', label: 'End', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'desk' },
        { id: 'e2', from: 'desk', to: 'end' },
      ],
    )
    const base = read(doc, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    expect(base.run.stopped).toBe('stalled')
    expect([base.kind, base.at]).toEqual(['stalled', 'Desk'])
    expect(base.c).toMatchObject({ none: null, at: 'desk', seenAt: null, kind: 'never', rule: false, limits: 'done', room: [] })
    expect(base.says).toBe('The bottleneck is Desk: 3 pieces of work are in line there, where nothing takes them.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('It never ends.')
  })

  it('held for parts that never came: the join is where it is seen, the shape that never opens is the bottleneck', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', sends: 'all' },
        { id: 'a', label: 'Lane A', by: 'agent', takes: 60 },
        { id: 'b', label: 'Lane B', by: 'person', takes: 60, workers: 1, hours: 'closed' },
        { id: 'join', label: 'Join', by: 'code', joins: true },
        { id: 'end', label: 'End', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'src', to: 'b' },
        { id: 'e3', from: 'a', to: 'join' },
        { id: 'e4', from: 'b', to: 'join' },
        { id: 'e5', from: 'join', to: 'end' },
      ],
    )
    const base = read(doc, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    expect(base.run.stopped).toBe('stalled')
    expect(base.kind).toBe('stalled')
    // The end of the chain: where the missing parts stand. Never the join itself.
    expect(base.c).toMatchObject({ none: null, at: 'b', seenAt: 'join', kind: 'never', limits: 'done' })
    expect(base.says).toBe('The bottleneck is Lane B: 3 pieces of work are held at Join for parts that never came.')
    // Where the chain cannot be followed past the join, the join is all there is to name: T6.1's sentence, word for word.
    expect(sayConstraint({ ...base.c, at: 'join', seenAt: null }, base.run, base.graph)).toBe('The bottleneck is Join: 3 pieces of work are held there for parts that never came.')
  })

  it('most of the work fails over a budget: the shape that holds the budget, and the verdict\'s shape as where it is seen', () => {
    const { doc, told } = shipped('agent-platform-2027', 'A budget runs out')
    const base = read(doc, told)
    expect([base.kind, base.at]).toEqual(['mostFails', 'Mail stream'])
    expect(base.name(base.c.at)).toBe('Budget')
    expect(base.name(base.c.seenAt)).toBe('Mail stream')
    expect(base.c).toMatchObject({ none: null, kind: 'budget', rule: true, limits: 'done', second: null, room: [] })
    // The budget is a number somebody set: never "read from usual numbers", whatever the shape's at once, takes and hours.
    expect(base.c.usual).toBe(false)
    expect(base.graph.stations.get(base.c.at ?? '')?.budget).toBeGreaterThan(0)
    expect(base.says).toBe('A rule fails the work, it does not hold it: the budget of Budget.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('The budget.')
    // Nothing is set there: Simulate's things to try stay as built where most of the work fails (T4.4).
    expect(sayFurtherOn(base.c, base.graph)).toBe('')
  })

  it('most of the work is turned away at a full line: the limit on the line, at the waiting place that has it', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Mail', role: 'source', by: 'system', makes: 'task', every: 60 },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system', holds: 2 },
        { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 1800, hours: 'always' },
        { id: 'end', label: 'Answered', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'inbox' },
        { id: 'e2', from: 'inbox', to: 'desk' },
        { id: 'e3', from: 'desk', to: 'end' },
      ],
    )
    const base = read(doc, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
    expect([base.kind, base.at]).toEqual(['mostFails', 'Inbox'])
    expect(base.c).toMatchObject({ none: null, at: 'inbox', seenAt: null, kind: 'limit', rule: true, limits: 'done', usual: false })
    expect(base.says).toBe('A rule fails the work, it does not hold it: the limit on the line at Inbox.')
  })
})

describe('the other rules that fail work (T4.1, row 4): a cap on laps; no way on', () => {
  it('most of the work gives up at a shape with a cap on laps: that shape holds the rule', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 0, takes: 60, laps: 2 },
        { id: 'check', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { failed: 0.9, passed: 0.1 } },
        { id: 'end', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'check' },
        { id: 'e3', from: 'check', to: 'agent', on: 'failed' },
        { id: 'e4', from: 'check', to: 'end', on: 'passed' },
      ],
    )
    const base = read(doc, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))
    expect([base.kind, base.at]).toEqual(['mostFails', 'Coding agent'])
    expect(base.c).toMatchObject({ none: null, at: 'agent', seenAt: null, kind: 'laps', rule: true, limits: 'done', second: null, room: [], usual: false })
    expect(base.says).toBe('A rule fails the work, it does not hold it: the cap on laps at Coding agent.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('A cap on laps.')
  })

  it('most of the work fails where nothing asks for what failed: no rule holds it, and the verdict\'s shape is named', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
        { id: 'check', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { failed: 0.9, passed: 0.1 } },
        { id: 'end', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'check' },
        { id: 'e2', from: 'check', to: 'end', on: 'passed' },
      ],
    )
    const base = read(doc, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))
    expect([base.kind, base.at]).toEqual(['mostFails', 'CI pipeline'])
    expect(base.c).toMatchObject({ none: null, at: 'check', seenAt: null, kind: 'noWayOn', rule: false, limits: 'done' })
    expect(base.says).toBe('Nothing holds the work, it fails: what fails at CI pipeline has no way on.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('No way on.')
  })
})

/* ------------------------------------------------ row 6: the run keeps up */

describe('a run that keeps up (T4.1, row 6): no bottleneck, and where most of the waiting is', () => {
  it('names who serves the waiting place most of the waiting is in, with its kind: its hours', () => {
    const { c, kind, run, graph, says } = fixture(waitingPlace())
    expect(kind).toBe('allDone')
    expect(c).toMatchObject({ none: 'keepsUp', at: 'reviewer', seenAt: 'inbox', kind: 'hours', rule: false, limits: 'leadTime', also: null, second: null, room: [] })
    expect(c.share).toBeGreaterThan(0.9)
    expect(c.closedShare).toBeGreaterThan(0.9)
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Reviewer: its hours.')
    expect(sayKind(c, run, graph, 'named')).toBe('Its hours first: 96% of the waiting for Reviewer fell outside them.')
    // The plate "Most of the waiting": the kind in the card's bare words. Nothing comes "first" where nothing limits what gets done (T4.2).
    expect(sayKind(c, run, graph, 'short')).toBe('Its hours.')
    expect(sayKind({ ...c, none: null, limits: 'done' }, run, graph, 'short')).toBe('Its hours first.')
  })

  it('says of a busy shape where the run keeps up that it is busy, never that its line still grows', () => {
    const { c, run, graph, says } = fixture(waitInLine())
    expect(c).toMatchObject({ none: 'keepsUp', at: 'desk', kind: 'tooFew', limits: 'leadTime' })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Desk: too few at once.')
    expect(sayKind(c, run, graph)).toBe('It is busy 100% of the time.')
  })

  it('names the shape that lends the machines work is held for, and says where that work stands', () => {
    const { c, says } = fixture(waitForMachine())
    expect(c).toMatchObject({ none: 'keepsUp', at: 'computer', seenAt: 'agent', kind: 'tooFew', limits: 'leadTime' })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Computer: too few at once.')
  })

  it('a use that comes out of a shape inside another: that shape is the one held for the machines, not the shape it stands in (the doors)', () => {
    // The same factory with the agent inside "Team", and the use said to come out of the Agent (`EdgeEnd.inside`):
    // Team keeps the connector and uses nothing itself; the engine's `usesOf` and `goesTo` say who is held for what.
    const spec = waitForMachine()
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
        { id: 'w', label: 'Team', inside: 'in' },
        { id: 'computer', label: 'Computer', by: 'system', workers: 1 },
        { id: 'out', label: 'Done', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'w' },
        { id: 'u', from: 'w', to: 'computer', role: 'uses' },
        { id: 'b', from: 'w', to: 'out' },
      ],
      {
        in: {
          shapes: [
            { id: 'first', label: 'Intake', by: 'system', takes: 1 },
            { id: 'agent', label: 'Agent', by: 'agent', workers: 3, takes: 100 },
          ],
          connectors: [{ id: 'i1', from: 'first', to: 'agent' }],
        },
      },
    )
    doc.edges.u.source.inside = 'agent'
    const { c, graph, run, says } = read(doc, scenario(spec.scenario))
    expect(graph.problems).toEqual([])
    const uses = (id: StationId): string[] => {
      const station = graph.stations.get(id)
      return station ? usesOf(graph, station).map((link) => graph.links.get(link)?.to ?? '') : []
    }
    expect([uses('w'), uses('w/agent')]).toEqual([[], ['computer']])
    // Team's own list still has the connector: read from it, Team would be named as the shape that is held.
    expect(graph.stations.get('w')?.uses).toEqual(['u'])
    // The work held for the one computer waits for it at the computer, as the engine counts it.
    expect(run.stations.computer.waited).toBeGreaterThan(0)
    expect(c).toMatchObject({ none: 'keepsUp', at: 'computer', seenAt: 'w/agent', kind: 'tooFew', limits: 'leadTime' })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Computer: too few at once.')
  })

  it('"A ticket becomes a merged pull request": most of the waiting is for Reviewer, its hours', () => {
    const { doc, told } = shipped('ticket-to-pull-request', 'A ticket becomes a merged pull request')
    const base = read(doc, told)
    expect(base.kind).toBe('keepsUp')
    expect(base.c).toMatchObject({ none: 'keepsUp', kind: 'hours', rule: false, limits: 'leadTime', also: null, second: null })
    expect(base.name(base.c.at)).toBe('Reviewer')
    expect(base.c.share).toBeGreaterThanOrEqual(0.1)
    expect(base.says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Reviewer: its hours.')
  })

  it('"Month-end close": two waits of about one size, one held on purpose and one for a person\'s hours, never ranked', () => {
    const { doc, told } = shipped('agent-platform-2027', 'Month-end close')
    const base = read(doc, told)
    expect(base.kind).toBe('allDone')
    expect(base.c).toMatchObject({ none: 'keepsUp', kind: 'onPurpose', rule: true, limits: 'leadTime', second: null })
    expect(base.name(base.c.at)).toBe('Wait for documents')
    expect(base.name(base.c.also?.at ?? null)).toBe('Reviewer')
    expect(base.c.also?.kind).toBe('hours')
    expect(base.says).toBe(
      'No bottleneck: it finishes what arrives. Two waits of about one size set how long work takes: Wait for documents (held on purpose, 1.2 days of 2.2 days) and Reviewer (its hours, 1 day, seen in Inbox).',
    )
    expect(base.says).not.toContain('outside this drawing')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('Held on purpose.')
    // The timer's own time, as "Takes" says it on the shape: T6.1's sentence.
    expect(sayKind(base.c, base.run, base.graph)).toBe('A rule, not a shortage: it keeps each piece of work 1 day on purpose.')
    expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('A rule, not a shortage: Wait for documents keeps each piece of work 1 day on purpose.')
    // Nothing is called a bottleneck: no last line on a card, nothing above Simulate's first thing to try.
    expect(sayPace(base.c, base.c.at ?? '', base.graph, { key: 'Alt+Shift+5' })).toBeNull()
    expect(sayFurtherOn(base.c, base.graph)).toBe('')
    // The timer's day is its concept's own: read from usual numbers.
    expect(base.c.usual).toBe(true)
  })

  it('a batch that a what-if sets is not read from usual numbers: "In batches of twenty"', () => {
    const { doc, told } = shipped('agent-platform-2027', 'Every email, then in batches')
    const base = read(doc, tried(told, whatIfOf(told, 'In batches of twenty'), []).told, { whatIf: 'trial' })
    expect(base.kind).toBe('keepsUp')
    expect(base.name(base.c.at)).toBe('Batch')
    expect(base.c).toMatchObject({ none: 'keepsUp', kind: 'onPurpose', rule: true, limits: 'leadTime' })
    expect(base.says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Batch: held on purpose.')
    // What is held on purpose rests on the batch, and the what-if on the stage set it (twenty, or after an hour).
    expect(base.c.usual).toBe(false)
  })

  it('a timer that keeps each piece of work: held on purpose, a rule with no shortage in it', () => {
    const { c, run, graph, says } = fixture(heldByTimer())
    expect(c).toMatchObject({ none: 'keepsUp', at: 'pause', seenAt: null, kind: 'onPurpose', rule: true, limits: 'leadTime' })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Wait for documents: held on purpose.')
    expect(sayKind(c, run, graph)).toBe('A rule, not a shortage: it keeps each piece of work 10 min on purpose.')
    expect(sayKind(c, run, graph, 'named')).toBe('A rule, not a shortage: Wait for documents keeps each piece of work 10 min on purpose.')
    // The card's sentence where such a shape is the bottleneck of a run that falls behind (T6.1).
    expect(sayConstraint({ ...c, none: null, limits: 'done' }, run, graph)).toBe('The bottleneck is Wait for documents. A rule, not a shortage: it keeps each piece of work 10 min on purpose.')
  })

  it('what a join holds for the other parts is not a wait for the join: the lane the parts wait for is named', () => {
    const { c, run, says } = fixture(waitForParts())
    expect(run.stations.join.held).toBeGreaterThan(run.stations.security.waited)
    expect(c).toMatchObject({ none: 'keepsUp', at: 'security', kind: 'tooFew', rule: false })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Security review: too few at once.')
  })

  it('a burst: a line at a shape that is busy under 85% of the time', () => {
    const { c, run, graph } = fixture(machineStarts())
    expect(c).toMatchObject({ none: 'keepsUp', at: 'computer', kind: 'burst', rule: false })
    expect(sayKind(c, run, graph)).toBe('3 stood in line there at once, though it is busy 71% of the time.')
    expect(sayKind(c, run, graph, 'short')).toBe('A burst.')
    expect(sayConstraint({ ...c, none: null, limits: 'done' }, run, graph)).toBe('The bottleneck is Computer: a burst. 3 stood in line there at once, though it is busy 71% of the time.')
  })

  it('no wait a tenth of the lead time: nothing is named', () => {
    const { doc, told } = shipped('tiny', 'A working day')
    const base = read(doc, told)
    expect(base.c).toEqual({ none: 'keepsUp', at: null, seenAt: null, kind: null, rule: false, limits: 'leadTime', share: 0, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false })
    expect(base.says).toBe('No bottleneck: it finishes what arrives, and no wait is a tenth of the lead time. What arrives sets the pace.')
  })
})

/* ---------------------------------------------------------- a place kept */

describe('a shape that keeps its place while it asks (T4.1, the kind; T6.1)', () => {
  it('is read from the calls: the lead agent only waits for an answer for all of its busy time', () => {
    const { c, run, graph, says } = fixture(askKeepsPlace())
    // The second task stands at the lead agent's door, whose one place is kept by work that itself waits; the
    // first task's ask stands in Inbox for the reviewer: two waits of one size, neither ranked.
    expect(c).toMatchObject({ none: 'keepsUp', at: 'lead', seenAt: null, kind: 'keepsPlace', rule: false, limits: 'leadTime' })
    expect(c.also).toMatchObject({ at: 'person', kind: 'hours' })
    expect(says).toBe('No bottleneck: it finishes what arrives. Two waits of about one size set how long work takes: Lead agent (keeps its place, 1.3 days of 2.7 days) and Reviewer (its hours, 1.3 days, seen in Inbox).')
    expect(sayKind(c, run, graph)).toBe('It keeps its place while it asks Inbox: for 100% of its busy time it only waits for an answer.')
    expect(sayKind(c, run, graph, 'named')).toBe('Lead agent keeps its place while it asks Inbox: for 100% of its busy time it only waits for an answer.')
    expect(sayKind(c, run, graph, 'short')).toBe('Keeps its place.')
    // The card's sentence where such a shape is the bottleneck (T6.1).
    expect(sayConstraint({ ...c, none: null, limits: 'done', also: null }, run, graph)).toBe('The bottleneck is Lead agent. It keeps its place while it asks Inbox: for 100% of its busy time it only waits for an answer.')
  })

  it('is the bottleneck of a stream in which nothing finishes while its one place is kept: the lead agent, not the person its ask waits for', () => {
    // A task every two hours over a weekend, from Friday 17:00; the lead agent has one place, asks a person
    // through an inbox and keeps its place meanwhile; the person keeps office hours.
    const spec = askKeepsPlace()
    const shapes = spec.shapes.map((shape) => (shape.id === 'src' ? { ...shape, every: 2 * HOUR } : shape))
    const base = read(factoryDoc(shapes, spec.connectors), scenario({ load: 'stream', clock: { day: 4, hour: 17, lasts: 2 * 24 * HOUR } }))
    // Nothing finishes over the weekend: the first task has the one place and waits for its answer.
    expect([base.kind, base.at]).toEqual(['nothingFinished', 'Lead agent'])
    expect(base.c).toMatchObject({ none: null, at: 'lead', seenAt: null, kind: 'keepsPlace', rule: false, limits: 'done' })
    expect(base.says).toMatch(/^The bottleneck is Lead agent\. It keeps its place while it asks Inbox: for \d+% of its busy time it only waits for an answer\.$/)
  })

  it('a caller that lets go keeps nothing: the wait is for whoever serves the inbox its ask stands in', () => {
    const { c, says } = fixture(askLetsGo())
    expect(c).toMatchObject({ none: 'keepsUp', at: 'person', seenAt: 'inbox', kind: 'hours' })
    expect(says).toBe('No bottleneck: it finishes what arrives. What arrives sets the pace. Most of the waiting is for Reviewer: its hours.')
  })
})

/* ------------------------------------------------------- the kinds, in words */

describe('the ten kinds in bare words (T4.1)', () => {
  it('is one table, in the chapter\'s words', () => {
    expect(KIND_WORDS).toEqual({
      hours: 'its hours',
      onPurpose: 'held on purpose',
      keepsPlace: 'keeps its place',
      budget: 'the budget',
      laps: 'a cap on laps',
      limit: 'a limit on a line',
      noWayOn: 'no way on',
      tooFew: 'too few at once',
      burst: 'a burst',
      never: 'it never ends',
    })
  })

  it('says each one short, for the plate: a capital and a full stop, and the hours as what comes first', () => {
    const { run, graph, reader } = lineAtReviewer()
    const c = constraintOf(run, graph, reader, verdict(run, graph, reader, null))
    const short = (kind: NonNullable<Constraint['kind']>): string => sayKind({ ...c, kind }, run, graph, 'short')
    expect((Object.keys(KIND_WORDS) as Array<NonNullable<Constraint['kind']>>).map(short)).toEqual([
      'Its hours first.',
      'Held on purpose.',
      'Keeps its place.',
      'The budget.',
      'A cap on laps.',
      'A limit on a line.',
      'No way on.',
      'Too few at once.',
      'A burst.',
      'It never ends.',
    ])
  })
})

/* -------------------------------------------------- the last line of a card */

describe('the last line of a card in a load with a bottleneck named (T6.3)', () => {
  const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
  const base = read(doc, told)
  const reviewers = base.id('Reviewers')
  const agents = base.id('Coding agents')

  it('at the bottleneck: it sets the pace, and the view has what to try, with its chord as the registry prints it', () => {
    expect(sayPace(base.c, reviewers, base.graph, { key: 'Alt+Shift+5' })).toBe('It sets the pace of this run. Bottleneck has what to try: Alt+Shift+5.')
    expect(sayPace(base.c, reviewers, base.graph, { key: null })).toBe('It sets the pace of this run. Bottleneck has what to try.')
  })

  it('at another shape that holds work up: more here is not the first thing to try; and once tried, what it got done', () => {
    expect(sayPace(base.c, agents, base.graph, { key: 'Alt+Shift+5' })).toBe('Reviewers sets the pace of this run: more here is not the first thing to try.')
    expect(sayPace(base.c, agents, base.graph, { key: null, tried: { done: 107, was: 108 } })).toBe('Tried: one more at once here gets 107 done, was 108.')
  })
})

/* ---------------------------------------------------- what this cannot say */

describe('what this cannot say (T6.4): only those that hold', () => {
  it('of the busy week of "Review becomes the bottleneck"', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const base = read(doc, told)
    // How many shapes run on usual numbers is Simulate's to count, from the document: not said from a record and a graph.
    expect(cannotSay(base.run, base.graph)).toEqual([
      'One run. Different chances change this: run it again.',
      'Work has no price here: what gets done is counted in pieces, and people cost nothing unless Costs an hour is set.',
      'Every line is first come, first served, and a full line turns work away: nothing here waits because the next place is full.',
      'Where work goes two ways through the drawing, each way may have a bottleneck of its own: one is named here until a trial shows both.',
    ])
  })

  it('of a working day where somebody keeps office hours: a line that forms overnight cannot show', () => {
    const { doc, told } = shipped('review-bottleneck', 'A working day')
    const base = read(doc, told)
    expect(cannotSay(base.run, base.graph)).toContain('This run lasts a working day: a line that forms overnight cannot show. Change "Runs for" under Load in Simulate.')
    // The week has its nights.
    const week = shipped('review-bottleneck', 'One pull request in a busy week')
    expect(cannotSay(read(week.doc, week.told).run, base.graph).join(' ')).not.toContain('overnight')
  })

  it('of a run worked out without each call: an ask that keeps its place cannot be seen', () => {
    const { run, graph } = lineAtReviewer()
    const said = cannotSay(run, graph)
    // One reviewer who works all hours, nothing varies, one way through: only what holds is said.
    expect(said).toEqual(['Work has no price here: what gets done is counted in pieces, and people cost nothing unless Costs an hour is set.', 'Every line is first come, first served, and a full line turns work away: nothing here waits because the next place is full.'])
    expect(cannotSay({ ...run, detail: 'light' }, graph).at(-1)).toBe('Worked out without each call: an ask that keeps its place cannot be seen here.')
  })

  it('says nothing of a drawing in which nothing takes part', () => {
    const graph = readFactory(factoryDoc([], []))
    expect(cannotSay(simulate(graph, scenario()), graph)).toEqual([])
  })
})

/* ------------------------------------------- the rule reads the one reader */

/**
 * "Read from" of T4.1, rows 3 and 5 (a), and T11's "one reader": where work stands still at the verdict's shape
 * when the run ends, the end of its chain is the one the reader of what work waits for names (`waitingAt` at
 * `run.ended`), whatever lies between: a waiting place, a join, a shape inside a shape.
 */
describe('the rule reads the one reader of what work waits for (T4.1, "Read from"; T11)', () => {
  /** Of the work that stands at a shape when the run ends, the end of the chain most of it waits on, as the reader says it. */
  function endByReader(base: Read, at: StationId): StationId | null {
    const ends = new Map<StationId, number>()
    for (const wait of waitingAt(base.run, base.graph, base.reader, base.run.ended).waits) {
      if (wait.at === at && wait.end !== null) ends.set(wait.end, (ends.get(wait.end) ?? 0) + wait.cases.length)
    }
    return [...ends].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }

  it('row 5 (a): the end the reader names is the bottleneck, or the second line where the rule went on toward done', () => {
    const week = shipped('review-bottleneck', 'One pull request in a busy week')
    // As drawn: the line at Reviewers ends at Reviewers, and the rule stays there.
    const drawn = read(week.doc, week.told)
    expect(drawn.name(endByReader(drawn, drawn.id('Reviewers')))).toBe('Reviewers')
    expect([drawn.at, drawn.name(drawn.c.at)]).toEqual(['Reviewers', 'Reviewers'])
    // "Six reviewers": the line at Coding agents ends at Coding agents; the rule goes on, and that shape is the second line.
    const six = read(week.doc, tried(week.told, whatIfOf(week.told, 'Six reviewers'), []).told, { whatIf: 'trial' })
    expect(six.at).toBe('Coding agents')
    expect(six.name(endByReader(six, six.id('Coding agents')))).toBe('Coding agents')
    expect([six.name(six.c.at), six.name(six.c.second)]).toEqual(['Reviewers', 'Coding agents'])
    // A line in a waiting place ends at whoever serves it: the reader says Reviewer of what waits in Inbox.
    const mail = shipped('agent-platform-2027', 'Every email, then in batches')
    const ten = read(mail.doc, tried(mail.told, whatIfOf(mail.told, 'Ten times the mail'), []).told, { whatIf: 'trial' })
    expect(ten.at).toBe('Inbox')
    expect(ten.name(endByReader(ten, ten.id('Inbox')))).toBe('Reviewer')
    expect([ten.name(ten.c.at), ten.name(ten.c.seenAt)]).toEqual(['Reviewer', 'Inbox'])
  })

  it('row 3, a chain of two links: parts that never come, through the join to the line at the shape that never opens', () => {
    // The engine's fixture of a run that stalls: Audit is closed for the whole run, and Join holds a part of each pull request.
    const base = fixture(neverComes())
    expect(base.run.stopped).toBe('stalled')
    expect([base.kind, base.at]).toEqual(['stalled', 'Join'])
    const waits = waitingAt(base.run, base.graph, base.reader, base.run.ended).waits
    expect(waits.find((wait) => wait.at === 'join')).toMatchObject({ cause: 'parts', line: false, end: 'audit', ends: 'never' })
    expect(endByReader(base, 'join')).toBe('audit')
    expect(base.c).toMatchObject({ none: null, at: 'audit', seenAt: 'join', kind: 'never', rule: false, limits: 'done', second: null, room: [] })
    expect(base.says).toBe('The bottleneck is Audit: 3 pieces of work are held at Join for parts that never came.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('It never ends.')
    // Nothing is set there for Simulate's things to try: the run stalled.
    expect(sayFurtherOn(base.c, base.graph)).toBe('')
  })

  it('a line inside a shape: the reader answers with the shape inside, and every sentence says where it is', () => {
    // A pipeline whose one compiler is too few: the line stands inside, at Compile.
    const base = read(
      factoryDoc(
        [
          { id: 'src', label: 'Changes', role: 'source', by: 'system', makes: 'task', every: 60 },
          { id: 'ci', label: 'CI pipeline', by: 'code', inside: 'in' },
          { id: 'ok', label: 'Shipped', by: 'system' },
        ],
        [
          { id: 'd1', from: 'src', to: 'ci' },
          { id: 'd2', from: 'ci', to: 'ok' },
        ],
        {
          in: {
            shapes: [
              { id: 'start', label: 'Start', role: 'source', by: 'system', every: 5, makes: 'task' },
              { id: 'build', label: 'Compile', by: 'code', workers: 1, takes: 300 },
              { id: 'test', label: 'Test', by: 'code', workers: 2, takes: 20 },
            ],
            connectors: [
              { id: 'i1', from: 'start', to: 'build' },
              { id: 'i2', from: 'build', to: 'test' },
            ],
          },
        },
      ),
      scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }),
    )
    expect(base.kind).toBe('fallsBehind')
    expect(endByReader(base, 'ci/build')).toBe('ci/build')
    expect(base.c).toMatchObject({ none: null, at: 'ci/build', seenAt: null, kind: 'tooFew', limits: 'done', second: null, room: ['ci/test'] })
    // With where it is, as the findings name a shape inside a shape: two shapes inside may be called alike.
    expect(base.says).toBe('The bottleneck is Compile, inside CI pipeline: too few at once. It is busy 100% of the time and its line still grows.')
    expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('Compile, inside CI pipeline is busy 100% of the time and its line still grows.')
    expect(sayFurtherOn(base.c, base.graph)).toBe('What gets done is set at Compile, inside CI pipeline.')
    expect(sayPace(base.c, 'ci/test', base.graph, { key: null })).toBe('Compile, inside CI pipeline sets the pace of this run: more here is not the first thing to try.')
    const five = findingsOf(base.run, base.graph, base.reader, { constraint: base.c })
    // The figures are the engine's (3% and 12 tasks an hour as it stands); what is held here is how the shapes are named.
    expect(five.find((one) => one.code === 'hasRoom')?.say).toMatch(/^Test, inside CI pipeline has room: busy \d+% of the time\. It can only finish what Compile, inside CI pipeline lets through\.$/)
    expect(five.find((one) => one.code === 'hourWorth')?.say).toMatch(/^The factory got [\d.]+ tasks done for each hour Compile, inside CI pipeline was open\.$/)
  })

  it('row 4, a budget: the shape the rule names is the one the reader says holds work up, spent', () => {
    const { doc, told } = shipped('agent-platform-2027', 'A budget runs out')
    const base = read(doc, told)
    const spent = waitingAt(base.run, base.graph, base.reader, base.run.ended).stops.filter((stop) => stop.cause === 'budget')
    expect(spent.map((stop) => base.name(stop.at))).toEqual(['Budget'])
    expect(base.c.at).toBe(spent[0].at)
  })
})

/* ---------------------- held on purpose, and a burst, as the bottleneck itself */

describe('a rule and a burst as the bottleneck of a run whose time was up (T6.1), on records of the engine', () => {
  it('held on purpose: a timer that keeps what is listed longer than the run can show', () => {
    // Forty files in two lots; "Wait for documents" keeps each for a day; the run ends after thirty hours.
    const base = read(
      factoryDoc(
        [
          { id: 'src', label: 'Files', role: 'source', by: 'system', makes: 'task' },
          { id: 'pause', label: 'Wait for documents', role: 'wait', by: 'system', takes: 24 * HOUR },
          { id: 'desk', label: 'Desk', by: 'code', takes: 30 },
          { id: 'out', label: 'Done', by: 'system' },
        ],
        [
          { id: 'a', from: 'src', to: 'pause' },
          { id: 'b', from: 'pause', to: 'desk' },
          { id: 'c', from: 'desk', to: 'out' },
        ],
      ),
      scenario({
        clock: { lasts: 30 * HOUR },
        starts: [
          { at: { node: 'src' }, when: 0, count: 20 },
          { at: { node: 'src' }, when: 12 * HOUR, count: 20 },
        ],
      }),
    )
    expect([base.kind, base.at]).toEqual(['timeUp', 'Wait for documents'])
    expect(base.run.totals).toMatchObject({ started: 40, done: 20, open: 20 })
    expect(base.c).toMatchObject({ none: null, at: 'pause', seenAt: null, kind: 'onPurpose', rule: true, limits: 'done', second: null })
    // T6.1's own sentence, word for word.
    expect(base.says).toBe('The bottleneck is Wait for documents. A rule, not a shortage: it keeps each piece of work 1 day on purpose.')
    expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('A rule, not a shortage: Wait for documents keeps each piece of work 1 day on purpose.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('Held on purpose.')
    // A timer has no places and no hours: nothing is said of what an hour of it is worth.
    expect(findingsOf(base.run, base.graph, base.reader, { constraint: base.c }).some((one) => one.code === 'hourWorth')).toBe(false)
  })

  it('a burst: a thousand requests at once late in the run, at a model that was busy a quarter of the time', () => {
    const base = read(
      factoryDoc(
        [
          { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'task' },
          { id: 'model', label: 'Bedrock', by: 'agent', workers: 8, takes: 60 },
          { id: 'out', label: 'Answered', by: 'system' },
        ],
        [
          { id: 'a', from: 'src', to: 'model' },
          { id: 'b', from: 'model', to: 'out' },
        ],
      ),
      scenario({
        clock: { lasts: 4 * HOUR },
        starts: [
          { at: { node: 'src' }, when: 0, count: 1 },
          { at: { node: 'src' }, when: 3 * HOUR, count: 1000 },
        ],
      }),
    )
    expect([base.kind, base.at]).toEqual(['timeUp', 'Bedrock'])
    expect(base.c).toMatchObject({ none: null, at: 'model', seenAt: null, kind: 'burst', rule: false, limits: 'done' })
    // T6.1's form, with this run's figures: busy a quarter of the time, counted from the first request.
    expect(base.says).toBe('The bottleneck is Bedrock: a burst. 992 stood in line there at once, though it is busy 25% of the time.')
    expect(sayKind(base.c, base.run, base.graph, 'named')).toBe('992 stood in line at Bedrock at once, though it is busy 25% of the time.')
    expect(sayKind(base.c, base.run, base.graph, 'short')).toBe('A burst.')
  })
})

/* ------------------------------------------------------------ its row of 5.5 */

/**
 * "The bottleneck and its findings · a load's record is ready, after the verdict, in idle time · 5 ms; 30 ms for
 * a week's run" (T9.5, the table of 5.5), held by counts: the reads of the spans and the items of a record by
 * the rule and its five findings, for each entry of the record. The record was asked nothing yet but what has
 * rows of its own: the reader's index (the reader's row) and the eight findings (the verdict's row).
 */
describe('its row of 5.5: the bottleneck and its findings in 5 ms, 30 ms for a week\'s run', () => {
  /** The rule and its five findings on a record that counts the reads of its spans and of its items: the reads, the entries of the record, and how many findings the rule added. */
  function readsOf(sample: string, name: string): { reads: number; entries: number; five: number } {
    const { doc, told } = shipped(sample, name)
    const graph = readFactory(doc)
    const run = simulate(graph, told, { part: 'load' })
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader, null)
    let reads = 0
    const fresh: FactoryRun = { ...run, spans: countingList(run.spans, () => reads++), items: countingList(run.items, () => reads++) }
    // Rows of their own: the reader's index for this record, and the eight findings.
    waitingAt(fresh, graph, reader, fresh.ended)
    const eight = findingsOf(fresh, graph, reader).length
    reads = 0
    const c = constraintOf(fresh, graph, reader, said)
    const five = findingsOf(fresh, graph, reader, { constraint: c }).length - eight
    return { reads, entries: run.spans.length + run.items.length, five }
  }

  it('a week\'s run, the busy week of "Review becomes the bottleneck": at most four reads for each entry of the record', () => {
    const week = readsOf('review-bottleneck', 'One pull request in a busy week')
    expect(week.five).toBe(4)
    // Measured: 3.7 reads an entry. One more pass over the spans of the record is over the bound.
    expect(week.reads / week.entries, `the rule and its findings read the ${week.entries} entries of a week's run ${week.reads} times`).toBeLessThanOrEqual(4)
  })

  it('a working day of the same example: at most three reads for each entry of the record', () => {
    const day = readsOf('review-bottleneck', 'A working day')
    // Measured: 2.4 reads an entry.
    expect(day.reads / day.entries, `the rule and its findings read the ${day.entries} entries of a working day ${day.reads} times`).toBeLessThanOrEqual(3)
  })

  /** The line at the reviewer as a record that counts the reads of its spans and of its items, with its drawing and a reader of its own. */
  function countedLine(read: () => void): { run: FactoryRun; graph: FactoryGraph; reader: RunReader } {
    const { run, graph } = lineAtReviewer()
    const counted: FactoryRun = { ...run, spans: countingList(run.spans, read), items: countingList(run.items, read) }
    return { run: counted, graph, reader: readRun(counted, graph) }
  }

  it('asked again for one record with the same drawing, reader and verdict, it reads the record no more', () => {
    let reads = 0
    const { run, graph, reader } = countedLine(() => reads++)
    const said = { kind: 'fallsBehind', at: 'reviewer' }
    const first = constraintOf(run, graph, reader, said)
    expect(reads, 'reads of the record by the first asking').toBeGreaterThan(0)
    reads = 0
    expect(constraintOf(run, graph, reader, said)).toEqual(first)
    expect(reads, 'reads of the record by the second asking').toBe(0)
  })

  it('hands every asker one answer that none of them can change, with what it holds', () => {
    const { run, graph, reader } = countedLine(() => {})
    const said = { kind: 'fallsBehind', at: 'reviewer' }
    const first = constraintOf(run, graph, reader, said)
    const told = JSON.stringify(first)
    expect([Object.isFrozen(first), Object.isFrozen(first.room), first.also === null || Object.isFrozen(first.also)]).toEqual([true, true, true])
    expect(() => void ((first as { at: string | null }).at = 'elsewhere')).toThrow(TypeError)
    expect(() => void (first.room as string[]).push('elsewhere')).toThrow(TypeError)
    const again = constraintOf(run, graph, reader, said)
    expect([again === first, JSON.stringify(again)]).toEqual([true, told])
  })

  it('asked for one record with another verdict, it answers for that verdict', () => {
    const { run, graph, reader } = countedLine(() => {})
    expect(constraintOf(run, graph, reader, { kind: 'fallsBehind', at: 'reviewer' }).none).toBeNull()
    expect(constraintOf(run, graph, reader, { kind: 'nothingArrives' }).none).toBe('nothing')
  })
})
