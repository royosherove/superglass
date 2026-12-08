import { describe, expect, it } from 'vitest'
import { DEFAULT_EDGE_FACTORY, DEFAULT_NODE_FACTORY, WORK_KINDS } from '../../model/factory'
import type { FactoryRun, RunItem, RunSpan } from '../../model/types'
import { TRACE_NAMES as FROM_THE_ENGINE } from './index'
import { SPAN_OPERATIONS, spanName, TRACE_NAMES } from './names'
import type { FactoryGraph, Link, Station } from './types'

function station(id: string, label: string, over: Partial<Station> = {}): Station {
  return { ...DEFAULT_NODE_FACTORY, id, nodeId: id, diagram: null, parent: null, label, flows: [], calls: [], uses: [], zone: null, ...over }
}

function link(id: string, from: string, to: string, over: Partial<Link> = {}): Link {
  return { ...DEFAULT_EDGE_FACTORY, id, edgeId: id, diagram: null, from, to, label: '', ...over }
}

const stations = [
  station('ticket', 'New ticket', { role: 'source', by: 'system', family: 'Triggers' }),
  station('agent', 'Coding agent', { by: 'agent', family: 'Agents' }),
  station('model', 'Bedrock', { by: 'system', family: 'Models' }),
  station('embed', 'Embeddings', { by: 'system', family: 'Models', concept: 'embedding-model' }),
  station('github', 'GitHub', { by: 'system', family: 'Tools' }),
  station('inbox', 'Inbox', { role: 'wait', by: 'system', family: 'Channels', concept: 'inbox' }),
  station('boss', 'Approver', { by: 'person', family: 'People' }),
  station('ci', 'CI', { by: 'code', family: 'CI/CD' }),
  station('prod', 'Production', { by: 'system' }),
  station('pool', 'Cloud computer', { by: 'system', concept: 'computer' }),
  station('bare', '', { by: 'code', concept: 'code-step' }),
]
const links = [link('e1', 'ticket', 'agent'), link('c1', 'agent', 'model', { role: 'call' }), link('u1', 'agent', 'pool', { role: 'uses' })]
const graph: FactoryGraph = {
  stations: new Map(stations.map((s) => [s.id, s])),
  links: new Map(links.map((l) => [l.id, l])),
  zones: new Map(),
  kinds: new Map(WORK_KINDS.map((kind) => [kind.id, kind])),
  entries: ['ticket'],
  office: { from: 9, to: 17, weekends: false },
  problems: [],
  basis: 'names',
}

const item = (id: number, call: boolean): RunItem => ({ id, case: 0, parent: call ? 0 : null, call, kinds: [[0, 'task']], born: 0, ended: 1, fate: 'done', into: null, outcome: 'done', count: 1, cost: 0, tokens: 0 })
const run = { items: [item(0, false), item(1, true)] } as FactoryRun
const span = (itemId: number, kind: RunSpan['kind'], at: string, extra: Partial<RunSpan> = {}): RunSpan => ({ id: 0, item: itemId, case: 0, kind, at, start: 0, end: 1, ...extra })
const name = (itemId: number, kind: RunSpan['kind'], at: string, extra: Partial<RunSpan> = {}): string => spanName(span(itemId, kind, at, extra), run, graph)

describe('spanName', () => {
  it('gives the four names of the design', () => {
    expect(name(0, 'work', 'agent', { by: 'agent' })).toBe('invoke_agent Coding agent')
    expect(name(1, 'work', 'model')).toBe('chat Bedrock')
    expect(name(1, 'work', 'github')).toBe('execute_tool GitHub')
    expect(name(1, 'wait', 'inbox')).toBe('tool_approval Inbox')
  })

  it('names work by who did it and what the shape is', () => {
    expect(name(0, 'work', 'ticket')).toBe('trigger New ticket')
    expect(name(1, 'work', 'embed')).toBe('embeddings Embeddings')
    expect(name(1, 'work', 'boss')).toBe('tool_approval Approver')
    expect(name(0, 'work', 'boss')).toBe('human_task Approver')
    expect(name(0, 'work', 'ci')).toBe('execute_step CI')
    expect(name(0, 'work', 'prod')).toBe('process Production')
    expect(name(0, 'work', 'pool', { via: 'u1' })).toBe('use Cloud computer')
    // Who did it is on the span when the engine wrote it, and wins over the shape.
    expect(name(0, 'work', 'ci', { by: 'agent' })).toBe('invoke_agent CI')
    expect(name(0, 'work', 'bare')).toBe('execute_step code-step')
    expect(name(0, 'work', 'gone')).toBe('process gone')
  })

  it('names waiting, holding and travelling', () => {
    expect(name(0, 'wait', 'agent')).toBe('wait Coding agent')
    expect(name(1, 'wait', 'boss')).toBe('tool_approval Approver')
    expect(name(0, 'hold', 'agent', { reason: 'machine' })).toBe('await_machine Coding agent')
    expect(name(0, 'hold', 'agent', { reason: 'answer' })).toBe('await_answer Coding agent')
    expect(name(0, 'hold', 'agent', { reason: 'crash' })).toBe('recover Coding agent')
    expect(name(0, 'hold', 'agent')).toBe('hold Coding agent')
    expect(name(0, 'move', 'e1')).toBe('hand_off Coding agent')
    expect(name(1, 'move', 'c1')).toBe('request Bedrock')
    expect(name(1, 'move', 'c1', { back: true })).toBe('response Coding agent')
    expect(name(0, 'move', 'nowhere')).toBe('hand_off nowhere')
  })

  it('keeps every operation name in one table, each a single word a trace could carry', () => {
    for (const operation of Object.values(TRACE_NAMES)) expect(operation).toMatch(/^[a-z]+(_[a-z]+)*$/)
    for (const reason of ['answer', 'machine', 'hours', 'parts', 'batch', 'budget', 'crash', 'timer'] as const) expect(TRACE_NAMES[reason]).toBeTruthy()
  })

  it('calls the table TRACE_NAMES, as the specification does (11.5): one table, also under the name it had, and exported by the engine', () => {
    expect(TRACE_NAMES).toMatchObject({ agent: 'invoke_agent', model: 'chat', tool: 'execute_tool', approval: 'tool_approval' })
    expect(SPAN_OPERATIONS).toBe(TRACE_NAMES)
    expect(FROM_THE_ENGINE).toBe(TRACE_NAMES)
    // No two operations share a name, so a name read back says which one it was.
    expect(new Set(Object.values(TRACE_NAMES)).size).toBe(Object.values(TRACE_NAMES).length)
    expect(name(0, 'hold', 'inbox', { reason: 'timer' })).toBe('await_timer Inbox')
  })

  it('says what a shape was called when the run was made, on a drawing that has changed since', () => {
    // The run was made when the agent was "Builder", the model "Claude" and a shape that is gone now "Old gate".
    const then = { items: run.items, names: { agent: 'Builder', model: ' Claude ', gate: 'Old gate', ci: '', e1: 'ticket' } } as unknown as FactoryRun
    const said = (itemId: number, kind: RunSpan['kind'], at: string, extra: Partial<RunSpan> = {}): string => spanName(span(itemId, kind, at, extra), then, graph)
    expect(said(0, 'work', 'agent', { by: 'agent' })).toBe('invoke_agent Builder')
    expect(said(1, 'work', 'model')).toBe('chat Claude')
    expect(said(0, 'wait', 'agent')).toBe('wait Builder')
    expect(said(0, 'hold', 'agent', { reason: 'machine' })).toBe('await_machine Builder')
    // Along a connector: named after the shape it goes to, as it was called then.
    expect(said(0, 'move', 'e1')).toBe('hand_off Builder')
    expect(said(1, 'move', 'c1')).toBe('request Claude')
    expect(said(1, 'move', 'c1', { back: true })).toBe('response Builder')
    // A shape that is no longer in the drawing still has the name the run knew it by.
    expect(said(0, 'work', 'gate')).toBe('process Old gate')
    // One the run has no name for, or an empty one, is read from the drawing: its label, else its concept.
    expect(said(1, 'work', 'github')).toBe('execute_tool GitHub')
    expect(said(0, 'work', 'ci')).toBe('execute_step CI')
    expect(said(0, 'work', 'bare')).toBe('execute_step code-step')
  })
})
