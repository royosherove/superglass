import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, Scenario } from '../../model/types'
import { readFactory } from '../engine/graph'
import { readRun } from '../engine/reader'
import { simulate, startSimulation } from '../engine/simulate'
import { busyLine, emails, ticketToPr } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import type { Station } from '../engine/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { readLens } from '../lenses'
import { writesOf } from '../lenses/rules'
import { formatClock, formatCount, formatMoney, formatSpan, outcomeWords } from '../words'
import { blindSpotsOf, callsWords, countWords, failureCallout, hasRecordKeeper, isRecord, isStore, leavesRecord, LOOK_CALLOUTS, LOOK_ORDER, LOOKS, lookShapes, RECORD_CONCEPTS, recordOf, sharedKey } from './looks'
import type { LookContext } from './looks'
import { listRows, traceOf } from './trace'
import type { TraceRow } from './trace'
import { workOf } from './work'
import type { WorkRow } from './work'

/* ------------------------------------------- rows of the engine's own records */

// Every row and every piece of work a test asks a look about is found in a run of the engine (the
// specification's 15.3): none is written by hand.

/** The rows of a trace at one shape, of one kind of work when one is named. */
const rowsAt = (rows: Iterable<TraceRow>, station: string | null, kind?: string): TraceRow[] =>
  [...rows].filter((one) => one.station === station && (kind === undefined || one.kind === kind))

/** The numbers in a line, in order: "49 reads, 49 writes" is [49, 49]. */
const numbersIn = (text: string): number[] => (text.match(/\d[\d,]*/g) ?? []).map((digits) => Number(digits.replace(/,/g, '')))

/* ------------------------------------------------------------ the factories */

const call = (id: string, from: string, to: string, carries: string): ConnectorSpec => ({ id, from, to, role: 'call', carries })

/** Inside an agent: a loop that reads three stores, calls a model through a gateway and writes to memory. */
const insideAnAgent = (): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'loop', label: 'Agent loop', by: 'agent', takes: 60, cost: 0.2, tokens: 1000 },
    { id: 'stm', label: 'Short-term memory', by: 'system', takes: 0.2 },
    { id: 'ltm', label: 'Long-term memory', by: 'system', takes: 0.3 },
    { id: 'rag', label: 'RAG DB', by: 'system', takes: 0.5 },
    { id: 'gateway', label: 'LLM gateway', by: 'system', takes: 0.05 },
    { id: 'bedrock', label: 'Bedrock', by: 'system', takes: 8, tokens: 4000, cost: 0.03 },
    { id: 'files', label: 'File context', by: 'system' },
  ],
  connectors: [
    call('c1', 'loop', 'stm', 'context'),
    call('c2', 'loop', 'ltm', 'context'),
    call('c3', 'loop', 'rag', 'context'),
    call('c4', 'loop', 'gateway', 'model-call'),
    call('c5', 'gateway', 'bedrock', ''),
    call('c6', 'loop', 'ltm', 'memory'),
  ],
})

const CONCEPTS: Record<string, string> = { stm: 'short-term-memory', ltm: 'long-term-memory', rag: 'rag-db', gateway: 'llm-gateway', bedrock: 'bedrock', files: 'file-context' }

/** A small software factory: two agents that share one diagram inside, a build that fails one time in five, a release. */
function softwareFactory(more: { agents?: number; shapes?: ShapeSpec[]; connectors?: ConnectorSpec[] } = {}): ArchDocument {
  const agents: ShapeSpec[] = []
  const lines: ConnectorSpec[] = []
  for (let i = 0; i < (more.agents ?? 0); i++) {
    agents.push({ id: `extra${i}`, label: `Agent ${i + 1}`, by: 'agent', inside: 'agent' })
    lines.push({ id: `x${i}`, from: i === 0 ? 'prod' : `extra${i - 1}`, to: `extra${i}` })
  }
  const doc = factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 1 },
      { id: 'chief', label: 'Chief of staff', by: 'agent', inside: 'agent' },
      { id: 'coder', label: 'Coding agent', by: 'agent', inside: 'agent', makes: 'pull-request' },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 420, workers: 4, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'cd', label: 'CD pipeline', by: 'code', takes: 1140 },
      { id: 'prod', label: 'Production', by: 'system' },
      ...agents,
      ...(more.shapes ?? []),
    ],
    [
      { id: 'e1', from: 'chat', to: 'chief' },
      { id: 'e2', from: 'chief', to: 'coder' },
      { id: 'e3', from: 'coder', to: 'ci' },
      { id: 'e4', from: 'ci', to: 'cd', on: 'passed' },
      { id: 'e5', from: 'cd', to: 'prod' },
      ...lines,
      ...(more.connectors ?? []),
    ],
    { agent: insideAnAgent() },
  )
  const inner = doc.diagrams?.agent
  if (inner) for (const [id, concept] of Object.entries(CONCEPTS)) inner.nodes[id].concept = concept
  return doc
}

/** An agent that asks a person through an inbox, posts to a conversation, and leaves a trace of itself. */
function mailFactory(more: { traces?: boolean } = {}): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'mailbox', label: 'Mailbox', role: 'source', by: 'system', makes: 'signal', every: 1800, varies: 1 },
      { id: 'agent', label: 'Mail agent', by: 'agent', workers: 1, takes: 120, cost: 0.3 },
      { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
      { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 120, hours: 'office', outcomes: { approved: 1 } },
      { id: 'conversation', label: 'Conversation', by: 'system', takes: 1 },
      ...(more.traces === false ? [] : [{ id: 'traces', label: 'Traces', by: 'system', takes: 0.1 } as ShapeSpec]),
    ],
    [
      { id: 'm1', from: 'mailbox', to: 'agent' },
      call('m6', 'agent', 'inbox', 'approval'),
      { id: 'm7', from: 'inbox', to: 'approver' },
      call('m9', 'agent', 'conversation', 'message'),
      ...(more.traces === false ? [] : [call('t1', 'agent', 'traces', 'trace')]),
    ],
  )
  if (more.traces !== false) doc.nodes.traces.concept = 'traces'
  return doc
}

/** What a call can carry that a look asks about, and one kind none of them does. */
const KINDS = ['context', 'memory', 'file', 'lesson', 'trace', 'model-call', 'approval', 'question', 'message'] as const

/**
 * An agent that calls a plain tool and a store with every one of those kinds, then hands its work through a
 * tray to a person who keeps office hours.
 */
function everyKind(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
      { id: 'tool', label: 'Tool', by: 'system', takes: 1 },
      { id: 'store', label: 'Long-term memory', by: 'system', takes: 1 },
      { id: 'tray', label: 'Tray', role: 'wait', by: 'system' },
      { id: 'owner', label: 'Owner', by: 'person', takes: 30, hours: 'office' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'tray' },
      { id: 'e3', from: 'tray', to: 'owner' },
      ...KINDS.map((kind) => call(`tool-${kind}`, 'agent', 'tool', kind)),
      ...KINDS.map((kind) => call(`store-${kind}`, 'agent', 'store', kind)),
    ],
  )
  doc.nodes.store.concept = 'long-term-memory'
  return doc
}

function read(doc: ArchDocument, told: Scenario = scenario()) {
  const graph = readFactory(doc)
  const run = simulate(graph, told)
  const reader = readRun(run, graph)
  const work = workOf(run, graph, doc)
  const ctx = (over: Partial<LookContext> = {}): LookContext => ({ doc, run, graph, reader, work, trace: null, until: run.ended, ...over })
  return { doc, graph, run, reader, work, ctx }
}

const day = scenario({ load: 'stream', clock: { lasts: 8 * HOUR } })
const friday = scenario({ clock: { day: 4, hour: 18 } })

let theDay: ReturnType<typeof read> | undefined
const workingDay = () => (theDay ??= read(softwareFactory(), day))

/** One piece of work, in hand. */
function inHandOf(doc: ArchDocument, told: Scenario = scenario()) {
  const all = read(doc, told)
  const trace = traceOf(all.run, all.graph, all.reader, all.work[0].case)
  return { ...all, trace, inHand: all.ctx({ trace }) }
}
/**
 * What the look What leaves a record counts, from the record and the drawing themselves: the shapes work passed
 * up to a moment that are no record, and those of them the lens puts in its group "Leaves a record". A record
 * work came to is in neither (2.7: it is among the records only).
 */
function countedOn(made: Pick<ReturnType<typeof read>, 'graph' | 'run'>, until = Infinity) {
  const { records, leaveRecord } = lookShapes(made.graph)
  const passed = new Set(
    recordOf(made.run, made.graph)
      .visits.filter((visit) => visit.start <= until && made.graph.stations.has(visit.station) && !records.includes(visit.station))
      .map((visit) => visit.station),
  )
  const recorded = [...passed].filter((id) => leaveRecord.includes(id)).length
  /** "1 of 5 shapes on this path leaves a record." and the card's "1 of 5 shapes leaves a record". */
  const verb = recorded === 1 ? 'leaves' : 'leave'
  return {
    passed: passed.size,
    recorded,
    say: (where: string) => `${formatCount(recorded)} of ${formatCount(passed.size)} shapes ${where} ${verb} a record.`,
    count: `${formatCount(recorded)} of ${formatCount(passed.size)} shapes ${verb} a record`,
  }
}
const onePiece = () => inHandOf(softwareFactory())
const overAWeekend = () => inHandOf(mailFactory(), friday)
const withEveryKind = () => inHandOf(everyKind(), friday)

/* -------------------------------------------------------------------- 7.1 */

describe('the four looks, column by column (7.1)', () => {
  it('their names, the lens each puts on, and the order they go round', () => {
    expect(LOOK_ORDER).toEqual(['all', 'memory', 'people', 'blind', 'between'])
    // A look says the lens's words (2.7) and puts on the lens of its name; the ids are the first wave's.
    expect(LOOK_ORDER.map((look) => [LOOKS[look].id, LOOKS[look].name, LOOKS[look].overlay])).toEqual([
      ['all', 'Everything', 'time'],
      ['memory', 'Memory and context', 'memory'],
      ['people', 'People', 'people'],
      ['blind', 'What leaves a record', 'record'],
      ['between', 'Hand-offs between teams', 'teams'],
    ])
    expect(Object.keys(LOOKS).sort()).toEqual([...LOOK_ORDER].sort())
  })

  it('Everything keeps every row and all work, lights the path of the work in hand and has no callouts', () => {
    const { inHand, trace, work } = onePiece()
    expect([...trace.rows.values()].every((one) => LOOKS.all.keepsRow(one, inHand))).toBe(true)
    expect(workingDay().work.concat(work).every((one) => LOOKS.all.keepsWork(one))).toBe(true)
    expect(LOOKS.all.lights(inHand)).toBeNull()
    expect(LOOKS.all.callouts(inHand)).toEqual([])
  })

  it('Memory and context keeps every visit to a store, and calls that carry a read, a write, a file or a lesson wherever they go', () => {
    const { inHand, trace, graph } = withEveryKind()
    expect([isStore(graph.stations.get('store')), isStore(graph.stations.get('tool'))]).toEqual([true, false])
    const kept = [...trace.rows.values()].filter((one) => LOOKS.memory.keepsRow(one, inHand))
    // At the tool, which is no store: the four kinds of memory and context, and no other.
    expect(rowsAt(kept, 'tool').map((one) => one.kind).sort()).toEqual(['context', 'file', 'lesson', 'memory'])
    // At the store: whatever the call carries. (A call that carries a trace is no row of a trace: it is the mark on the visit that made it.)
    expect(rowsAt(kept, 'store').map((one) => one.kind).sort()).toEqual(KINDS.filter((kind) => kind !== 'trace').sort())
    // Not the agent's own visit, the tray's, the person's, or the piece of work itself.
    expect(kept.filter((one) => one.station !== 'tool' && one.station !== 'store')).toEqual([])
    // Work of another kind that reaches a store passed through it: a visit there.
    const through = inHandOf(softwareFactory({ shapes: [{ id: 'mainRag', label: 'RAG DB', by: 'system', takes: 0.5 }], connectors: [{ id: 'm1', from: 'prod', to: 'mainRag' }] }))
    expect(rowsAt(through.trace.rows.values(), 'mainRag').length).toBe(1)
    expect(rowsAt(through.trace.rows.values(), 'mainRag').every((one) => LOOKS.memory.keepsRow(one, through.inHand))).toBe(false)
    const drawn = softwareFactory({ shapes: [{ id: 'mainRag', label: 'RAG DB', by: 'system', takes: 0.5 }], connectors: [{ id: 'm1', from: 'prod', to: 'mainRag' }] })
    drawn.nodes.mainRag.concept = 'rag-db'
    const store = inHandOf(drawn)
    expect(rowsAt(store.trace.rows.values(), 'mainRag').map((one) => [one.call, LOOKS.memory.keepsRow(one, store.inHand)])).toEqual([[false, true]])
  })

  it('People keeps visits worked by a person, calls that carry an approval request, a question or a message, and the waits in front of them', () => {
    const { inHand, trace } = withEveryKind()
    const kept = [...trace.rows.values()].filter((one) => LOOKS.people.keepsRow(one, inHand))
    // The asks and the post, wherever they go.
    expect(rowsAt(kept, 'tool').map((one) => one.kind).sort()).toEqual(['approval', 'message', 'question'])
    expect(rowsAt(kept, 'store').map((one) => one.kind).sort()).toEqual(['approval', 'message', 'question'])
    // The person's own visit, and the wait in front of them: at the waiting place that keeps work for them, whatever is waiting.
    expect(rowsAt(kept, 'owner').map((one) => [one.by, one.kind])).toEqual([['person', 'task']])
    expect(rowsAt(kept, 'tray').map((one) => one.kind)).toEqual(['task'])
    expect(kept.some((one) => one.station === 'agent' || one.type === 'work')).toBe(false)
  })

  it('What leaves a record keeps every visit when the factory has somewhere to record, and none when it has not', () => {
    const recorded = overAWeekend()
    expect(hasRecordKeeper(recorded.graph)).toBe(true)
    expect([...recorded.trace.rows.values()].every((one) => LOOKS.blind.keepsRow(one, recorded.inHand))).toBe(true)
    const plain = onePiece()
    expect(hasRecordKeeper(plain.graph)).toBe(false)
    expect([...plain.trace.rows.values()].some((one) => LOOKS.blind.keepsRow(one, plain.inHand))).toBe(false)
  })

  it('in the list of all work, a look keeps what WorkRow.has says', () => {
    const keeps = (work: WorkRow) => LOOK_ORDER.map((look) => LOOKS[look].keepsWork(work))
    // Work that read and wrote memory and reached nobody; work a person was asked about that came to no store.
    expect(keeps(onePiece().work[0])).toEqual([true, true, false, true, false])
    expect(keeps(overAWeekend().work[0])).toEqual([true, false, true, true, false])
    for (const one of [...workingDay().work, ...withEveryKind().work]) expect(keeps(one)).toEqual([true, one.has.memory, one.has.person, true, one.has.crossed === true])
  })

  it('3.9: what each look says when it keeps nothing, with one line of what would make it otherwise', () => {
    expect(LOOKS.all.empty).toEqual({ title: 'No work entered the factory in this run.', hint: 'Nothing starts work in this scenario.' })
    expect(LOOKS.memory.empty.title).toBe('No memory or context was read or written.')
    expect(LOOKS.people.empty.title).toBe('No one was asked and no person did any of the work.')
    expect(LOOKS.blind.empty.title).toBe('This factory has nowhere to record what it does: it has no shape for traces, an audit log, monitoring, a session, an agent console or a budget.')
    for (const look of LOOK_ORDER) {
      expect(LOOKS[look].empty.hint).toMatch(/^[A-Z].*\.$/)
      expect(`${LOOKS[look].empty.title} ${LOOKS[look].empty.hint}`).not.toMatch(/station|\blink\b|queue|lens|filter|blind spot/i)
    }
  })
})

/* ------------------------------------------------------------------ Walk 1 */

describe('Walk 1: one piece of work, read end to end', () => {
  it('step 1: the Summary is the story of the work and its lines', () => {
    const { inHand, run, graph, reader, doc } = onePiece()
    expect(run.totals).toMatchObject({ started: 1, done: 1 })
    const table = LOOKS.all.table(inHand)
    expect(table?.title).toBe('Summary')
    // Every figure from the record itself: the piece of work as the engine's list has it, and its visits.
    const [one] = reader.cases()
    const took = (one.ended ?? run.ended) - one.born
    const record = recordOf(run, graph)
    const visits = record.visits.filter((visit) => !visit.doorway)
    const doer = (visit: (typeof visits)[number]) => visit.by ?? graph.stations.get(visit.station)?.by ?? 'system'
    const workedBy = (by: string) => visits.filter((visit) => doer(visit) === by).reduce((sum, visit) => sum + Math.max(0, visit.worked - visit.out), 0)
    const model = (visit: (typeof visits)[number]) => graph.stations.get(visit.station)?.family === 'Models' || visit.kind === 'model-call'
    const paid = (to: 'models' | 'agent') => visits.filter((visit) => (to === 'models' ? model(visit) : !model(visit) && doer(visit) === to)).reduce((sum, visit) => sum + visit.cost, 0)
    const calls = new Map<string, number>()
    for (const kind of record.callsByCase.get(one.case) ?? []) if (kind !== 'trace') calls.set(kind, (calls.get(kind) ?? 0) + 1)
    // The orders the lines are said in: who worked longest first, who was paid most first; nobody stood in line.
    expect(workedBy('code')).toBeGreaterThan(workedBy('agent'))
    expect(workedBy('agent')).toBeGreaterThan(workedBy('system'))
    expect(workedBy('system')).toBeGreaterThan(0)
    expect(workedBy('person')).toBe(0)
    expect(paid('agent')).toBeGreaterThan(paid('models'))
    expect(visits.reduce((sum, visit) => sum + visit.cost, 0)).toBeCloseTo(paid('agent') + paid('models'), 9)
    expect(visits.every((visit) => visit.inLine === 0)).toBe(true)
    expect(table?.say).toBe(`Entered ${formatClock(run, one.born)} as a request at Chat message. Done at Production after ${formatSpan(took)}, as a pull request.`)
    expect(table?.facts).toEqual([
      { name: 'Lead time', value: formatSpan(took) },
      // The code, the two loops, the stores, the gateway and the model: together, the whole of its time.
      { name: 'Time', value: `working ${formatSpan(workedBy('code') + workedBy('agent') + workedBy('system'))}, none in line` },
      { name: 'Worked by', value: `code ${formatSpan(workedBy('code'))}, agents ${formatSpan(workedBy('agent'))}, systems ${formatSpan(workedBy('system'))}` },
      { name: 'Money', value: `agents ${formatMoney(paid('agent'))}, models ${formatMoney(paid('models'))}` },
      { name: 'Calls', value: callsWords(doc, calls) },
      { name: 'People', value: 'nobody touched this work' },
    ])
    expect(formatSpan(workedBy('code') + workedBy('agent') + workedBy('system'))).toBe(formatSpan(took))
    expect([table?.columns, table?.rows, table?.lists]).toEqual([[], [], []])
  })

  it('the Summary is of one piece of work: the only one of a run, and none of a day (what is about all work is Simulate’s)', () => {
    const { inHand, ctx } = onePiece()
    expect(LOOKS.all.table(ctx())).toEqual(LOOKS.all.table(inHand))
    // Worked out once for a record: the same table while the playhead moves.
    expect(LOOKS.all.table({ ...inHand, until: 60 })).toBe(LOOKS.all.table(inHand))
    expect(LOOKS.all.table(workingDay().ctx())).toBeNull()
  })

  it('"Laps" joins the lines when the work went round, and a person’s time when one was needed', () => {
    const spec = ticketToPr()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    doc.nodes.agent.label = 'Coding agent'
    doc.nodes.ci.label = 'CI pipeline'
    doc.nodes.ci.factory = { ...doc.nodes.ci.factory, outcomes: { failed: 1 } }
    // The build always fails: the work comes back to the agent until it gives up and goes to the reviewer.
    const { inHand } = inHandOf(doc)
    const facts = LOOKS.all.table(inHand)?.facts ?? []
    expect(facts.map((fact) => fact.name)).toEqual(['Lead time', 'Time', 'Worked by', 'Money', 'Calls', 'People', 'Laps'])
    expect(facts.at(-1)?.value).toMatch(/^\d at Coding agent, \d at pr, \d at CI pipeline$/)
    expect(facts.find((fact) => fact.name === 'People')?.value).toMatch(/^1 visit to people, .+ of their time$/)
  })

  it('callsWords lists the kinds in the Summary’s order, for whoever says calls beside it', () => {
    const { doc } = onePiece()
    expect(callsWords(doc, new Map([['context', 18], ['tool-call', 1], ['model-call', 12]]))).toBe('12 model calls, 1 tool call, 18 context reads')
    expect(callsWords(doc, new Map())).toBe('')
  })

  it('a model call through a gateway is one call, counted where it was answered', () => {
    const { run, graph, inHand } = onePiece()
    // Four items carry a model call: two from a loop to the gateway, each passed on to the model.
    expect(run.items.filter((item) => item.kinds[0][1] === 'model-call').length).toBe(4)
    expect(LOOKS.all.table(inHand)?.facts.find((fact) => fact.name === 'Calls')?.value).toContain('2 model calls')
    expect([...recordOf(run, graph).callsByCase.values()].flat().filter((kind) => kind === 'model-call').length).toBe(2)
    expect(
      recordOf(run, graph)
        .visits.filter((visit) => visit.through)
        .map((visit) => visit.station),
    ).toEqual(['chief/gateway', 'coder/gateway'])
  })

  it('step 6: Memory and context lights the stores and their callers, and the connectors between them', () => {
    const { inHand } = onePiece()
    const lit = LOOKS.memory.lights(inHand)
    expect([...(lit?.stations ?? [])].sort()).toEqual(['chief/loop', 'chief/ltm', 'chief/rag', 'chief/stm', 'coder/loop', 'coder/ltm', 'coder/rag', 'coder/stm'])
    expect([...(lit?.links ?? [])].sort()).toEqual(['chief/c1', 'chief/c2', 'chief/c3', 'chief/c6', 'coder/c1', 'coder/c2', 'coder/c3', 'coder/c6'])
  })

  it('step 6: each store has a callout with its reads and writes, the most used first', () => {
    const { inHand } = onePiece()
    expect(LOOKS.memory.callouts(inHand)).toEqual([
      { station: 'chief/ltm', title: 'Long-term memory', lines: ['1 read, 1 write'], tone: 'plain' },
      { station: 'coder/ltm', title: 'Long-term memory', lines: ['1 read, 1 write'], tone: 'plain' },
      { station: 'chief/stm', title: 'Short-term memory', lines: ['1 read'], tone: 'plain' },
      { station: 'chief/rag', title: 'RAG DB', lines: ['1 read'], tone: 'plain' },
      { station: 'coder/stm', title: 'Short-term memory', lines: ['1 read'], tone: 'plain' },
      { station: 'coder/rag', title: 'RAG DB', lines: ['1 read'], tone: 'plain' },
    ])
  })

  it('step 6: the dock keeps the reads and the writes, and the rows they hang under come with them', () => {
    const { inHand, trace } = onePiece()
    const kept = [...trace.rows.values()].filter((one) => LOOKS.memory.keepsRow(one, inHand))
    expect(kept.map((one) => `${one.kind} ${one.station}`)).toEqual([
      'context chief/stm',
      'context chief/ltm',
      'context chief/rag',
      'memory chief/ltm',
      'context coder/stm',
      'context coder/ltm',
      'context coder/rag',
      'memory coder/ltm',
    ])
    const listed = listRows(
      trace,
      () => true,
      (one) => LOOKS.memory.keepsRow(one, inHand),
    )
    const stations = listed.map((one) => one.station)
    // The piece of work, the two agents, their loops, and under each loop three reads and a write.
    expect(listed.length).toBe(13)
    expect(listed[0].type).toBe('work')
    expect(stations).toContain('chief')
    expect(stations).toContain('chief/loop')
    expect(stations).not.toContain('chief/bedrock')
    expect(stations).not.toContain('ci')
  })

  it('step 7: with the playhead at three moments the callouts count up', () => {
    const { inHand } = onePiece()
    const at = (until: number) => LOOKS.memory.callouts({ ...inHand, until }).map((one) => `${one.station}: ${one.lines[0]}`)
    // The reads begin at 10 s, 20.2 s and 30.5 s; the write at 59.05 s; the second agent's at 79.35 s and on.
    expect(at(5)).toEqual([])
    expect(at(25)).toEqual(['chief/stm: 1 read', 'chief/ltm: 1 read'])
    expect(at(59.05)).toEqual(['chief/ltm: 1 read, 1 write', 'chief/stm: 1 read', 'chief/rag: 1 read'])
    expect(at(100)).toEqual(['chief/ltm: 1 read, 1 write', 'chief/stm: 1 read', 'chief/rag: 1 read', 'coder/stm: 1 read', 'coder/ltm: 1 read', 'coder/rag: 1 read'])
  })

  it('3.5 d: the table of memory and context, the copies of a shared shape counted together', () => {
    const { inHand } = onePiece()
    expect(LOOKS.memory.table(inHand)).toEqual({
      title: 'Memory and context',
      say: 'Pull request 1 read 6 times and wrote twice.',
      count: '6 reads, 2 writes',
      facts: [],
      columns: ['Reads', 'Writes'],
      rows: [
        { station: 'chief/ltm', name: 'Long-term memory', cells: ['2', '2'], note: 'inside Chief of staff and Coding agent; written by Agent loop inside Coding agent, Mon 09:02:08' },
        { station: 'chief/stm', name: 'Short-term memory', cells: ['2', '0'], note: 'inside Chief of staff and Coding agent' },
        { station: 'chief/rag', name: 'RAG DB', cells: ['2', '0'], note: 'inside Chief of staff and Coding agent' },
        { station: null, name: 'File context', cells: [], note: 'not touched in this run' },
      ],
      lists: [
        { title: 'Read before anything was written', lines: ['Long-term memory, by Agent loop inside Chief of staff, Mon 09:00:20. In this run it read what an earlier run left.'] },
        { title: 'Never read after it was written', lines: ['Long-term memory, written Mon 09:02:08.'] },
      ],
    })
  })

  it('3.5 d: up to the playhead: before the write there is nothing to list, and the stores wait to be touched', () => {
    const { inHand } = onePiece()
    const early = LOOKS.memory.table({ ...inHand, until: 25 })
    expect(early?.say).toBe('Pull request 1 read twice and wrote nothing so far.')
    expect(early?.rows).toEqual([
      { station: 'chief/stm', name: 'Short-term memory', cells: ['1', '0'], note: 'inside Chief of staff' },
      { station: 'chief/ltm', name: 'Long-term memory', cells: ['1', '0'], note: 'inside Chief of staff' },
      { station: null, name: 'RAG DB, File context', cells: [], note: 'not touched so far' },
    ])
    expect(early?.lists).toEqual([])
  })

  it('all work in hand: every store of a day, counted up', () => {
    const { ctx, run, work } = workingDay()
    // The record's own figures: every context read and every memory write of this factory goes to a store.
    const carried = (kind: string) => run.items.filter((item) => item.call && item.kinds[0][1] === kind).length
    const [reads, writes] = [carried('context'), carried('memory')]
    expect(writes).toBeGreaterThan(10)
    const table = LOOKS.memory.table(ctx())
    expect(table?.say).toBe(`${formatCount(work.length)} pieces of work read ${formatCount(reads)} times and wrote ${formatCount(writes)} times.`)
    expect(table?.count).toBe(`${formatCount(reads)} reads, ${formatCount(writes)} writes`)
    // Long-term memory is the one store that is written, by both agents: the most used, first. What arrived there and was no write was a read.
    const arrived = run.stations['chief/ltm'].arrived + run.stations['coder/ltm'].arrived
    expect(table?.rows[0]).toMatchObject({ name: 'Long-term memory', cells: [formatCount(arrived - writes), formatCount(writes)] })
    // Counted up with the playhead: the same store, with less.
    const [early] = LOOKS.memory.callouts(ctx({ until: HOUR }))
    const [late] = LOOKS.memory.callouts(ctx())
    expect([early.lines[0], late.lines[0]].every((line) => /^[\d,]+ reads, [\d,]+ writes$/.test(line))).toBe(true)
    expect(numbersIn(early.lines[0])[0]).toBeGreaterThan(0)
    expect(numbersIn(early.lines[0])[0]).toBeLessThan(numbersIn(late.lines[0])[0])
    expect(numbersIn(late.lines[0])).toEqual([run.stations[late.station].arrived - numbersIn(late.lines[0])[1], numbersIn(late.lines[0])[1]])
  })

  it('work that is handed into a store writes it, whatever the work is, as the lens counts it', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'rag', label: 'RAG DB', by: 'system', takes: 1 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 10 },
      ],
      [{ id: 'e1', from: 'src', to: 'rag' }, { id: 'e2', from: 'rag', to: 'agent' }, call('c1', 'agent', 'rag', 'context')],
    )
    doc.nodes.rag.concept = 'rag-db'
    const { ctx } = read(doc)
    const table = LOOKS.memory.table(ctx())
    // The trigger hands its task into the store: whoever hands work in feeds the store. It was once counted as passing.
    expect(table?.say).toBe('1 piece of work read once and wrote once.')
    expect(table?.count).toBe('1 read, 1 write')
    expect(table?.rows).toEqual([{ station: 'rag', name: 'RAG DB', cells: ['1', '1'], note: 'written by Trigger, Mon 09:00:00' }])
    expect(table?.lists).toEqual([])
    expect(LOOKS.memory.callouts(ctx())).toEqual([{ station: 'rag', title: 'RAG DB', lines: ['1 read, 1 write'], tone: 'plain' }])
    // The lens of the look's name counts the same hand-off as a write: one rule, in src/factory/lenses/rules.ts.
    const graph = readFactory(doc)
    expect(writesOf(graph.stations.get('rag') as Station, graph).map((link) => link.id)).toEqual(['e1'])
  })

  it('work that enters the factory at a store came through it: it is no write', () => {
    const doc = factoryDoc(
      [
        { id: 'rag', label: 'RAG DB', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 10 },
      ],
      [{ id: 'e1', from: 'rag', to: 'agent' }],
    )
    doc.nodes.rag.concept = 'rag-db'
    const { ctx } = read(doc)
    const rows = LOOKS.memory.table(ctx())?.rows ?? []
    expect(rows.map((row) => [row.name, row.cells.join(' ')])).not.toContainEqual(['RAG DB', '0 1'])
    for (const row of rows) expect(row.cells[1] ?? '0').toBe('0')
  })

  it('a store that passes a read on was passed through: the read is counted once, where it was answered', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'index', label: 'Memory index', by: 'system', takes: 0.1 },
        { id: 'graphdb', label: 'Context graph', by: 'system', takes: 0.4 },
      ],
      [{ id: 'a', from: 'src', to: 'agent' }, { ...call('c1', 'agent', 'index', 'context'), times: 2 }, call('c2', 'index', 'graphdb', 'context')],
    )
    doc.nodes.index.concept = 'memory-index'
    doc.nodes.graphdb.concept = 'context-graph'
    const { inHand } = inHandOf(doc)
    const table = LOOKS.memory.table(inHand)
    expect(table?.say).toBe('Task 1 read twice and wrote nothing.')
    expect(table?.count).toBe('2 reads, no writes')
    expect(table?.rows).toEqual([
      { station: 'graphdb', name: 'Context graph', cells: ['2', '0'] },
      { station: 'index', name: 'Memory index', cells: ['0', '0'], note: 'passed twice' },
    ])
    expect(LOOKS.memory.callouts(inHand).map((one) => [one.title, ...one.lines])).toEqual([
      ['Context graph', '2 reads'],
      ['Memory index', 'passed twice'],
    ])
    // The Summary counts the same two.
    expect(LOOKS.all.table(inHand)?.facts.find((fact) => fact.name === 'Calls')?.value).toBe('2 context reads')
  })

  it('a store drawn on the main diagram and inside the agents that read it is one line, and no name is both counted and untouched', () => {
    // As the app's example has it: RAG DB and Long-term memory stand on the main diagram too, and work is handed into RAG DB there.
    const doc = softwareFactory({
      shapes: [
        { id: 'mainRag', label: 'RAG DB', by: 'system', takes: 0.5 },
        { id: 'mainLtm', label: 'Long-term memory', by: 'system' },
        { id: 'aws', label: 'AWS context', by: 'system' },
      ],
      connectors: [{ id: 'm1', from: 'prod', to: 'mainRag' }],
    })
    doc.nodes.mainRag.concept = 'rag-db'
    doc.nodes.mainLtm.concept = 'long-term-memory'
    doc.nodes.aws.concept = 'aws-context'
    const { inHand, graph } = inHandOf(doc)
    expect(['mainRag', 'mainLtm', 'aws'].map((id) => graph.stations.get(id)?.family)).toEqual(['Context', 'Context', 'Context'])
    const rows = LOOKS.memory.table(inHand)?.rows ?? []
    expect(rows.map((one) => [one.name, one.cells.join(' '), one.note])).toEqual([
      ['Long-term memory', '2 2', 'inside Chief of staff and Coding agent; written by Agent loop inside Coding agent, Mon 09:02:08'],
      // Production hands the release into RAG DB on the main diagram: a write, as the lens rings Production.
      ['RAG DB', '2 1', 'inside Chief of staff and Coding agent; written by Production, Mon 09:28:18'],
      ['Short-term memory', '2 0', 'inside Chief of staff and Coding agent'],
      ['AWS context, File context', '', 'not touched in this run'],
    ])
  })
})

/* ------------------------------------------------------------------ people */

describe('People: an ask that a person answers (Walk 3 step 3)', () => {
  it('who waits on whom at a moment in the wait, since when, and until when the person is closed', () => {
    const { inHand } = overAWeekend()
    // Asked on Friday at 18:00; the playhead is at Saturday noon.
    const table = LOOKS.people.table({ ...inHand, until: 18 * HOUR })
    expect(table?.title).toBe('People')
    expect(table?.say).toBe('People have 1 ask to answer. Behind them the agents took 2 steps.')
    // The list about this moment says so (`lead`): it stands over the rows, and no other list does.
    expect(table?.lists[0]).toEqual({
      title: 'Waiting on people now, Sat 12:00',
      lines: ['Mail agent waits on Approver, through Inbox, since Fri 18:00: 18 h. Approver is closed until Mon 09:00.'],
      lead: true,
    })
    expect(table?.lists.slice(1).some((list) => list.lead === true)).toBe(false)
    expect(table?.rows).toEqual([{ station: 'approver', name: 'Approver', cells: ['1', '0', '–'] }])
    expect(LOOKS.people.callouts({ ...inHand, until: 18 * HOUR })).toEqual([{ station: 'approver', title: 'Approver', lines: ['1 ask, not answered yet'], tone: 'warn' }])
  })

  it('3.5 e, when the run is over: what reached people against what the agents did, a line a person, and what reached them in order', () => {
    const { inHand } = overAWeekend()
    expect(LOOKS.people.table(inHand)).toEqual({
      title: 'People',
      say: 'People saw 1 post and answered 1 ask. Behind them the agents took 3 steps.',
      count: '1 post, 1 ask, 1 answered',
      facts: [],
      columns: ['Asked', 'Answered', 'Typical wait'],
      rows: [{ station: 'approver', name: 'Approver', cells: ['1', '1', '2.6 days'], note: 'approved 1' }],
      lists: [
        {
          title: 'What reached people',
          lines: ['Fri 18:00 Mail agent asked Approver to approve: an approval request', 'Mon 09:02 Approver approved after 2 min', 'Mon 09:02 Mail agent posted to Conversation'],
        },
      ],
    })
    expect(LOOKS.people.callouts(inHand)).toEqual([{ station: 'approver', title: 'Approver', lines: ['1 ask, answered in 2.6 days'], tone: 'plain' }])
  })

  it('lights the people, the inbox, the conversation and the shape that asked, with the connectors the ask took', () => {
    const { inHand } = overAWeekend()
    const lit = LOOKS.people.lights(inHand)
    expect([...(lit?.stations ?? [])].sort()).toEqual(['agent', 'approver', 'conversation', 'inbox'])
    expect([...(lit?.links ?? [])].sort()).toEqual(['m6', 'm7', 'm9'])
  })

  it('keeps the ask, the answer and the post, and the rows they hang under', () => {
    const { inHand, trace } = overAWeekend()
    const kept = [...trace.rows.values()].filter((one) => LOOKS.people.keepsRow(one, inHand))
    expect(kept.map((one) => `${one.kind} ${one.station}`)).toEqual(['approval inbox', 'approval approver', 'message conversation'])
  })

  it('a day of mail, on the engine’s own case: asks counted up with the playhead, the latest things last', () => {
    const spec = emails()
    const { ctx, run } = read(factoryDoc(spec.shapes, spec.connectors), day)
    // The record's own figures: how many asks the approver answered in the day.
    const answered = run.stations.approver.finished
    expect(answered).toBeGreaterThan(10)
    const [whole] = LOOKS.people.callouts(ctx())
    expect([whole.station, whole.title, whole.lines.length]).toEqual(['approver', 'approver', 1])
    const said = /^([\d,]+) asks, (?:([\d,]+) )?answered in .+$/.exec(whole.lines[0])
    expect(Number(said?.[2] ?? said?.[1])).toBe(answered)
    expect(whole.tone).toBe(Number(said?.[1]) > answered ? 'warn' : 'plain')
    // Counted up with the playhead.
    const early = numbersIn(LOOKS.people.callouts(ctx({ until: 2 * HOUR }))[0].lines[0])[0]
    expect(early).toBeGreaterThan(0)
    expect(early).toBeLessThan(Number(said?.[1]))
    const table = LOOKS.people.table(ctx())
    expect(table?.say).toMatch(/^People saw [\d,]+ posts and (answered [\d,]+ asks|answered [\d,]+ of [\d,]+ asks)\. Behind them the agents took [\d,]+ steps\.$/)
    expect(table?.rows.map((one) => [one.station, one.name, one.cells[1]])).toEqual([['approver', 'approver', formatCount(answered)]])
    // How the answers came out, the most frequent first, as the engine counted them.
    const outcomes = Object.entries(run.stations.approver.outcomes).sort((a, b) => b[1] - a[1])
    expect(numbersIn(table?.rows[0].note ?? '')).toEqual(outcomes.map(([, many]) => many))
    // The latest twelve things, and how many came before them.
    const reached = table?.lists.find((list) => list.title === 'What reached people')?.lines ?? []
    expect(reached.length).toBe(13)
    expect(reached[0]).toMatch(/^[\d,]+ more before these\.$/)
    expect(reached.slice(1).every((line) => /^Mon \d\d:\d\d /.test(line))).toBe(true)
    expect(reached.slice(1).map((line) => line.slice(4, 9))).toEqual(reached.slice(1).map((line) => line.slice(4, 9)).sort())
  })

  it('a person who starts work is lit, and is not counted among the people work reached', () => {
    const doc = factoryDoc(
      [
        { id: 'person', label: 'Product person', role: 'source', by: 'person', makes: 'request', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 10 },
        { id: 'owner', label: 'Owner', by: 'person', takes: 60 },
      ],
      [
        { id: 'e1', from: 'person', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'owner' },
      ],
    )
    const { ctx } = read(doc)
    expect(LOOKS.people.callouts(ctx()).map((one) => `${one.title}: ${one.lines[0]}`)).toEqual(['Owner: 1 piece of work, done in 1 min'])
    expect([...(LOOKS.people.lights(ctx())?.stations ?? [])].sort()).toEqual(['owner', 'person'])
    expect(LOOKS.people.table(ctx())?.say).toBe('People worked on 1 piece of work. Behind them the agents took 1 step.')
  })

  it('work handed to a person, not asked of them: the engine’s busy line', () => {
    const spec = busyLine()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    doc.nodes.reviewer.label = 'Reviewer'
    const { ctx, run, graph, reader, work } = read(doc, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    const [first] = LOOKS.people.callouts(ctx())
    expect(first.title).toBe('Reviewer')
    // Work that failed review comes back: more visits than pieces of work, and each is called what it is.
    const visits = recordOf(run, graph).at.get('reviewer')?.visits.map((place) => recordOf(run, graph).visits[place]) ?? []
    const pieces = new Set(visits.map((visit) => visit.case)).size
    expect(visits.length).toBeGreaterThan(pieces)
    expect(first.lines[0]).toMatch(new RegExp(`^${pieces} pieces of work in ${visits.length} visits, \\d+ of them done in .+$`))
    expect(first.tone).toBe('warn')
    const said = /^People saw \d+ posts and worked on (\d+) of (\d+) pieces of work\. Behind them the agents took [\d,]+ steps\.$/.exec(LOOKS.people.table(ctx())?.say ?? '')
    expect(Number(said?.[2])).toBe(pieces)
    expect(LOOKS.people.table(ctx())?.count).toMatch(new RegExp(`^\\d+ posts, ${pieces} pieces of work, ${said?.[1]} done$`))
    // One piece of work that came to the reviewer twice, in hand: one piece of work, in its visits.
    const back = work.find((one) => visits.filter((visit) => visit.case === one.case).length === 2)
    expect(back).toBeDefined()
    if (back) {
      const inHand = ctx({ trace: traceOf(run, graph, reader, back.case) })
      expect(LOOKS.people.table(inHand)?.say).toMatch(/(worked on 1 piece of work in (1 of )?2 visits|have 1 piece of work to do)\. Behind them the agents took \d+ steps\.$/)
      expect(LOOKS.people.table(inHand)?.say).not.toMatch(/[2-9] pieces of work/)
      expect(LOOKS.people.callouts(inHand)[0].lines.join(' ')).toMatch(/1 piece of work in 2 visits, /)
    }
    const waiting = LOOKS.people.table(ctx())?.lists.find((list) => list.title.startsWith('Waiting on people now'))
    expect(waiting?.title).toBe('Waiting on people now, Wed 09:00')
    expect(waiting?.lines[0]).toMatch(/^\d+ pieces of work wait for Reviewer, the oldest since \w{3} \d\d:\d\d: .+\.$/)
  })
})

/* -------------------------------------------------------------- blind spots */

describe('What leaves a record: the shapes whose work the factory’s own record has', () => {
  it('the records are the seven of the lens: traces, an audit log, monitoring, Datadog, a session, an agent console, a budget', () => {
    expect([...RECORD_CONCEPTS].sort()).toEqual(['agent-console', 'agent-session', 'audit-log', 'budget', 'datadog', 'monitoring', 'traces'])
    for (const concept of RECORD_CONCEPTS) {
      const doc = factoryDoc(
        [
          { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 10 },
          { id: 'keeper', label: 'Keeper', by: 'system', takes: 0.1 },
        ],
        [{ id: 'e1', from: 'src', to: 'agent' }, { id: 'u1', from: 'agent', to: 'keeper', role: 'link' }],
      )
      doc.nodes.keeper.concept = concept
      const graph = readFactory(doc)
      expect([hasRecordKeeper(graph), isRecord(graph.stations.get('keeper')), leavesRecord(graph, 'agent'), leavesRecord(graph, 'src')], concept).toEqual([true, true, true, false])
    }
    // A database or a model is no record.
    const { graph } = onePiece()
    expect([hasRecordKeeper(graph), ...[...graph.stations.values()].map((station) => isRecord(station))].includes(true)).toBe(false)
  })


  it('leavesRecord: the shape for traces, and a shape, or the zone it stands in, with a connector to it', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'zone', label: 'Platform', kind: 'zone', x: 1000, z: 0, width: 600, depth: 300 },
        { id: 'inZone', label: 'Runner', by: 'code', takes: 5, x: 1000, z: 0 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 10, x: 300 },
        // Well outside the zone.
        { id: 'reviewer', label: 'Reviewer', by: 'person', takes: 10, x: 2200 },
        { id: 'log', label: 'Audit log', by: 'system', takes: 0.1, x: 3000 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'inZone' },
        { id: 'e3', from: 'inZone', to: 'reviewer' },
        call('t1', 'agent', 'log', 'trace'),
        { id: 't2', from: 'zone', to: 'log', role: 'link' },
      ],
    )
    doc.nodes.log.concept = 'audit-log'
    const graph = readFactory(doc)
    expect(['inZone', 'agent', 'reviewer'].map((id) => graph.stations.get(id)?.zone)).toEqual(['zone', null, null])
    expect(['log', 'agent', 'inZone', 'reviewer', 'src'].map((id) => leavesRecord(graph, id))).toEqual([true, true, true, false, false])
    expect(leavesRecord(readFactory(softwareFactory()), 'ci')).toBe(false)
  })

  it('leavesRecord: what is inside a shape that leaves a record leaves one too', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'chief', label: 'Chief of staff', by: 'agent', inside: 'agent' },
        { id: 'coder', label: 'Coding agent', by: 'agent', inside: 'agent' },
        { id: 'traces', label: 'Traces', by: 'system', takes: 0.1 },
      ],
      [
        { id: 'e1', from: 'src', to: 'chief' },
        { id: 'e2', from: 'chief', to: 'coder' },
        { id: 't1', from: 'coder', to: 'traces', role: 'link' },
      ],
      { agent: insideAnAgent() },
    )
    doc.nodes.traces.concept = 'traces'
    const graph = readFactory(doc)
    // Coding agent has a connector to Traces; Chief of staff, which shares the diagram inside, has none.
    expect(['coder', 'coder/loop', 'coder/ltm', 'chief', 'chief/loop', 'src'].map((id) => leavesRecord(graph, id))).toEqual([true, true, true, false, false, false])
    // So the blind spots of a piece of work are what it passed outside the agent that is recorded.
    const run = simulate(graph, scenario())
    const work = workOf(run, graph, doc)
    const reader = readRun(run, graph)
    const inHand: LookContext = { doc, run, graph, reader, work, trace: traceOf(run, graph, reader, work[0].case), until: run.ended }
    // The most visited first: the store that was read and written.
    expect(LOOKS.blind.callouts(inHand).map((one) => one.station)).toEqual(['chief/ltm', 'src', 'chief', 'chief/loop', 'chief/stm', 'chief/rag', 'chief/gateway', 'chief/bedrock'])
    expect(LOOKS.blind.callouts({ ...inHand, scope: '' }).map((one) => one.station)).toEqual(['src', 'chief'])
  })

  it('lights what leaves a record, puts a callout on what work passed that leaves none, and says how many do', () => {
    const { inHand, graph, run } = overAWeekend()
    const counted = countedOn({ graph, run })
    // The agent leaves a record and Traces is the record: both are lit, and of the two only the agent is counted.
    expect(LOOKS.blind.lights(inHand)).toEqual({ stations: ['agent', 'traces'], links: [] })
    expect([lookShapes(graph).leaveRecord, lookShapes(graph).records]).toEqual([['agent'], ['traces']])
    expect(counted.recorded).toBe(1)
    expect(LOOKS.blind.callouts(inHand).map((one) => [one.station, one.title, ...one.lines, one.tone])).toEqual([
      ['mailbox', 'Mailbox', 'Nothing records what happens here', 'warn'],
      ['inbox', 'Inbox', 'Nothing records what happens here', 'warn'],
      ['approver', 'Approver', 'Nothing records what happens here', 'warn'],
      ['conversation', 'Conversation', 'Nothing records what happens here', 'warn'],
    ])
    expect(LOOKS.blind.table(inHand)).toEqual({
      title: 'What leaves a record',
      say: counted.say('on this path'),
      count: counted.count,
      facts: [],
      columns: ['Visits nothing recorded'],
      rows: [
        { station: 'mailbox', name: 'Mailbox', cells: ['1'] },
        { station: 'inbox', name: 'Inbox', cells: ['1'] },
        { station: 'approver', name: 'Approver', cells: ['1'] },
        { station: 'conversation', name: 'Conversation', cells: ['1'] },
      ],
      lists: [],
    })
  })

  it('counts up with the playhead: only what work has passed so far', () => {
    const { inHand, graph, run } = overAWeekend()
    expect(LOOKS.blind.callouts({ ...inHand, until: 18 * HOUR }).map((one) => one.station)).toEqual(['mailbox', 'inbox'])
    const soFar = countedOn({ graph, run }, 18 * HOUR)
    expect(soFar.passed).toBeLessThan(countedOn({ graph, run }).passed)
    expect(LOOKS.blind.table({ ...inHand, until: 18 * HOUR })?.say).toBe(soFar.say('on this path'))
  })

  it('for all work: the shapes that leave a record are lit whether or not work came to them', () => {
    const { ctx, graph, run } = read(mailFactory(), day)
    expect(LOOKS.blind.lights(ctx())).toEqual({ stations: ['agent', 'traces'], links: [] })
    expect(LOOKS.blind.table(ctx())?.say).toBe(countedOn({ graph, run }).say('that work passed'))
  })

  it('a trace that reaches the record keeper through another shape: the shape that sends it leaves a record, and every line is a blind spot', () => {
    // As the reference draws it: Lead agent calls Session with a trace, and Session calls Traces.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Partner', role: 'source', by: 'system', makes: 'request' },
        { id: 'lead', label: 'Lead agent', by: 'agent', takes: 60 },
        { id: 'session', label: 'Session', by: 'system', takes: 0.1 },
        { id: 'traces', label: 'Traces', by: 'system', takes: 0.1 },
        { id: 'out', label: 'Outbox', by: 'system', takes: 1 },
      ],
      [{ id: 'a', from: 'src', to: 'lead' }, { id: 'b', from: 'lead', to: 'out' }, call('t1', 'lead', 'session', 'trace'), call('t2', 'session', 'traces', '')],
    )
    doc.nodes.session.concept = 'agent-session'
    doc.nodes.traces.concept = 'traces'
    const { inHand, graph, run } = inHandOf(doc)
    expect(['lead', 'session', 'traces', 'src', 'out'].map((id) => leavesRecord(graph, id))).toEqual([true, true, true, false, false])
    expect([...(LOOKS.blind.lights(inHand)?.stations ?? [])].sort()).toEqual(['lead', 'session', 'traces'])
    expect(LOOKS.blind.callouts(inHand).map((one) => one.station)).toEqual(['src', 'out'])
    // The session and the traces are records: the lens rings them slate, under "Records", and the sentence counts
    // neither among the shapes that leave one, nor among the shapes on the path. The lead agent leaves a record.
    const counted = countedOn({ graph, run })
    expect([lookShapes(graph).leaveRecord, lookShapes(graph).records]).toEqual([['lead'], ['session', 'traces']])
    expect(LOOKS.blind.table(inHand)).toMatchObject({
      say: counted.say('on this path'),
      count: counted.count,
      rows: [
        { station: 'src', name: 'Partner', cells: ['1'] },
        { station: 'out', name: 'Outbox', cells: ['1'] },
      ],
    })
    // What is counted adds up, and no blind spot is without a shape or without a visit.
    const { passed, recorded, spots } = blindSpotsOf(graph, recordOf(run, graph).visits)
    expect([passed, recorded]).toEqual([counted.passed, counted.recorded])
    expect(passed).toBe(recorded + spots.length)
    expect(spots.map((spot) => [...spot.at.keys()][0]).sort()).toEqual(['out', 'src'])
    expect(spots.every((spot) => spot.visits > 0 && spot.at.size > 0)).toBe(true)
  })

  it('a call that carries a trace to a shape that is no record leaves none: the drawing says who leaves a record, as the lens does', () => {
    // The trace goes to a collector; `drawn` adds a connector from the agent to the record itself.
    const collecting = (drawn: boolean): ArchDocument => {
      const doc = factoryDoc(
        [
          { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 10 },
          { id: 'collector', label: 'Collector', by: 'system', takes: 0.1 },
          { id: 'traces', label: 'Traces', by: 'system', takes: 0.1 },
        ],
        [{ id: 'e1', from: 'src', to: 'agent' }, call('t1', 'agent', 'collector', 'trace'), ...(drawn ? [{ id: 't2', from: 'agent', to: 'traces', role: 'link' } as ConnectorSpec] : [])],
      )
      doc.nodes.traces.concept = 'traces'
      return doc
    }
    const { inHand, graph, run } = inHandOf(collecting(false))
    expect(['agent', 'collector', 'traces'].map((id) => leavesRecord(graph, id))).toEqual([false, false, true])
    // The visit made the call: that is a fact of the visit, and no ring on its shape.
    expect(recordOf(run, graph).visits.filter((visit) => visit.station === 'agent').every((visit) => visit.recorded)).toBe(true)
    const { passed, recorded, spots } = blindSpotsOf(graph, recordOf(run, graph).visits)
    expect([passed, recorded, spots.length]).toEqual([3, 0, 3])
    expect(spots.every((spot) => spot.visits > 0 && spot.at.size > 0)).toBe(true)
    expect(spots.map((spot) => [...spot.at.keys()][0]).sort()).toEqual(['agent', 'collector', 'src'])
    expect(LOOKS.blind.callouts(inHand).map((one) => one.station).sort()).toEqual(['agent', 'collector', 'src'])
    expect(LOOKS.blind.lights(inHand)).toEqual({ stations: [], links: [] })
    // Drawn to the record, the agent leaves one, and is no blind spot.
    const other = inHandOf(collecting(true))
    expect(leavesRecord(other.graph, 'agent')).toBe(true)
    expect(LOOKS.blind.callouts(other.inHand).map((one) => one.station).sort()).toEqual(['collector', 'src'])
    expect(LOOKS.blind.lights(other.inHand)).toEqual({ stations: ['agent'], links: [] })
  })

  it('a factory with no shape for traces: nothing is lit or called out, and the table says so', () => {
    const { inHand, trace } = inHandOf(mailFactory({ traces: false }), friday)
    expect(LOOKS.blind.lights(inHand)).toEqual({ stations: [], links: [] })
    expect(LOOKS.blind.callouts(inHand)).toEqual([])
    expect(LOOKS.blind.table(inHand)).toEqual({ title: 'What leaves a record', say: LOOKS.blind.empty.title, count: 'nowhere to record', facts: [], columns: [], rows: [], lists: [] })
    expect([...trace.rows.values()].filter((one) => LOOKS.blind.keepsRow(one, inHand))).toEqual([])
  })
})

/* ------------------------------------------------------------------- edges */

describe('the edges', () => {
  it('a run where no store was touched and nobody was asked, in a factory with no shape for traces', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', makes: 'task' },
        { id: 'step', label: 'Step', by: 'code', takes: 30 },
      ],
      [{ id: 'e1', from: 'src', to: 'step' }],
    )
    const { ctx, run, graph, reader, work } = read(doc)
    const inHand = ctx({ trace: traceOf(run, graph, reader, work[0].case) })
    for (const context of [ctx(), inHand]) {
      for (const look of ['memory', 'people', 'blind'] as const) expect(LOOKS[look].callouts(context)).toEqual([])
      for (const look of ['people', 'blind'] as const) expect(LOOKS[look].lights(context)).toEqual({ stations: [], links: [] })
      // Memory and context with no store the work came to: nothing of the look's to light, and nothing steps back
      // for it (null: the path of the piece of work in hand), as for a lens that finds nothing in the drawing.
      expect(LOOKS.memory.lights(context)).toBeNull()
      // Nothing to say: no store to list, nobody to name.
      expect(LOOKS.memory.table(context)).toBeNull()
      expect(LOOKS.people.table(context)).toBeNull()
      expect(LOOKS.blind.table(context)?.say).toBe(LOOKS.blind.empty.title)
    }
    const rows = [...(inHand.trace?.rows.values() ?? [])]
    for (const look of ['memory', 'people', 'blind'] as const) expect(rows.filter((one) => LOOKS[look].keepsRow(one, inHand))).toEqual([])
    expect(work.map((one) => LOOK_ORDER.map((look) => LOOKS[look].keepsWork(one)))).toEqual([[true, false, false, true, false]])
  })

  it('a look names a piece of work as the list does: a task gathered into a release is a release (4.2)', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task' },
        { id: 'train', label: 'Release train', by: 'code', gathers: 3, takes: 20, makes: 'release' },
        { id: 'owner', label: 'Owner', by: 'person', takes: 10 },
        { id: 'notes', label: 'Long-term memory', by: 'system', takes: 1 },
      ],
      [{ id: 'e1', from: 'src', to: 'train' }, { id: 'e2', from: 'train', to: 'owner' }, call('c1', 'train', 'notes', 'context')],
    )
    doc.nodes.notes.concept = 'long-term-memory'
    const all = read(doc, scenario({ starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }, { at: { node: 'src' }, when: 25 }] }))
    // The engine's list: each of the three ended as the release it became part of. The look's own rows still call two of them tasks.
    const cases = all.reader.cases()
    expect(cases.map((one) => one.name)).toEqual(['Release 1', 'Release 2', 'Release 3'])
    expect(all.work.map((one) => one.name)).toEqual(['Release 1', 'Task 2', 'Task 3'])
    // In hand, the second is called what its row in the list is called.
    const second = all.ctx({ trace: traceOf(all.run, all.graph, all.reader, cases[1].case) })
    expect(LOOKS.memory.table(second)?.say).toMatch(/^Release 2 read (nothing|once|twice) and wrote nothing\.$/)
    // What reached the person is said by the list's name, and inside a sentence as a kind and a number.
    const reached = LOOKS.people.table(all.ctx())?.lists.find((list) => list.title === 'What reached people')?.lines ?? []
    expect(reached.some((line) => line.endsWith('Release 1 reached Owner'))).toBe(true)
    expect(reached.some((line) => /Owner finished release 1 after /.test(line))).toBe(true)
    expect(reached.join(' ')).not.toMatch(/[Tt]ask \d/)
  })

  it('every word a look says is in the words of the core: no station, link or queue', () => {
    const said: string[] = []
    const contexts = [workingDay().ctx(), workingDay().ctx({ until: HOUR }), onePiece().inHand, overAWeekend().inHand, { ...overAWeekend().inHand, until: 18 * HOUR }, read(mailFactory(), day).ctx()]
    for (const context of contexts) {
      for (const look of LOOK_ORDER) {
        for (const one of LOOKS[look].callouts(context)) said.push(one.title, ...one.lines)
        const table = LOOKS[look].table(context)
        if (!table) continue
        said.push(table.title, table.say, ...table.columns, ...table.facts.flatMap((fact) => [fact.name, fact.value]))
        for (const one of table.rows) said.push(one.name, ...one.cells, one.note ?? '')
        for (const list of table.lists) said.push(list.title, ...list.lines)
      }
    }
    expect(said.length).toBeGreaterThan(150)
    for (const text of said) expect(text).not.toMatch(/station|\blink\b|queue|\bundefined\b|NaN|Infinity|\bnull\b/i)
  })

  it('a run with no work in it', () => {
    const doc = factoryDoc([{ id: 'step', label: 'Step', by: 'code', takes: 30 }], [])
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 60 } }))
    const ctx: LookContext = { doc, run, graph, reader: readRun(run, graph), work: [], trace: null, until: run.ended }
    for (const look of LOOK_ORDER) {
      expect(LOOKS[look].callouts(ctx)).toEqual([])
      expect(() => LOOKS[look].table(ctx)).not.toThrow()
    }
    expect(LOOKS.all.table(ctx)).toBeNull()
  })

  it('with the diagram on the stage named, the callouts are the worst of that diagram', () => {
    const { ctx, run } = workingDay()
    // The stores are inside the agents: none stands in the main diagram.
    expect(LOOKS.memory.callouts(ctx({ scope: '' }))).toEqual([])
    const inside = LOOKS.memory.callouts(ctx({ scope: 'chief' }))
    // The store that is read and written first; each with what arrived there, as the engine counted it.
    expect(inside.map((one) => one.station).sort()).toEqual(['chief/ltm', 'chief/rag', 'chief/stm'])
    expect(inside[0].station).toBe('chief/ltm')
    for (const one of inside) expect(numbersIn(one.lines[0]).reduce((sum, many) => sum + many, 0), one.station).toBe(run.stations[one.station].arrived)
    expect(inside.map((one) => one.lines[0].replace(/\d[\d,]*/g, 'n'))).toEqual(['n reads, n writes', 'n reads', 'n reads'])
    // With none named: the worst of every diagram.
    expect(LOOKS.memory.callouts(ctx()).length).toBe(6)
  })

  it('eight callouts at most', () => {
    // Five more agents share the diagram inside: twenty-one stores are read.
    const { ctx } = read(softwareFactory({ agents: 5 }))
    const callouts = LOOKS.memory.callouts(ctx())
    expect(LOOK_CALLOUTS).toBe(8)
    expect(callouts.length).toBe(8)
    // The stores that were read and written before those that were only read.
    expect(callouts.slice(0, 7).every((one) => one.lines[0] === '1 read, 1 write')).toBe(true)
    expect(LOOKS.memory.table(ctx())?.rows[0]).toMatchObject({ name: 'Long-term memory', cells: ['7', '7'], note: expect.stringMatching(/^inside Chief of staff, Coding agent and 5 more; written by /) })
  })

  it('what failed at a shape, for the first finding’s callout: counted up, with where the work went', () => {
    const { run, graph } = workingDay()
    // The record's own figures: how many came to the build, and how many of them failed.
    const { arrived, outcomes } = run.stations.ci
    const failed = outcomes.failed ?? 0
    expect(failed).toBeGreaterThan(1)
    expect(failureCallout(run, graph, 'ci')).toEqual({ station: 'ci', title: 'CI pipeline', lines: [`${countWords(failed)} of ${countWords(arrived)} failed`, 'Nothing takes them on'], tone: 'bad' })
    // Counted up with the playhead: fewer came and fewer failed by the end of the first hour, said in the same words.
    const early = failureCallout(run, graph, 'ci', HOUR)
    if (early) {
      expect(early.lines[0]).toMatch(/^[\d,]+ of [\d,]+ failed$/)
      expect(numbersIn(early.lines[0])[0]).toBeLessThanOrEqual(failed)
      expect(numbersIn(early.lines[0])[1]).toBeLessThan(arrived)
      expect(early.lines[1]).toBe(numbersIn(early.lines[0])[0] === 1 ? 'Nothing takes it on' : 'Nothing takes them on')
    }
    expect(failureCallout(run, graph, 'ci', 0)).toBeNull()
    expect(failureCallout(run, graph, 'cd')).toBeNull()
    const back = read(softwareFactory({ connectors: [{ id: 'e6', from: 'ci', to: 'coder', on: 'failed' }] }), day)
    expect(failureCallout(back.run, back.graph, 'ci')?.lines).toEqual([`${back.run.stations.ci.outcomes.failed} of ${back.run.stations.ci.arrived} failed`, 'Back to Coding agent'])
  })

  it('at the end of a run the visits are the engine’s own, at every shape', () => {
    const spec = emails()
    const week = read(factoryDoc(busyLine().shapes, busyLine().connectors), scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    for (const made of [week, workingDay(), read(factoryDoc(spec.shapes, spec.connectors), day)]) {
      const record = recordOf(made.run, made.graph)
      for (const [id, totals] of Object.entries(made.run.stations)) {
        // A unit in use is a visit to the engine and a row under a visit here: shapes that lend are left out.
        if (record.units.some((unit) => unit.station === id)) continue
        expect(record.at.get(id)?.visits.length ?? 0, id).toBe(totals.arrived)
      }
    }
    // What failed at a shape is said in the engine's own counts for it, with where most of that work went.
    const said = (id: string, outcome: string) => `${countWords(week.run.stations[id].outcomes[outcome] ?? 0)} of ${countWords(week.run.stations[id].arrived)}`
    expect(failureCallout(week.run, week.graph, 'ci')?.lines).toEqual([`${said('ci', 'failed')} failed`, 'Back to agent'])
    expect(failureCallout(week.run, week.graph, 'agent')?.lines).toEqual([`${said('agent', 'gaveUp')} gave up`, 'On to reviewer'])
    expect(failureCallout(week.run, week.graph, 'reviewer')).toMatchObject({ lines: [`${said('reviewer', 'changed')} ${outcomeWords('changed')}`, 'Back to agent'], tone: 'warn' })
  })

  it('a run that is still being worked out is read as far as it has got', () => {
    const doc = softwareFactory()
    const graph = readFactory(doc)
    const growing = startSimulation(graph, day)
    growing.advance(2 * HOUR)
    const run = growing.run
    expect(recordOf(run, graph).growing).toBe(true)
    const partly: LookContext = { doc, run, graph, reader: readRun(run, graph), work: workOf(run, graph, doc), trace: null, until: 2 * HOUR }
    const early = LOOKS.memory.callouts(partly)[0]
    expect(early.lines[0]).toMatch(/^\d+ reads, \d+ writes$/)
    for (const look of LOOK_ORDER) expect(() => [LOOKS[look].lights(partly), LOOKS[look].table(partly)]).not.toThrow()
    // The record has grown: it is read again, and comes to what the whole run comes to.
    growing.advance(Infinity)
    expect(recordOf(run, graph).growing).toBe(false)
    const whole: LookContext = { ...partly, reader: readRun(run, graph), work: workOf(run, graph, doc), until: run.ended }
    // The same day worked out in one go says the same.
    expect(LOOKS.memory.callouts(whole)).toEqual(LOOKS.memory.callouts(workingDay().ctx()))
  })

  it('a record that is a moment older than the drawing: nothing is said of a store that is gone, and nothing throws', () => {
    const { run, doc, reader, work } = workingDay()
    const later = softwareFactory()
    delete later.nodes.coder
    delete later.edges.e2
    delete later.edges.e3
    const graph = readFactory(later)
    const ctx: LookContext = { doc, run, graph, reader, work, trace: null, until: run.ended }
    // What a store is, is the drawing's to say, as for the lens: a shape that is gone is none, and has no plate to stand on.
    expect(LOOKS.memory.callouts(ctx).map((one) => one.station).sort()).toEqual(['chief/ltm', 'chief/rag', 'chief/stm'])
    // A shape that is gone and that a look still has to name is named so.
    expect(failureCallout(run, graph, 'coder/loop')).toBeNull()
    expect(blindSpotsOf(graph, recordOf(run, graph).visits).spots.some((spot) => [...spot.at.keys()].some((id) => !graph.stations.has(id)))).toBe(false)
    for (const look of LOOK_ORDER) expect(() => [LOOKS[look].lights(ctx), LOOKS[look].callouts(ctx), LOOKS[look].table(ctx)]).not.toThrow()
  })
})

/* ------------------------------------------------------- a look and its lens */

describe('Memory and context: what its rows show and what its table says are one set (2.7; item 3 of the brief)', () => {
  /**
   * As "An alarm at 2 a.m." draws it (7.4 E): an agent reads its context from the logs through an access policy.
   * "Logs and traces" is a record and no store, so the lens rings nothing; the row of the read is kept all the same.
   * `store` adds a long-term memory the agent reads too.
   */
  const alarm = (store: boolean): ArchDocument => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Alarm', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', label: 'Incident agent', by: 'agent', takes: 60 },
        { id: 'policy', label: 'Access policy', by: 'code', takes: 1 },
        { id: 'logs', label: 'Logs and traces', by: 'system', takes: 1 },
        { id: 'ltm', label: 'Long-term memory', by: 'system', takes: 1 },
        { id: 'out', label: 'On-call channel', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'out' },
        call('c1', 'agent', 'policy', 'tool-call'),
        call('c2', 'policy', 'logs', 'context'),
        ...(store ? [call('c3', 'agent', 'ltm', 'context')] : []),
      ],
    )
    doc.nodes.logs.concept = 'traces'
    if (store) doc.nodes.ltm.concept = 'long-term-memory'
    else delete doc.nodes.ltm
    return doc
  }
  /** The calls of a kind that were answered at a shape, from the record itself. */
  const callsAt = (made: ReturnType<typeof inHandOf>, station: string, kind: string) =>
    recordOf(made.run, made.graph).visits.filter((visit) => visit.call && !visit.through && visit.station === station && visit.kind === kind).length
  const keptRows = (made: ReturnType<typeof inHandOf>) => listRows(made.trace, () => true, (row) => LOOKS.memory.keepsRow(row, made.inHand)).filter((row) => row.type !== 'work')

  it('a context read that goes to a shape that is no store: the row is kept, the table says it by what it carries, and nothing is called a store', () => {
    const made = inHandOf(alarm(false))
    const { inHand, graph, doc, work } = made
    // The lens: no store, nothing ringed.
    expect(lookShapes(graph).stores).toEqual([])
    expect(readLens('memory', doc, graph, null, '')?.groups.find((group) => group.id === 'stores')?.nodes).toEqual([])
    expect(isRecord(graph.stations.get('logs'))).toBe(true)
    // The list keeps the piece of work and its trace keeps the read, under the visits that made it.
    expect(work.map((one) => LOOKS.memory.keepsWork(one))).toEqual([true])
    expect(keptRows(made).map((row) => [row.station, row.kind])).toEqual([['agent', 'task'], ['policy', 'tool-call'], ['logs', 'context']])
    // So the table is there and says what the rows show: the read by what it carries, where it went, and that it is no store.
    const reads = callsAt(made, 'logs', 'context')
    expect(reads).toBeGreaterThan(0)
    const carried = callsWords(doc, new Map([['context', reads]]))
    expect(LOOKS.memory.table(inHand)).toEqual({
      title: 'Memory and context',
      say: `${carried.charAt(0).toUpperCase()}${carried.slice(1)} went to Logs and traces, which is no store.`,
      count: `${carried}, none at a store`,
      facts: [],
      columns: [],
      rows: [],
      lists: [],
    })
    // Never "read nothing" beside a row that carries a context read, and never the look's empty words.
    expect(LOOKS.memory.table(inHand)?.say).not.toMatch(/read nothing|wrote nothing/)
    // No line and no plate for a shape the lens gives no ring. Nothing of the look's is lit, and nothing steps back
    // for it: null leaves the path of the piece of work in hand lit, as a lens that finds nothing leaves the drawing.
    expect(LOOKS.memory.callouts(inHand)).toEqual([])
    expect(LOOKS.memory.lights(inHand)).toBeNull()
    expect(LOOKS.memory.lights({ ...inHand, trace: null })).toBeNull()
    // For all work the same, counted over the run.
    expect(LOOKS.memory.table({ ...inHand, trace: null })?.say).toBe(`${carried.charAt(0).toUpperCase()}${carried.slice(1)} went to Logs and traces, which is no store.`)
    // With the playhead at the read, before the run's end: counted so far, and said so once.
    const [read] = recordOf(made.run, graph).visits.filter((visit) => visit.station === 'logs')
    expect(read.start).toBeLessThan(recordOf(made.run, graph).end)
    expect(LOOKS.memory.table({ ...inHand, until: read.start })?.say).toBe(`${carried.charAt(0).toUpperCase()}${carried.slice(1)} went to Logs and traces so far, which is no store.`)
    // With the playhead before the read (its row is listed all the same, to the right of the playhead): nothing so
    // far, said as so far, and not the look's empty words, which are about the whole run.
    expect(LOOKS.memory.table({ ...inHand, until: 0 })).toMatchObject({ say: 'Task 1 read nothing and wrote nothing so far.', count: 'no reads, no writes', rows: [], lists: [] })
  })

  it('with a store beside it: the store has the line and the plate, its reads are the sentence, and what went elsewhere follows', () => {
    const made = inHandOf(alarm(true))
    const { inHand, graph, doc } = made
    expect(lookShapes(graph).stores).toEqual(['ltm'])
    const atStore = callsAt(made, 'ltm', 'context')
    const elsewhere = callsWords(doc, new Map([['context', callsAt(made, 'logs', 'context')]]))
    expect(atStore).toBe(1)
    const table = LOOKS.memory.table(inHand)
    expect(table?.say).toBe(`Task 1 read once and wrote nothing. ${elsewhere.charAt(0).toUpperCase()}${elsewhere.slice(1)} went to Logs and traces, which is no store.`)
    // Up to a moment before the run's end "so far" is said once, by the first sentence.
    const last = Math.max(...recordOf(made.run, graph).visits.filter((visit) => visit.call).map((visit) => visit.start))
    expect(LOOKS.memory.table({ ...inHand, until: last })?.say).toBe(`Task 1 read once and wrote nothing so far. ${elsewhere.charAt(0).toUpperCase()}${elsewhere.slice(1)} went to Logs and traces, which is no store.`)
    expect(table?.count).toBe(`${formatCount(atStore)} read, no writes, ${elsewhere} elsewhere`)
    expect(table?.columns).toEqual(['Reads', 'Writes'])
    // The lines of the table and the plates are the stores the lens rings, and no other shape.
    expect(table?.rows.map((row) => [row.station, row.name, row.cells])).toEqual([['ltm', 'Long-term memory', ['1', '0']]])
    expect(LOOKS.memory.callouts(inHand).map((plate) => plate.station)).toEqual(['ltm'])
    expect(keptRows(made).map((row) => row.station).sort()).toEqual(['agent', 'logs', 'ltm', 'policy'])
  })

  it('the plain tool of the fixture with every kind: its four kinds of memory and context are said, and no other call', () => {
    const { inHand, doc } = withEveryKind()
    const said = callsWords(doc, new Map([['context', 1], ['memory', 1], ['lesson', 1], ['file', 1]]))
    expect(LOOKS.memory.table(inHand)?.say.endsWith(` ${said.charAt(0).toUpperCase()}${said.slice(1)} went to Tool, which is no store.`)).toBe(true)
    expect(LOOKS.memory.table(inHand)?.rows.map((row) => row.station)).toEqual(['store'])
  })

  it('on a run where the look keeps work, its table is never missing and never says that nothing of the kind happened where a kept row carries it', () => {
    for (const made of [inHandOf(alarm(false)), inHandOf(alarm(true)), withEveryKind(), onePiece()]) {
      const kept = made.work.filter((one) => LOOKS.memory.keepsWork(one))
      expect(kept.length).toBeGreaterThan(0)
      const carries = keptRows(made).some((row) => ['context', 'memory', 'lesson', 'file'].includes(row.kind))
      const table = LOOKS.memory.table(made.inHand)
      expect(table).not.toBeNull()
      if (carries) expect(table?.say).not.toMatch(/read nothing and wrote nothing\.$/)
    }
  })
})

describe('a look and the lens of its name mean the same shapes (2.7), on the reference', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const shapes = lookShapes(graph)
  const names = (ids: readonly string[]) => ids.map((id) => graph.stations.get(id)?.label ?? id).sort()
  const onMain = (ids: readonly string[]) => ids.filter((id) => !id.includes('/')).sort()

  it('the reference has stores, people, records and shapes that leave a record, by the rules of the lenses', () => {
    // A store: of the family Context and taking part, or a session, secrets, a checkpoint.
    expect(shapes.stores.length).toBeGreaterThan(3)
    for (const id of shapes.stores) {
      const station = graph.stations.get(id)
      expect((station?.family === 'Context' && station.role !== 'none') || ['agent-session', 'secret', 'checkpoint'].includes(station?.concept ?? ''), id).toBe(true)
    }
    expect(names(shapes.stores)).toContain('Client files')
    expect(names(shapes.stores)).toContain('Session')
    // People: the shapes a person works at.
    expect(names(shapes.people)).toEqual(expect.arrayContaining(['Partner', 'Reviewer']))
    for (const id of shapes.people) expect(graph.stations.get(id)?.by, id).toBe('person')
    // The records, and who leaves one: never both.
    expect(shapes.records.length).toBeGreaterThan(1)
    for (const id of shapes.records) expect(RECORD_CONCEPTS.has(graph.stations.get(id)?.concept ?? ''), id).toBe(true)
    expect(shapes.leaveRecord.length).toBeGreaterThan(0)
    expect(shapes.leaveRecord.filter((id) => shapes.records.includes(id))).toEqual([])
    for (const id of [...shapes.records, ...shapes.leaveRecord]) expect(leavesRecord(graph, id), id).toBe(true)
  })

  /** The shapes a lens rings, group by group, in every diagram of the document: the main one and the one inside each shape. */
  const ringed = (lens: 'memory' | 'people' | 'record'): Map<string, Set<string>> => {
    const groups = new Map<string, Set<string>>()
    const scopes = ['', ...[...graph.stations.values()].filter((station) => station.inner).map((station) => station.id)]
    for (const scope of scopes) {
      for (const group of readLens(lens, doc, graph, null, scope)?.groups ?? []) {
        let nodes = groups.get(group.id)
        if (!nodes) groups.set(group.id, (nodes = new Set()))
        for (const node of group.nodes) nodes.add(scope === '' ? node : `${scope}/${node}`)
      }
    }
    return groups
  }
  const sorted = (ids: Iterable<string>) => [...ids].sort()

  it('the groups of the lens are those shapes: the stores, the people, the shapes that leave a record and the records', () => {
    const group = (lens: 'memory' | 'people' | 'record', id: string) => readLens(lens, doc, graph, null, '')?.groups.find((one) => one.id === id)
    const pairs: Array<[string, ReturnType<typeof group>, readonly string[]]> = [
      ['stores', group('memory', 'stores'), shapes.stores],
      ['people', group('people', 'people'), shapes.people],
      ['leave a record', group('record', 'leaves'), shapes.leaveRecord],
      ['records', group('record', 'records'), shapes.records],
    ]
    for (const [what, lens, mine] of pairs) {
      // The lens answers (src/factory/lenses is real): a look with no group to be held to would be a failure.
      if (!lens) throw new Error(`the lens has no group for ${what}`)
      // On the main diagram the rings are the look's shapes there; the legend counts those of the whole document.
      expect(sorted(lens.nodes), what).toEqual(onMain(mine))
      expect(lens.count, what).toBe(mine.length)
    }
    // And in every diagram of the document, the one inside each shape too.
    expect(sorted(ringed('memory').get('stores') ?? [])).toEqual(sorted(shapes.stores))
    expect(sorted(ringed('people').get('people') ?? [])).toEqual(sorted(shapes.people))
    expect(sorted(ringed('record').get('leaves') ?? [])).toEqual(sorted(shapes.leaveRecord))
    expect(sorted(ringed('record').get('records') ?? [])).toEqual(sorted(shapes.records))
  })

  it('with a run, for all work and for the lead: what a look’s table and plates name is what its lens rings, and what leaves no record is what it gives no ring', () => {
    const memory = ringed('memory')
    const people = ringed('people')
    const record = ringed('record')
    const within = (groups: Map<string, Set<string>>, ids: readonly string[], id: string) => ids.some((group) => groups.get(group)?.has(id) === true)
    const named = { memory: 0, people: 0, blind: 0 }
    for (const told of scenariosOf(doc)) {
      for (const part of ['load', 'lead'] as const) {
        const run = simulate(graph, told, { part })
        const reader = readRun(run, graph)
        const work = workOf(run, graph, doc)
        if (work.length === 0) continue
        const lead = reader.cases().find((one) => one.lead) ?? reader.cases()[0]
        for (const trace of [null, traceOf(run, graph, reader, lead.case)]) {
          const ctx: LookContext = { doc, run, graph, reader, work, trace, until: run.ended }
          const where = `${told.name}, ${part}, ${trace ? 'the lead' : 'all work'}`
          const namedBy = (look: 'memory' | 'people' | 'blind'): string[] => [
            ...(LOOKS[look].table(ctx)?.rows ?? []).flatMap((row) => (row.station === null ? [] : [row.station])),
            ...LOOKS[look].callouts(ctx).map((plate) => plate.station),
          ]
          // Memory and context: its rows and plates are stores.
          for (const id of namedBy('memory')) expect(within(memory, ['stores'], id), `${where}: ${id}`).toBe(true)
          // People: a line and a plate for each person, or for the place where they are asked.
          for (const id of namedBy('people')) expect(within(people, ['people', 'asked'], id), `${where}: ${id}`).toBe(true)
          // What leaves a record: its rows and plates are the shapes work passed that the lens gives no ring.
          for (const id of namedBy('blind')) expect(within(record, ['leaves', 'records'], id), `${where}: ${id}`).toBe(false)
          for (const look of ['memory', 'people', 'blind'] as const) named[look] += namedBy(look).length
          // "N of M shapes … leave a record": the N are shapes of the lens's group "Leaves a record", the M the
          // shapes work passed, and a record is in neither (the lens lists it under "Records" and nowhere else).
          const visits = trace === null ? recordOf(run, graph).visits : recordOf(run, graph).visits.filter((visit) => visit.case === lead.case)
          const passed = new Set(visits.map((visit) => visit.station).filter((id) => graph.stations.has(id) && !within(record, ['records'], id)).map((id) => sharedKey(graph, id)))
          const leaving = new Set(visits.map((visit) => visit.station).filter((id) => within(record, ['leaves'], id)).map((id) => sharedKey(graph, id)))
          const counted = blindSpotsOf(graph, visits)
          expect([counted.passed, counted.recorded], where).toEqual([passed.size, leaving.size])
          expect(counted.passed, where).toBe(counted.recorded + counted.spots.length)
          if (passed.size > 1) expect(LOOKS.blind.table(ctx)?.say, where).toBe(`${formatCount(leaving.size)} of ${formatCount(passed.size)} shapes ${trace ? 'on this path' : 'that work passed'} ${leaving.size === 1 ? 'leaves' : 'leave'} a record.`)
          // What the look lights by itself for all work is what the lens lights: who leaves a record, and the records.
          if (trace === null) expect(sorted(LOOKS.blind.lights(ctx)?.stations ?? [])).toEqual(sorted([...(record.get('leaves') ?? []), ...(record.get('records') ?? [])]))
          // The stores it lights are stores, and whoever it lights beside them reads or writes one.
          for (const id of LOOKS.memory.lights(ctx)?.stations ?? []) expect(within(memory, ['stores', 'reads', 'writes'], id), `${where}: ${id}`).toBe(true)
        }
      }
    }
    // The reference gives every look something to name.
    expect(named.memory).toBeGreaterThan(0)
    expect(named.people).toBeGreaterThan(0)
    expect(named.blind).toBeGreaterThan(0)
  })
})
