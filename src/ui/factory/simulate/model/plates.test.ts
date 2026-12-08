import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import type { FactoryGraph } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR, scenario } from '../../../../factory/engine/testkit'
import { servedBy } from '../../../../factory/findings'
import type { RunFinding } from '../../../../factory/findings'
import { formatCount, formatSpan } from '../../../../factory/words'
import { factoryOf } from '../../../../model/factory'
import type { FactoryRun, ScenarioChange } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { batchWithInbox, runOf } from './fixtures'
import { MOST_PLATES, noWayOnAt, plates } from './plates'
import type { PlateInput } from './plates'
import { skipSet } from './whatIf'
import type { WhatIf } from './whatIf'
import { describeChangeHere, workWords } from './words'

/**
 * The plates of the Simulate view (docs/design/ai-factory-spec.md, 10.6 "On the stage", and 6.4), on runs the
 * engine makes. No figure of a run is pinned: a plate is held to the record, and its words to the specification's.
 */

function whatIf(changes: ScenarioChange[], name = 'A what-if'): WhatIf {
  return { id: 'w1', name, changes }
}

/**
 * Where the pieces of work of a run ended as failed, most first, as the reader's `cases()` have them (4.2): what
 * a plate's count is held to.
 */
function failedAt(run: FactoryRun, graph: FactoryGraph): Array<{ at: string; count: number }> {
  const counts = new Map<string, number>()
  for (const one of readRun(run, graph).cases()) if (one.fate === 'failed') counts.set(one.at, (counts.get(one.at) ?? 0) + 1)
  return [...counts].map(([at, count]) => ({ at, count })).sort((a, b) => b.count - a.count)
}

/** How the pieces of work that failed ended their last visit, by outcome, from the same cases. */
function failedHow(run: FactoryRun, graph: FactoryGraph): Record<string, number> {
  const how: Record<string, number> = {}
  for (const one of readRun(run, graph).cases()) if (one.fate === 'failed') how[one.outcome] = (how[one.outcome] ?? 0) + 1
  return how
}

/** What `plates` is asked with nothing compared, no what-if, the main diagram on the stage and nothing waiting. */
function ask(run: FactoryRun, graph: FactoryGraph, more: Partial<PlateInput> = {}): PlateInput {
  return { run, graph, whatIf: null, compared: null, scope: '', waitsMost: null, ...more }
}

/**
 * A ticket every half hour, day and night; an agent that calls a model three times; one reviewer who reads for
 * twenty minutes in office hours and so falls behind; an end. Every number a test names is spelled out here.
 */
function lineWithReviewer() {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600, varies: 0.5 },
      { id: 'model', label: 'Model', by: 'system', workers: 8, takes: 6, varies: 0.5 },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office', outcomes: { approved: 1 } },
      { id: 'merged', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'askModel', from: 'agent', to: 'model', role: 'call', times: 3, carries: 'model-call' },
      { id: 'toReviewer', from: 'agent', to: 'reviewer', carries: 'pull-request' },
      { id: 'toMerged', from: 'reviewer', to: 'merged', on: 'approved' },
    ],
  )
}

/** A source, a shape with a diagram inside (two steps, the second fails one in five with no way on), an end. */
function withInside() {
  return factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, inside: 'tools' },
      { id: 'merged', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toMerged', from: 'agent', to: 'merged' },
    ],
    {
      tools: {
        shapes: [
          { id: 'plan', label: 'Plan', by: 'agent', workers: 1, takes: 300, varies: 0.5 },
          { id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 600, varies: 0.5, outcomes: { passed: 0.8, failed: 0.2 } },
        ],
        connectors: [{ id: 'toTool', from: 'plan', to: 'tool' }],
      },
    },
  )
}

describe('the plate "Waits most"', () => {
  const { run, graph } = runOf(lineWithReviewer())
  const longest = run.stations.reviewer.longestLine

  it('says the line now and the longest line of the run, with the day the run ends on', () => {
    const [plate, ...rest] = plates(ask(run, graph, { waitsMost: { at: 'reviewer', waiting: 51, oldest: 4 * HOUR, was: null } }))
    expect(rest).toEqual([])
    // A working week from a Monday at 09:00 ends on Saturday.
    expect(plate).toEqual({ id: 'simulate.waitsMost', at: { node: 'reviewer' }, title: 'Waits most', text: `51 waiting now. ${formatCount(longest)} by Saturday.`, tone: 'warn' })
    expect(longest).toBeGreaterThan(51)
  })

  it('stands once its line has reached three (10.6), however long the first in line has waited', () => {
    const standing = (waitsMost: NonNullable<PlateInput['waitsMost']>): boolean => plates(ask(run, graph, { waitsMost })).some((plate) => plate.id === 'simulate.waitsMost')
    expect(standing({ at: 'reviewer', waiting: 3, oldest: 0, was: null })).toBe(true)
    expect(standing({ at: 'reviewer', waiting: 2, oldest: 0, was: null })).toBe(false)
    // A long wait is no line: the first design's "twice what a visit takes" is gone.
    expect(standing({ at: 'reviewer', waiting: 2, oldest: 3 * DAY, was: null })).toBe(false)
    expect(standing({ at: 'reviewer', waiting: 1, oldest: 40 * 60, was: null, longestLine: 2, longestWait: 3 * DAY })).toBe(false)
    expect(standing({ at: 'merged', waiting: 1, oldest: HOUR, was: null })).toBe(false)
    expect(standing({ at: 'reviewer', waiting: 0, oldest: 0, was: null })).toBe(false)
    expect(plates(ask(run, graph))).toEqual([])
  })

  it('once it stands, stays while the line comes and goes: the longest line so far counts', () => {
    const [plate] = plates(ask(run, graph, { waitsMost: { at: 'reviewer', waiting: 0, oldest: 0, was: null, longestLine: 3, longestWait: 0 } }))
    expect(plate?.text).toBe(`0 waiting now. ${formatCount(longest)} by Saturday.`)
    expect(plates(ask(run, graph, { waitsMost: { at: 'reviewer', waiting: 1, oldest: 60, was: null, longestLine: 3 } }))).toHaveLength(1)
    expect(plates(ask(run, graph, { waitsMost: { at: 'reviewer', waiting: 1, oldest: 60, was: null, longestLine: 2 } }))).toEqual([])
  })

  it('has "was" beside each number only while two runs are compared', () => {
    const second = runOf(lineWithReviewer(), {}, [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const was = { totals: run.totals, stations: run.stations }
    const [plate] = plates(ask(second.run, second.graph, { compared: was, waitsMost: { at: 'reviewer', waiting: 51, oldest: HOUR, was: 82 } }))
    expect(plate.title).toBe('Waits most')
    expect(plate.text).toBe(`51 waiting now, was 82. ${formatCount(second.run.stations.reviewer.longestLine)} by Saturday, was ${formatCount(longest)}.`)
    expect(second.run.stations.reviewer.longestLine).not.toBe(longest)
    // Two lines of text under a title (6.4): the line now, then the longest of the run.
    expect(plate.text.split('. ')).toHaveLength(2)
    // Compared with a kept run that has only its totals at the playhead: the line now has no "was".
    const [kept] = plates(ask(second.run, second.graph, { compared: was, waitsMost: { at: 'reviewer', waiting: 51, oldest: HOUR, was: null } }))
    expect(kept.text).toBe(`51 waiting now. ${formatCount(second.run.stations.reviewer.longestLine)} by Saturday, was ${formatCount(longest)}.`)
  })

  it('does not stand on a line that never reaches three', () => {
    expect(run.stations.model.longestLine).toBeLessThan(3)
    expect(plates(ask(run, graph, { waitsMost: { at: 'model', waiting: 0, oldest: 0, was: null, longestLine: 1, longestWait: 300 } }))).toEqual([])
    expect(plates(ask(run, graph, { waitsMost: { at: 'model', waiting: 1, oldest: 20, was: null, longestLine: 1, longestWait: 300 } }))).toEqual([])
  })

  it('leaves "was" out when the run it is compared with does not know the shape', () => {
    const other = { totals: run.totals, stations: {} }
    const [plate] = plates(ask(run, graph, { compared: other, waitsMost: { at: 'reviewer', waiting: 51, oldest: HOUR, was: null } }))
    expect(plate.text).toBe(`51 waiting now. ${formatCount(longest)} by Saturday.`)
  })

  it('names the hour for a run that ends the day it began, and "the end" for a week or more', () => {
    const day = runOf(lineWithReviewer(), { clock: { lasts: 8 * HOUR } })
    const waitsMost = { at: 'reviewer', waiting: 3, oldest: 0, was: null }
    expect(plates(ask(day.run, day.graph, { waitsMost }))[0].text).toBe(`3 waiting now. ${formatCount(Math.max(3, day.run.stations.reviewer.longestLine))} by 17:00.`)
    const week = runOf(lineWithReviewer(), { clock: { lasts: 7 * DAY } })
    expect(plates(ask(week.run, week.graph, { waitsMost }))[0].text).toBe(`3 waiting now. ${formatCount(week.run.stations.reviewer.longestLine)} by the end.`)
  })
})

describe('the one plate of the what-if', () => {
  const { run, graph } = runOf(lineWithReviewer())

  it('is titled "What if" and says the change without the name: "2 at once (drawn: 1)"', () => {
    const second = whatIf([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect(plates(ask(run, graph, { whatIf: second }))).toEqual([{ id: 'simulate.whatIf.reviewer', at: { node: 'reviewer' }, title: 'What if', text: '2 at once (drawn: 1)', tone: 'plain' }])
    const slower = whatIf([{ target: { node: 'model' }, set: { takes: 18 } }])
    expect(plates(ask(run, graph, { whatIf: slower }))[0]).toMatchObject({ title: 'What if', text: 'takes 18 s (drawn: 6 s)' })
  })

  it('is one plate however many shapes and connectors the what-if changes: with nothing to compare with, on its first change', () => {
    const three = whatIf([
      { target: { node: 'agent' }, set: { workers: 8 } },
      { target: { edge: 'askModel' }, set: { times: 5 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ])
    const made = plates(ask(run, graph, { whatIf: three }))
    expect(made.map((plate) => [plate.at, plate.title, plate.text])).toEqual([[{ node: 'agent' }, 'What if', '8 at once (drawn: 4)']])
    // A connector first: the plate stands on the connector.
    const call = whatIf([{ target: { edge: 'askModel' }, set: { times: 5 } }, { target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect(plates(ask(run, graph, { whatIf: call })).map((plate) => [plate.at, plate.text])).toEqual([[{ edge: 'askModel' }, '5 in one visit (drawn: 3)']])
  })

  it('stands on the shape the what-if changes most: where the time work waited differs most between the two runs', () => {
    const changes: ScenarioChange[] = [
      { target: { node: 'agent' }, set: { workers: 8 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ]
    const tried = runOf(lineWithReviewer(), {}, changes)
    const was = { totals: run.totals, stations: run.stations }
    const moved = (id: string): number => Math.abs(tried.run.stations[id].waited - run.stations[id].waited)
    // The second reviewer moves the waiting at the reviewer; four more agents move next to nothing.
    expect(moved('reviewer')).toBeGreaterThan(moved('agent'))
    const made = plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes), compared: was }))
    expect(made.map((plate) => [plate.id, plate.at, plate.title, plate.text])).toEqual([['simulate.whatIf.reviewer', { node: 'reviewer' }, 'What if', '2 at once (drawn: 1)']])
    // The same what-if with nothing to compare with: its first change.
    expect(plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes) })).map((plate) => plate.at)).toEqual([{ node: 'agent' }])
    // A run that waited the same everywhere says nothing about which change is most: the first one.
    const same = { totals: tried.run.totals, stations: tried.run.stations }
    expect(plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes), compared: same })).map((plate) => plate.at)).toEqual([{ node: 'agent' }])
  })

  it('reads a connector by the waiting at its two ends', () => {
    const changes: ScenarioChange[] = [
      { target: { node: 'merged' }, set: { takes: 5 } },
      { target: { edge: 'toReviewer' }, set: { share: 50 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ]
    const tried = runOf(lineWithReviewer(), {}, changes)
    const was = { totals: run.totals, stations: run.stations }
    // The connector into the reviewer is named before the reviewer, and the waiting at its end is the reviewer's.
    const made = plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes), compared: was }))
    expect(made).toHaveLength(1)
    expect(made[0].at).toEqual({ edge: 'toReviewer' })
    expect(made[0].title).toBe('What if')
  })

  it('reads a shape that is asked through a waiting place by the line there: a line belongs to whoever serves it (10.3)', () => {
    // The step asks Inbox and Reviewer serves it: a second reviewer moves the waiting in Inbox, where the line is seen.
    const base = runOf(batchWithInbox())
    const changes: ScenarioChange[] = [
      { target: { node: 'sent' }, set: { takes: 5 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ]
    const tried = runOf(batchWithInbox(), {}, changes)
    const was = { totals: base.run.totals, stations: base.run.stations }
    const moved = (id: string): number => Math.abs(tried.run.stations[id].waited - base.run.stations[id].waited)
    expect(moved('inbox')).toBeGreaterThan(0)
    expect(moved('inbox')).toBeGreaterThan(moved('reviewer'))
    expect(moved('inbox')).toBeGreaterThan(moved('sent'))
    const made = plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes), compared: was }))
    expect(made.filter((plate) => plate.title === 'What if').map((plate) => [plate.id, plate.at, plate.text])).toEqual([['simulate.whatIf.reviewer', { node: 'reviewer' }, '2 at once (drawn: 1)']])
    // With nothing to compare with it is the first change, as before.
    expect(plates(ask(tried.run, tried.graph, { whatIf: whatIf(changes) })).find((plate) => plate.title === 'What if')?.at).toEqual({ node: 'sent' })
  })

  it('counts a waiting place for the shape that serves it and for no other', () => {
    const { run, graph } = runOf(batchWithInbox())
    // The same run, but for a line in Inbox that was 100 hours longer: only who serves Inbox is measured by it.
    const was = { totals: run.totals, stations: { ...run.stations, inbox: { ...run.stations.inbox, waited: run.stations.inbox.waited + 100 * HOUR } } }
    const at = (changes: ScenarioChange[]): unknown => plates(ask(run, graph, { whatIf: whatIf(changes), compared: was })).find((plate) => plate.title === 'What if')?.at
    const sent: ScenarioChange = { target: { node: 'sent' }, set: { takes: 5 } }
    // Neither Filter nor the step serves Inbox (the step asks it): nothing is measured, and the first change has the plate.
    expect(at([sent, { target: { node: 'filter' }, set: { takes: 5 } }, { target: { node: 'step' }, set: { workers: 8 } }])).toEqual({ node: 'sent' })
    // Reviewer serves it, and so does the hand-off that leads from Inbox to Reviewer, and the call that ends in Inbox.
    expect(at([sent, { target: { node: 'reviewer' }, set: { workers: 2 } }])).toEqual({ node: 'reviewer' })
    expect(at([sent, { target: { edge: 'serve' }, set: { share: 50 } }])).toEqual({ edge: 'serve' })
    expect(at([sent, { target: { edge: 'ask' }, set: { parks: true } }])).toEqual({ edge: 'ask' })
    // Inbox itself is measured by its own line.
    expect(at([sent, { target: { node: 'inbox' }, set: { holds: 20 } }])).toEqual({ node: 'inbox' })
  })

  it('follows a line through one waiting place into the next, to the shape that works', () => {
    // A queue that hands on to an inbox a reviewer serves: the line in either is the reviewer's.
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
        { id: 'queue', label: 'Queue', role: 'wait', by: 'system' },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office', outcomes: { approved: 1 } },
        { id: 'merged', label: 'Merged', by: 'system', takes: 1 },
      ],
      [
        { id: 'toQueue', from: 'tickets', to: 'queue' },
        { id: 'toInbox', from: 'queue', to: 'inbox' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'toMerged', from: 'reviewer', to: 'merged', on: 'approved' },
      ],
    )
    const { run, graph } = runOf(doc)
    const longer = (id: string) => ({ totals: run.totals, stations: { ...run.stations, [id]: { ...run.stations[id], waited: run.stations[id].waited + 100 * HOUR } } })
    const changes: ScenarioChange[] = [
      { target: { node: 'merged' }, set: { takes: 5 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ]
    for (const place of ['queue', 'inbox']) {
      const made = plates(ask(run, graph, { whatIf: whatIf(changes), compared: longer(place) }))
      expect(made.find((plate) => plate.title === 'What if')?.at, place).toEqual({ node: 'reviewer' })
    }
    // A line somewhere that is not the reviewer's says nothing about the reviewer.
    expect(plates(ask(run, graph, { whatIf: whatIf(changes), compared: longer('tickets') })).find((plate) => plate.title === 'What if')?.at).toEqual({ node: 'merged' })
  })

  it('on the reference, "AWS Bedrock takes 18 s" before "Reviewer: 2 at once": the plate stands on Reviewer, whose line is in Inbox', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('the reference is gone')
    const reference = readFactory(doc)
    const close = factoryOf(doc).scenarios.find((one) => one.name === 'Month-end close')
    const find = (label: string) => [...reference.stations.values()].find((station) => station.label === label && station.parent === null)
    const [bedrock, reviewer, inbox] = [find('AWS Bedrock'), find('Reviewer'), find('Inbox')]
    if (!close || !bedrock || !reviewer || !inbox) throw new Error('the reference has no "Month-end close", AWS Bedrock, Reviewer or Inbox')
    const changes: ScenarioChange[] = [
      { target: { node: bedrock.nodeId }, set: { takes: bedrock.takes * 3 } },
      { target: { node: reviewer.nodeId }, set: { workers: reviewer.workers + 1 } },
    ]
    const base = simulate(reference, close)
    const tried = simulate(reference, close, { extra: { changes } })
    const moved = (id: string): number => Math.abs((tried.stations[id]?.waited ?? 0) - (base.stations[id]?.waited ?? 0))
    // Reviewer is asked through Inbox: the second reviewer shows in Inbox's line, and a slower model in nobody's.
    expect(servedBy(tried, reference, inbox.id)).toBe(reviewer.id)
    expect(moved(inbox.id)).toBeGreaterThan(moved(bedrock.id))
    expect(moved(inbox.id)).toBeGreaterThan(moved(reviewer.id))
    const made = plates(ask(tried, reference, { whatIf: whatIf(changes), compared: { totals: base.totals, stations: base.stations } }))
    expect(made.filter((plate) => plate.title === 'What if').map((plate) => [plate.at, plate.text])).toEqual([[{ node: reviewer.nodeId }, describeChangeHere(changes[1], reference)]])
    expect(describeChangeHere(changes[1], reference)).toMatch(/^\d+ at once \(drawn: \d+\)$/)
  })

  it('says every change of one shape on one plate', () => {
    const both = whatIf([
      { target: { node: 'reviewer' }, set: { workers: 2 } },
      { target: { node: 'reviewer' }, set: { takes: 600 } },
    ])
    const made = plates(ask(run, graph, { whatIf: both }))
    expect(made).toHaveLength(1)
    expect(made[0].text).toBe('2 at once, takes 10 min (drawn: 1, 20 min)')
  })

  it('says a skipped shape, a closed one and a source in the words of a change (`describeChangeHere`)', () => {
    const reviewer = graph.stations.get('reviewer')
    expect(reviewer).toBeDefined()
    if (!reviewer) return
    const said = (change: ScenarioChange): string => plates(ask(run, graph, { whatIf: whatIf([change]) }))[0].text
    expect(said({ target: { node: 'reviewer' }, set: skipSet(reviewer) })).toBe('skipped')
    expect(said({ target: { node: 'tickets' }, set: { every: 900 } })).toBe('starts work every 15 min (drawn: every 30 min)')
    expect(formatSpan(graph.stations.get('tickets')?.every ?? 0)).toBe('30 min')
    expect(said({ target: { node: 'tickets' }, set: { every: 0 } })).toBe('starts work only when asked (drawn: every 30 min)')
    expect(said({ target: { node: 'reviewer' }, set: { hours: 'closed' } })).toBe('closed')
    for (const change of [{ target: { node: 'reviewer' }, set: { workers: 2 } }, { target: { edge: 'askModel' }, set: { parks: true } }] as ScenarioChange[]) {
      expect(said(change)).toBe(describeChangeHere(change, graph))
    }
  })

  it('has nothing to stand on when the shape is gone, and none without a what-if', () => {
    expect(plates(ask(run, graph, { whatIf: whatIf([{ target: { node: 'gone' }, set: { workers: 2 } }]) }))).toEqual([])
    expect(plates(ask(run, graph, { whatIf: whatIf([]) }))).toEqual([])
    expect(plates(ask(run, graph))).toEqual([])
  })

  it('has no plate for a change that sets nothing: the first change that says something has it', () => {
    const empty = whatIf([
      { target: { node: 'agent' }, set: {} },
      { target: { edge: 'toReviewer' }, set: {} },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
    ])
    expect(plates(ask(run, graph, { whatIf: empty })).map((plate) => [plate.at, plate.text])).toEqual([[{ node: 'reviewer' }, '2 at once (drawn: 1)']])
  })
})

describe('the what-if’s plate for a shape inside another', () => {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
      { id: 'agent', label: 'Stage 2: build', by: 'agent', workers: 2, inside: 'tools' },
      { id: 'agentB', label: 'Second agent', by: 'agent', workers: 2, inside: 'tools' },
      { id: 'merged', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toB', from: 'agent', to: 'agentB' },
      { id: 'toMerged', from: 'agentB', to: 'merged' },
    ],
    {
      tools: {
        shapes: [
          { id: 'plan', label: 'Plan', by: 'agent', workers: 1, takes: 300 },
          { id: 'tool', label: 'Tool call', by: 'code', workers: 1, takes: 600 },
        ],
        connectors: [{ id: 'toTool', from: 'plan', to: 'tool' }],
      },
    },
  )
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))

  it('stands on the outer shape and is titled as the other plates are: "What if, inside: Tool call"', () => {
    // The diagram is inside two shapes: the change is of both copies, and the one plate stands on the first.
    const one = whatIf([{ target: { node: 'tool', diagram: 'tools' }, set: { workers: 3 } }])
    expect(plates(ask(run, graph, { whatIf: one })).map((plate) => [plate.at, plate.title, plate.text])).toEqual([[{ node: 'agent' }, 'What if, inside: Tool call', '3 at once (drawn: 1)']])
    // A connector of the diagram inside, with the main diagram on the stage: on the outer shape, named.
    const connector = whatIf([{ target: { edge: 'toTool', diagram: 'tools' }, set: { share: 50 } }])
    expect(plates(ask(run, graph, { whatIf: connector }))[0]).toMatchObject({ at: { node: 'agent' }, title: 'What if, inside: Plan to Tool call' })
  })

  it('stands on the shape or connector itself while its diagram is on the stage', () => {
    const inner = whatIf([
      { target: { node: 'tool', diagram: 'tools' }, set: { workers: 3 } },
      { target: { edge: 'toTool', diagram: 'tools' }, set: { share: 50 } },
    ])
    expect(plates(ask(run, graph, { whatIf: inner, scope: 'agent' })).map((plate) => [plate.at, plate.title, plate.text])).toEqual([[{ node: 'tool' }, 'What if', '3 at once (drawn: 1)']])
    const connector = whatIf([{ target: { edge: 'toTool', diagram: 'tools' }, set: { share: 50 } }])
    expect(plates(ask(run, graph, { whatIf: connector, scope: 'agent' }))[0]).toMatchObject({ at: { edge: 'toTool' }, title: 'What if' })
  })

  it('goes to the copy whose waiting the what-if changed most, when two runs are compared', () => {
    const changes: ScenarioChange[] = [{ target: { node: 'tool', diagram: 'tools' }, set: { workers: 3 } }]
    const tried = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }), { extra: { changes } })
    const copies = ['agent/tool', 'agentB/tool']
    const moved = copies.map((id) => Math.abs(tried.stations[id].waited - run.stations[id].waited))
    const most = moved[1] > moved[0] ? 'agentB' : 'agent'
    const made = plates(ask(tried, graph, { whatIf: whatIf(changes), compared: { totals: run.totals, stations: run.stations } }))
    expect(made.map((plate) => [plate.at, plate.title])).toEqual([[{ node: most }, 'What if, inside: Tool call']])
  })
})

/** The pieces of work that failed with no way on at a shape, as a finding names them: read from the record. */
function failedCases(run: FactoryRun, at: string): number[] {
  const last = new Map<number, string>()
  for (const span of run.spans) if (span.via === undefined && span.kind !== 'move') last.set(span.item, span.at)
  return run.items.filter((item) => item.parent === null && item.fate === 'failed' && item.outcome !== 'gaveUp' && last.get(item.id) === at).map((item) => item.id)
}

describe('the plate "Failed, with no way on"', () => {
  it('stands on the shape where most work failed so, titled so, and says how many of what, in the tone for bad outcomes', () => {
    const { run, graph } = runOf(batchWithInbox())
    const [most] = failedAt(run, graph)
    expect(most.count).toBeGreaterThan(1)
    // The mailbox sends events.
    expect(plates(ask(run, graph))).toEqual([{ id: 'simulate.failed', at: { node: most.at }, title: 'Failed, with no way on', text: `${formatCount(most.count)} events`, tone: 'bad' }])
    expect(noWayOnAt(run)[0]).toEqual({ at: most.at, count: most.count, kind: 'event' })
  })

  it('with the run’s findings: on the shape of the first `endedBadly` finding that carries advice, reading how many', () => {
    const { run, graph } = runOf(batchWithInbox())
    const [most] = failedAt(run, graph)
    const cases = failedCases(run, most.at)
    expect(cases).toHaveLength(most.count)
    const finding = (more: Partial<RunFinding>): RunFinding => ({ id: 'f', code: 'endedBadly', level: 'bad', say: '', ...more })
    const withAdvice = finding({ id: 'f2', at: most.at, cases: cases.slice(0, 7), advice: { code: 'badEndsHere', at: { node: most.at } } })
    const findings: RunFinding[] = [
      // Not about work that ended badly; ended badly where it had a way on (no advice); then the one that counts.
      finding({ id: 'f0', code: 'waitsMost', level: 'warn', at: 'reviewer' }),
      finding({ id: 'f1', at: 'reviewer', cases: cases.slice(0, 2) }),
      withAdvice,
      finding({ id: 'f3', at: 'filter', cases, advice: { code: 'badEndsHere', at: { node: 'filter' } } }),
    ]
    expect(plates(ask(run, graph, { findings }))).toEqual([{ id: 'simulate.failed', at: { node: most.at }, title: 'Failed, with no way on', text: '7 events', tone: 'bad' }])
    // A finding that names no piece of work is counted in the record, at its shape.
    expect(plates(ask(run, graph, { findings: [finding({ at: most.at, advice: { code: 'badEndsHere', at: { node: most.at } } })] }))[0].text).toBe(`${formatCount(most.count)} events`)
    // The findings decide: with none that carries advice there is no plate, whatever the record holds.
    expect(plates(ask(run, graph, { findings: findings.slice(0, 2) }))).toEqual([])
    expect(plates(ask(run, graph, { findings: [] }))).toEqual([])
    // Until the stage notes pass them, the record decides as before.
    expect(plates(ask(run, graph)).map((plate) => plate.id)).toEqual(['simulate.failed'])
  })

  it('says "pieces of work" when what failed was not all of one kind', () => {
    const { run, graph } = runOf(batchWithInbox())
    const [most] = failedAt(run, graph)
    const mixed = [...failedCases(run, most.at).slice(0, 2), ...run.items.filter((item) => item.parent === null && (item.kinds.at(-1)?.[1] ?? '') !== 'event').map((item) => item.id).slice(0, 1)]
    const text = plates(ask(run, graph, { findings: [{ id: 'f', code: 'endedBadly', level: 'bad', say: '', at: most.at, cases: mixed, advice: { code: 'badEndsHere', at: { node: most.at } } }] }))[0].text
    expect(text).toBe(mixed.length === 3 ? '3 pieces of work' : '2 events')
  })

  it('does not stand in a run in which nothing failed', () => {
    const { run, graph } = runOf(lineWithReviewer())
    expect(run.totals.failed).toBe(0)
    expect(plates(ask(run, graph))).toEqual([])
  })

  it('does not stand when all that failed gave up after its laps: that work had a way on', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 60, laps: 2 },
        { id: 'tests', label: 'Tests', by: 'code', takes: 10, outcomes: { failed: 1 } },
      ],
      [
        { id: 'toAgent', from: 'tickets', to: 'agent' },
        { id: 'toTests', from: 'agent', to: 'tests' },
        { id: 'back', from: 'tests', to: 'agent', on: 'failed' },
      ],
    )
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
    expect(run.totals.failed).toBeGreaterThan(0)
    expect(Object.keys(failedHow(run, graph))).toEqual(['gaveUp'])
    expect(plates(ask(run, graph))).toEqual([])
  })
})

describe('work that gave up after its laps', () => {
  // Tests fail three in five and send the work back; the agent tries twice. CI fails one in twenty, with no way on.
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 8, takes: 60, laps: 2 },
      { id: 'tests', label: 'Tests', by: 'code', takes: 10, outcomes: { passed: 0.4, failed: 0.6 } },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 10, outcomes: { passed: 0.95, failed: 0.05 } },
      { id: 'merged', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'toAgent', from: 'tickets', to: 'agent' },
      { id: 'toTests', from: 'agent', to: 'tests' },
      { id: 'back', from: 'tests', to: 'agent', on: 'failed' },
      { id: 'toCi', from: 'tests', to: 'ci', on: 'passed' },
      { id: 'toMerged', from: 'ci', to: 'merged', on: 'passed' },
    ],
  )
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
  const how = failedHow(run, graph)

  it('is not counted on the plate: it stands where most work failed with no way on', () => {
    // Most of what failed gave up at the agent; less failed at CI, which has no connector for it.
    expect(how.gaveUp).toBeGreaterThan(how.failed)
    expect(how.failed).toBeGreaterThan(0)
    expect(failedAt(run, graph).map((one) => one.at)).toEqual(['agent', 'ci'])
    expect(noWayOnAt(run)).toEqual([{ at: 'ci', count: how.failed, kind: 'task' }])
    expect(plates(ask(run, graph))).toEqual([{ id: 'simulate.failed', at: { node: 'ci' }, title: 'Failed, with no way on', text: workWords(how.failed, 'task', graph), tone: 'bad' }])
    expect(workWords(how.failed, 'task', graph)).toMatch(/^[\d,]+ tasks?$/)
  })

  it('leaves the count as it was in a run where nothing gave up', () => {
    const other = runOf(batchWithInbox())
    expect(failedHow(other.run, other.graph).gaveUp).toBeUndefined()
    expect(noWayOnAt(other.run).map(({ at, count }) => ({ at, count }))).toEqual(failedAt(other.run, other.graph))
    // Asked again for the same record, it is not counted again.
    expect(noWayOnAt(other.run)).toBe(noWayOnAt(other.run))
  })
})

describe('plates together', () => {
  it('stand in the order of the specification, three at most: "Waits most", "What if", "Failed, with no way on"', () => {
    const { run, graph } = runOf(batchWithInbox())
    const three = whatIf([
      { target: { node: 'step' }, set: { workers: 8 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
      { target: { node: 'filter' }, set: { takes: 5 } },
    ])
    const made = plates(ask(run, graph, { whatIf: three, waitsMost: { at: 'reviewer', waiting: 9, oldest: HOUR, was: null } }))
    expect(made.map((plate) => plate.id)).toEqual(['simulate.waitsMost', 'simulate.whatIf.step', 'simulate.failed'])
    expect(made.map((plate) => plate.title)).toEqual(['Waits most', 'What if', 'Failed, with no way on'])
    expect(MOST_PLATES).toBe(3)
    expect(made.length).toBeLessThanOrEqual(MOST_PLATES)
    // Every plate has an id of its own: the stage keeps one plate for each. A title and at most two lines (6.4).
    expect(new Set(made.map((plate) => plate.id)).size).toBe(made.length)
    for (const plate of made) expect(plate.text.split('. ').length, plate.id).toBeLessThanOrEqual(2)
  })

  it('while the signs of what work waits for are shown, "Waits most" is left out and the other two stand as they were', () => {
    const { run, graph } = runOf(batchWithInbox())
    const three = whatIf([
      { target: { node: 'step' }, set: { workers: 8 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
      { target: { node: 'filter' }, set: { takes: 5 } },
    ])
    const input = ask(run, graph, { whatIf: three, waitsMost: { at: 'reviewer', waiting: 9, oldest: HOUR, was: null } })
    const asBefore = plates(input)
    expect(asBefore.map((plate) => plate.id)).toEqual(['simulate.waitsMost', 'simulate.whatIf.step', 'simulate.failed'])
    // The signs are shown: the sign on the shape says how many wait, and the plate does not say it a second time.
    expect(plates({ ...input, signs: true })).toEqual(asBefore.slice(1))
    // Turned off, and where nobody says: as it was.
    expect(plates({ ...input, signs: false })).toEqual(asBefore)
    // With no what-if on the stage, "Failed, with no way on" is all that is left.
    expect(plates(ask(run, graph, { waitsMost: input.waitsMost, signs: true }))).toEqual(asBefore.slice(2))
  })

  it('never gives more than three, at any playhead of a week, with and without a what-if', () => {
    const base = runOf(lineWithReviewer())
    const changes: ScenarioChange[] = [
      { target: { node: 'agent' }, set: { workers: 8 } },
      { target: { edge: 'askModel' }, set: { times: 5 } },
      { target: { node: 'reviewer' }, set: { workers: 2 } },
      { target: { node: 'tickets' }, set: { every: 600 } },
    ]
    const tried = runOf(lineWithReviewer(), {}, changes)
    const was = { totals: base.run.totals, stations: base.run.stations }
    for (const at of [DAY, 2.5 * DAY, 5 * DAY]) {
      const soFar = tried.reader.station('reviewer', at)
      const waitsMost = { at: 'reviewer', waiting: Math.min(soFar.longestLine, 4), oldest: HOUR, was: 3, longestLine: soFar.longestLine }
      for (const input of [ask(tried.run, tried.graph, { whatIf: whatIf(changes), compared: was, waitsMost }), ask(tried.run, tried.graph, { waitsMost }), ask(base.run, base.graph, { waitsMost })]) {
        const made = plates(input)
        expect(made.length).toBeLessThanOrEqual(3)
        expect(made.filter((plate) => plate.id.startsWith('simulate.whatIf.')).length).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('a shape inside another', () => {
  const graph = readFactory(withInside())
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
  const waitsMost = { at: 'agent/tool', waiting: 4, oldest: HOUR, was: null }

  it('has its plate on the outer shape, which names it, while the outer diagram is on the stage', () => {
    const [plate] = plates(ask(run, graph, { waitsMost }))
    expect(plate.at).toEqual({ node: 'agent' })
    expect(plate.title).toBe('Waits most, inside: Tool call')
    const inner = whatIf([{ target: { node: 'tool', diagram: 'tools' }, set: { workers: 3 } }])
    const [change] = plates(ask(run, graph, { whatIf: inner }))
    expect(change).toMatchObject({ at: { node: 'agent' }, title: 'What if, inside: Tool call', text: '3 at once (drawn: 1)' })
  })

  it('has its plate on the shape itself while the diagram it is in is on the stage', () => {
    const [plate] = plates(ask(run, graph, { waitsMost, scope: 'agent' }))
    expect(plate).toMatchObject({ at: { node: 'tool' }, title: 'Waits most' })
  })

  it('has no plate when it is in neither: a shape of the main diagram while an inner one is on the stage', () => {
    const outer = whatIf([{ target: { node: 'merged' }, set: { takes: 5 } }])
    const made = plates(ask(run, graph, { scope: 'agent', whatIf: outer, waitsMost: { at: 'merged', waiting: 4, oldest: HOUR, was: null } }))
    // Only what failed inside the open diagram stands; nothing is said of Merged, which is outside it.
    expect(made.map((plate) => plate.id)).toEqual(['simulate.failed'])
    expect(made[0].at).toEqual({ node: 'tool' })
    // And with a diagram on the stage that nothing of the run is in, there is no plate at all.
    expect(plates(ask(run, graph, { scope: 'merged', whatIf: outer, waitsMost: { at: 'merged', waiting: 4, oldest: HOUR, was: null } }))).toEqual([])
  })

  it('says where work failed inside, on the outer shape, and on the shape itself with its diagram open', () => {
    const where = failedAt(run, graph)
    expect(where.length).toBeGreaterThan(0)
    const failed = plates(ask(run, graph)).find((plate) => plate.id === 'simulate.failed')
    expect(failed?.at).toEqual({ node: 'agent' })
    expect(failed?.tone).toBe('bad')
    expect(failed?.text).toBe(workWords(where[0].count, 'task', graph))
    if (where[0].at === 'agent/tool') {
      expect(failed?.title).toBe('Failed, with no way on, inside: Tool call')
      expect(plates(ask(run, graph, { scope: 'agent' })).find((plate) => plate.id === 'simulate.failed')).toMatchObject({ at: { node: 'tool' }, title: 'Failed, with no way on' })
    }
  })
})
