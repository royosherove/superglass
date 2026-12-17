import { describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { readFactory } from '../engine/graph'
import { readRun } from '../engine/reader'
import { simulate, startSimulation } from '../engine/simulate'
import { batchWithInbox, busyLine, doorway, lineWithReviewer, splitAndJoin, ticketToPr, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import type { SimulateOptions } from '../engine/types'
import { findingsOf as sharedFindingsOf } from '../findings'
import type { RunFinding, RunFindingCode } from '../findings'
import { formatCount, formatMoney, formatShare, formatSpan } from '../words'
import { FINDING_LIMITS, findingsOf } from './findings'
import type { Finding, FindingRule } from './findings'
import { recordOf } from './looks'
import { findRow, traceOf } from './trace'
import { workOf } from './work'
import type { WorkRow } from './work'
import { itByTheClock } from '../../testing/time'

/*
 * The view's own findings (findings.ts): the five rules that stay, on runs the engine makes. The five that gave
 * way are the shared module's (src/factory/findings, with its own tests): here they are only held to be gone.
 */

/* ------------------------------------------------------------- rows by hand */

/**
 * A row of the list written by hand, for the limits of `costliest` alone: what a piece of work cost against
 * the typical one, to the cent, which no run lands on. The run, the graph and the reader beside it are the
 * engine's.
 */
const piece = (over: Partial<WorkRow> = {}): WorkRow => ({
  case: 0,
  number: 1,
  name: 'Pull request 1',
  kind: 'pull-request',
  fate: 'done',
  outcome: 'done',
  endedAt: 'prod',
  born: 0,
  ended: 60,
  took: 60,
  waited: 0,
  cost: 1,
  tokens: 0,
  laps: 1,
  touches: 0,
  calls: 0,
  has: { failure: false, wait: false, person: false, call: false, memory: false },
  segments: [],
  ...over,
})

/* ------------------------------------------------------------ the factories */

const call = (id: string, from: string, to: string, carries: string): ConnectorSpec => ({ id, from, to, role: 'call', carries })

const insideAnAgent = (): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'loop', label: 'Agent loop', by: 'agent', takes: 60, cost: 0.2, tokens: 1000 },
    { id: 'ltm', label: 'Long-term memory', by: 'system', takes: 0.3 },
    { id: 'gateway', label: 'LLM gateway', by: 'system', takes: 0.05 },
    { id: 'bedrock', label: 'Bedrock', by: 'system', takes: 8, tokens: 4000, cost: 0.03 },
  ],
  connectors: [call('c2', 'loop', 'ltm', 'context'), call('c4', 'loop', 'gateway', 'model-call'), call('c5', 'gateway', 'bedrock', ''), call('c6', 'loop', 'ltm', 'memory')],
})

/** A small software factory: two agents that share one diagram inside, a build that fails one time in five, a release. */
function softwareFactory(more: { connectors?: ConnectorSpec[] } = {}): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 1 },
      { id: 'chief', label: 'Chief of staff', by: 'agent', inside: 'agent' },
      { id: 'coder', label: 'Coding agent', by: 'agent', inside: 'agent', makes: 'pull-request' },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 420, workers: 4, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'cd', label: 'CD pipeline', by: 'code', takes: 1140 },
      { id: 'prod', label: 'Production', by: 'system' },
    ],
    [
      { id: 'e1', from: 'chat', to: 'chief' },
      { id: 'e2', from: 'chief', to: 'coder' },
      { id: 'e3', from: 'coder', to: 'ci' },
      { id: 'e4', from: 'ci', to: 'cd', on: 'passed' },
      { id: 'e5', from: 'cd', to: 'prod' },
      ...(more.connectors ?? []),
    ],
    { agent: insideAnAgent() },
  )
}

const LABELS: Record<string, string> = { agent: 'Coding agent', reviewer: 'Reviewer', ci: 'CI pipeline', reviewerAgent: 'Review agent', computers: 'Cloud computer' }

function busyFactory(): ArchDocument {
  const spec = busyLine()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  for (const [id, label] of Object.entries(LABELS)) doc.nodes[id].label = label
  return doc
}

/** An agent that asks a person through an inbox and posts to a conversation; with `traces`, it leaves a record of itself. */
function mailFactory(traces: boolean): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'mailbox', label: 'Mailbox', role: 'source', by: 'system', makes: 'signal' },
      { id: 'agent', label: 'Mail agent', by: 'agent', workers: 1, takes: 120, cost: 0.3 },
      { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
      { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 120, hours: 'office', outcomes: { approved: 1 } },
      { id: 'conversation', label: 'Conversation', by: 'system', takes: 1 },
      ...(traces ? [{ id: 'traces', label: 'Traces', by: 'system', takes: 0.1 } as ShapeSpec] : []),
    ],
    [
      { id: 'm1', from: 'mailbox', to: 'agent' },
      call('m6', 'agent', 'inbox', 'approval'),
      { id: 'm7', from: 'inbox', to: 'approver' },
      call('m9', 'agent', 'conversation', 'message'),
      ...(traces ? [call('t1', 'agent', 'traces', 'trace')] : []),
    ],
  )
  if (traces) doc.nodes.traces.concept = 'traces'
  return doc
}

/** A ticket to a pull request, told step by step: the build goes red once, so the one piece of work makes a lap. */
function toldTicket(): ArchDocument {
  const spec = ticketToPr()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  for (const [id, label] of Object.entries(LABELS)) if (doc.nodes[id]) doc.nodes[id].label = label
  return doc
}

/** A gate that never opens: the one piece of work stands in front of it and the run stalls. */
const stalledFactory = (): ArchDocument =>
  factoryDoc(
    [
      { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
      { id: 'gate', label: 'Gate', by: 'code', takes: 10, hours: 'closed' },
    ],
    [{ id: 'e1', from: 'src', to: 'gate' }],
  )

const docOf = (spec: CaseSpec): ArchDocument => factoryDoc(spec.shapes, spec.connectors, spec.inner)

function read(doc: ArchDocument, told: Scenario = scenario(), opts?: SimulateOptions) {
  const graph = readFactory(doc)
  const run = simulate(graph, told, opts)
  const reader = readRun(run, graph)
  const work = workOf(run, graph, doc)
  const list = findingsOf(run, graph, reader, { doc, work })
  /** What the shared module says of the whole run, and of its first piece of work alone (as `longestVisit` asks it of one). */
  const shared = sharedFindingsOf(run, graph, reader)
  const ofFirst = work.length > 0 ? sharedFindingsOf(run, graph, reader, { caseId: work[0].case }) : []
  return { doc, graph, run, reader, work, list, shared, ofFirst }
}

const of = (list: readonly Finding[], rule: FindingRule): Finding[] => list.filter((one) => one.rule === rule)
const says = (list: readonly Finding[], rule: FindingRule): string[] => of(list, rule).map((one) => one.say)
const rules = (list: readonly Finding[]): FindingRule[] => list.map((one) => one.rule)
const codes = (list: readonly RunFinding[]): RunFindingCode[] => list.map((one) => one.code)

const day = scenario({ load: 'stream', clock: { lasts: 8 * HOUR } })
const week = scenario({ load: 'stream', clock: { lasts: 5 * DAY } })
const friday = scenario({ clock: { day: 4, hour: 18 } })

let theWeek: ReturnType<typeof read> | undefined
const busyWeek = () => (theWeek ??= read(busyFactory(), week))
let theDay: ReturnType<typeof read> | undefined
const workingDay = () => (theDay ??= read(softwareFactory(), day))

/** The five rules that stay, in the order of the table of 7.2, and the five that gave way to the shared findings. */
const STAY: FindingRule[] = ['costliest', 'longestVisit', 'whoWorked', 'nothingWaited', 'notRecorded']
const GAVE_WAY: FindingRule[] = ['endedBadly', 'stopped', 'longestLine', 'stillOpen', 'wentRound']

function expectInOrder(list: readonly Finding[]): void {
  for (const one of list) {
    expect(STAY, one.rule).toContain(one.rule)
    expect(one.level, one.rule).toBe('hint')
  }
  for (let i = 1; i < list.length; i++) expect(STAY.indexOf(list[i - 1].rule), `${list[i - 1].rule} before ${list[i].rule}`).toBeLessThanOrEqual(STAY.indexOf(list[i].rule))
  expect(new Set(list.map((one) => one.id)).size).toBe(list.length)
  expect(new Set(list.map((one) => one.say)).size).toBe(list.length)
}

/* ------------------------------------------------------------------ limits */

describe('the limits', () => {
  it('are the first lines of the file, in one object', () => {
    expect(FINDING_LIMITS).toEqual({ tenth: 0.1, times: 3, enough: 5, loop: 10, named: 4 })
  })
})

/* ----------------------------------------------- five stay, five gave way */

describe('five rules stay, five gave way to the shared findings (10.5, 15.3)', () => {
  /** Every run of this file, and the four fixtures the views test on, each as a working day and as its lead alone. */
  const everyRun = (): Array<[string, ReturnType<typeof read>]> => [
    ['a working week where review is the line', busyWeek()],
    ['a working day where the build fails', workingDay()],
    ['one piece of work', read(softwareFactory())],
    ['an ask over a weekend, with traces', read(mailFactory(true), friday)],
    ['a run that stalled', read(stalledFactory())],
    ['a ticket whose build went red once', read(toldTicket(), scenario({ steps: toldTicketSteps }))],
    ...[lineWithReviewer, batchWithInbox, splitAndJoin, doorway].flatMap((fixture): Array<[string, ReturnType<typeof read>]> => [
      [`${fixture.name}, a working day`, read(docOf(fixture()), day)],
      [`${fixture.name}, the lead alone`, read(docOf(fixture()), day, { part: 'lead' })],
    ]),
  ]

  it('says the five that stay and no other, each a hint, in the order of the table, on every run', () => {
    const all = everyRun()
    for (const [name, { list }] of all) {
      for (const one of list) expect(GAVE_WAY, `${name}: ${one.rule}`).not.toContain(one.rule)
      expectInOrder(list)
    }
    // Every one of the five is said somewhere among them.
    expect(new Set(all.flatMap(([, { list }]) => rules(list)))).toEqual(new Set(STAY))
  })

  it('the facts of the five that gave way are the shared module’s: it says them on these runs, and this file does not', () => {
    // Where work ended badly.
    expect(codes(workingDay().shared)).toContain('endedBadly')
    // Where work waits most, what was still open, what went round.
    expect(codes(busyWeek().shared)).toEqual(expect.arrayContaining(['waitsMost', 'stillOpen', 'wentRound']))
    // Why the run stopped.
    const stalled = read(stalledFactory())
    expect(stalled.run.stopped).toBe('stalled')
    expect(codes(stalled.shared)).toContain('stopped')
    for (const { list } of [workingDay(), busyWeek(), stalled]) expect(rules(list).filter((rule) => GAVE_WAY.includes(rule))).toEqual([])
  })

  it('no fact is said twice: no sentence of this file is one of the shared list, and none of its openings', () => {
    for (const [name, { list, shared }] of everyRun()) {
      const said = new Set(shared.map((one) => one.say))
      for (const one of list) {
        expect(said.has(one.say), `${name}: ${one.say}`).toBe(false)
        // How the five that gave way began, in either module's words.
        expect(one.say, name).not.toMatch(/ended at |^The run stopped|stood in line|waited in |still in the factory|went round again/)
        // How often work went round is the shared finding's to say ("The most laps were 3."): no rule here says laps.
        expect(one.say, name).not.toMatch(/went round|\blaps?\b/)
      }
    }
  })

  it('no fact is said twice within this file’s own rows: who worked does not say again where and how long the longest visit was', () => {
    let together = 0
    for (const [name, { list, run, graph }] of everyRun()) {
      const [longest] = of(list, 'longestVisit')
      const [who] = of(list, 'whoWorked')
      if (!longest || !who) continue
      together++
      // The shape the longest visit names, and its length as that row says it, from the record's own visit.
      const station = longest.id.slice('longestVisit:'.length)
      const label = graph.stations.get(station)?.label ?? station
      const [, length] = /took longest: (.+?), /.exec(longest.say) ?? []
      expect(longest.say.startsWith(`${label} took longest: `), name).toBe(true)
      const places = /^\w+ did \d+% of the work(?:: (.+?)(?: at (.+))?)?\.$/.exec(who.say)
      expect(places, `${name}: ${who.say}`).not.toBeNull()
      const [, time, where] = places ?? []
      // Named again only with other shapes beside it; its time again only when it is another time.
      if (where === undefined) expect(time === undefined || time !== length, `${name}: ${who.say} after ${longest.say}`).toBe(true)
      else expect(where, `${name}: ${who.say} after ${longest.say}`).not.toBe(label)
      expect(run.items.length).toBeGreaterThan(0)
    }
    expect(together).toBeGreaterThan(2)
  })
})

/* ------------------------------------------------------------------ Walk 1 */

describe('Walk 1: one piece of work', () => {
  it('step 1: what took longest, who did the work, and that nothing waited', () => {
    const { list, run, graph, work, ofFirst } = read(softwareFactory())
    expect(run.totals).toMatchObject({ started: 1, done: 1 })
    // Nothing above applies: the shared list says nothing of this piece of work.
    expect(ofFirst).toEqual([])
    // The record's own figures: the visit to the release, and the time code worked (the build and the release).
    const visits = recordOf(run, graph).visits
    const [release] = visits.filter((one) => one.station === 'cd')
    const length = release.end - release.start
    const code = visits.filter((one) => !one.doorway && one.by === 'code').reduce((sum, one) => sum + one.worked - one.out, 0)
    const worked = visits.filter((one) => !one.doorway).reduce((sum, one) => sum + Math.max(0, one.worked - one.out), 0)
    expect(list.map((one) => [one.rule, one.level, one.say])).toEqual([
      ['longestVisit', 'hint', `CD pipeline took longest: ${formatSpan(length)}, ${formatShare(length / work[0].took)} of the ${formatSpan(work[0].took)}.`],
      ['whoWorked', 'hint', `Code did ${formatShare(code / worked)} of the work: ${formatSpan(code)} at CI pipeline and CD pipeline.`],
      ['nothingWaited', 'hint', 'Nothing waited. With one piece of work there are no lines: run a working day to see them.'],
    ])
  })

  it('step 1: what "Show" does: picks the row of the longest visit; nothing yet for who worked; chooses the built-in working day', () => {
    const { list, run, graph, reader, work } = read(softwareFactory())
    const [longest, who, nothing] = list
    const trace = traceOf(run, graph, reader, work[0].case)
    const picked = longest.show?.pick
    expect(picked?.case).toBe(work[0].case)
    expect(findRow(trace, picked?.row ?? '')).toMatchObject({ station: 'cd', title: 'CD pipeline' })
    expect(who.show).toBeNull()
    expect(nothing.show).toEqual({ scenario: 'builtin:day' })
    expect(BUILT_IN_SCENARIOS.map((one) => one.id)).toContain('builtin:day')
  })

  it('work done inside a shape is said to be done at that shape', () => {
    // Nothing but agents: the loops inside them did the work.
    const doc = softwareFactory()
    for (const id of ['ci', 'cd']) doc.nodes[id].factory = { ...doc.nodes[id].factory, takes: 1 }
    const { list } = read(doc)
    expect(says(list, 'whoWorked')).toEqual([expect.stringMatching(/^Agents did \d+% of the work: [\d.]+ (s|min) at Chief of staff and Coding agent\.$/)])
    expect(says(list, 'longestVisit')).toEqual([expect.stringMatching(/^Chief of staff took longest: [\d.]+ (s|min), \d+% of the [\d.]+ (s|min)\.$/)])
  })

  it('one piece of work that was held is not said to have waited nowhere', () => {
    const spec = ticketToPr()
    const { list, run, graph, work } = read(factoryDoc(spec.shapes, spec.connectors))
    // The agent is held ten seconds for its computer.
    expect(of(list, 'nothingWaited')).toEqual([])
    // The record's own figures: the visit to the reviewer, and the time the piece of work took.
    const [visit] = recordOf(run, graph).visits.filter((one) => one.station === 'reviewer')
    const length = visit.end - visit.start
    expect(says(list, 'longestVisit')).toEqual([`reviewer took longest: ${formatSpan(length)}, ${formatShare(length / work[0].took)} of the ${formatSpan(work[0].took)}.`])
    // The reviewer is the one shape people worked at and the row above has just named it: the place is not said
    // again, and the time only where it is not that visit's.
    const time = formatSpan(visit.worked)
    const again = time === formatSpan(length) ? '' : `: ${time.replace('.', '\\.')}`
    expect(says(list, 'whoWorked')).toEqual([expect.stringMatching(new RegExp(`^People did \\d+% of the work${again}\\.$`))])
  })

  it('who worked names the place and the time where the longest visit was elsewhere, or was not said', () => {
    // The longest visit is CD pipeline's; code worked at two shapes: both are named, with the time.
    const { list, run, graph } = read(softwareFactory())
    const code = recordOf(run, graph).visits.filter((one) => !one.doorway && one.by === 'code').reduce((sum, one) => sum + one.worked - one.out, 0)
    expect(says(list, 'longestVisit')).toEqual([expect.stringMatching(/^CD pipeline took longest: /)])
    expect(says(list, 'whoWorked')).toEqual([expect.stringMatching(new RegExp(`^Code did \\d+% of the work: ${formatSpan(code).replace('.', '\\.')} at CI pipeline and CD pipeline\\.$`))])
    // Where the shared list speaks of the piece of work the longest visit is not said: who worked is said whole.
    const failing = softwareFactory()
    failing.nodes.ci.factory = { ...failing.nodes.ci.factory, outcomes: { failed: 1 } }
    const failed = read(failing)
    expect(rules(failed.list)).not.toContain('longestVisit')
    expect(says(failed.list, 'whoWorked')).toEqual([expect.stringMatching(/^\w+ did \d+% of the work: .+ at .+\.$/)])
  })
})

/* ------------------------------------------------------------ longestVisit */

describe('longestVisit: one piece of work, and nothing above applies', () => {
  it('when the work failed, the shared list says so, and what took longest is not said', () => {
    const doc = softwareFactory()
    doc.nodes.ci.factory = { ...doc.nodes.ci.factory, outcomes: { failed: 1 } }
    const { list, ofFirst } = read(doc)
    expect(codes(ofFirst)).toEqual(['endedBadly'])
    expect(rules(list)).toEqual(['whoWorked', 'nothingWaited'])
  })

  it('a wait in front of a person, over a weekend: the shared list says where it waited, and what took longest is not said', () => {
    const { list, ofFirst } = read(mailFactory(false), friday)
    expect(codes(ofFirst)).toContain('waitsMost')
    // It waited, so "nothing waited" is not said either.
    expect(rules(list)).toEqual(['whoWorked'])
  })

  it('a piece of work that went round: the shared list says so, and what took longest is not said', () => {
    // A told story in which the build goes red once: one piece of work with a lap.
    const { list, ofFirst, work } = read(toldTicket(), scenario({ steps: toldTicketSteps }))
    expect(work).toHaveLength(1)
    expect(work[0].laps).toBe(2)
    expect(codes(ofFirst)).toContain('wentRound')
    expect(rules(list)).not.toContain('longestVisit')
  })

  it('one piece of work whose only laps are inside a shape: whether that is going round is the shared list’s to say, and this file follows it', () => {
    // Two agents that share one diagram inside, where the evaluator sends the work round the loop once (R19).
    const inner = {
      shapes: [
        { id: 'start', label: 'Task', by: 'system' },
        { id: 'loop', label: 'Agent loop', by: 'agent', takes: 30 },
        { id: 'check', label: 'Evaluator', by: 'agent', takes: 5 },
        { id: 'out', label: 'Answer', by: 'system' },
      ] as ShapeSpec[],
      connectors: [
        { id: 'i0', from: 'start', to: 'loop' },
        { id: 'i1', from: 'loop', to: 'check' },
        { id: 'i2', from: 'check', to: 'loop', share: 2 },
        { id: 'i3', from: 'check', to: 'out', share: 1 },
      ],
    }
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'one', label: 'Planner', by: 'agent', inside: 'agent' },
        { id: 'two', label: 'Builder', by: 'agent', inside: 'agent' },
        { id: 'ship', label: 'Ship', by: 'code', takes: 600 },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
        { id: 'e3', from: 'two', to: 'ship' },
      ],
      { agent: inner },
    )
    const { list, work, run, ofFirst } = read(doc)
    // Whatever laps it made were inside the agents: those are rows under each agent's visit.
    expect(run.spans.filter((span) => (span.lap ?? 1) > 1).every((span) => span.at.includes('/'))).toBe(true)
    // The shared list may count such a lap or not (its seat's choice, 10.5): nothing else stands out here.
    expect(codes(ofFirst).filter((code) => code !== 'wentRound')).toEqual([])
    // What took longest is said exactly when that list is silent; who worked and that nothing waited, either way.
    expect(rules(list)).toEqual(ofFirst.length > 0 ? ['whoWorked', 'nothingWaited'] : ['longestVisit', 'whoWorked', 'nothingWaited'])
    if (ofFirst.length === 0) expect(says(list, 'longestVisit')).toEqual([`Ship took longest: ${formatSpan(600)}, ${formatShare(600 / work[0].took)} of the ${formatSpan(work[0].took)}.`])
    // Ship is the one shape code worked at: named with its time by who worked, unless the row above has just said both.
    expect(says(list, 'whoWorked')).toEqual([`Code did ${formatShare(600 / work[0].took)} of the work${ofFirst.length > 0 ? `: ${formatSpan(600)} at Ship` : ''}.`])
  })

  it('on every run of one piece of work here: said exactly when the shared list says nothing of that piece of work', () => {
    const runs = [
      read(softwareFactory()),
      read(mailFactory(false), friday),
      read(mailFactory(true), friday),
      read(toldTicket(), scenario({ steps: toldTicketSteps })),
      read(stalledFactory()),
      ...[lineWithReviewer, batchWithInbox, splitAndJoin, doorway].map((fixture) => read(docOf(fixture()), day, { part: 'lead' })),
    ]
    const silent: boolean[] = []
    for (const { list, work, ofFirst } of runs) {
      expect(work).toHaveLength(1)
      expect(rules(list).includes('longestVisit'), `${work[0].name}: ${codes(ofFirst).join(', ')}`).toBe(ofFirst.length === 0 && work[0].took > 0)
      silent.push(ofFirst.length === 0)
    }
    // Both sides are among them.
    expect(silent).toContain(true)
    expect(silent).toContain(false)
  })

  it('with one piece of work in hand the findings are about that work alone', () => {
    const { run, graph, reader, doc, work } = workingDay()
    const failed = work.find((one) => one.fate === 'failed')
    const done = work.find((one) => one.fate === 'done' && sharedFindingsOf(run, graph, reader, { caseId: one.case }).length === 0)
    if (!failed || !done) throw new Error('the day has work that failed and work that was done with nothing to say of it')
    const about = (caseId: number) => findingsOf(run, graph, reader, { doc, work, caseId })
    // The shared list says how it ended: this file says who worked, and no more.
    expect(codes(sharedFindingsOf(run, graph, reader, { caseId: failed.case }))).toContain('endedBadly')
    expect(rules(about(failed.case))).toEqual(['whoWorked'])
    // Nothing waited for this one either, but the run is a working day: there is nothing to send the person to.
    expect(rules(about(done.case))).toEqual(['longestVisit', 'whoWorked'])
    const [release] = recordOf(run, graph).visits.filter((one) => one.case === done.case && one.station === 'cd')
    const length = release.end - release.start
    expect(says(about(done.case), 'longestVisit')).toEqual([`CD pipeline took longest: ${formatSpan(length)}, ${formatShare(length / done.took)} of the ${formatSpan(done.took)}.`])
    expect(about(-5)).toEqual([])
  })
})

/* ----------------------------------------------------------- nothingWaited */

describe('nothingWaited: the run has one piece of work, and it stood nowhere', () => {
  /** What is said of the lead of a scenario that has a load: where the lines are, and a "Show" that goes there. */
  const READ_THE_LOAD = 'Nothing waited. With one piece of work there are no lines: show all the work to see them.'

  it('the lead of the built-in working day is not told to run a working day: its own load has the lines, and "Show" reads it', () => {
    // As Build and Story play it: the document has no scenario of its own, so the one in hand is the built-in day.
    const { list, work, run } = read(softwareFactory(), BUILT_IN_SCENARIOS[0], { part: 'lead' })
    expect([work.length, run.part, run.scenario.id]).toEqual([1, 'lead', 'builtin:day'])
    // The scenario in hand stays in hand: the view takes it and reads everything it sends (its `showFinding`).
    expect(of(list, 'nothingWaited')).toEqual([{ id: 'nothingWaited', rule: 'nothingWaited', level: 'hint', say: READ_THE_LOAD, show: { scenario: run.scenario.id } }])
  })

  it('the lead of a scenario of the document that lists forty at once is not sent elsewhere either: "Show" reads its own load', () => {
    const doc = softwareFactory()
    const forty = scenario({ id: 'forty', name: 'Forty at once', starts: [{ at: { node: 'chat' }, when: 0, count: 40 }] })
    doc.factory = { ...doc.factory, scenarios: [forty] } as ArchDocument['factory']
    const { list, work, run } = read(doc, forty, { part: 'lead' })
    expect([work.length, run.part]).toEqual([1, 'lead'])
    expect(of(list, 'nothingWaited')).toEqual([{ id: 'nothingWaited', rule: 'nothingWaited', level: 'hint', say: READ_THE_LOAD, show: { scenario: 'forty' } }])
  })

  it('a hint always points somewhere: "Nothing waited." is never the whole row, and every row has a "Show"', () => {
    const doc = softwareFactory()
    const forty = scenario({ id: 'forty', name: 'Forty at once', starts: [{ at: { node: 'chat' }, when: 0, count: 40 }] })
    const single = scenario({ id: 'single', name: 'One request' })
    doc.factory = { ...doc.factory, scenarios: [forty, single] } as ArchDocument['factory']
    for (const made of [read(softwareFactory(), BUILT_IN_SCENARIOS[0], { part: 'lead' }), read(doc, forty, { part: 'lead' }), read(doc, single, { part: 'lead' }), read(doc, single)]) {
      const [row] = of(made.list, 'nothingWaited')
      expect(row.say).toMatch(/^Nothing waited\. With one piece of work there are no lines: (show all the work|run a working day) to see them\.$/)
      expect(row.show?.scenario).toBeDefined()
    }
  })

  it('a scenario that sends one piece of work and no more: "Show" takes the built-in working day in hand', () => {
    const doc = softwareFactory()
    const single = scenario({ id: 'single', name: 'One request' })
    doc.factory = { ...doc.factory, scenarios: [single] } as ArchDocument['factory']
    for (const part of ['lead', 'load'] as const) {
      const { list } = read(doc, single, { part })
      expect(of(list, 'nothingWaited'), part).toEqual([
        { id: 'nothingWaited', rule: 'nothingWaited', level: 'hint', say: 'Nothing waited. With one piece of work there are no lines: run a working day to see them.', show: { scenario: 'builtin:day' } },
      ])
    }
  })

  it('is not said of a working day, however little waited, nor of one piece of work among many', () => {
    const { list, run, graph, reader, doc, work } = workingDay()
    expect(work.length).toBeGreaterThan(1)
    expect(of(list, 'nothingWaited')).toEqual([])
    for (const one of work.slice(0, 5)) expect(of(findingsOf(run, graph, reader, { doc, work, caseId: one.case }), 'nothingWaited')).toEqual([])
  })
})

/* --------------------------------------------------------------- costliest */

describe('costliest: the dearest piece of work cost three times the typical one or more', () => {
  const costs = (...money: number[]) => {
    const { run, graph, reader, doc } = workingDay()
    const work = money.map((cost, index) => piece({ case: 5000 + index, number: index + 1, cost, laps: index === money.length - 1 ? 2 : 1 }))
    return of(findingsOf(run, graph, reader, { doc, work }), 'costliest')
  }

  it('three times: said, with what it cost against the typical one and "Show" following it', () => {
    // The dearest of the five rows went round (`laps: 2`): the sentence says what it cost and nothing of laps.
    expect(costs(1, 1, 1, 1, 3)).toEqual([
      { id: 'costliest', rule: 'costliest', level: 'hint', say: `The costliest piece of work cost ${formatMoney(3)}, ${formatCount(3)} times the typical ${formatMoney(1)}.`, show: { follow: 5004 } },
    ])
  })

  it('just under three times: not said; nor of fewer than five pieces of work', () => {
    expect(costs(1, 1, 1, 1, 2.99)).toEqual([])
    expect(costs(1, 1, 1, 9)).toEqual([])
  })

  it('says nothing of laps: how often work went round is the shared finding’s to say, in its words (10.5, 15.3)', () => {
    // Think and Act in a circle, three laps at most: the fourth arrival at Think does no work and gives up.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'a', label: 'Think', by: 'agent', takes: 1, laps: 3 },
        { id: 'b', label: 'Act', by: 'agent', takes: 1 },
      ],
      [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'b', to: 'a' },
      ],
    )
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts: HOUR } }))
    const reader = readRun(run, graph)
    const [round] = workOf(run, graph, doc)
    expect(round).toMatchObject({ laps: 4, outcome: 'gaveUp' })
    const work = [...Array.from({ length: 4 }, (_, index) => piece({ case: 9000 + index, number: index + 2 })), { ...round, cost: 10 }]
    const went = sharedFindingsOf(run, graph, reader).find((one) => one.code === 'wentRound')
    expect(went?.say).toMatch(/The most laps were 3\.$/)
    // The dearest piece of work is the one that went round: its row says what it cost, and "Show" opens its trace.
    const [dear] = of(findingsOf(run, graph, reader, { doc, work }), 'costliest')
    expect(dear.say).toBe(`The costliest piece of work cost ${formatMoney(10)}, ${formatCount(10)} times the typical ${formatMoney(1)}.`)
    expect(dear.show).toEqual({ follow: round.case })
  })

  it('on a working week: the sentence with the run’s own figures, and "Show" follows that piece of work', () => {
    const { list, work, reader, shared } = busyWeek()
    expect(rules(list)).toEqual(['costliest'])
    const cases = reader.cases()
    const sorted = cases.map((one) => one.cost).sort((a, b) => a - b)
    const typical = sorted[Math.floor(sorted.length / 2)]
    const [dear] = of(list, 'costliest')
    expect(dear.say).toMatch(new RegExp(`^The costliest piece of work cost \\${formatMoney(sorted[sorted.length - 1])}, \\d+ times the typical \\${formatMoney(typical)}\\.$`))
    const dearest = [...work].sort((a, b) => b.cost - a.cost)[0]
    expect(dear.show).toEqual({ follow: dearest.case })
    // The week's work went round, and the dearest piece of work with it: the shared list says so, once, and this row does not.
    expect(dearest.laps).toBeGreaterThan(1)
    expect(shared.filter((one) => one.code === 'wentRound').map((one) => one.say)).toEqual([expect.stringMatching(/went round again.* The most laps were \d+\.$/)])
    expect(dear.say).not.toMatch(/went round|\blaps?\b/)
  })

  it('of a week of several hundred pieces of work whose record nothing has read, the one rule that fires is the costliest piece of work', () => {
    const { run, graph, reader, doc, work } = busyWeek()
    expect(rules(findingsOf({ ...run }, graph, reader, { doc, work }))).toEqual(['costliest'])
  })

  itByTheClock('takes well under 50 ms on a week of several hundred pieces of work and tens of thousands of spans', () => {
    const { run, graph, reader, doc, work } = busyWeek()
    // A copy of the record: nothing remembered, as when a run has just been worked out.
    const fresh: FactoryRun = { ...run }
    let cold = performance.now()
    findingsOf(fresh, graph, reader, { doc, work })
    cold = performance.now() - cold
    let warm = performance.now()
    for (let i = 0; i < 5; i++) findingsOf(fresh, graph, reader, { doc, work })
    warm = (performance.now() - warm) / 5
    console.info(`findingsOf on ${run.spans.length} spans, ${work.length} pieces of work: ${cold.toFixed(1)} ms the first time (the record is read), ${warm.toFixed(1)} ms after`)
    // Generous: many engineers share this machine. The aim is 50 ms.
    expect(cold).toBeLessThan(400)
    expect(warm).toBeLessThan(100)
  })
})

/* ------------------------------------------------------------- notRecorded */

describe('notRecorded: the factory has a record, and work passed shapes that leave none', () => {
  it('names the shapes nothing records, and "Show" looks at what leaves a record', () => {
    const { list } = read(mailFactory(true), friday)
    expect(of(list, 'notRecorded')).toEqual([
      { id: 'notRecorded', rule: 'notRecorded', level: 'hint', say: 'Nothing records what happens at Mailbox, Inbox, Approver and Conversation.', show: { look: 'blind' } },
    ])
    expectInOrder(list)
  })

  it('a factory with no record says nothing: there is nowhere to record', () => {
    expect(of(read(mailFactory(false), friday).list, 'notRecorded')).toEqual([])
    expect(of(workingDay().list, 'notRecorded')).toEqual([])
  })

  it('names four shapes at most, and counts the rest', () => {
    const doc = mailFactory(true)
    const graph = readFactory(doc)
    const steps: ShapeSpec[] = ['Plan', 'Build', 'Test', 'Ship'].map((label, index) => ({ id: `s${index}`, label, by: 'code', takes: 5 }))
    const longer = factoryDoc(
      [...[...graph.stations.values()].map((station) => ({ id: station.id, label: station.label, role: station.role, by: station.by, takes: station.takes, hours: station.hours, makes: station.makes }) as ShapeSpec), ...steps],
      [
        ...[...graph.links.values()].map((link) => ({ id: link.id, from: link.from, to: link.to, role: link.role, carries: link.carries }) as ConnectorSpec),
        { id: 'n0', from: 'agent', to: 's0' },
        { id: 'n1', from: 's0', to: 's1' },
        { id: 'n2', from: 's1', to: 's2' },
        { id: 'n3', from: 's2', to: 's3' },
      ],
    )
    longer.nodes.traces.concept = 'traces'
    expect(says(read(longer, friday).list, 'notRecorded')).toEqual(['Nothing records what happens at Mailbox, Inbox, Approver and 5 more shapes.'])
  })
})

/* ------------------------------------------------------------------- edges */

describe('the edges', () => {
  it('every sentence is a sentence, in the words of the core', () => {
    const all = [...busyWeek().list, ...workingDay().list, ...read(mailFactory(true), friday).list, ...read(softwareFactory()).list]
    expect(all.length).toBeGreaterThan(5)
    for (const one of all) {
      expect(one.say, one.rule).toMatch(/^[A-Z0-9].*\.$/)
      expect(one.say, one.rule).not.toMatch(/station|\blink\b|queue|\bundefined\b|NaN|Infinity/)
    }
  })

  it('a run with no work in it has nothing worth a look', () => {
    const doc = factoryDoc([{ id: 'step', label: 'Step', by: 'code', takes: 30 }], [])
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 60 } }))
    expect(findingsOf(run, graph, readRun(run, graph), { doc })).toEqual([])
  })

  it('the list of work is worked out when the caller has not read it', () => {
    const { run, graph, reader, doc, list } = workingDay()
    expect(findingsOf(run, graph, reader, { doc })).toEqual(list)
  })

  it('a run that is still being worked out is read again as it grows', () => {
    const doc = busyFactory()
    const graph = readFactory(doc)
    const growing = startSimulation(graph, week)
    growing.advance(2 * DAY)
    const run = growing.run
    expectInOrder(findingsOf(run, graph, readRun(run, graph), { doc }))
    growing.advance(Infinity)
    expect(findingsOf(run, graph, readRun(run, graph), { doc }).map((one) => one.say)).toEqual(busyWeek().list.map((one) => one.say))
  })
})
