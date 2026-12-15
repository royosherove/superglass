import { describe, expect, it, vi } from 'vitest'
import type { FactoryRun, RunSpan } from '../../model/types'
import { countingList } from '../../testing/countingList'
import { readFactory } from '../engine/graph'
import { spanName } from '../engine/names'
import { readRun } from '../engine/reader'
import { simulate } from '../engine/simulate'
import { batchWithInbox, busyLine, doorway, emails, emailsKept, lanes, lineWithReviewer, splitAndJoin, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { casesOf, DAY, factory, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import type { FactoryGraph, RunReader, SimulateOptions } from '../engine/types'
import { findRow, GONE_TITLE, listRows, markParts, opensAtFirst, placeOf, rowAt, rowAtPlace, rowIdOf, traceOf, workRowId } from './trace'
import type { Trace, TraceRow } from './trace'

/**
 * The rules V1 to V9 of docs/design/ai-factory-observe.md, 6.4, each on a small factory whose times do not vary,
 * so that every number here can be worked out by hand; then on the engine's seven cases, for what must hold of
 * every trace; then the speed.
 */

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const call = (id: string, from: string, to: string, carries: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, role: 'call', carries, ...more })
const source: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
/** A number of laps no test reaches, for the shapes of a loop a single piece of work is to go round and round. */
const LOOP_LAPS = 1_000_000

interface Made {
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
  trace: (caseId?: number, fold?: boolean) => Trace
}

type Inner = Parameters<typeof factory>[2]

function make(shapes: ShapeSpec[], connectors: ConnectorSpec[], more: { inner?: Inner; scenario?: Parameters<typeof scenario>[0]; sim?: SimulateOptions } = {}): Made {
  const graph = factory(shapes, connectors, more.inner)
  const run = simulate(graph, scenario(more.scenario), more.sim)
  const reader = readRun(run, graph)
  return { graph, run, reader, trace: (caseId = 0, fold = true) => traceOf(run, graph, reader, caseId, { fold }) }
}

const round = (n: number): number => Math.round(n * 1000) / 1000
const everything = (): boolean => true

/** A trace as text, one row a line: its depth, its title and chips, when (unless `timed` is false), and how it ended: its outcome, or "joined" where its work became part of other work. */
function lines(trace: Trace, open: (row: TraceRow) => boolean = everything, timed = true): string[] {
  return listRows(trace, open).map((row) => {
    const chips = `${row.count ? ` ×${row.count}` : ''}${row.lap > 1 ? ` lap ${row.lap}` : ''}${row.part ? ` part ${row.part[0]} of ${row.part[1]}` : ''}${row.type === 'uses' ? ' in use' : ''}`
    const when = row.start === row.end ? `${round(row.start)}` : `${round(row.start)}-${round(row.end)}`
    const ended = row.outcomes
      ? Object.entries(row.outcomes)
          .map(([name, count]) => `${count} ${name}`)
          .join(', ')
      : (row.outcome ?? (row.joined ? 'joined' : ''))
    return `${'  '.repeat(row.depth)}${row.title}${chips}${timed ? ` ${when}` : ''}${ended ? ` ${ended}` : ''}`
  })
}

const bar = (row: TraceRow): string => row.segments.map((segment) => `${segment.kind}${segment.reason ? `(${segment.reason})` : ''} ${round(segment.start)}-${round(segment.end)}`).join(', ')
const rowAtShape = (trace: Trace, station: string, lap = 1): TraceRow => {
  const row = [...trace.rows.values()].find((one) => one.station === station && one.lap === lap && one.type !== 'uses')
  if (!row) throw new Error(`no row at ${station}`)
  return row
}

/** What must hold of every trace: returns what does not, in words. */
function faults(made: Made, caseId: number, fold: boolean): string[] {
  const { run, graph, reader } = made
  const trace = traceOf(run, graph, reader, caseId, { fold })
  const out: string[] = []
  const rows = [...trace.rows.values()]
  const root = trace.rows.get(trace.root)
  if (!root) return ['no row for the piece of work']
  if (root.id !== workRowId(caseId) || rows[0] !== root) out.push('the piece of work is not the first row')
  // Every span of the piece of work is in exactly one row, or is a move.
  const times = new Map<number, number>()
  for (const row of rows) for (const id of row.spans) times.set(id, (times.get(id) ?? 0) + 1)
  const record = reader.caseOf(caseId)
  for (const span of record.spans) {
    const count = times.get(span.id) ?? 0
    if (span.kind === 'move' ? count !== 0 : count !== 1) out.push(`span ${span.id} (${span.kind} ${span.at}) is in ${count} rows`)
    if (span.kind === 'move') {
      if (rowIdOf(span, graph) !== null) out.push(`a move has a row id`)
      continue
    }
    // rowIdOf finds the row, or the row that stands for it.
    const found = findRow(trace, rowIdOf(span, graph) as string)
    if (!found) out.push(`span ${span.id} (${span.kind} ${span.at}): rowIdOf finds no row`)
    else if (!found.spans.includes(span.id)) out.push(`span ${span.id}: rowIdOf finds ${found.id}, which does not have it`)
  }
  if (times.size !== record.spans.filter((span) => span.kind !== 'move').length) out.push('a row has a span of another piece of work')
  for (const row of rows) {
    const children = row.children.map((id) => trace.rows.get(id))
    let cost = row.cost
    let tokens = row.tokens
    let last = -Infinity
    for (const child of children) {
      if (!child) {
        out.push(`${row.id} names a row that is not there`)
        continue
      }
      if (child.parent !== row.id) out.push(`${child.id} is under ${row.id} and says ${child.parent}`)
      if (child.depth !== row.depth + 1) out.push(`${child.id} has depth ${child.depth} under ${row.depth}`)
      if (child.start < last) out.push(`${child.id} begins before the row before it`)
      last = child.start
      // V3, V4: what is under a row happened during it.
      if (child.start < row.start - 1e-6 || child.end > row.end + 1e-6) out.push(`${child.id} (${child.start} to ${child.end}) is not within ${row.id} (${row.start} to ${row.end})`)
      cost += child.costAll
      tokens += child.tokensAll
    }
    if (Math.abs(cost - row.costAll) > 1e-9) out.push(`${row.id}: costAll ${row.costAll} is not the sum under it, ${cost}`)
    if (Math.abs(tokens - row.tokensAll) > 1e-6) out.push(`${row.id}: tokensAll ${row.tokensAll} is not the sum under it, ${tokens}`)
    if (row.end < row.start) out.push(`${row.id} ends before it begins`)
    if (row.id !== trace.root && row.parent === null) out.push(`${row.id} is under nothing`)
    if (Math.abs(row.waited + row.held + row.worked - row.segments.reduce((sum, segment) => sum + (segment.end - segment.start), 0)) > 1e-6) out.push(`${row.id}: its times are not its segments`)
    if (!fold && row.type === 'fold') out.push(`${row.id} is a fold in a trace that is not folded`)
    if (row.outcome !== undefined && row.joined !== undefined) out.push(`${row.id} joined other work and has an outcome of its own`)
  }
  if (!fold) {
    // A visit that is over says how it ended, by its outcome or by `joined`. Only the visit an item is in where the record ends says neither.
    const last = new Map<number, TraceRow>()
    for (const row of rows) if (row.type === 'visit') last.set(row.item, row)
    for (const row of rows) {
      if (row.type !== 'visit' || row.outcome !== undefined || row.joined) continue
      const item = record.items.find((one) => one.id === row.item)
      if (!item || item.ended !== null || last.get(row.item) !== row) out.push(`${row.id} is over and does not say how it ended`)
    }
  }
  // What the piece of work cost is what its items cost.
  const cost = record.items.reduce((sum, item) => sum + item.cost, 0)
  const tokens = record.items.reduce((sum, item) => sum + item.tokens, 0)
  if (Math.abs(cost - root.costAll) > 1e-6) out.push(`the piece of work cost ${cost} and its row says ${root.costAll}`)
  if (Math.abs(tokens - root.tokensAll) > 1e-3) out.push(`the piece of work used ${tokens} tokens and its row says ${root.tokensAll}`)
  if (listRows(trace, everything).length !== trace.rows.size) out.push('listing everything does not list every row')
  return out
}

/* ------------------------------------------------------------------------------------------- V1, V4, V7, V8 */

const agentAndModel = (more: Partial<ConnectorSpec> = {}, gatewayed = false): Made =>
  make(
    [
      source,
      { id: 'agent', by: 'agent', takes: 60, cost: 1, tokens: 100 },
      { id: 'gateway', by: 'system', takes: 1 },
      { id: 'model', by: 'system', takes: 10, cost: 0.5, tokens: 50 },
      { id: 'end', by: 'system' },
    ],
    [flow('e1', 'src', 'agent'), ...(gatewayed ? [call('c1', 'agent', 'gateway', 'model-call', more), call('c2', 'gateway', 'model', 'model-call')] : [call('c1', 'agent', 'model', 'model-call', more)]), flow('e2', 'agent', 'end')],
  )

describe('V1, V4, V7, V8: a visit, a call and its answer', () => {
  const made = agentAndModel()
  const trace = made.trace()

  it('the rows are the piece of work, its visits in order, and the call under the visit that made it', () => {
    // The agent works 30 s, asks the model (10 s), works 30 s more.
    expect(lines(trace)).toEqual(['Task 1 0-70 done', '  src 0 entered', '  agent 0-70 done', '    model 30-40 done', '  end 70 done'])
    expect([...trace.rows.keys()]).toEqual(['c0', 'v0:src:1', 'v0:agent:1', 'v1:model:1', 'v0:end:1'])
  })

  it('V1: a visit is what one item left at one shape on one lap; it came by its last forward move', () => {
    const agent = rowAtShape(trace, 'agent')
    expect(agent).toMatchObject({ id: 'v0:agent:1', type: 'visit', parent: 'c0', children: ['v1:model:1'], depth: 1, case: 0, item: 0, station: 'agent', cameBy: 'e1', lap: 1, call: false, kind: 'task', by: 'agent' })
    expect(agent).toMatchObject({ title: 'agent', start: 0, end: 70, outcome: 'done', recorded: false })
    expect(rowAtShape(trace, 'src')).toMatchObject({ cameBy: null, start: 0, end: 0 })
    expect(rowAtShape(trace, 'end')).toMatchObject({ cameBy: 'e2', outcome: 'done' })
    const model = rowAtShape(trace, 'model')
    expect(model).toMatchObject({ id: 'v1:model:1', parent: 'v0:agent:1', depth: 2, item: 1, call: true, kind: 'model-call', cameBy: 'c1', start: 30, end: 40, outcome: 'done', by: 'system' })
  })

  it('a row is named as the engine names its work span', () => {
    for (const row of trace.rows.values()) {
      if (row.type !== 'visit') continue
      const span = made.run.spans.find((one) => row.spans.includes(one.id) && one.kind === 'work') as RunSpan
      expect(row.name).toBe(spanName(span, made.run, made.graph))
    }
    expect(rowAtShape(trace, 'agent').name).toBe('invoke_agent agent')
  })

  it('V7: the part of the work during which the call was out is a segment of its own', () => {
    const agent = rowAtShape(trace, 'agent')
    expect(bar(agent)).toBe('work 0-30, out 30-40, work 40-70')
    expect(agent).toMatchObject({ waited: 0, held: 0, worked: 70 })
    expect(agent.spans.length).toBe(1)
    expect(bar(rowAtShape(trace, 'model'))).toBe('work 30-40')
  })

  it('V8: a row has its own cost and tokens and, beside them, those of everything under it', () => {
    expect(rowAtShape(trace, 'agent')).toMatchObject({ cost: 1, tokens: 100, costAll: 1.5, tokensAll: 150 })
    expect(rowAtShape(trace, 'model')).toMatchObject({ cost: 0.5, tokens: 50, costAll: 0.5, tokensAll: 50 })
    expect(trace.rows.get(trace.root)).toMatchObject({ cost: 0, tokens: 0, costAll: 1.5, tokensAll: 150 })
  })

  it('the piece of work: its name, how it ended, and its main line as segments', () => {
    const root = trace.rows.get(trace.root) as TraceRow
    expect(root).toMatchObject({ id: 'c0', type: 'work', parent: null, depth: 0, station: null, cameBy: null, title: 'Task 1', name: 'Task 1', kind: 'task', outcome: 'done', start: 0, end: 70, spans: [] })
    expect(bar(root)).toBe('work 0-0, work 0-30, out 30-40, work 40-70, work 70-70')
    expect(root).toMatchObject({ waited: 0, held: 0, worked: 70 })
  })

  it('V4: a call through a gateway is under the gateway, and the gateway under the visit that called it', () => {
    const through = agentAndModel({}, true).trace()
    // The gateway works half a second, asks the model (10 s), works half a second more.
    expect(lines(through)).toEqual(['Task 1 0-71 done', '  src 0 entered', '  agent 0-71 done', '    gateway 30-41 done', '      model 30.5-40.5 done', '  end 71 done'])
    expect(rowAtShape(through, 'model')).toMatchObject({ parent: 'v1:gateway:1', cameBy: 'c2', depth: 3 })
    expect(bar(rowAtShape(through, 'gateway'))).toBe('work 30-30.5, out 30.5-40.5, work 40.5-41')
    expect(bar(rowAtShape(through, 'agent'))).toBe('work 0-30, out 30-41, work 41-71')
    expect(rowAtShape(through, 'gateway')).toMatchObject({ cost: 0, costAll: 0.5 })
  })
})

/* ------------------------------------------------------------------------------------------------------ V6 */

describe('V6: three or more calls to one shape are one row', () => {
  const made = agentAndModel({ times: 3 }, true)

  it('folded: one row for the three calls, and what they called in turn folded the same way under it', () => {
    const trace = made.trace()
    // A quarter of the 60 s before, between and after the calls; each call is 11 s at the gateway, 10 of them at the model.
    expect(lines(trace)).toEqual(['Task 1 0-93 done', '  src 0 entered', '  agent 0-93 done', '    gateway ×3 15-78 3 done', '      model ×3 15.5-77.5 3 done', '  end 93 done'])
    const fold = findRow(trace, 'fv1:gateway:1') as TraceRow
    expect(fold).toMatchObject({ type: 'fold', parent: 'v0:agent:1', count: 3, outcomes: { done: 3 }, call: true, kind: 'model-call', station: 'gateway', title: 'gateway', cameBy: 'c1', lap: 1 })
    expect(fold.outcome).toBeUndefined()
    // Its bar is all their bars on one line; its numbers are their sums.
    expect(bar(fold)).toBe('work 15-15.5, out 15.5-25.5, work 25.5-26, work 41-41.5, out 41.5-51.5, work 51.5-52, work 67-67.5, out 67.5-77.5, work 77.5-78')
    expect(fold).toMatchObject({ worked: 33, cost: 0, costAll: 1.5, tokens: 0, tokensAll: 150 })
    expect(fold.spans.length).toBe(3)
    const inner = trace.rows.get(fold.children[0]) as TraceRow
    expect(inner).toMatchObject({ type: 'fold', count: 3, station: 'model', cost: 1.5, tokens: 150, parent: fold.id, depth: 3 })
  })

  it('unfolded: a row for each call, each with what it called under it', () => {
    const trace = made.trace(0, false)
    expect(lines(trace)).toEqual([
      'Task 1 0-93 done',
      '  src 0 entered',
      '  agent 0-93 done',
      '    gateway 15-26 done',
      '      model 15.5-25.5 done',
      '    gateway 41-52 done',
      '      model 41.5-51.5 done',
      '    gateway 67-78 done',
      '      model 67.5-77.5 done',
      '  end 93 done',
    ])
    expect(bar(rowAtShape(trace, 'agent'))).toBe('work 0-15, out 15-26, work 26-41, out 41-52, work 52-67, out 67-78, work 78-93')
  })

  it('findRow gives the row with an id, or the fold that stands for it', () => {
    const folded = made.trace()
    const plain = made.trace(0, false)
    for (const row of plain.rows.values()) {
      const found = findRow(folded, row.id)
      if (row.station === 'gateway') expect(found?.id).toBe('fv1:gateway:1')
      else if (row.station === 'model') expect(found).toMatchObject({ type: 'fold', station: 'model' })
      else expect(found?.id).toBe(row.id)
    }
    expect(findRow(folded, 'v99:nowhere:1')).toBeNull()
    expect(findRow(plain, 'fv1:gateway:1')).toBeNull()
  })

  it('two calls to one shape stay two rows; visits on the main line never fold', () => {
    expect(lines(agentAndModel({ times: 2 }).trace()).filter((line) => line.includes('model'))).toEqual(['    model 20-30 done', '    model 50-60 done'])
    // Three laps round the same two shapes: six rows.
    const laps = make([source, { id: 'a', takes: 10, laps: 3 }, { id: 'b', takes: 10, outcomes: { failed: 1 } }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'b'), flow('e3', 'b', 'a', { on: 'failed' })])
    expect(lines(laps.trace()).filter((line) => line.startsWith('  a') || line.startsWith('  b')).length).toBe(7)
    expect([...laps.trace().rows.values()].some((row) => row.type === 'fold')).toBe(false)
  })

  it('a memory write is a row of its own, apart from the reads of the same store', () => {
    const made2 = make(
      [source, { id: 'loop', by: 'agent', takes: 50 }, { id: 'store', by: 'system', takes: 1 }],
      [flow('e1', 'src', 'loop'), call('r', 'loop', 'store', 'context', { times: 3 }), call('w', 'loop', 'store', 'memory')],
    )
    const trace = made2.trace()
    expect(lines(trace)).toEqual(['Task 1 0-54 done', '  src 0 entered', '  loop 0-54 done', '    store ×3 10-33 3 done', '    store 43-44 done'])
    const rows = [...trace.rows.values()].filter((row) => row.station === 'store')
    expect(rows.map((row) => [row.type, row.kind, row.cameBy])).toEqual([
      ['fold', 'context', 'r'],
      ['visit', 'memory', 'w'],
    ])
    expect(faults(made2, 0, true)).toEqual([])
  })

  it('a call that carries a trace is no row: it sets `recorded` on the visit that made it, which has its spans and its cost', () => {
    const made3 = make(
      [source, { id: 'agent', by: 'agent', takes: 20, cost: 1 }, { id: 'traces', by: 'system', takes: 2, cost: 0.25 }, { id: 'model', by: 'system', takes: 4 }],
      [flow('e1', 'src', 'agent'), call('t', 'agent', 'traces', 'trace'), call('m', 'agent', 'model', 'model-call')],
    )
    const trace = made3.trace()
    expect(lines(trace)).toEqual(['Task 1 0-26 done', '  src 0 entered', '  agent 0-26 done', '    model 15.333-19.333 done'])
    const agent = rowAtShape(trace, 'agent')
    expect(agent).toMatchObject({ recorded: true, cost: 1.25, costAll: 1.25 })
    expect(rowAtShape(trace, 'model').recorded).toBe(false)
    // The worker was held while the trace was written, too.
    expect(bar(agent)).toBe('work 0-6.667, out 6.667-8.667, work 8.667-15.333, out 15.333-19.333, work 19.333-26')
    const written = made3.run.spans.find((span) => span.at === 'traces' && span.kind === 'work') as RunSpan
    expect(agent.spans).toContain(written.id)
    expect(findRow(trace, rowIdOf(written, made3.graph) as string)).toBe(agent)
    expect(faults(made3, 0, true)).toEqual([])
  })
})

/* ------------------------------------------------------------------------------------------- laps, endings */

describe('V1: laps, and visits that did no work', () => {
  it('a second lap is a second row with lap 2; a visit that gave up is a row ended so; the trace ends with the visit that failed', () => {
    const made = make(
      [source, { id: 'agent', by: 'agent', takes: 60, laps: 2 }, { id: 'ci', by: 'code', takes: 30, outcomes: { failed: 1 } }],
      [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'ci'), flow('back', 'ci', 'agent', { on: 'failed' })],
    )
    const trace = made.trace()
    expect(lines(trace)).toEqual(['Task 1 0-180 failed', '  src 0 entered', '  agent 0-60 done', '  ci 60-90 failed', '  agent lap 2 90-150 done', '  ci lap 2 150-180 failed', '  agent lap 3 180 gaveUp'])
    expect(rowAtShape(trace, 'agent', 2)).toMatchObject({ id: 'v0:agent:2', lap: 2, cameBy: 'back', parent: 'c0' })
    const gaveUp = rowAtShape(trace, 'agent', 3)
    expect(gaveUp).toMatchObject({ outcome: 'gaveUp', start: 180, end: 180, worked: 0, waited: 0 })
    expect(bar(gaveUp)).toBe('wait 180-180')
    expect(gaveUp.spans.length).toBe(1)
    expect(faults(made, 0, true)).toEqual([])
  })

  it('a wait before the work: in line, then worked on', () => {
    const made = make([source, { id: 'desk', workers: 1, takes: 60 }], [flow('e1', 'src', 'desk')], { scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] } })
    const second = made.trace(1)
    expect(lines(second)).toEqual(['Task 2 0-120 done', '  src 0 entered', '  desk 0-120 done'])
    const desk = rowAtShape(second, 'desk')
    expect(bar(desk)).toBe('wait 0-60, work 60-120')
    expect(desk).toMatchObject({ waited: 60, held: 0, worked: 60, start: 0, end: 120 })
    expect(desk.spans.length).toBe(2)
    expect(second.rows.get(second.root)).toMatchObject({ waited: 60, worked: 60 })
  })

  it('a wait that ended early: the visit ended as its wait did', () => {
    const made = make([source, { id: 'desk', workers: 1, takes: 100, patience: 30 }], [flow('e1', 'src', 'desk')], { scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] } })
    const second = made.trace(1)
    expect(lines(second)).toEqual(['Task 2 0-30 failed', '  src 0 entered', '  desk 0-30 timedOut'])
    expect(bar(rowAtShape(second, 'desk'))).toBe('wait 0-30')
  })

  it('a waiting place that passed the work on at once left no span: it is still a visit, of no time, ended done', () => {
    const made = make([source, { id: 'queue', role: 'wait', by: 'system' }, { id: 'worker', takes: 10 }, { id: 'end' }], [flow('e1', 'src', 'queue'), flow('e2', 'queue', 'worker'), flow('e3', 'worker', 'end')])
    expect(made.run.spans.some((span) => span.at === 'queue')).toBe(false)
    const trace = made.trace()
    expect(lines(trace)).toEqual(['Task 1 0-10 done', '  src 0 entered', '  queue 0 done', '  worker 0-10 done', '  end 10 done'])
    const queue = rowAtShape(trace, 'queue')
    expect(queue).toMatchObject({ id: 'v0:queue:1', type: 'visit', cameBy: 'e1', spans: [], outcome: 'done', name: 'wait queue', by: 'system' })
    expect(bar(queue)).toBe('wait 0-0')
    expect(rowAtShape(trace, 'worker').cameBy).toBe('e2')
    expect(faults(made, 0, true)).toEqual([])
  })
})

/* ------------------------------------------------------------------------------------------------------ V2 */

describe('V2: a unit in use is a row under the visit that held it', () => {
  const pool = (takes: number): Made =>
    make(
      [source, { id: 'agent', by: 'agent', takes: 60 }, { id: 'computers', by: 'system', workers: 2, takes, costPerHour: 36 }, { id: 'end' }],
      [flow('e1', 'src', 'agent'), { id: 'u1', from: 'agent', to: 'computers', role: 'uses' }, flow('e2', 'agent', 'end')],
    )

  it('the visit is held for the machine, then works with it', () => {
    const made = pool(10)
    const trace = made.trace()
    expect(lines(trace)).toEqual(['Task 1 0-70 done', '  src 0 entered', '  agent 0-70 done', '    computers in use 10-70', '  end 70 done'])
    expect(bar(rowAtShape(trace, 'agent'))).toBe('hold(machine) 0-10, work 10-70')
    expect(rowAtShape(trace, 'agent')).toMatchObject({ held: 10, worked: 60, cost: 0 })
    const unit = [...trace.rows.values()].find((row) => row.type === 'uses') as TraceRow
    const span = made.run.spans.find((one) => one.via !== undefined) as RunSpan
    expect(unit).toMatchObject({ id: `u${span.id}`, parent: 'v0:agent:1', station: 'computers', title: 'computers', cameBy: 'u1', call: false, lap: 1, start: 10, end: 70, name: 'use computers', spans: [span.id] })
    expect(unit.outcome).toBeUndefined()
    // An hour of a computer is $36: a minute is 60 cents.
    expect(unit.cost).toBeCloseTo(0.6, 9)
    expect(rowAtShape(trace, 'agent').costAll).toBeCloseTo(0.6, 9)
    expect(findRow(trace, rowIdOf(span, made.graph) as string)).toBe(unit)
  })

  it('a unit that takes no time to get is written before the visit’s own span: it is under that visit all the same', () => {
    const made = pool(0)
    const trace = made.trace()
    const spans = made.run.spans.filter((span) => span.kind !== 'move').map((span) => `${span.at}${span.via ? ' via' : ''}`)
    expect(spans).toEqual(['src', 'computers via', 'agent', 'end'])
    expect(lines(trace)).toEqual(['Task 1 0-60 done', '  src 0 entered', '  agent 0-60 done', '    computers in use 0-60', '  end 60 done'])
    expect(faults(made, 0, true)).toEqual([])
  })

  it('a unit of a connector that comes out of a shape inside (`EdgeEnd.inside`) is under that shape’s visit, not under the stay of the shape the connector is drawn from', () => {
    // I19: W, then inside it the shape with what it used, then the move on the connector of the diagram outside.
    const doc = factoryDoc(
      [source, { id: 'w', inside: 'in' }, { id: 'computers', by: 'system', workers: 2, takes: 10, costPerHour: 36 }, { id: 'end' }],
      [flow('e1', 'src', 'w'), { id: 'u1', from: 'w', to: 'computers', role: 'uses' }, flow('e2', 'w', 'end')],
      { in: { shapes: [{ id: 'plan', takes: 5 }, { id: 'agent', by: 'agent', takes: 60 }], connectors: [flow('i1', 'plan', 'agent')] } },
    )
    const plain = readFactory(doc)
    const told = (graph: FactoryGraph): string[] => {
      const run = simulate(graph, scenario())
      return lines(traceOf(run, graph, readRun(run, graph), 0, { fold: true }))
    }
    // With nothing said the shape outside holds the computer for its whole stay, as before.
    expect(told(plain)).toEqual(['Task 1 0-75 done', '  src 0 entered', '  w 0-75 done', '    computers in use 10-75', '    plan 10-15 done', '    agent 15-75 done', '  end 75 done'])
    doc.edges.u1.source.inside = 'agent'
    expect(told(readFactory(doc))).toEqual(['Task 1 0-75 done', '  src 0 entered', '  w 0-75 done', '    plan 0-5 done', '    agent 5-75 done', '      computers in use 15-75', '  end 75 done'])
  })
})

/* ------------------------------------------------------------------------------------------------------ V3 */

describe('V3, V4: a shape with a diagram inside', () => {
  const inside: Inner = {
    in: {
      shapes: [
        { id: 'start', role: 'source', by: 'system' },
        { id: 'loop', by: 'agent', takes: 40, cost: 2 },
        { id: 'mem', by: 'system', takes: 1 },
        { id: 'test', by: 'code', takes: 20, outcomes: { passed: 1 } },
      ],
      connectors: [flow('i1', 'start', 'loop'), call('c1', 'loop', 'mem', 'context'), flow('i2', 'loop', 'test')],
    },
  }
  const made = make([source, { id: 'door', by: 'agent', takes: 999, cost: 9, inside: 'in' }, { id: 'end' }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'end')], { inner: inside })
  const trace = made.trace()

  it('one row for each stay, from the span the engine leaves at the shape; its inside is the rows under it', () => {
    expect(lines(trace)).toEqual(['Task 1 0-61 done', '  src 0 entered', '  door 0-61 passed', '    start 0 entered', '    loop 0-41 done', '      mem 20-21 done', '    test 41-61 passed', '  end 61 done'])
    const door = rowAtShape(trace, 'door')
    expect(door).toMatchObject({ id: 'd0:door:1', type: 'inside', parent: 'c0', cameBy: 'e1', lap: 1, outcome: 'passed', cost: 0, costAll: 2, by: 'agent', title: 'door' })
    expect(door.children).toEqual(['v0:door/start:1', 'v0:door/loop:1', 'v0:door/test:1'])
    expect(bar(door)).toBe('work 0-61')
    expect(rowIdOf(made.run.spans.find((span) => span.at === 'door') as RunSpan, made.graph)).toBe('d0:door:1')
  })

  it('V4: a visit at an inner shape is under its item’s stay; a call made inside is under the visit that made it', () => {
    // A connector of the diagram inside is named as its shapes are: 'door/i1'.
    expect(rowAtShape(trace, 'door/loop')).toMatchObject({ parent: 'd0:door:1', depth: 2, title: 'loop', cameBy: 'door/i1' })
    expect(rowAtShape(trace, 'door/start')).toMatchObject({ parent: 'd0:door:1', cameBy: null })
    expect(rowAtShape(trace, 'door/mem')).toMatchObject({ parent: 'v0:door/loop:1', depth: 3, call: true, kind: 'context', cameBy: 'door/c1' })
    expect(bar(rowAtShape(trace, 'door/loop'))).toBe('work 0-20, out 20-21, work 21-41')
  })

  it('the main line of the piece of work is told by what happened inside the stay', () => {
    expect(bar(trace.rows.get(trace.root) as TraceRow)).toBe('work 0-0, work 0-0, work 0-20, out 20-21, work 21-41, work 41-61, work 61-61')
    expect(trace.rows.get(trace.root)).toMatchObject({ worked: 61, costAll: 2 })
  })

  it('a call into a shape with a diagram inside: the stay is under the caller’s visit, its inside under the stay', () => {
    const callee: Inner = { in: { shapes: [{ id: 'start', role: 'source', by: 'system' }, { id: 'work', takes: 5 }], connectors: [flow('i1', 'start', 'work')] } }
    const made2 = make([source, { id: 'agent', by: 'agent', takes: 20 }, { id: 'helper', by: 'agent', inside: 'in' }], [flow('e1', 'src', 'agent'), call('c1', 'agent', 'helper', 'request')], { inner: callee })
    expect(lines(made2.trace())).toEqual(['Task 1 0-25 done', '  src 0 entered', '  agent 0-25 done', '    helper 10-15 done', '      start 10 entered', '      work 10-15 done'])
    const stay = rowAtShape(made2.trace(), 'helper')
    expect(stay).toMatchObject({ type: 'inside', call: true, parent: 'v0:agent:1', id: 'd1:helper:1' })
    expect(faults(made2, 0, true)).toEqual([])
  })

  it('a stay inside is closed to begin with; everything else is open while the trace has 40 rows or fewer', () => {
    const open = opensAtFirst(trace)
    expect(lines(trace, open)).toEqual(['Task 1 0-61 done', '  src 0 entered', '  door 0-61 passed', '  end 61 done'])
    expect(open(rowAtShape(trace, 'door'))).toBe(false)
    expect(open(trace.rows.get(trace.root) as TraceRow)).toBe(true)
    expect(open(rowAtShape(trace, 'door/loop'))).toBe(true)
    expect(open(rowAtShape(trace, 'door/mem'))).toBe(false)
  })

  it('faults: none, folded and unfolded', () => {
    expect(faults(made, 0, true)).toEqual([])
    expect(faults(made, 0, false)).toEqual([])
  })
})

/* ------------------------------------------------------------------------------------------------------ V5 */

describe('V5: the parts of a split are rows of the piece of work like any other', () => {
  const made = make(
    [
      { id: 'src', role: 'source', by: 'system', sends: 'all' },
      { id: 'a', takes: 90 },
      { id: 'b', takes: 120 },
      { id: 'c', takes: 60 },
      { id: 'join', by: 'code', joins: true },
      { id: 'end' },
    ],
    [flow('s1', 'src', 'a'), flow('s2', 'src', 'b'), flow('s3', 'src', 'c'), flow('j1', 'a', 'join'), flow('j2', 'b', 'join'), flow('j3', 'c', 'join'), flow('e', 'join', 'end')],
  )
  const trace = made.trace()

  it('each part is marked, their bars overlap, and after the join the work is whole again', () => {
    // The three parts begin together and are listed in their order; c is first at the join, b last, with no time there.
    // The part that goes on from the join ended there as the parts agreed; the two that became part of it joined it.
    expect(lines(trace)).toEqual([
      'Task 1 0-120 done',
      '  src 0 entered',
      '  a part 1 of 3 0-90 done',
      '  b part 2 of 3 0-120 done',
      '  c part 3 of 3 0-60 done',
      '  join part 3 of 3 60-120 joined',
      '  join part 1 of 3 90-120 done',
      '  join part 2 of 3 120 joined',
      '  end 120 done',
    ])
    // In order of start under the piece of work.
    const starts = (trace.rows.get(trace.root) as TraceRow).children.map((id) => (trace.rows.get(id) as TraceRow).start)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(rowAtShape(trace, 'src').part).toBeUndefined()
    expect(rowAtShape(trace, 'end').part).toBeUndefined()
  })

  it('the part that waited for the others is held for them; the last to come left no span at the join', () => {
    const joins = [...trace.rows.values()].filter((row) => row.station === 'join')
    expect(joins.map((row) => [row.item, bar(row)]).sort()).toEqual([
      [0, 'hold(parts) 90-120, work 120-120'],
      [1, 'wait 120-120'],
      [2, 'hold(parts) 60-120'],
    ])
    expect(joins.every((row) => row.parent === 'c0')).toBe(true)
    expect(faults(made, 0, true)).toEqual([])
  })
})

/* ------------------------------------------------------------------------------------------- held for an answer */

describe('V7: held for an answer, and working with a call out', () => {
  const ask = (parks: boolean): Made =>
    make(
      [source, { id: 'agent', by: 'agent', takes: 60 }, { id: 'inbox', role: 'wait', by: 'system' }, { id: 'approver', by: 'person', workers: 1, takes: 120, outcomes: { approved: 1 } }],
      [flow('e1', 'src', 'agent'), call('ask', 'agent', 'inbox', 'approval', { parks }), flow('pick', 'inbox', 'approver')],
    )

  it('an ask that parks: the visit lets go of its worker and is held for the answer', () => {
    const made = ask(true)
    const trace = made.trace()
    expect(lines(trace)).toEqual(['Task 1 0-180 done', '  src 0 entered', '  agent 0-180 done', '    inbox 30 approved', '    approver 30-150 approved'])
    expect(bar(rowAtShape(trace, 'agent'))).toBe('work 0-30, hold(answer) 30-150, work 150-180')
    expect(rowAtShape(trace, 'agent')).toMatchObject({ worked: 60, held: 120, waited: 0 })
    expect(rowAtShape(trace, 'agent').spans.length).toBe(3)
    expect(faults(made, 0, true)).toEqual([])
  })

  it('an ask that does not park: the visit keeps its worker, and that stretch of its work is `out`', () => {
    const trace = ask(false).trace()
    expect(bar(rowAtShape(trace, 'agent'))).toBe('work 0-30, out 30-150, work 150-180')
    expect(rowAtShape(trace, 'agent')).toMatchObject({ worked: 180, held: 0 })
    expect(rowAtShape(trace, 'agent').spans.length).toBe(1)
  })

  it('the ask is passed on from the inbox to the approver: both are rows under the visit that asked', () => {
    const trace = ask(true).trace()
    // The ask stood at the inbox for no time and ended as the answer it got.
    expect(rowAtShape(trace, 'inbox')).toMatchObject({ parent: 'v0:agent:1', call: true, kind: 'approval', cameBy: 'ask', spans: [], outcome: 'approved' })
    expect(rowAtShape(trace, 'approver')).toMatchObject({ parent: 'v0:agent:1', call: true, kind: 'approval', cameBy: 'pick', by: 'person', outcome: 'approved' })
  })
})

/* ------------------------------------------------------------------------------------------- a visit that only waited */

describe('how a visit ended that only waited (11.2 draws it)', () => {
  /** Every row of every piece of work of a run at one shape, each with the item it is of. */
  const rowsAt = (made: Made, station: string): Array<{ row: TraceRow; item: FactoryRun['items'][number]; trace: Trace }> => {
    const out: Array<{ row: TraceRow; item: FactoryRun['items'][number]; trace: Trace }> = []
    for (const work of casesOf(made.run)) {
      const trace = made.trace(work.id, false)
      for (const row of trace.rows.values()) {
        if (row.station !== station || row.type !== 'visit') continue
        out.push({ row, item: made.run.items.find((one) => one.id === row.item) as FactoryRun['items'][number], trace })
      }
    }
    return out
  }

  it('an ask that stood at a waiting place ended as the answer it got, in line there or not: the fixture with an inbox', () => {
    const spec = batchWithInbox()
    const graph = factory(spec.shapes, spec.connectors)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 3 * DAY } }))
    const reader = readRun(run, graph)
    const made: Made = { graph, run, reader, trace: (caseId = 0, fold = true) => traceOf(run, graph, reader, caseId, { fold }) }
    const asks = rowsAt(made, 'inbox')
    const answered = asks.filter((one) => one.item.ended !== null)
    expect(answered.length).toBeGreaterThan(20)
    // Some stood in line for the reviewer and some were taken at once; some were approved and some rejected.
    expect(answered.some((one) => one.row.waited > 0)).toBe(true)
    expect(answered.some((one) => one.row.end === one.row.start)).toBe(true)
    expect(new Set(answered.map((one) => one.row.outcome))).toEqual(new Set(['approved', 'rejected']))
    for (const { row, item, trace } of answered) {
      expect(row.call).toBe(true)
      expect(row.outcome, row.id).toBe(item.outcome)
      // The answer is the reviewer's: the row beside it, of the same ask, ended the same way.
      const reviewer = [...trace.rows.values()].find((other) => other.item === row.item && other.station === 'reviewer')
      expect(reviewer?.outcome, row.id).toBe(row.outcome)
      expect(reviewer?.parent).toBe(row.parent)
    }
    // An ask whose answer was not back when the record ended: its wait is over (done) once the reviewer has it; while it is in line the row is under way and says nothing.
    for (const { row, item } of asks.filter((one) => one.item.ended === null)) {
      const taken = run.spans.some((span) => span.item === item.id && span.at === 'reviewer' && span.kind === 'work')
      expect(row.outcome, row.id).toBe(taken ? 'done' : undefined)
      expect(row.joined).toBeUndefined()
    }
  })

  /** A source, a waiting place that keeps the work for a minute, a step of 10 s. One piece of work at 0. */
  const timer = (lasts: number): Made =>
    make([source, { id: 'pause', role: 'wait', by: 'system', takes: 60 }, { id: 'step', by: 'code', takes: 10 }], [flow('e1', 'src', 'pause'), flow('e2', 'pause', 'step')], {
      scenario: { starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts } },
    })

  it('a timer that is over is done; one that is still running where the record ends says nothing', () => {
    const whole = timer(200)
    expect(bar(rowAtShape(whole.trace(), 'pause'))).toBe('hold(timer) 0-60')
    expect(lines(whole.trace())).toEqual(['Task 1 0-70 done', '  src 0 entered', '  pause 0-60 done', '  step 60-70 done'])
    const early = timer(30)
    expect(early.run.items[0].ended).toBeNull()
    const row = rowAtShape(early.trace(), 'pause')
    expect(row.outcome).toBeUndefined()
    expect(row.joined).toBeUndefined()
    expect(faults(whole, 0, false)).toEqual([])
    expect(faults(early, 0, false)).toEqual([])
  })

  it('a visit that was joined to a batch has no outcome of its own and is `joined`, held for the others or come last; the one that carries the batch on is done', () => {
    const made = make(
      [{ id: 'src', role: 'source', by: 'system', every: 10, varies: 0 }, { id: 'g', role: 'wait', by: 'system', gathers: 3 }, { id: 'w', by: 'code', takes: 50 }],
      [flow('e1', 'src', 'g'), flow('e2', 'g', 'w')],
      { scenario: { starts: [10, 20, 30].map((when) => ({ at: { node: 'src' }, when })), clock: { lasts: 400 } } },
    )
    expect(made.run.items.slice(0, 3).map((item) => item.fate)).toEqual(['done', 'merged', 'merged'])
    const [carrier, held, last] = [0, 1, 2].map((id) => rowAtShape(made.trace(id), 'g'))
    expect(carrier).toMatchObject({ outcome: 'done', held: 20 })
    expect(carrier.joined).toBeUndefined()
    expect(held).toMatchObject({ joined: true, held: 10 })
    expect(held.outcome).toBeUndefined()
    expect(last).toMatchObject({ joined: true, start: 30, end: 30, spans: [] })
    expect(last.outcome).toBeUndefined()
    // Where the record ends before the batch is full, the visit is under way: neither.
    const waiting = make(
      [{ id: 'src', role: 'source', by: 'system', every: 10, varies: 0 }, { id: 'g', role: 'wait', by: 'system', gathers: 3 }, { id: 'w', by: 'code', takes: 50 }],
      [flow('e1', 'src', 'g'), flow('e2', 'g', 'w')],
      { scenario: { starts: [10, 20].map((when) => ({ at: { node: 'src' }, when })), clock: { lasts: 25 } } },
    )
    for (const id of [0, 1]) {
      const row = rowAtShape(waiting.trace(id), 'g')
      expect(row.outcome, `piece of work ${id}`).toBeUndefined()
      expect(row.joined, `piece of work ${id}`).toBeUndefined()
      expect(faults(waiting, id, false)).toEqual([])
    }
  })
})

/* ------------------------------------------------------------------------------------------- reading a trace */

describe('listRows, rowAt, findRow, opensAtFirst', () => {
  const made = agentAndModel({ times: 3 }, true)
  const trace = made.trace(0, false)

  it('listRows lists what is open; with `keeps`, a kept row brings the rows it is under', () => {
    const closed = (row: TraceRow): boolean => row.type === 'work'
    expect(lines(trace, closed)).toEqual(['Task 1 0-93 done', '  src 0 entered', '  agent 0-93 done', '  end 93 done'])
    expect(listRows(trace, () => false).map((row) => row.id)).toEqual(['c0'])
    const models = (row: TraceRow): boolean => row.station === 'model'
    expect(listRows(trace, everything, models).map((row) => row.title)).toEqual(['Task 1', 'agent', 'gateway', 'model', 'gateway', 'model', 'gateway', 'model'])
    // A closed row that holds what the look is about is still listed.
    expect(listRows(trace, closed, models).map((row) => row.title)).toEqual(['Task 1', 'agent'])
    expect(listRows(trace, everything, () => false)).toEqual([])
    expect(listRows(trace, everything, (row) => row.type === 'work').map((row) => row.id)).toEqual(['c0'])
  })

  it('`open` is asked only of rows that have rows under them', () => {
    const asked: string[] = []
    listRows(trace, (row) => {
      asked.push(row.title)
      return true
    })
    expect(asked).toEqual(['Task 1', 'agent', 'gateway', 'gateway', 'gateway'])
  })

  it('rowAt gives the deepest row that holds a moment', () => {
    expect(rowAt(trace, 10)?.id).toBe('v0:agent:1')
    expect(rowAt(trace, 15.2)?.station).toBe('gateway')
    expect(rowAt(trace, 20)?.station).toBe('model')
    expect(rowAt(trace, 30)?.id).toBe('v0:agent:1')
    expect(rowAt(trace, 45)?.station).toBe('model')
    // Where one row ends and the next begins, the one that goes on.
    expect(rowAt(trace, 26)?.id).toBe('v0:agent:1')
    expect(rowAt(trace, 41)?.station).toBe('gateway')
    // At the moment it entered and from the moment it ended nothing is under way: the piece of work's own row. Before it entered, nothing.
    expect(rowAt(trace, 0)?.id).toBe('c0')
    expect(rowAt(trace, 0.001)?.id).toBe('v0:agent:1')
    expect(rowAt(trace, 92.999)?.id).toBe('v0:agent:1')
    expect(rowAt(trace, 93)?.id).toBe('c0')
    expect(rowAt(trace, 94)?.id).toBe('c0')
    expect(rowAt(trace, -1)).toBeNull()
    expect(rowAt(trace, Number.NaN)).toBeNull()
  })

  it('rowAt at the last moment of a piece of work that is still open: the row it is in, not its own', () => {
    const lone = (lasts: number): Parameters<typeof scenario>[0] => ({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 1 }], clock: { lasts } })
    // Under way at a shape when the run stops at 100.
    const slow = make([source, { id: 'slow', takes: 1000 }], [flow('e1', 'src', 'slow')], { scenario: lone(100) }).trace()
    expect([99.9, 100, 150].map((time) => rowAt(slow, time)?.id)).toEqual(['v0:slow:1', 'v0:slow:1', 'v0:slow:1'])
    expect(rowAt(slow, 0)?.id).toBe('c0')
    // With a call out: the call. Inside a shape: the visit inside. In line: the visit that waits.
    const calling = make([source, { id: 'agent', by: 'agent', takes: 60 }, { id: 'model', by: 'system', takes: 1000 }], [flow('e1', 'src', 'agent'), call('c1', 'agent', 'model', 'model-call')], { scenario: lone(50) }).trace()
    expect(lines(calling)).toEqual(['Task 1 0-50', '  src 0 entered', '  agent 0-50', '    model 30-50'])
    expect(rowAt(calling, 50)?.id).toBe('v1:model:1')
    const inner: Inner = { in: { shapes: [{ id: 'start', role: 'source', by: 'system' }, { id: 'loop', by: 'agent', takes: 1000 }], connectors: [flow('i1', 'start', 'loop')] } }
    const within = make([source, { id: 'door', by: 'agent', inside: 'in' }, { id: 'end' }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'end')], { inner, scenario: lone(100) }).trace()
    expect(rowAt(within, 100)?.id).toBe('v0:door/loop:1')
    const queued = make([source, { id: 'slow', takes: 1000, workers: 1 }], [flow('e1', 'src', 'slow')], { scenario: { load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 2 }], clock: { lasts: 100 } } })
    expect(bar(rowAtShape(queued.trace(1), 'slow'))).toBe('wait 0-100')
    expect(rowAt(queued.trace(1), 100)?.id).toBe('v1:slow:1')
    // Work that has ended is nowhere from then on: its own row, as before.
    expect(rowAt(trace, 93)?.id).toBe('c0')
  })

  it('rowAt on a folded trace: the fold only where one of its calls is', () => {
    const folded = made.trace()
    expect(rowAt(folded, 20)).toMatchObject({ type: 'fold', station: 'model' })
    expect(rowAt(folded, 15.2)).toMatchObject({ type: 'fold', station: 'gateway' })
    expect(rowAt(folded, 30)?.id).toBe('v0:agent:1')
  })

  it('rowAt never answers with a unit in use', () => {
    const pooled = make([source, { id: 'agent', takes: 60 }, { id: 'computers', workers: 1, takes: 10 }], [flow('e1', 'src', 'agent'), { id: 'u1', from: 'agent', to: 'computers', role: 'uses' }])
    expect(rowAt(pooled.trace(), 30)?.id).toBe('v0:agent:1')
  })

  it('opensAtFirst: a visit with calls is open only when the whole trace has 40 rows or fewer', () => {
    const small = opensAtFirst(trace)
    expect(trace.rows.size).toBe(10)
    expect(small(rowAtShape(trace, 'agent'))).toBe(true)
    const many = agentAndModel({ times: 20 }, true).trace(0, false)
    expect(many.rows.size).toBe(44)
    const large = opensAtFirst(many)
    expect(large(rowAtShape(many, 'agent'))).toBe(false)
    expect(large(many.rows.get(many.root) as TraceRow)).toBe(true)
    expect(listRows(many, large).map((row) => row.title)).toEqual(['Task 1', 'src', 'agent', 'end'])
    // Folded, the same piece of work is 6 rows, all open.
    const folded = agentAndModel({ times: 20 }, true).trace()
    expect(listRows(folded, opensAtFirst(folded)).length).toBe(6)
  })
})

/* ------------------------------------------------------------------------------------------------------ V9 */

describe('V9: a row is found again by the shapes, laps and positions from the piece of work down to it', () => {
  const shapes = (takes: number): ShapeSpec[] => [
    source,
    { id: 'agent', by: 'agent', takes, laps: 2 },
    { id: 'gateway', by: 'system', takes: 1 },
    { id: 'model', by: 'system', takes: 10 },
    { id: 'ci', by: 'code', takes: 30, outcomes: { failed: 1 } },
  ]
  const connectors = [flow('e1', 'src', 'agent'), call('c1', 'agent', 'gateway', 'model-call', { times: 3 }), call('c2', 'gateway', 'model', 'model-call'), flow('e2', 'agent', 'ci'), flow('back', 'ci', 'agent', { on: 'failed' })]
  const before = make(shapes(60), connectors)
  const after = make(shapes(80), connectors)

  it('the place of a row says where it is, step by step', () => {
    const trace = before.trace(0, false)
    expect(placeOf(trace, 'c0')).toBe('[]')
    expect(placeOf(trace, 'v0:agent:2')).toBe('["2.0@agent"]')
    const secondLap = (trace.rows.get('v0:agent:2') as TraceRow).children
    expect(placeOf(trace, secondLap[1])).toBe('["2.0@agent","1.1@gateway"]')
    expect(placeOf(trace, (trace.rows.get(secondLap[1]) as TraceRow).children[0])).toBe('["2.0@agent","1.1@gateway","1.0@model"]')
    expect(placeOf(trace, 'v99:nowhere:1')).toBeNull()
  })

  it('every row of a run is found at its place in the same run worked out again with a number changed', () => {
    for (const fold of [true, false]) {
      const a = before.trace(0, fold)
      const b = after.trace(0, fold)
      expect(b.rows.size).toBe(a.rows.size)
      for (const row of a.rows.values()) {
        const again = rowAtPlace(b, placeOf(a, row.id) as string)
        expect(again).toMatchObject({ id: row.id, station: row.station, lap: row.lap, type: row.type })
        expect(again).not.toBe(row)
      }
      // The times have changed: it is another run.
      expect(rowAtShape(b, 'agent', 2).start).not.toBe(rowAtShape(a, 'agent', 2).start)
    }
  })

  it('a place is the same whether the trace is folded or not: a folded call is found as its fold, a fold as its first call', () => {
    const folded = before.trace(0, true)
    const plain = before.trace(0, false)
    for (const row of plain.rows.values()) {
      const place = placeOf(plain, row.id) as string
      expect(placeOf(folded, row.id)).toBe(place)
      expect(rowAtPlace(folded, place)).toBe(findRow(folded, row.id))
    }
    for (const row of folded.rows.values()) {
      const found = rowAtPlace(plain, placeOf(folded, row.id) as string) as TraceRow
      expect(found.station).toBe(row.station)
      if (row.type !== 'fold') expect(found.id).toBe(row.id)
      else expect(`f${found.id}`).toBe(row.id)
    }
  })

  it('what is not there is not found', () => {
    const once = make(shapes(60).map((shape) => (shape.id === 'agent' ? { ...shape, laps: 1 } : shape)), connectors).trace()
    // With one lap allowed, the second arrival gives up (a row of its own) and there is no third.
    expect(rowAtPlace(once, '["2.0@agent"]')).toMatchObject({ id: 'v0:agent:2', outcome: 'gaveUp' })
    expect(rowAtPlace(once, '["3.0@agent"]')).toBeNull()
    expect(rowAtPlace(once, '["1.0@agent"]')?.id).toBe('v0:agent:1')
    expect(rowAtPlace(once, 'not a place')).toBeNull()
    expect(rowAtPlace(once, '[1]')).toBeNull()
    expect(rowAtPlace(once, '["1.0@agent","1.7@gateway"]')).toBeNull()
  })
})

/* ------------------------------------------------------------------------------------------- record and graph apart */

describe('a record and a graph that disagree', () => {
  const shapes: ShapeSpec[] = [source, { id: 'agent', by: 'agent', takes: 60 }, { id: 'model', takes: 10 }, { id: 'ci', by: 'code', takes: 30 }, { id: 'end' }]
  const connectors = [flow('e1', 'src', 'agent'), call('c1', 'agent', 'model', 'model-call'), flow('e2', 'agent', 'ci'), flow('e3', 'ci', 'end')]
  const made = make(shapes, connectors)

  it('a shape the graph no longer has is titled by what the run says it was called, and reads "A shape that is no longer in the drawing" when the run does not say; nothing throws and no span is lost', () => {
    const later = factory(
      shapes.filter((shape) => shape.id !== 'ci' && shape.id !== 'model'),
      connectors.filter((connector) => connector.from !== 'ci' && connector.to !== 'ci' && connector.to !== 'model'),
    )
    const stale: Made = { ...made, graph: later, reader: readRun(made.run, later) }
    const trace = traceOf(made.run, later, stale.reader, 0)
    // The run remembers what its shapes were called when it was made (`run.names`, the specification's 3.1).
    expect([made.run.names.ci, made.run.names.model]).toEqual(['ci', 'model'])
    expect(lines(trace)).toEqual(['Task 1 0-100 done', '  src 0 entered', '  agent 0-70 done', '    model 30-40 done', '  ci 70-100 done', '  end 100 done'])
    expect(rowAtShape(trace, 'ci')).toMatchObject({ station: 'ci', title: 'ci', cameBy: 'e2' })
    expect(faults(stale, 0, true)).toEqual([])
    // A run that does not say (one kept before runs had names): the shape is gone, and is called so.
    const nameless: FactoryRun = { ...made.run, names: {} }
    const old = traceOf(nameless, later, readRun(nameless, later), 0)
    expect(lines(old)).toEqual(['Task 1 0-100 done', '  src 0 entered', '  agent 0-70 done', `    ${GONE_TITLE} 30-40 done`, `  ${GONE_TITLE} 70-100 done`, '  end 100 done'])
    expect(rowAtShape(old, 'ci')).toMatchObject({ station: 'ci', title: GONE_TITLE, cameBy: 'e2' })
    expect(faults({ ...stale, run: nameless, reader: readRun(nameless, later) }, 0, true)).toEqual([])
  })

  it('a graph with nothing in it, and a piece of work the record does not have', () => {
    const empty = factory([], [])
    const trace = traceOf(made.run, empty, readRun(made.run, empty), 0)
    expect(trace.rows.size).toBe(6)
    expect([...trace.rows.values()].filter((row) => row.type === 'visit').every((row) => row.title === made.run.names[row.station as string])).toBe(true)
    const nameless: FactoryRun = { ...made.run, names: {} }
    expect([...traceOf(nameless, empty, readRun(nameless, empty), 0).rows.values()].filter((row) => row.type === 'visit').every((row) => row.title === GONE_TITLE)).toBe(true)
    const none = traceOf(made.run, made.graph, made.reader, 99)
    expect([...none.rows.values()]).toMatchObject([{ id: 'c99', type: 'work', children: [], start: 0, end: 0 }])
    expect(none.rows.get('c99')?.outcome).toBeUndefined()
    expect(listRows(none, everything).length).toBe(1)
    expect(rowAt(none, 0)?.id).toBe('c99')
  })

  it('a shape that has gained a diagram inside since: the visit is found under the id rowIdOf gives now', () => {
    const later = factory(
      shapes.map((shape) => (shape.id === 'ci' ? { ...shape, inside: 'in' } : shape)),
      connectors,
      { in: { shapes: [{ id: 'start', role: 'source' }, { id: 'build', takes: 30 }], connectors: [flow('i1', 'start', 'build')] } },
    )
    const stale: Made = { ...made, graph: later, reader: readRun(made.run, later) }
    const trace = traceOf(made.run, later, stale.reader, 0)
    expect(rowAtShape(trace, 'ci')).toMatchObject({ id: 'd0:ci:1', type: 'inside', children: [] })
    expect(faults(stale, 0, true)).toEqual([])
  })

  it('a record that is wrong in itself: calls that name each other as their callers, and a visit whose spans do not follow one another', () => {
    const through = agentAndModel({}, true)
    const broken: FactoryRun = structuredClone(through.run)
    // The gateway's call and the model's call each say the other made it.
    broken.items[1].parent = 2
    broken.items[2].parent = 1
    // And the agent's visit is said again after everything else.
    broken.spans.push({ id: broken.spans.length, item: 0, case: 0, kind: 'hold', at: 'agent', start: 71, end: 71, lap: 1, reason: 'crash' })
    const reader = readRun(broken, through.graph)
    const trace = traceOf(broken, through.graph, reader, 0)
    expect(faults({ ...through, run: broken, reader }, 0, true)).toEqual([])
    expect(trace.rows.size).toBe(6)
    expect(rowAtShape(trace, 'agent').spans.length).toBe(2)
    expect(listRows(trace, everything).length).toBe(6)
    for (const row of trace.rows.values()) expect(rowAtPlace(trace, placeOf(trace, row.id) as string)).toBe(row)
  })

  it('a run made with detail `light` has no items for calls: the trace is the main line alone', () => {
    const light = make(shapes, connectors, { sim: { detail: 'light' } })
    expect(lines(light.trace())).toEqual(['Task 1 0-100 done', '  src 0 entered', '  agent 0-70 done', '  ci 70-100 done', '  end 100 done'])
    expect(faults(light, 0, true)).toEqual([])
  })

  it('a piece of work that is still open has no outcome, and neither has the visit it is in', () => {
    const open = make([source, { id: 'slow', takes: 1000 }], [flow('e1', 'src', 'slow')], { scenario: { load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 1 }], clock: { lasts: 100 } } })
    const trace = open.trace()
    expect(lines(trace)).toEqual(['Task 1 0-100', '  src 0 entered', '  slow 0-100'])
    expect(trace.rows.get('c0')?.outcome).toBeUndefined()
  })
})

/* ------------------------------------------------------------------------------------------- what a checker found */

describe('a piece of work that became part of another: its own row ends as and when that one did', () => {
  /**
   * Every 10 s a task comes to g, which gathers three into a batch; the first to come carries it on to w, which
   * fails after 50 s. The three arrivals are listed (at 10, 20 and 30 s), so that no rule about when a source
   * sends moves them (the specification's 4.3, R3: the lead is in every run, and a source that sends like a
   * clock sends its first at 0).
   */
  const batches = (lasts: number): Made =>
    make(
      [{ id: 'src', role: 'source', by: 'system', every: 10, varies: 0 }, { id: 'g', role: 'wait', by: 'system', gathers: 3 }, { id: 'w', by: 'code', takes: 50, outcomes: { failed: 1 } }],
      [flow('e1', 'src', 'g'), flow('e2', 'g', 'w')],
      { scenario: { starts: [10, 20, 30].map((when) => ({ at: { node: 'src' }, when })), clock: { lasts } } },
    )

  it('gathered into the batch another piece of work carries: the row goes on with the batch from the moment it joined', () => {
    const made = batches(400)
    expect(made.run.items.slice(0, 3).map((item) => `${item.born}-${item.ended} ${item.fate}${item.into === null ? '' : ` into ${item.into}`}`)).toEqual(['10-80 failed', '20-30 merged into 0', '30-30 merged into 0'])
    // The carrier's trace has the visit that failed; the others have their own rows and their row's time and bar go on to it.
    expect(lines(made.trace(0))).toEqual(['Task 1 10-80 failed', '  src 10 entered', '  g 10-30 done', '  w 30-80 failed'])
    expect(lines(made.trace(1))).toEqual(['Task 2 20-80 failed', '  src 20 entered', '  g 20-30 joined'])
    expect(lines(made.trace(2))).toEqual(['Task 3 30-80 failed', '  src 30 entered', '  g 30 joined'])
    const held = made.trace(1).rows.get('c1') as TraceRow
    expect(bar(held)).toBe('work 20-20, hold(batch) 20-30, work 30-80')
    expect(held).toMatchObject({ start: 20, end: 80, outcome: 'failed', held: 10, worked: 50, waited: 0, cost: 0, spans: [], children: ['v1:src:1', 'v1:g:1'] })
    expect(bar(made.trace(2).rows.get('c2') as TraceRow)).toBe('work 30-30, wait 30-30, work 30-80')
    // Between the joining and the end nothing of its own is under way: the row that holds such a moment is its own.
    expect([25, 30, 50, 80, 90].map((time) => rowAt(made.trace(1), time)?.id)).toEqual(['v1:g:1', 'c1', 'c1', 'c1', 'c1'])
    for (const id of [0, 1, 2]) expect(faults(made, id, true), `piece of work ${id}`).toEqual([])
  })

  it('while the batch is still on its way the row has no outcome and ends where the record does', () => {
    const made = batches(55)
    expect(lines(made.trace(1))).toEqual(['Task 2 20-55', '  src 20 entered', '  g 20-30 joined'])
    expect(bar(made.trace(1).rows.get('c1') as TraceRow)).toBe('work 20-20, hold(batch) 20-30, work 30-55')
    // Its own item has ended: at the last moment of the record no row of its own is under way.
    expect(rowAt(made.trace(1), 55)?.id).toBe('c1')
    expect(rowAt(made.trace(0), 55)?.id).toBe('v0:w:1')
  })

  it('gathered by its own copy: the main line goes on with the copy that carries the batch', () => {
    const made = make(
      [source, { id: 'a', takes: 1, sends: 'all' }, { id: 'x', takes: 5 }, { id: 'g', role: 'wait', by: 'system', gathers: 2 }, { id: 'w', by: 'code', takes: 10 }],
      [flow('e1', 'src', 'a'), flow('s1', 'a', 'x'), flow('s2', 'a', 'g'), flow('e2', 'x', 'g'), flow('e3', 'g', 'w')],
      { scenario: { starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts: 100 } } },
    )
    // The copy is first at g and carries the batch; the work that entered joins it at 6.
    expect(made.run.items.map((item) => `${item.born}-${item.ended} ${item.fate}${item.into === null ? '' : ` into ${item.into}`}`)).toEqual(['0-6 merged into 1', '1-16 done'])
    const trace = made.trace()
    expect(lines(trace)).toEqual(['Task 1 0-16 done', '  src 0 entered', '  a 0-1 done', '  x part 1 of 2 1-6 done', '  g part 2 of 2 1-6 done', '  g part 1 of 2 6 joined', '  w part 2 of 2 6-16 done'])
    expect(bar(trace.rows.get('c0') as TraceRow)).toBe('work 0-0, work 0-1, work 1-6, wait 6-6, work 6-16')
    expect(faults(made, 0, true)).toEqual([])
  })
})

describe('V5 in a loop: a piece of work that splits on every round', () => {
  /** One piece of work, listed, until the time is up: nothing else arrives (the source sends nothing by itself). */
  const alone = (lasts: number): Parameters<typeof scenario>[0] => ({ starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts } })
  /**
   * Every shape of the loop allows as many laps as a test goes round: where a shape sets no number of its own a
   * single piece of work gives up at its fourth arrival (the specification's 4.3, R19), and the loop would end.
   */
  const laps = LOOP_LAPS
  /** Round and round: a sends the work to x and a copy to y, j joins them, b hands it back to a. Three seconds a round. */
  const joined = (rounds: number): Made =>
    make(
      [source, { id: 'a', takes: 1, sends: 'all', laps }, { id: 'x', takes: 1, laps }, { id: 'y', takes: 1, laps }, { id: 'j', by: 'code', joins: true, laps }, { id: 'b', takes: 1, laps }],
      [flow('e1', 'src', 'a'), flow('s1', 'a', 'x'), flow('s2', 'a', 'y'), flow('j1', 'x', 'j'), flow('j2', 'y', 'j'), flow('e2', 'j', 'b'), flow('e3', 'b', 'a')],
      { scenario: alone(rounds * 3 + 0.5) },
    )
  /** The same without a join: the copy ends at y, the work goes back to a from x. Two seconds a round. */
  const apart = (rounds: number): Made =>
    make([source, { id: 'a', takes: 1, sends: 'all', laps }, { id: 'x', takes: 1, laps }, { id: 'y', takes: 1, laps }], [flow('e1', 'src', 'a'), flow('s1', 'a', 'x'), flow('s2', 'a', 'y'), flow('e3', 'x', 'a')], { scenario: alone(rounds * 2 + 0.5) })
  const marks = (trace: Trace): string[] => listRows(trace, everything).slice(1).map((row) => `${row.station}${row.lap > 1 ? ` lap ${row.lap}` : ''}${row.part ? ` part ${row.part[0]} of ${row.part[1]}` : ''}`)

  it('every round has its two parts, and between the join and the next split the work is whole', () => {
    const made = joined(2)
    // The copy is a new item on every round and goes on with the laps of the work it is a copy of
    // (core 11, row 14): the work has not been at y, so y is the copy's first lap each time; it has been at the join.
    expect(marks(made.trace())).toEqual([
      'src',
      'a',
      'x part 1 of 2',
      'y part 2 of 2',
      'j part 2 of 2',
      'j part 1 of 2',
      'b',
      'a lap 2',
      'x lap 2 part 1 of 2',
      'y part 2 of 2',
      'j lap 2 part 2 of 2',
      'j lap 2 part 1 of 2',
      'b lap 2',
      'a lap 3',
    ])
    expect(faults(made, 0, true)).toEqual([])
  })

  it('the copy that reaches the join last leaves no span there: its row is on the lap the work is on, whichever part came first', () => {
    /** The same loop with y quicker or slower than x: the copy is first at the join and held there, or last and leaves no span. */
    const loop = (y: number): Made =>
      make(
        [source, { id: 'a', takes: 1, sends: 'all', laps }, { id: 'x', takes: 1, laps }, { id: 'y', takes: y, laps }, { id: 'j', by: 'code', joins: true, laps }, { id: 'b', takes: 1, laps }],
        [flow('e1', 'src', 'a'), flow('s1', 'a', 'x'), flow('s2', 'a', 'y'), flow('j1', 'x', 'j'), flow('j2', 'y', 'j'), flow('e2', 'j', 'b'), flow('e3', 'b', 'a')],
        { scenario: alone(12.2) },
      )
    const [first, last] = [loop(0.5), loop(1.5)]
    const atJoin = (made: Made): string[] => {
      const trace = made.trace()
      return listRows(trace, everything)
        .filter((row) => row.station === 'j' && row.part?.[0] === 2)
        .map((row) => `${row.id} ${row.spans.length} ${placeOf(trace, row.id)}`)
    }
    // The engine says the lap in the span of the copy that is held; with no span the lap is worked out here.
    expect(atJoin(first)).toEqual(['v1:j:1 1 ["1.1@j"]', 'v2:j:2 1 ["2.1@j"]', 'v3:j:3 1 ["3.1@j"]', 'v4:j:4 1 ["4.1@j"]'])
    expect(atJoin(last)).toEqual(['v1:j:1 0 ["1.1@j"]', 'v2:j:2 0 ["2.1@j"]', 'v3:j:3 0 ["3.1@j"]'])
    // V9: every visit of one run is found as the same visit in the other. The slower run stops in its fourth
    // round, before the join: the first three rounds are in both.
    for (const [from, to] of [
      [first.trace(), last.trace()],
      [last.trace(), first.trace()],
    ]) {
      for (const row of from.rows.values()) {
        if (row.end > 10) continue
        const again = rowAtPlace(to, placeOf(from, row.id) as string)
        expect(again, row.id).toMatchObject({ station: row.station, lap: row.lap, item: row.item })
        expect(again?.part).toEqual(row.part)
      }
    }
    // Whoever counts a visit that left no span from the copy's own visits alone still finds the row.
    const trace = last.trace()
    expect(trace.rows.has('v2:j:1')).toBe(false)
    expect(findRow(trace, 'v2:j:1')?.id).toBe('v2:j:2')
    expect(findRow(trace, 'v3:j:1')?.id).toBe('v3:j:3')
    expect(faults(last, 0, true)).toEqual([])
    expect(faults(first, 0, false)).toEqual([])
  })

  it('parts that never join: the work stays part 1 of its latest split, each copy is part 2 of its own', () => {
    const made = apart(3)
    expect(marks(made.trace())).toEqual(['src', 'a', 'x part 1 of 2', 'y part 2 of 2', 'a lap 2 part 1 of 2', 'x lap 2 part 1 of 2', 'y part 2 of 2', 'a lap 3 part 1 of 2', 'x lap 3 part 1 of 2', 'y part 2 of 2', 'a lap 4 part 1 of 2'])
    expect(faults(made, 0, true)).toEqual([])
  })

  it('linear in the spans: each row of a piece of work that splits on every round is read once at the most, 5,000 rounds or 20,000, joined or not', () => {
    // A pass over the rows for every split read the rows of 20,000 rounds two hundred million times. The rows
    // that the marking is handed count their reads: the same figure on every machine.
    type Marks = Parameters<typeof markParts>[2]
    const rowsOf = (stations: string, rounds: number): TraceRow[] => Array.from({ length: rounds * stations.length }, (_, at) => ({ station: stations[at % stations.length], start: at, end: at + 1 }) as TraceRow)
    /** The rows of one piece of work that goes round so often, in the order of the record, with the mark of each round's split. */
    const loops = {
      // a, x, j, b: the work is part 1 of 2 at x and at j, where the parts join.
      joined: (rounds: number) => ({ rows: rowsOf('axjb', rounds), marks: Array.from({ length: rounds }, (_, round): Marks[number] => ({ part: [1, 2], from: round * 4 + 1, join: { station: 'j', time: round * 4 + 3 } })), marked: rounds * 2 }),
      // a, x: the copy ends elsewhere, so from its first split on the work is part 1 of 2 of its latest split.
      apart: (rounds: number) => ({ rows: rowsOf('ax', rounds), marks: Array.from({ length: rounds }, (_, round): Marks[number] => ({ part: [1, 2], from: round * 2 + 1, join: null })), marked: rounds * 2 - 1 }),
    }
    for (const [name, loop] of Object.entries(loops)) {
      for (const rounds of [5_000, 20_000]) {
        const { rows, marks, marked } = loop(rounds)
        let reads = 0
        const counting = new Proxy(rows, {
          get(target, key, receiver) {
            if (typeof key === 'string' && Number.isInteger(Number(key))) reads++
            return Reflect.get(target, key, receiver)
          },
        })
        markParts(
          counting,
          rows.map((_, at) => at),
          marks,
        )
        expect(rows.filter((row) => row.part !== undefined), `${name}, ${rounds} rounds: the rows that say a part`).toHaveLength(marked)
        expect(reads, `${name}, ${rounds} rounds: the reads of ${rows.length} rows`).toBeLessThanOrEqual(rows.length)
      }
    }
  })
})

describe('V9 at a join: the order the parts reach it changes with a number, their places do not', () => {
  const spec = lanes()
  const steady = (tests: number): Made => make(spec.shapes.map((shape) => (shape.id === 'tests' ? { ...shape, takes: tests, varies: 0 } : { ...shape, varies: 0 })), spec.connectors, { scenario: { starts: [{ at: { node: 'pr' }, when: 0 }] } })
  const quick = steady(60)
  const slow = steady(600)
  const atRouter = (trace: Trace): string[] => listRows(trace, everything).filter((row) => row.station === 'router').map((row) => `part ${row.part?.[0]} at ${placeOf(trace, row.id)}`)

  it('the parts are listed at the join in the order they came, and placed by which part they are', () => {
    expect(atRouter(quick.trace())).toEqual(['part 3 at ["1.2@router"]', 'part 1 at ["1.0@router"]', 'part 2 at ["1.1@router"]'])
    expect(atRouter(slow.trace())).toEqual(['part 1 at ["1.0@router"]', 'part 2 at ["1.1@router"]', 'part 3 at ["1.2@router"]'])
  })

  it('every row of one run is found as the same part at the same shape in the other, both ways', () => {
    for (const [from, to] of [
      [quick.trace(), slow.trace()],
      [slow.trace(), quick.trace()],
    ]) {
      for (const row of from.rows.values()) {
        const again = rowAtPlace(to, placeOf(from, row.id) as string)
        expect(again).toMatchObject({ station: row.station, lap: row.lap, type: row.type, item: row.item })
        expect(again?.part).toEqual(row.part)
      }
    }
    expect(rowAtPlace(slow.trace(), '["1.3@router"]')).toBeNull()
  })
})

describe('a told hop against the arrow (StepHop.back): work that is no call is handed on by it', () => {
  const made = make([source, { id: 'a', takes: 10 }, { id: 'q', role: 'wait', by: 'system' }, { id: 'b', takes: 10 }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'q'), flow('e3', 'q', 'b'), flow('e4', 'a', 'b')], {
    scenario: {
      steps: [
        { id: 's1', hops: [{ edge: 'e1' }], say: 'in' },
        { id: 's2', hops: [{ edge: 'e4' }], say: 'on' },
        { id: 's3', hops: [{ edge: 'e3', back: true }], say: 'back to the queue' },
        { id: 's4', hops: [{ edge: 'e2', back: true }], say: 'back to a' },
      ],
    },
  })

  it('the visit after it came by that connector, and a waiting place passed through that way is a row of no time', () => {
    // The record: the work goes from b against e3 to q and at once against e2 to a; q leaves no span, so its row has no step.
    expect(made.run.spans.filter((span) => span.kind === 'move').map((span) => `${span.at}${span.back ? ' back' : ''}`)).toEqual(['e1', 'e4', 'e3 back', 'e2 back'])
    expect(made.run.spans.some((span) => span.at === 'q')).toBe(false)
    const trace = made.trace()
    expect(listRows(trace, everything).map((row) => `${row.title}${row.lap > 1 ? ` lap ${row.lap}` : ''} ${row.start}-${row.end} ${row.outcome} by ${row.cameBy} ${row.step ?? ''}`.trim())).toEqual([
      'Task 1 0-30 done by null',
      'src 0-0 entered by null',
      'a 0-10 done by e1 s1',
      'b 10-20 done by e4 s2',
      'q 20-20 done by e3',
      'a lap 2 20-30 done by e2 s4',
    ])
    expect(rowAtShape(trace, 'q')).toMatchObject({ id: 'v0:q:1', spans: [], parent: 'c0' })
    expect(faults(made, 0, true)).toEqual([])
  })

  it('a call’s moves back are still its answer: they bring it nowhere', () => {
    const trace = agentAndModel().trace()
    expect([...trace.rows.values()].filter((row) => row.item === 1).map((row) => row.station)).toEqual(['model'])
    expect(rowAtShape(trace, 'end').cameBy).toBe('e2')
  })
})

describe('records that do not come as the engine writes them', () => {
  /** A copy of a run with two of its spans the other way round in the record, each numbered by its place. */
  const swapped = (run: FactoryRun, first: number): FactoryRun => {
    const other: FactoryRun = structuredClone(run)
    const [a, b] = [other.spans[first], other.spans[first + 1]]
    other.spans[first] = { ...b, id: a.id }
    other.spans[first + 1] = { ...a, id: b.id }
    return other
  }

  it('V4: an inner visit written before the span of the stay it is part of is under that stay all the same', () => {
    const inner: Inner = { in: { shapes: [{ id: 'start', role: 'source', by: 'system' }, { id: 'loop', by: 'agent', takes: 40 }], connectors: [flow('i1', 'start', 'loop')] } }
    const made = make([source, { id: 'door', by: 'agent', inside: 'in' }, { id: 'b', takes: 5, laps: 2 }], [flow('e1', 'src', 'door'), flow('e2', 'door', 'b'), flow('e3', 'b', 'door')], { inner, scenario: { load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 1 }], clock: { lasts: 100 } } })
    // Each arrival at the entry inside is a lap (4.3, R12): the engine says which stay an entry is of, so every
    // stay has its own entry row under it. (Until the specification's wave it said lap 1 on every stay, and the
    // three entries were one row: the second check of the trace, V3 and V4 on a later stay.)
    expect(made.run.spans.filter((span) => span.at === 'door/start').map((span) => span.lap)).toEqual([1, 2, 3])
    const numbered: FactoryRun = structuredClone(made.run)
    const asWritten = lines(traceOf(numbered, made.graph, readRun(numbered, made.graph), 0))
    expect(faults(made, 0, true)).toEqual([])
    expect(faults(made, 0, false)).toEqual([])
    expect(asWritten.slice(0, 9)).toEqual(['Task 1 0-100', '  src 0 entered', '  door 0-40 done', '    start 0 entered', '    loop 0-40 done', '  b 40-45 done', '  door lap 2 45-85 done', '    start lap 2 45 entered', '    loop lap 2 45-85 done'])
    // The doorway's span and the first span inside begin together: 2.3 asks only for the order of start.
    const spans = numbered.spans
    const stays = spans.filter((span) => span.at === 'door' && span.kind === 'work').map((span) => spans.indexOf(span))
    expect(stays.map((at) => `${spans[at + 1].at} ${spans[at + 1].start === spans[at].start}`)).toEqual(['door/start true', 'door/start true', 'door/start true'])
    let other = numbered
    for (const at of stays) other = swapped(other, at)
    expect(other.spans[stays[1]].at).toBe('door/start')
    const reader = readRun(other, made.graph)
    const trace = traceOf(other, made.graph, reader, 0)
    expect(lines(trace)).toEqual(asWritten)
    expect(rowAtShape(trace, 'door/start', 2)).toMatchObject({ parent: 'd0:door:2', cameBy: null })
    expect(rowAtShape(trace, 'door', 2)).toMatchObject({ cameBy: 'e3', parent: 'c0' })
    expect(faults({ ...made, run: other, reader }, 0, true)).toEqual([])
  })

  it('laps at one shape that go back and forth: one row for each lap, and no two rows with one id', () => {
    const laps = make([source, { id: 'agent', takes: 60, laps: 2 }, { id: 'ci', takes: 30, outcomes: { failed: 1 } }], [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'ci'), flow('back', 'ci', 'agent', { on: 'failed' })])
    const other: FactoryRun = structuredClone(laps.run)
    // The agent's three visits say they are laps 3, 1 and 3.
    const says = [3, 1, 3]
    for (const span of other.spans) if (span.at === 'agent' && span.kind !== 'move') span.lap = says[(span.lap ?? 1) - 1]
    const reader = readRun(other, laps.graph)
    const trace = traceOf(other, laps.graph, reader, 0)
    const listed = listRows(trace, everything)
    expect(listed.map((row) => row.id)).toEqual(['c0', 'v0:src:1', 'v0:agent:3', 'v0:ci:1', 'v0:agent:1', 'v0:ci:2'])
    expect(new Set(listed.map((row) => row.id)).size).toBe(listed.length)
    expect(trace.rows.size).toBe(listed.length)
    // The first and the last visit are one row, as they say; the lap between them is a row made after a later lap began.
    expect((trace.rows.get('v0:agent:3') as TraceRow).spans.length).toBe(2)
    expect(trace.rows.get('v0:agent:1')).toMatchObject({ start: 90, end: 150 })
    expect(faults({ ...laps, run: other, reader }, 0, true)).toEqual([])
  })

  it('two calls that each hold the moment the other was made: no walk from the piece of work reaches them, so the first hangs under it', () => {
    const through = agentAndModel({}, true)
    const other: FactoryRun = structuredClone(through.run)
    // The gateway's call (30 to 41) and the model's call (30.5 to 40.5) each say the other made it, at a moment the other was out.
    other.items[1].parent = 2
    other.items[1].born = 31
    other.items[2].parent = 1
    const reader = readRun(other, through.graph)
    const trace = traceOf(other, through.graph, reader, 0)
    // The first of them hangs under the piece of work, in order of start, with the other under it.
    expect(lines(trace)).toEqual(['Task 1 0-71 done', '  src 0 entered', '  agent 0-71 done', '  gateway 30-41 done', '    model 30.5-40.5 done', '  end 71 done'])
    expect(rowAtShape(trace, 'gateway')).toMatchObject({ parent: 'c0', depth: 1, children: ['v2:model:1'] })
    expect(rowAtShape(trace, 'model')).toMatchObject({ parent: 'v1:gateway:1', depth: 2, children: [] })
    expect([...trace.rows.values()].map((row) => row.id)).toEqual(listRows(trace, everything).map((row) => row.id))
    expect(faults({ ...through, run: other, reader }, 0, true)).toEqual([])
    for (const row of trace.rows.values()) expect(rowAtPlace(trace, placeOf(trace, row.id) as string)).toBe(row)
  })
})

/* ------------------------------------------------------------------------------------------- the engine's cases */

describe('on real runs of the engine’s cases', () => {
  const graphOf = (spec: CaseSpec): FactoryGraph => factory(spec.shapes, spec.connectors)
  const madeOf = (graph: FactoryGraph, run: FactoryRun): Made => {
    const reader = readRun(run, graph)
    return { graph, run, reader, trace: (caseId = 0, fold = true) => traceOf(run, graph, reader, caseId, { fold }) }
  }
  const check = (made: Made, every = 1): number => {
    let checked = 0
    casesOf(made.run).forEach((item, k) => {
      if (k % every !== 0) return
      expect(faults(made, item.id, true)).toEqual([])
      expect(faults(made, item.id, false)).toEqual([])
      checked++
    })
    return checked
  }

  // The four fixtures the views test on (the specification's 15.3): what must hold of every trace holds of every
  // piece of work of their load, folded and unfolded, and of their lead.
  it.each([
    ['a line with a reviewer', lineWithReviewer, 2 * DAY],
    ['a batch with a call into an inbox', batchWithInbox, DAY],
    ['a split and a join', splitAndJoin, 4 * HOUR],
    ['a doorway', doorway, 4 * HOUR],
  ] as const)('the fixture %s: every trace of its load and of its lead holds', (_name, fixture, lasts) => {
    const spec = fixture()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const how = scenario({ load: 'stream', clock: { lasts } })
    const load = madeOf(graph, simulate(graph, how))
    expect(casesOf(load.run).length).toBeGreaterThan(5)
    expect(check(load)).toBe(casesOf(load.run).length)
    const lead = madeOf(graph, simulate(graph, how, { part: 'lead' }))
    expect(lead.run.part).toBe('lead')
    expect(check(lead)).toBe(1)
  })

  it('case 1, a ticket to a merged pull request: 15 rows with repeats folded, 34 without', () => {
    const graph = graphOf(ticketToPr())
    const made = madeOf(graph, simulate(graph, scenario()))
    expect(check(made)).toBe(1)
    const folded = made.trace()
    expect(lines(folded, everything, false)).toEqual([
      'Pull request 1 done',
      '  ticket entered',
      '  agent done',
      '    computers in use',
      '    conversation done',
      '    gateway ×8 8 done',
      '      model ×8 8 done',
      '    tools ×6 6 done',
      '    conversation done',
      '  pr done',
      '  ci passed',
      '  reviewerAgent approved',
      '  reviewer approved',
      '  merge done',
      '  production done',
    ])
    expect(made.trace(0, false).rows.size).toBe(34)
    expect(folded.rows.get('c0')).toMatchObject({ title: 'Pull request 1', kind: 'pull-request', outcome: 'done' })
    // What it cost and used is what the engine says of it (no number of a run is written here: 14.2).
    const whole = made.reader.cases()[0]
    expect(whole.cost).toBeGreaterThan(0)
    expect(whole.tokens).toBeGreaterThan(0)
    expect((folded.rows.get('c0') as TraceRow).costAll).toBeCloseTo(whole.cost, 9)
    expect((folded.rows.get('c0') as TraceRow).tokensAll).toBeCloseTo(whole.tokens, 6)
    expect((folded.rows.get('c0') as TraceRow).costAll).toBeCloseTo(made.run.totals.cost, 9)
  })

  it('case 1b, told: CI goes red once, the agent fixes it: the second laps are rows with lap 2, each with the step that made it', () => {
    const graph = graphOf(ticketToPr())
    const made = madeOf(graph, simulate(graph, scenario({ steps: toldTicketSteps })))
    expect(check(made)).toBe(1)
    const trace = made.trace()
    const main = (trace.rows.get('c0') as TraceRow).children.map((id) => trace.rows.get(id) as TraceRow)
    expect(main.map((row) => `${row.station}${row.lap > 1 ? ` lap ${row.lap}` : ''} ${row.outcome ?? ''} ${row.step ?? ''}`.trim())).toEqual([
      'ticket entered',
      'agent done s1',
      'pr done s6',
      'ci failed s7',
      'agent lap 2 done s8',
      'pr lap 2 done s9',
      'ci lap 2 passed s10',
      'reviewerAgent approved s11',
      'reviewer approved s12',
      'merge done s13',
      'production done s14',
    ])
    expect(rowAtShape(trace, 'gateway')).toMatchObject({ step: 's3', parent: 'v0:agent:1' })
    expect(rowAtShape(trace, 'model')).toMatchObject({ step: 's4', parent: rowAtShape(trace, 'gateway').id })
  })

  it('case 9, a working week of the busy line: every trace holds, and the traces read their own pieces of work at most one and a half times an entry and the record of the week less often than it has items', () => {
    const graph = graphOf(busyLine())
    const made = madeOf(graph, simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } })))
    const cases = casesOf(made.run)
    // How many a week sends is the engine's to say (14.2): several hundred, and every sixteenth is checked.
    expect(cases.length).toBeGreaterThan(500)
    expect(check(made, 16)).toBe(Math.ceil(cases.length / 16))
    // What a trace costs (5.5), by counts: the record of the week, and what the reader hands of one piece of
    // work, count the reads of their entries. The same figures on every machine.
    const read = { ofTheWeek: 0, ofItsOwn: 0, handed: 0 }
    const week: FactoryRun = { ...made.run, spans: countingList(made.run.spans, () => read.ofTheWeek++), items: countingList(made.run.items, () => read.ofTheWeek++) }
    const reader = new Proxy(made.reader, {
      get(target, key) {
        const held: unknown = Reflect.get(target, key, target)
        if (key !== 'caseOf') return typeof held === 'function' ? held.bind(target) : held
        return (id: number) => {
          const record = target.caseOf(id)
          read.handed += record.spans.length + record.items.length
          return { spans: countingList(record.spans, () => read.ofItsOwn++), items: countingList(record.items, () => read.ofItsOwn++) }
        }
      },
    })
    let rows = 0
    for (const item of cases) rows += traceOf(week, graph, reader, item.id).rows.size
    expect(rows).toBeGreaterThan(cases.length)
    // Measured: 1.2 reads for each entry that the reader hands, and 0.85 for each item of the week over all its
    // traces. A trace that passes its spans once more, or walks the week, is over a bound.
    expect(read.ofItsOwn / read.handed, `${read.ofItsOwn} reads of the ${read.handed} entries that the reader handed`).toBeLessThanOrEqual(1.5)
    expect(read.ofTheWeek, `the reads of the week's record, of ${made.run.items.length} items`).toBeLessThan(made.run.items.length)
  })

  it('case 6, a day of mail: dropped at the filter, answered after an approval, a computer in use', () => {
    const graph = graphOf(emails())
    const made = madeOf(graph, simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } })))
    expect(check(made, 3)).toBeGreaterThan(40)
    const dropped = casesOf(made.run).find((item) => item.fate === 'dropped')
    expect(dropped).toBeDefined()
    const trace = made.trace(dropped?.id)
    expect(trace.rows.get(trace.root)?.outcome).toBe('dropped')
    expect(lines(trace, everything, false).slice(1)).toEqual(['  mailbox entered', '  listener done', '  filter dropped'])
  })

  it('case 10, an approval that waits over a weekend: with `parks` the computer goes back while people decide', () => {
    const graph = graphOf(emailsKept())
    const friday = { clock: { day: 4, hour: 18 } }
    const held = madeOf(graph, simulate(graph, scenario(friday)))
    const parked = madeOf(graph, simulate(graph, scenario({ ...friday, changes: [{ target: { edge: 'm6' }, set: { parks: true } }] })))
    expect(check(held)).toBe(1)
    expect(check(parked)).toBe(1)
    const units = (made: Made): TraceRow[] => [...made.trace().rows.values()].filter((row) => row.type === 'uses')
    expect(units(held).length).toBe(1)
    expect(units(parked).length).toBe(2)
    expect(units(parked).every((row) => row.parent === 'v0:agent:1' && row.title === 'computers')).toBe(true)
    // As drawn the computer is in use for the whole weekend; parked, for minutes.
    expect(units(held)[0].end - units(held)[0].start).toBeGreaterThan(2 * DAY)
    expect(units(parked).reduce((sum, row) => sum + (row.end - row.start), 0)).toBeLessThan(600)
    const agent = rowAtShape(parked.trace(), 'agent')
    expect(agent.segments.some((segment) => segment.kind === 'hold' && segment.reason === 'answer' && segment.end - segment.start > 2 * DAY)).toBe(true)
    expect(rowAtShape(held.trace(), 'agent').segments.some((segment) => segment.kind === 'out' && segment.end - segment.start > 2 * DAY)).toBe(true)
    // The inbox is where the ask stood in line: a row under the agent, with the approver's after it.
    expect(rowAtShape(parked.trace(), 'inbox')).toMatchObject({ parent: 'v0:agent:1', call: true, kind: 'approval' })
    expect(rowAtShape(parked.trace(), 'inbox').waited).toBeGreaterThan(2 * DAY)
    expect(rowAtShape(parked.trace(), 'approver')).toMatchObject({ parent: 'v0:agent:1', outcome: 'approved' })
  })

  it('case 8, three reviewer agents and a join, in a stream: every part is marked', () => {
    const graph = graphOf(lanes())
    const made = madeOf(graph, simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } })))
    expect(check(made, 2)).toBeGreaterThan(20)
    const trace = made.trace(casesOf(made.run)[0].id)
    const parts = [...trace.rows.values()].filter((row) => row.part !== undefined)
    expect(new Set(parts.map((row) => `${row.part?.[0]} of ${row.part?.[1]}`))).toEqual(new Set(['1 of 3', '2 of 3', '3 of 3']))
    expect(parts.filter((row) => row.station !== 'router').map((row) => row.station).sort()).toEqual(['correctness', 'security', 'tests'])
    expect(parts.filter((row) => row.station === 'router').length).toBe(3)
  })

  it('case 7, told: a split, a join and an ask', () => {
    const spec = toldSplit()
    const graph = graphOf(spec)
    const made = madeOf(graph, simulate(graph, scenario({ steps: toldSplitSteps, clock: { day: 4, hour: 17.5 } })))
    expect(check(made)).toBe(1)
    const trace = made.trace()
    expect(rowAtShape(trace, 'release')).toMatchObject({ outcome: 'done' })
    expect(rowAtShape(trace, 'release').part).toBeUndefined()
    expect(rowAtShape(trace, 'owner')).toMatchObject({ parent: rowAtShape(trace, 'release').id, call: true, outcome: 'approved' })
    expect([...trace.rows.values()].filter((row) => row.part !== undefined && row.station !== 'router').map((row) => `${row.station} part ${row.part?.[0]} of ${row.part?.[1]}`).sort()).toEqual([
      'correctness part 1 of 3',
      'security part 2 of 3',
      'tests part 3 of 3',
    ])
  })
})

/* ------------------------------------------------------------------------------------------------- the loop */

describe('a piece of work that goes round a loop 200,000 times: 800,005 spans', () => {
  it('its trace, 400,004 rows, comes out with under one and a half reads of each span; listing it, finding a row at a moment and its place do not wait for the index of ids', () => {
    const graph = factory(
      [source, { id: 'a', takes: 1, laps: LOOP_LAPS }, { id: 'b', takes: 1, laps: LOOP_LAPS }],
      [flow('e1', 'src', 'a'), flow('e2', 'a', 'b'), flow('e3', 'b', 'a')],
    )
    // Two seconds a round, one piece of work and nothing beside it. (The size the brief names; made once, so that the test does not hold more than one such trace.)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts: 400_001 } }))
    expect(run.stopped).toBe('timeUp')
    expect(casesOf(run)).toHaveLength(1)
    expect(run.spans.length).toBe(800_005)
    const reader = readRun(run, graph)
    reader.caseOf(0)
    // Linear in the spans: a pass that looked at every row for every row would read the record many million times as often.
    let reads = 0
    const counted = <T>(list: readonly T[]): T[] => countingList(list, () => reads++)
    const record = reader.caseOf(0)
    const handed = { spans: counted(record.spans), items: counted(record.items) }
    const itsOwn = new Proxy(reader, {
      get(target, key) {
        const held: unknown = Reflect.get(target, key, target)
        if (key === 'caseOf') return () => handed
        return typeof held === 'function' ? held.bind(target) : held
      },
    })
    const trace = traceOf({ ...run, spans: counted(run.spans), items: counted(run.items) }, graph, itsOwn, 0)
    expect(trace.rows.size).toBe(400_004)
    expect(reads).toBeLessThan(1.5 * run.spans.length)
    // The index of ids is the map's own `set`, one for each row: counted from here on, on this trace's map alone.
    const indexed = vi.spyOn(Map.prototype, 'set')
    const rowsIndexed = (): number => indexed.mock.contexts.filter((map) => map === trace.rows).length
    const listed = listRows(trace, opensAtFirst(trace))
    const at = rowAt(trace, 1000.5) as TraceRow
    // A row by its id: from what the id says, with no index of 400,004 ids.
    const byId = [trace.rows.get(at.id), trace.rows.get('v0:b:200000'), trace.rows.get('c0'), trace.rows.has('v0:a:200001'), trace.rows.has('v0:a:200002'), trace.rows.get('v1:a:1'), trace.rows.get('d0:a:1')]
    const found = findRow(trace, rowIdOf(run.spans[run.spans.length - 3], graph) as string)
    const place = placeOf(trace, at.id) as string
    const atPlace = rowAtPlace(trace, place)
    const indexedByThen = rowsIndexed()
    // Read through, the map makes its index, once.
    let readThrough = 0
    trace.rows.forEach(() => readThrough++)
    trace.rows.forEach(() => readThrough++)
    const indexedAtLast = rowsIndexed()
    indexed.mockRestore()
    expect(listed.length).toBe(400_004)
    expect(at.id).toBe('v0:a:501')
    expect(byId[0]).toBe(at)
    expect(byId[1]).toMatchObject({ station: 'b', lap: 200_000, start: 399_999 })
    expect(byId.slice(2)).toEqual([listed[0], true, false, undefined, undefined])
    expect(found?.spans).toContain(run.spans[run.spans.length - 3].id)
    expect(atPlace).toBe(at)
    expect(place).toBe('["501.0@a"]')
    expect((trace.rows.get('c0') as TraceRow).children.length).toBe(400_003)
    expect([indexedByThen, readThrough, indexedAtLast]).toEqual([0, 2 * 400_004, 400_004])
  })

  it('a long trace with units, calls and folds finds every row by its id as its index would, and a folded call as its fold', () => {
    const graph = factory(
      [source, { id: 'a', takes: 1, laps: LOOP_LAPS }, { id: 'pool', workers: 2, takes: 0 }, { id: 'm', takes: 0.1 }, { id: 'b', takes: 1, laps: LOOP_LAPS }],
      [flow('e1', 'src', 'a'), { id: 'u', from: 'a', to: 'pool', role: 'uses' }, call('c', 'a', 'm', 'model-call', { times: 3 }), flow('e2', 'a', 'b'), flow('e3', 'b', 'a')],
    )
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0 }], clock: { lasts: 14_000 * 2.3 } }))
    expect(casesOf(run)).toHaveLength(1)
    const reader = readRun(run, graph)
    const trace = traceOf(run, graph, reader, 0)
    const listed = listRows(trace, everything)
    expect(listed.length).toBeGreaterThan(50_000)
    expect(new Set(listed.map((row) => row.type))).toEqual(new Set(['work', 'visit', 'uses', 'fold']))
    // Before anything reads the map through: by what the ids say.
    const wrong = listed.filter((row) => trace.rows.get(row.id) !== row || !trace.rows.has(row.id))
    expect(wrong.map((row) => row.id)).toEqual([])
    const calls = run.spans.filter((span) => span.at === 'm' && span.kind === 'work').slice(0, 300)
    const ids = calls.map((span) => rowIdOf(span, graph) as string)
    expect(ids.every((id) => trace.rows.get(id) === undefined && !trace.rows.has(id))).toBe(true)
    expect(calls.every((span, k) => findRow(trace, ids[k])?.type === 'fold' && findRow(trace, ids[k])?.spans.includes(span.id))).toBe(true)
    // And once it has been read through, the same answers from the index.
    expect([...trace.rows.keys()]).toEqual(listed.map((row) => row.id))
    expect(listed.every((row) => trace.rows.get(row.id) === row)).toBe(true)
    expect(ids.every((id) => trace.rows.get(id) === undefined)).toBe(true)
  }, 120_000)
})
