import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, isTour, scenariosOf } from '../../model/factory'
import type { FactoryRun, Scenario, ScenarioStep } from '../../model/types'
import { saysNoWork } from '../../model/saysNoWork'
import { loadSample } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { readFactory, simulate, startSimulation } from '../engine'
import { readDrawio } from '../../drawio'
import { arrow, box, bytesOf, drawn } from '../../drawio/testing/file'
import type { FactoryGraph, SimulateOptions } from '../engine'
import { doorway, lineWithReviewer, splitAndJoin } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { chipWords, formatCount, formatMoney, formatSpan, runHeadline } from './index'
import type { ChipState } from './index'

/**
 * The run chip, row by row of the table of 2.5 (docs/design/ai-factory-spec.md), on records the engine makes.
 * Every number of a small factory here is spelled out and nothing in it varies, so a single piece of work comes
 * to the same sums whatever the rule of chance; where a record's numbers are the engine's to decide (a stream,
 * the reference), the sentence is held against the record's own totals, not against a number written here.
 */

const MIN = 60
const HOUR = 3600
const DAY = 86_400

interface Made {
  graph: FactoryGraph
  run: FactoryRun
}

function made(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], told: Scenario = scenario(), opts: SimulateOptions = {}, inner?: Parameters<typeof factoryDoc>[2]): Made {
  const graph = readFactory(factoryDoc(shapes, connectors, inner))
  return { graph, run: simulate(graph, told, opts) }
}

/** A client's request, worked on by an agent for 2.1 days at $0.72, then filed. */
const closing = (): Made =>
  made(
    [
      { id: 'client', label: 'Client', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'agent', label: 'Close the books', by: 'agent', workers: 1, takes: 2.1 * DAY, varies: 0, cost: 0.72 },
      { id: 'filed', label: 'Filed', by: 'system' },
    ],
    [
      { id: 'a', from: 'client', to: 'agent' },
      { id: 'b', from: 'agent', to: 'filed' },
    ],
    scenario(),
    { part: 'lead' },
  )

/** A ticket an agent works on for 13 min at $0.91; CI takes 10 min and always fails, and failed work has no way on. */
const redBuild = (): Made =>
  made(
    [
      { id: 'ticket', label: 'New ticket', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 13 * MIN, varies: 0, cost: 0.91 },
      { id: 'ci', label: 'CI pipeline', by: 'code', workers: 1, takes: 10 * MIN, varies: 0, outcomes: { failed: 1 } },
      { id: 'main', label: 'Main branch', by: 'system' },
    ],
    [
      { id: 'a', from: 'ticket', to: 'agent' },
      { id: 'b', from: 'agent', to: 'ci' },
      { id: 'c', from: 'ci', to: 'main', on: 'passed' },
    ],
    scenario(),
    { part: 'lead' },
  )

/** A mail that a filter looks at for a second and drops. Nothing costs anything. */
const filtered = (): Made =>
  made(
    [
      { id: 'mail', label: 'Mail stream', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'filter', label: 'Filter', by: 'code', takes: 1, varies: 0, outcomes: { dropped: 1 } },
      { id: 'agent', label: 'Mail agent', by: 'agent', workers: 1, takes: 120, varies: 0 },
    ],
    [
      { id: 'a', from: 'mail', to: 'filter' },
      { id: 'b', from: 'filter', to: 'agent', on: 'kept' },
    ],
    scenario(),
    { part: 'lead' },
  )

/** A request that waits for documents nobody ever brings: the partner who would take it is closed. Run for 8 hours. */
const waiting = (): Made =>
  made(
    [
      { id: 'client', label: 'Client', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'wait', label: 'Wait for documents', role: 'wait', by: 'system' },
      { id: 'partner', label: 'Partner', by: 'person', workers: 1, takes: 60, hours: 'closed' },
    ],
    [
      { id: 'a', from: 'client', to: 'wait' },
      { id: 'b', from: 'wait', to: 'partner' },
    ],
    scenario({ clock: { lasts: 8 * HOUR } }),
  )

function chip(change: Partial<ChipState> & Pick<ChipState, 'graph'>): ChipState {
  return { run: null, status: 'none', scenario: BUILT_IN_SCENARIOS[0], part: 'lead', advice: [], whatIf: null, alone: false, lastChange: null, now: 0, ...change }
}

const ofRun = (one: Made, change: Partial<ChipState> = {}): ChipState => chip({ graph: one.graph, run: one.run, status: 'ready', scenario: one.run.scenario, part: one.run.part, ...change })

/** Eight captions and no hop: a tour (2.3). */
const tourSteps: ScenarioStep[] = Array.from({ length: 8 }, (_, index) => ({ id: `t${index + 1}`, hops: [], say: `Part ${index + 1} of the platform.` }))

describe('the run chip, row by row (2.5)', () => {
  it('no shape takes part: "Nothing to run yet"', () => {
    const empty = readFactory(createDocument())
    expect(chipWords(chip({ graph: empty }))).toEqual({ before: '', text: 'Nothing to run yet', tone: 'plain', after: '', busy: false, toFix: false })
    // Shapes that are there and take no part are no more to run: two notes and a zone.
    const notes = readFactory(
      factoryDoc(
        [
          { id: 'note', label: 'A note', role: 'none' },
          { id: 'other', label: 'Another', role: 'none' },
          { id: 'zone', kind: 'zone', label: 'A zone' },
        ],
        [],
      ),
    )
    expect(notes.stations.size).toBe(3)
    expect(chipWords(chip({ graph: notes, whatIf: 'A second reviewer', advice: [{ level: 'warning' }] }))).toEqual({ before: '', text: 'Nothing to run yet', tone: 'plain', after: '', busy: false, toFix: false })
  })

  it('a tour, in the lead’s part, run or not: "A tour in 8 steps: nothing travels"', () => {
    const { graph } = closing()
    const tour = scenario({ id: 'tour', name: 'The platform, part by part', steps: tourSteps })
    expect(isTour(tour)).toBe(true)
    // Not run.
    expect(chipWords(chip({ graph, scenario: tour, part: 'lead' }))).toEqual({ before: '', text: 'A tour in 8 steps: nothing travels', tone: 'plain', after: '', busy: false, toFix: false })
    // Run: the engine sends nothing for the lead of a tour, and the chip says the same.
    const run = simulate(graph, tour, { part: 'lead' })
    expect(run.totals.started).toBe(0)
    expect(chipWords(chip({ graph, scenario: tour, part: 'lead', run, status: 'ready' })).text).toBe('A tour in 8 steps: nothing travels')
    expect(chipWords(chip({ graph, scenario: tour, part: 'lead', run, status: 'working' })).text).toBe('A tour in 8 steps: nothing travels')
    // One step is one step.
    expect(chipWords(chip({ graph, scenario: { ...tour, steps: tourSteps.slice(0, 1) }, part: 'lead' })).text).toBe('A tour in 1 step: nothing travels')
  })

  it('a tour that was given a stream, in the load’s part: what the stream came to', () => {
    const line = lineWithReviewer()
    const graph = readFactory(factoryDoc(line.shapes, line.connectors))
    const tour = scenario({ id: 'tour', steps: tourSteps, load: 'stream', clock: { lasts: DAY } })
    const run = simulate(graph, tour, { part: 'load' })
    expect(run.totals.started).toBeGreaterThan(1)
    expect(chipWords(chip({ graph, scenario: tour, part: 'load', run, status: 'ready' })).text).toBe(runHeadline(run, graph))
    expect(runHeadline(run, graph)).toMatch(/^\d+ of \d+ done/)
  })

  it('no run yet, something will not run: "2 will not run", in the bad tone, and a click goes to it', () => {
    const { graph } = closing()
    const words = chipWords(chip({ graph, advice: [{ level: 'error' }, { level: 'error' }, { level: 'warning' }, { level: 'hint' }] }))
    expect(words).toEqual({ before: '', text: '2 will not run', tone: 'bad', after: '1 worth fixing', busy: false, toFix: true })
    expect(chipWords(chip({ graph, advice: [{ level: 'error' }] }))).toMatchObject({ text: '1 will not run', tone: 'bad', after: '', toFix: true })
  })

  it('no run yet otherwise: no headline, and "3 worth fixing" stands alone when there are any, never ideas', () => {
    const { graph } = closing()
    expect(chipWords(chip({ graph }))).toEqual({ before: '', text: '', tone: 'plain', after: '', busy: false, toFix: false })
    const three = chipWords(chip({ graph, advice: [{ level: 'warning' }, { level: 'warning' }, { level: 'warning' }, { level: 'hint' }, { level: 'hint' }] }))
    expect(three).toEqual({ before: '', text: '', tone: 'plain', after: '3 worth fixing', busy: false, toFix: true })
    expect(chipWords(chip({ graph, advice: [{ level: 'hint' }] }))).toMatchObject({ text: '', after: '', toFix: false })
    // A record that is in the store while the store says there is no run counts as none.
    expect(chipWords(chip({ graph, run: closing().run, status: 'none' })).text).toBe('')
  })

  it('being worked out: "Working it out…", with the spinner', () => {
    const one = closing()
    expect(chipWords(ofRun(one, { status: 'working', advice: [{ level: 'warning' }] }))).toEqual({ before: '', text: 'Working it out…', tone: 'plain', after: '', busy: true, toFix: false })
    expect(chipWords(chip({ graph: one.graph, status: 'working', whatIf: 'A second reviewer' }))).toMatchObject({ before: 'What if: A second reviewer', text: 'Working it out…', busy: true })
  })

  it('the lead, done: "Done in 2.1 days, $0.72"', () => {
    const one = closing()
    expect(one.run.part).toBe('lead')
    expect(runHeadline(one.run, one.graph)).toBe('Done in 2.1 days, $0.72')
    expect(chipWords(ofRun(one))).toEqual({ before: '', text: 'Done in 2.1 days, $0.72', tone: 'plain', after: '', busy: false, toFix: false })
  })

  it('the lead, ended badly: "Failed at CI pipeline after 23 min, $0.91"', () => {
    const one = redBuild()
    expect(one.run.totals).toMatchObject({ started: 1, done: 0, failed: 1 })
    expect(runHeadline(one.run, one.graph)).toBe('Failed at CI pipeline after 23 min, $0.91')
    expect(chipWords(ofRun(one)).text).toBe('Failed at CI pipeline after 23 min, $0.91')
  })

  it('the lead, ended badly: "Dropped at Filter after 1 s"', () => {
    const one = filtered()
    expect(one.run.totals).toMatchObject({ started: 1, done: 0, dropped: 1 })
    expect(runHeadline(one.run, one.graph)).toBe('Dropped at Filter after 1 s')
    expect(chipWords(ofRun(one)).text).toBe('Dropped at Filter after 1 s')
  })

  it('the lead, not ended: "Still at Wait for documents after 8 h"', () => {
    const one = waiting()
    expect(one.run.totals).toMatchObject({ started: 1, done: 0, open: 1 })
    expect(runHeadline(one.run, one.graph)).toBe('Still at Wait for documents after 8 h')
    expect(chipWords(ofRun(one)).text).toBe('Still at Wait for documents after 8 h')
  })

  it('a load that is a stream: "127 of 437 done, 32 h typical, $6.50 each", with the record’s own numbers', () => {
    const line = lineWithReviewer()
    const one = made(line.shapes, line.connectors, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    const { totals } = one.run
    // The reviewer falls behind: some are done, more are not, and what was done cost something.
    expect(totals.started).toBeGreaterThan(totals.done)
    expect(totals.done).toBeGreaterThan(1)
    expect(totals.leadTime).not.toBeNull()
    expect(totals.costPerDone).toBeGreaterThan(0)
    const said = `${formatCount(totals.done)} of ${formatCount(totals.started)} done, ${formatSpan(totals.leadTime?.typical ?? 0)} typical, ${formatMoney(totals.costPerDone ?? 0)} each`
    expect(runHeadline(one.run, one.graph)).toBe(said)
    expect(said).toMatch(/^\d+ of \d+ done, [\d.]+ (s|min|h|days?) typical, \$[\d.,]+ each$/)
    expect(chipWords(ofRun(one)).text).toBe(said)
  })

  it('a load that is listed: "40 of 40 done in 4.4 days, $1.76 each", with the run’s length', () => {
    const line = lineWithReviewer()
    const one = made(line.shapes, line.connectors, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] }))
    const { totals } = one.run
    expect(totals).toMatchObject({ started: 40, done: 40 })
    const said = `40 of 40 done in ${formatSpan(one.run.ended)}, ${formatMoney(totals.costPerDone ?? 0)} each`
    expect(runHeadline(one.run, one.graph)).toBe(said)
    expect(said).toMatch(/^40 of 40 done in [\d.]+ (min|h|days?), \$[\d.]+ each$/)
    expect(said).not.toContain('typical')
    expect(chipWords(ofRun(one)).text).toBe(said)
  })

  it('the open inner diagram alone (I7): the same, after "This diagram alone:"', () => {
    const spec = doorway()
    const inside = readFactory(factoryDoc(spec.shapes, spec.connectors, spec.inner), { root: 'in' })
    const run = simulate(inside, scenario(), { part: 'lead' })
    // Compile takes 40 s and costs $2, Test takes 20 s and passes first.
    expect(runHeadline(run, inside)).toBe('Done in 1 min, $2')
    expect(chipWords(chip({ graph: inside, run, status: 'ready', scenario: run.scenario, alone: true })).text).toBe('This diagram alone: Done in 1 min, $2')
    // Its own source sends every 5 s: a minute of that, alone.
    const stream = simulate(inside, scenario({ load: 'stream', clock: { lasts: 60 } }))
    expect(stream.totals.started).toBeGreaterThan(1)
    expect(chipWords(chip({ graph: inside, run: stream, status: 'ready', scenario: stream.scenario, part: 'load', alone: true })).text).toBe(`This diagram alone: ${runHeadline(stream, inside)}`)
    expect(runHeadline(stream, inside)).toMatch(/^\d+ of \d+ done/)
  })

  it('the open inner diagram alone, and the scenario in hand sends nothing into it: "Nothing of this scenario comes in here"', () => {
    // A ticket, an agent, the main branch; beside the line a review agent with a diagram inside. The story names
    // where its work starts and goes straight to the main branch: it never passes the review agent.
    const doc = factoryDoc(
      [
        { id: 'ticket', label: 'New ticket', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 10 * MIN, varies: 0, cost: 1, outcomes: { done: 0.9, unsure: 0.1 } },
        { id: 'main', label: 'Main branch', by: 'system' },
        { id: 'review', label: 'Review agent', by: 'agent', workers: 1, inside: 'in' },
      ],
      [
        { id: 'a', from: 'ticket', to: 'agent' },
        { id: 'b', from: 'agent', to: 'main', on: 'done' },
        { id: 'c', from: 'agent', to: 'review', on: 'unsure' },
        { id: 'd', from: 'review', to: 'main' },
      ],
      {
        in: {
          shapes: [
            { id: 'read', label: 'Read the change', by: 'agent', workers: 1, takes: 60, varies: 0, cost: 0.2 },
            { id: 'say', label: 'Write the verdict', by: 'agent', workers: 1, takes: 30, varies: 0, cost: 0.1 },
          ],
          connectors: [{ id: 'i1', from: 'read', to: 'say' }],
        },
      },
    )
    const told = scenario({
      id: 'told',
      name: 'A ticket becomes a change',
      starts: [{ at: { node: 'ticket' }, when: 0 }],
      steps: [
        { id: 's1', hops: [{ edge: 'a' }], say: 'A ticket reaches the agent.' },
        { id: 's2', hops: [{ edge: 'b' }], say: 'It lands on the main branch.' },
      ],
    })
    // As the store works it out (I7): the whole drawing first, and no work reaches the diagram inside…
    const whole = readFactory(doc)
    const outside = simulate(whole, told, { part: 'lead' })
    expect(runHeadline(outside, whole)).toBe('Done in 10 min, $1')
    expect(outside.spans.some((span) => span.at.includes('/'))).toBe(false)
    // …so that diagram alone, with the same scenario: nothing starts in it.
    const inside = readFactory(doc, { root: 'in' })
    const run = simulate(inside, told, { part: 'lead' })
    expect(run.totals.started).toBe(0)
    expect(run.items).toHaveLength(0)
    const state = chip({ graph: inside, run, status: 'ready', scenario: told, alone: true })
    expect(chipWords(state)).toEqual({ before: '', text: 'Nothing of this scenario comes in here', tone: 'plain', after: '', busy: false, toFix: false })
    // The load's part of the same story sends nothing in either.
    const load = simulate(inside, told)
    expect(load.totals.started).toBe(0)
    expect(chipWords({ ...state, run: load, part: 'load' }).text).toBe('Nothing of this scenario comes in here')
    // What stands before and after it stays, and so do the six seconds after an edit and the spinner.
    expect(chipWords({ ...state, whatIf: 'A second reviewer', advice: [{ level: 'warning' }] })).toEqual({
      before: 'What if: A second reviewer',
      text: 'Nothing of this scenario comes in here',
      tone: 'plain',
      after: '1 worth fixing',
      busy: false,
      toFix: true,
    })
    const lastChange = { say: 'After your change: cost $2, was $1', at: 10_000 }
    expect(chipWords({ ...state, lastChange, now: 12_000 }).text).toBe('After your change: cost $2, was $1')
    expect(chipWords({ ...state, lastChange, now: 16_000 }).text).toBe('Nothing of this scenario comes in here')
    expect(chipWords({ ...state, status: 'working' })).toMatchObject({ text: 'Working it out…', busy: true })
    // The sentence is the open inner diagram's: the same record said of a whole drawing reads as it did, and so does `runHeadline`.
    expect(chipWords({ ...state, alone: false }).text).toBe('No work entered')
    expect(runHeadline(run, inside)).toBe('No work entered')
    // A scenario that names no start comes in at the diagram's first shape: the row of the table, as before.
    const day = simulate(inside, scenario(), { part: 'lead' })
    expect(day.totals.started).toBe(1)
    expect(chipWords(chip({ graph: inside, run: day, status: 'ready', scenario: day.scenario, alone: true })).text).toBe('This diagram alone: Done in 1.5 min, $0.30')
    // A record of the diagram alone that is still being worked out has work in it and no totals yet: it is not "nothing".
    const growing = startSimulation(inside, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    growing.advance(HOUR, 50)
    expect(growing.done).toBe(false)
    expect(growing.run.totals.started).toBe(0)
    expect(chipWords(chip({ graph: inside, run: growing.run, status: 'ready', scenario: growing.run.scenario, part: 'load', alone: true })).text).toBe('This diagram alone: Working it out…')
  })

  it('on a shipped example, no inner diagram alone ever says "No work entered"', () => {
    // "AI software factory": three diagrams inside shapes, two told scenarios and the built-in working day.
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example "ai-software-factory" is gone')
    const inner = Object.keys(doc.diagrams ?? {})
    expect(inner.length).toBeGreaterThan(0)
    let nothing = 0
    for (const root of inner) {
      const inside = readFactory(doc, { root })
      for (const told of scenariosOf(doc)) {
        for (const part of ['lead', 'load'] as const) {
          const run = simulate(inside, told, part === 'lead' ? { part } : {})
          const said = chipWords(chip({ graph: inside, run, status: 'ready', scenario: told, part, alone: true })).text
          const where = `${root}, ${told.name}, ${part}: ${said}`
          expect(said, where).not.toContain('No work entered')
          // The rows that come first whatever the run: nothing takes part in there, or the scenario is a tour.
          if (said === 'Nothing to run yet' || said.startsWith('A tour in ')) continue
          if (run.totals.started === 0) {
            nothing++
            expect(said, where).toBe('Nothing of this scenario comes in here')
          } else {
            expect(said, where).toBe(`This diagram alone: ${runHeadline(run, inside)}`)
          }
        }
      }
    }
    // Its told scenarios start outside every one of these diagrams (the checker saw it inside "Always-on agent").
    expect(nothing).toBeGreaterThan(0)
  })

  it('before the headline, when there is one: "What if: A second reviewer"', () => {
    const one = closing()
    expect(chipWords(ofRun(one, { whatIf: 'A second reviewer' }))).toMatchObject({ before: 'What if: A second reviewer', text: 'Done in 2.1 days, $0.72' })
    expect(chipWords(chip({ graph: one.graph, whatIf: 'A second reviewer' }))).toMatchObject({ before: 'What if: A second reviewer', text: '' })
    expect(chipWords(ofRun(one, { whatIf: '  ' })).before).toBe('')
    expect(chipWords(ofRun(one)).before).toBe('')
  })

  it('after it, in muted ink: "3 worth fixing", never ideas, and then a click goes to them', () => {
    const one = closing()
    const words = chipWords(ofRun(one, { advice: [{ level: 'warning' }, { level: 'hint' }, { level: 'warning' }, { level: 'warning' }, { level: 'hint' }] }))
    expect(words).toEqual({ before: '', text: 'Done in 2.1 days, $0.72', tone: 'plain', after: '3 worth fixing', busy: false, toFix: true })
    expect(chipWords(ofRun(one, { advice: [{ level: 'hint' }, { level: 'hint' }] }))).toMatchObject({ after: '', toFix: false })
    // With a run on the stage what will not run is not counted in words, but the click still goes to it.
    expect(chipWords(ofRun(one, { advice: [{ level: 'error' }] }))).toMatchObject({ text: 'Done in 2.1 days, $0.72', after: '', toFix: true })
  })

  it('for six seconds after an edit that changed the run: what the edit did, in the headline’s place', () => {
    const one = closing()
    const lastChange = { say: 'After your change: 19 done, was 18', at: 10_000 }
    expect(chipWords(ofRun(one, { lastChange, now: 10_000 })).text).toBe('After your change: 19 done, was 18')
    expect(chipWords(ofRun(one, { lastChange, now: 15_999 })).text).toBe('After your change: 19 done, was 18')
    expect(chipWords(ofRun(one, { lastChange, now: 16_000 })).text).toBe('Done in 2.1 days, $0.72')
    // What stands before and after stays where it is.
    expect(chipWords(ofRun(one, { lastChange, now: 12_000, whatIf: 'A second reviewer', advice: [{ level: 'warning' }] }))).toEqual({
      before: 'What if: A second reviewer',
      text: 'After your change: 19 done, was 18',
      tone: 'plain',
      after: '1 worth fixing',
      busy: false,
      toFix: true,
    })
    // While the run is being worked out again the chip says so; an edit with nothing to say says nothing.
    expect(chipWords(ofRun(one, { lastChange, now: 12_000, status: 'working' })).text).toBe('Working it out…')
    expect(chipWords(ofRun(one, { lastChange: { say: '', at: 10_000 }, now: 12_000 })).text).toBe('Done in 2.1 days, $0.72')
  })

  it('never says "out of date", "Not run yet" or "N to fix"', () => {
    const one = closing()
    const states: ChipState[] = [
      chip({ graph: one.graph }),
      chip({ graph: one.graph, advice: [{ level: 'error' }, { level: 'warning' }] }),
      ofRun(one, { status: 'old' }),
      ofRun(one, { status: 'old', advice: [{ level: 'error' }, { level: 'warning' }] }),
      ofRun(one, { status: 'working' }),
    ]
    for (const state of states) {
      const words = chipWords(state)
      const all = `${words.before} ${words.text} ${words.after}`
      expect(all).not.toMatch(/out of date|not run yet|to fix/i)
    }
    // A run that is out of date is still said by its headline until the new one is there.
    expect(chipWords(ofRun(one, { status: 'old' })).text).toBe('Done in 2.1 days, $0.72')
  })
})

describe('runHeadline: one sentence for a run (2.5)', () => {
  it('names the shape as the run was made, and as the drawing has it when the record has no names', () => {
    const one = redBuild()
    const renamed = readFactory(
      factoryDoc(
        [
          { id: 'ticket', label: 'New ticket', role: 'source', by: 'system', every: 600, varies: 0 },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 13 * MIN, varies: 0, cost: 0.91 },
          { id: 'ci', label: 'Checks', by: 'code', workers: 1, takes: 10 * MIN, varies: 0, outcomes: { failed: 1 } },
        ],
        [
          { id: 'a', from: 'ticket', to: 'agent' },
          { id: 'b', from: 'agent', to: 'ci' },
        ],
      ),
    )
    // The run says what the shape was called when it was made.
    expect(runHeadline(one.run, renamed)).toBe('Failed at CI pipeline after 23 min, $0.91')
    // A record from before runs carried names is read on the drawing.
    expect(runHeadline({ ...one.run, names: {} }, renamed)).toBe('Failed at Checks after 23 min, $0.91')
    // Neither knows the shape: the sentence leaves the place out.
    expect(runHeadline({ ...one.run, names: {} }, readFactory(createDocument()))).toBe('Failed after 23 min, $0.91')
  })

  it('work that ended inside a shape is said of that shape, which is the one on the stage', () => {
    const spec = doorway()
    // The test inside fails first, and failed work has no way on out of "Build".
    const inner = { in: { shapes: spec.inner!.in.shapes.map((shape) => (shape.id === 'test' ? { ...shape, outcomes: { failed: 0.85, passed: 0.15 } } : shape)), connectors: spec.inner!.in.connectors } }
    const one = made(
      spec.shapes,
      spec.connectors.filter((connector) => connector.id !== 'd4' && connector.id !== 'd5'),
      scenario(),
      { part: 'lead' },
      inner,
    )
    expect(one.run.totals).toMatchObject({ started: 1, failed: 1 })
    expect(runHeadline(one.run, one.graph)).toBe('Failed at Build after 1 min, $2')
  })

  it('a piece of work that was split and joined again is one piece of work', () => {
    const lanes = splitAndJoin()
    const one = made(lanes.shapes, lanes.connectors, scenario(), { part: 'lead' })
    expect(one.run.totals.started).toBe(1)
    expect(runHeadline(one.run, one.graph)).toMatch(/^(Done in|Failed at .+ after|Dropped at .+ after|Still at .+ after) /)
  })

  it('a cost of nothing is left out, for one piece of work and for many', () => {
    const free: ShapeSpec[] = [
      { id: 'src', label: 'Source', role: 'source', by: 'system', every: 600, varies: 0 },
      { id: 'step', label: 'Step', by: 'code', workers: 1, takes: 49 * MIN, varies: 0 },
    ]
    const way: ConnectorSpec[] = [{ id: 'a', from: 'src', to: 'step' }]
    expect(runHeadline(made(free, way, scenario(), { part: 'lead' }).run, readFactory(createDocument()))).toBe('Done in 49 min')
    const list = made(free, way, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    expect(list.run.totals.cost).toBe(0)
    expect(runHeadline(list.run, list.graph)).toBe(`3 of 3 done in ${formatSpan(list.run.ended)}`)
    const stream = made(free, way, scenario({ load: 'stream', clock: { lasts: DAY } }))
    expect(runHeadline(stream.run, stream.graph)).toBe(`${formatCount(stream.run.totals.done)} of ${formatCount(stream.run.totals.started)} done, ${formatSpan(stream.run.totals.leadTime?.typical ?? 0)} typical`)
  })

  it('a stream of which nothing was done says what was spent instead of what each cost', () => {
    // An agent that takes three days, watched for one: everything is still open, and the calls it made are paid for.
    const one = made(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', every: HOUR, varies: 0 },
        { id: 'agent', label: 'Agent', by: 'agent', workers: 2, takes: 3 * DAY, varies: 0 },
        { id: 'model', label: 'Model', by: 'system', takes: 6, varies: 0, cost: 0.5 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'model', role: 'call', times: 1 },
      ],
      scenario({ load: 'stream', clock: { lasts: DAY } }),
    )
    const { totals } = one.run
    expect(totals.done).toBe(0)
    expect(totals.started).toBeGreaterThan(1)
    const spent = totals.cost > 0 ? `, ${formatMoney(totals.cost)} spent` : ''
    expect(runHeadline(one.run, one.graph)).toBe(`0 of ${formatCount(totals.started)} done${spent}`)
  })

  it('what was sent by hand beside a lead is counted with it: the strip speaks of the whole run', () => {
    const line = lineWithReviewer()
    const graph = readFactory(factoryDoc(line.shapes, line.connectors))
    const run = simulate(graph, scenario(), { part: 'lead', extra: { starts: [{ at: { node: 'tickets' }, when: 60 }] } })
    expect(run.totals.started).toBe(2)
    expect(runHeadline(run, graph)).toMatch(/^\d of 2 done in /)
  })

  it('one piece of work is said as one, whichever part the run is of', () => {
    const line = lineWithReviewer()
    const graph = readFactory(factoryDoc(line.shapes, line.connectors))
    const lead = simulate(graph, scenario(), { part: 'lead' })
    const load = simulate(graph, scenario(), { part: 'load' })
    expect(lead.totals.started).toBe(1)
    expect(load.totals.started).toBe(1)
    for (const run of [lead, load]) expect(runHeadline(run, graph)).toBe(`Done in ${formatSpan(run.totals.leadTime?.typical ?? -1)}, ${formatMoney(run.totals.cost)}`)
  })

  it('what is left of a record that kept only what it came to is still said, without a place', () => {
    // Another program's record, or one cut down to its totals: no items, no spans, no names, no scenario.
    const bare = (run: FactoryRun): FactoryRun => ({ totals: run.totals, ended: run.ended }) as FactoryRun
    const nothing = readFactory(createDocument())
    expect(runHeadline(bare(closing().run), nothing)).toBe('Done in 2.1 days, $0.72')
    expect(runHeadline(bare(redBuild().run), nothing)).toBe('Failed after 23 min, $0.91')
    expect(runHeadline(bare(filtered().run), nothing)).toBe('Dropped after 1 s')
    expect(runHeadline(bare(waiting().run), nothing)).toBe('Still open after 8 h')
    // With no scenario to say that it was listed, many pieces of work are said as a stream is.
    const line = lineWithReviewer()
    const list = made(line.shapes, line.connectors, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] }))
    expect(runHeadline(bare(list.run), nothing)).toBe(`40 of 40 done, ${formatSpan(list.run.totals.leadTime?.typical ?? -1)} typical, ${formatMoney(list.run.totals.costPerDone ?? -1)} each`)
  })

  it('says so when nothing entered, and that a record still being worked out is just that', () => {
    // The lead's part of a tour: the engine sends nothing.
    const quiet = made(lineWithReviewer().shapes, lineWithReviewer().connectors, scenario({ steps: tourSteps }), { part: 'lead' })
    expect(quiet.run.totals.started).toBe(0)
    expect(quiet.run.items).toHaveLength(0)
    expect(runHeadline(quiet.run, quiet.graph)).toBe('No work entered')
    // A record that grows has work in it and no totals yet.
    const line = lineWithReviewer()
    const graph = readFactory(factoryDoc(line.shapes, line.connectors))
    const simulation = startSimulation(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    simulation.advance(DAY, 200)
    expect(simulation.done).toBe(false)
    expect(simulation.run.items.length).toBeGreaterThan(0)
    expect(runHeadline(simulation.run, graph)).toBe('Working it out…')
    simulation.advance(Infinity)
    expect(runHeadline(simulation.run, graph)).toMatch(/^\d+ of \d+ done/)
  })
})

describe('where nothing in the drawing says how work runs: how far the work got, never a time or a cost', () => {
  /** A length of time or a sum of money, as a headline says them. */
  const FIGURE = /\d ?(s|min|h|days?)\b|\$/

  it.each([
    ['done', closing, 'Work came to 3 of 3 shapes'],
    ['failed', redBuild, 'Work came to 3 of 4 shapes'],
    ['dropped', filtered, 'Work came to 2 of 3 shapes'],
    ['not ended', waiting, 'Work came to 2 of 3 shapes'],
  ] as const)('one piece of work, %s', (_how, make, said) => {
    const { run, graph } = make()
    expect(runHeadline(run, graph)).toMatch(FIGURE)
    expect(runHeadline(run, graph, false)).toBe(said)
  })

  it('many pieces of work: the same sentence, with no count that was done in a time', () => {
    const line = lineWithReviewer()
    const listed = made(line.shapes, line.connectors, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] }))
    const stream = made(line.shapes, line.connectors, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    for (const { run, graph } of [listed, stream]) {
      expect(runHeadline(run, graph)).toMatch(FIGURE)
      expect(runHeadline(run, graph, false)).toMatch(/^Work came to \d+ of \d+ shapes$/)
    }
  })

  it('one shape is said as one, and a shape that takes no part is not counted', () => {
    const { run, graph } = made(
      [
        { id: 'desk', label: 'Desk', role: 'source', by: 'system', every: 600, varies: 0 },
        { id: 'note', label: 'A note', role: 'none' },
      ],
      [],
      scenario(),
      { part: 'lead' },
    )
    expect(run.totals.started).toBe(1)
    expect(runHeadline(run, graph, false)).toBe('Work came to 1 of 1 shape')
  })

  it('a record that nothing entered, and one still being worked out, read as on every drawing', () => {
    const { run, graph } = closing()
    const none: FactoryRun = { ...run, items: [], totals: { ...run.totals, started: 0, done: 0 } }
    expect(runHeadline(none, graph, false)).toBe(runHeadline(none, graph))
    const working: FactoryRun = { ...run, totals: { ...run.totals, started: 0, done: 0 } }
    expect(runHeadline(working, graph, false)).toBe('Working it out…')
  })

  it('the chip says it in the headline’s place, after "This diagram alone:" too, and as before where the drawing says work', () => {
    const one = closing()
    expect(chipWords(ofRun(one, { saysWork: false })).text).toBe('Work came to 3 of 3 shapes')
    expect(chipWords(ofRun(one, { saysWork: false, alone: true })).text).toBe('This diagram alone: Work came to 3 of 3 shapes')
    expect(chipWords(ofRun(one, { saysWork: true })).text).toBe('Done in 2.1 days, $0.72')
    expect(chipWords(ofRun(one)).text).toBe('Done in 2.1 days, $0.72')
  })

  it('a drawing read from a draw.io file: no "Done in" and no "$" after its one piece of work', async () => {
    const file = drawn(box('a', 'Storefront', 40, 40), box('b', 'Orders', 300, 40), box('c', 'Ledger', 560, 40), arrow('d', 'a', 'b'), arrow('e', 'b', 'c'))
    const read = await readDrawio(bytesOf(file), 'shop.drawio')
    if ('refused' in read) throw new Error('the file was refused')
    const { doc } = read.pages[0]
    const graph = readFactory(doc)
    const run = simulate(graph, scenario(), { part: 'lead' })
    expect(run.totals.started).toBe(1)
    expect(runHeadline(run, graph)).toMatch(/^Done in /)
    const { text } = chipWords(chip({ graph, run, status: 'ready', scenario: run.scenario, saysWork: !saysNoWork(doc) }))
    expect(text).toBe('Work came to 3 of 3 shapes')
    expect(text).not.toContain('Done in')
    expect(text).not.toContain('$')
  })
})

describe('the run chip where the flows of the drawing would play with no run made', () => {
  it('says nothing of a run where no shape takes part and a dot would travel at a press of Play: never "Nothing to run yet" over a live Play', () => {
    const notes = readFactory(factoryDoc([{ id: 'note', label: 'A note', role: 'none' }], []))
    expect(chipWords(chip({ graph: notes })).text).toBe('Nothing to run yet')
    expect(chipWords(chip({ graph: notes, flowsWouldPlay: true }))).toEqual({ before: '', text: '', tone: 'plain', after: '', busy: false, toFix: false })
  })

  it('says what it says at rest where a run can be made', () => {
    const { graph } = closing()
    const advice: ChipState['advice'] = [{ level: 'warning' }]
    expect(chipWords(chip({ graph, advice, flowsWouldPlay: true }))).toEqual(chipWords(chip({ graph, advice })))
    expect(chipWords(chip({ graph, advice, flowsWouldPlay: true }))).toMatchObject({ text: '', after: '1 worth fixing' })
  })
})

describe('the reference, "Agent platform 2027": a headline for the lead and for the load of every scenario', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const names = new Set([...graph.stations.values()].map((station) => station.label.trim()))
  const LEAD = /^(Done in (.+?)|(Failed|Dropped|Still) at (.+) after (.+?))(, \$[\d.,]+)?$/
  const LOAD = /^[\d,]+ of [\d,]+ done( in [\d.,]+ (s|min|h|days?))?(, [\d.,]+ (s|min|h|days?) typical)?(, \$[\d.,]+ (each|spent))?$/

  it('has scenarios to tell', () => {
    expect(scenariosOf(doc).length).toBeGreaterThan(1)
  })

  it.each(scenariosOf(doc).map((one) => [one.name, one] as const))('%s', (_name, told) => {
    const lead = simulate(graph, told, { part: 'lead' })
    const load = simulate(graph, told, { part: 'load' })
    const leadSaid = chipWords({ run: lead, status: 'ready', graph, scenario: told, part: 'lead', advice: [], whatIf: null, alone: false, lastChange: null, now: 0 }).text
    if (isTour(told)) {
      expect(leadSaid).toBe(`A tour in ${told.steps.length} steps: nothing travels`)
    } else if (lead.totals.started === 0) {
      // A scenario whose lead the drawing cannot start (the reference is being redrawn): the sentence says so.
      expect(leadSaid).toBe('No work entered')
    } else {
      // The lead is one piece of work, said as one: done, or where it ended or is, by a name of the drawing.
      expect(lead.totals.started).toBe(1)
      expect(leadSaid).toBe(runHeadline(lead, graph))
      const found = LEAD.exec(leadSaid)
      expect(found, leadSaid).not.toBeNull()
      if (found?.[4]) expect(names.has(found[4]), leadSaid).toBe(true)
      if (lead.totals.done === 1) expect(leadSaid.startsWith(`Done in ${formatSpan(lead.totals.leadTime?.typical ?? -1)}`), leadSaid).toBe(true)
    }
    const loadSaid = runHeadline(load, graph)
    if (load.totals.started > 1) {
      expect(loadSaid, loadSaid).toMatch(LOAD)
      expect(loadSaid.startsWith(`${formatCount(load.totals.done)} of ${formatCount(load.totals.started)} done`)).toBe(true)
      // A stream says what is typical, a list how long it all took.
      if (told.load === 'stream') expect(loadSaid).not.toContain(' done in ')
      else expect(loadSaid).toContain(` done in ${formatSpan(load.ended)}`)
    } else if (load.totals.started === 1) {
      expect(loadSaid, loadSaid).toMatch(LEAD)
    } else {
      expect(loadSaid).toBe('No work entered')
    }
  })
})

describe('the headline of a run that ended too big', () => {
  const flood = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  const hours = scenario({ id: 'hours', name: 'Two hours', load: 'stream', clock: { lasts: 7200 } })
  const graph = readFactory(flood)

  it('says the stop and the day of it, and no count of what was done by then as if it were the whole run', () => {
    const whole = simulate(graph, hours, { part: 'load' })
    expect(runHeadline(whole, graph)).toMatch(/^[\d,]+ of [\d,]+ done, /)
    const cut = simulate(graph, hours, { part: 'load', limits: { items: 300 } })
    expect(cut.stopped).toBe('tooBig')
    expect(runHeadline(cut, graph)).toBe('Stopped on day 1, too big to work out whole')
    expect(runHeadline(cut, graph, false)).toBe('Stopped on day 1, too big to work out whole')
    const chip = chipWords({ run: cut, status: 'ready', graph, scenario: hours, part: 'load', advice: [], whatIf: 'More at a', alone: false, lastChange: null, now: 0 })
    expect([chip.before, chip.text]).toEqual(['What if: More at a', 'Stopped on day 1, too big to work out whole'])
  })
})
