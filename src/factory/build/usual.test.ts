import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeItem, LinkRole, NodeFactory, NodeItem, ShapeKind } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { intendedFact } from '../advice/read'
import { readFactory } from '../engine'
import { factory } from '../engine/testkit'
import type { FactoryGraph, Link, Station } from '../engine/types'
import { readLens } from '../lenses'
import { readWriteChange } from './connect'
import {
  addOutcome,
  budgetLine,
  budgetsOver,
  doerChange,
  DOER_USUAL,
  gridUnit,
  isOwn,
  moreFields,
  officeWords,
  ownKeys,
  rebalance,
  removeOutcome,
  runField,
  runFields,
  runKind,
  runSentence,
  tooSmallToShow,
  usualOf,
  usualOfEdge,
} from './usual'
import type { RunField } from './usual'

interface ShapeSpec {
  id: string
  concept?: string
  kind?: ShapeKind
  label?: string
  factory?: Partial<NodeFactory>
}
interface ConnectorSpec {
  from: string
  to: string
  role?: LinkRole
  factory?: Partial<EdgeFactory>
}

/** A document of concept shapes in a row, with nothing stored but what a test says. Connector ids are "from-to". */
function drawing(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[] = []): ArchDocument {
  const doc = createDocument('A test factory')
  const layerId = doc.layers[0].id
  shapes.forEach((spec, column) => {
    const node = createNode({
      id: spec.id,
      layerId,
      x: column * 240,
      z: 0,
      ...(spec.concept !== undefined ? { concept: spec.concept } : { kind: spec.kind ?? 'box' }),
      ...(spec.label !== undefined ? { label: spec.label } : {}),
    })
    if (spec.factory) node.factory = { ...spec.factory }
    doc.nodes[node.id] = node
  })
  for (const spec of connectors) {
    const edge = createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to })
    if (spec.role !== undefined || spec.factory) edge.factory = { ...(spec.role !== undefined ? { role: spec.role } : {}), ...spec.factory }
    doc.edges[edge.id] = edge
  }
  return doc
}

/** What the store does with a patch of run properties: a field that is `undefined` is removed. */
function patched<T extends NodeItem | EdgeItem>(item: T, patch: object): T {
  const bag: Record<string, unknown> = { ...item.factory }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete bag[key]
    else bag[key] = value
  }
  const next = { ...item }
  if (Object.keys(bag).length > 0) next.factory = bag
  else delete next.factory
  return next
}

function stationIn(graph: FactoryGraph, id: string): Station {
  const station = graph.stations.get(id)
  if (!station) throw new Error(`no station ${id}`)
  return station
}
function linkIn(graph: FactoryGraph, id: string): Link {
  const link = graph.links.get(id)
  if (!link) throw new Error(`no link ${id}`)
  return link
}
const labels = (fields: readonly RunField[]): string[] => fields.map((field) => field.label)
const rowOf = (fields: readonly RunField[], label: string): RunField => {
  const row = fields.find((field) => field.label === label)
  if (!row) throw new Error(`no row "${label}" among ${labels(fields).join(', ')}`)
  return row
}

/** One shape of every row of the design's table "'In a run': which rows come first" (7.5). */
function everyRow(): { doc: ArchDocument; graph: FactoryGraph } {
  const doc = drawing(
    [
      { id: 'trigger', concept: 'chat-message' },
      { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
      { id: 'ci', concept: 'ci-pipeline' },
      { id: 'reviewer', concept: 'reviewer' },
      { id: 'router', concept: 'risk-router' },
      { id: 'box', kind: 'box', label: 'Plain box' },
      { id: 'wait', concept: 'wait' },
      { id: 'batch', concept: 'batch' },
      { id: 'join', concept: 'join' },
      { id: 'step', concept: 'code-step' },
      { id: 'model', concept: 'bedrock' },
      { id: 'store', concept: 'rag-db' },
      { id: 'inbox', concept: 'inbox' },
      { id: 'computer', concept: 'computer' },
      { id: 'budget', concept: 'budget' },
      { id: 'note', kind: 'note', label: 'A note' },
    ],
    [
      { from: 'trigger', to: 'agent', role: 'flow' },
      { from: 'agent', to: 'ci', role: 'flow' },
      { from: 'ci', to: 'reviewer', role: 'flow' },
      { from: 'reviewer', to: 'router', role: 'flow' },
      { from: 'router', to: 'box', role: 'flow' },
      { from: 'box', to: 'wait', role: 'flow' },
      { from: 'wait', to: 'batch', role: 'flow' },
      { from: 'batch', to: 'join', role: 'flow' },
      { from: 'join', to: 'step', role: 'flow' },
      { from: 'agent', to: 'model', role: 'call' },
      { from: 'agent', to: 'store', role: 'call' },
      { from: 'agent', to: 'inbox', role: 'call' },
      { from: 'agent', to: 'computer', role: 'uses' },
      { from: 'note', to: 'agent' },
    ],
  )
  return { doc, graph: readFactory(doc) }
}

/** The order of "More" in 7.5's last paragraph, with the two rows of the specification's 8.4 where its table has them. */
const MORE = [
  'Works',
  'Varies',
  'Ends as',
  'Gives up after',
  'Holds at most',
  'Waits at most',
  'Tokens',
  'Costs',
  'Costs an hour',
  'Makes it flawed',
  'Catches flawed work',
  'Crashes',
  'After a crash',
  'Sends to',
  'Turns it into',
  'In a run it',
]

describe('usualOf and isOwn', () => {
  it('gives what a shape resolves to with nothing stored', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { workers: 2, outcomes: { approved: 0.7, changed: 0.3 } } }])
    const node = doc.nodes.reviewer
    const usual = usualOf(doc, node)
    expect(usual.workers).toBe(1)
    expect(usual.takes).toBe(20 * 60)
    expect(usual.by).toBe('person')
    expect(usual.hours).toBe('office')
    expect(usual.outcomes).toEqual({ approved: 0.8, changed: 0.2 })
    // What is stored is still what a run reads.
    expect(resolveNodeFactory(doc, node).workers).toBe(2)
    expect(resolveNodeFactory(doc, node).outcomes).toEqual({ approved: 0.7, changed: 0.3 })
  })

  it('is what the shape resolves to when nothing is stored on it', () => {
    const doc = drawing([{ id: 'agent', concept: 'ephemeral-agent' }])
    expect(usualOf(doc, doc.nodes.agent)).toEqual(resolveNodeFactory(doc, doc.nodes.agent))
  })

  it('tells what the person set from what is usual, also when it equals the usual', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { workers: 1, takes: 600, facts: { status: 'built' } } }])
    const node = doc.nodes.reviewer
    expect(isOwn(node, 'workers')).toBe(true)
    expect(usualOf(doc, node).workers).toBe(1)
    expect(isOwn(node, 'takes')).toBe(true)
    expect(isOwn(node, 'varies')).toBe(false)
    expect(ownKeys(node)).toEqual(['workers', 'takes'])
  })

  it('never counts facts, a field set back to undefined, or a value a run would not read', () => {
    const doc = drawing([{ id: 'a', concept: 'reviewer' }])
    const node = doc.nodes.a
    node.factory = { facts: { owner: 'Dana' }, takes: undefined, workers: 'three' as unknown as number, outcomes: null as unknown as Record<string, number>, laps: 2 }
    expect(ownKeys(node)).toEqual(['laps'])
    expect(isOwn(node, 'facts')).toBe(false)
    expect(isOwn(node, 'takes')).toBe(false)
    expect(isOwn(node, 'workers')).toBe(false)
    expect(isOwn(node, 'toString')).toBe(false)
    expect(ownKeys({ ...node, factory: undefined })).toEqual([])
  })

  it('gives what a connector is by the drawing, whatever is stored on it', () => {
    const doc = drawing(
      [
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'model', concept: 'bedrock' },
      ],
      [{ from: 'agent', to: 'model', factory: { role: 'flow', on: 'failed', times: 8 } }],
    )
    const edge = doc.edges['agent-model']
    expect(resolveEdgeFactory(doc, edge).role).toBe('flow')
    expect(usualOfEdge(doc, edge)).toEqual({ role: 'call', carries: '', on: '', share: 1, times: 1, parks: false, only: '' })
    expect(ownKeys(edge)).toEqual(['role', 'on', 'times'])
    expect(isOwn(edge, 'role')).toBe(true)
    expect(isOwn(edge, 'parks')).toBe(false)
    // The connector is not changed by the asking.
    expect(edge.factory).toEqual({ role: 'flow', on: 'failed', times: 8 })
  })

  it('is what the connector resolves to when nothing is stored on it', () => {
    const doc = drawing(
      [
        { id: 'agent', concept: 'ephemeral-agent' },
        { id: 'computer', concept: 'computer' },
      ],
      [{ from: 'agent', to: 'computer' }],
    )
    const edge = doc.edges['agent-computer']
    expect(usualOfEdge(doc, edge)).toBe(resolveEdgeFactory(doc, edge))
    expect(usualOfEdge(doc, edge).role).toBe('uses')
    expect(ownKeys(edge)).toEqual([])
  })
})

describe('runFields: the rows that lead for each kind of shape (7.5)', () => {
  const { graph } = everyRow()
  const first = (id: string): RunField[] => runFields(stationIn(graph, id), graph)
  const more = (id: string): RunField[] => moreFields(stationIn(graph, id), graph)

  it('tells every kind of shape of the table apart', () => {
    const kinds = Object.fromEntries([...graph.stations.values()].map((station) => [station.nodeId, runKind(station, graph)]))
    expect(kinds).toEqual({
      trigger: 'start',
      agent: 'agent',
      ci: 'check',
      reviewer: 'person',
      router: 'decision',
      box: 'other',
      wait: 'wait',
      batch: 'wait',
      join: 'wait',
      step: 'step',
      model: 'model',
      store: 'called',
      inbox: 'wait',
      computer: 'used',
      budget: 'budget',
      note: 'none',
    })
  })

  it('a shape that starts work: Every, Sends, Varies, Works', () => {
    expect(labels(first('trigger'))).toEqual(['Every', 'Sends', 'Varies', 'Works'])
    const every = rowOf(first('trigger'), 'Every')
    expect(every).toMatchObject({ key: 'every', kind: 'span', zero: 'Only when asked', min: 0, max: FACTORY_LIMITS.seconds })
    const sends = rowOf(first('trigger'), 'Sends')
    expect(sends).toMatchObject({ key: 'makes', kind: 'workKind' })
    // The usual kind first: a chat message sends a request.
    expect(sends.options?.[0]).toEqual({ value: 'request', label: 'request' })
    expect(sends.options?.length).toBe(graph.kinds.size)
    expect(sends.options?.some((option) => option.value === '')).toBe(false)
    expect(rowOf(first('trigger'), 'Varies').options).toEqual([
      { value: 0, label: 'Like a clock' },
      { value: 0.5, label: 'Roughly' },
      { value: 1, label: 'At random' },
    ])
    expect(labels(more('trigger'))).toEqual(['Sends to', 'In a run it'])
  })

  it('worked by an agent: Done by, At once, Takes, Varies, Tokens, Costs, Ends as, Gives up after, and last "Makes it flawed"', () => {
    expect(labels(first('agent'))).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(rowOf(first('agent'), 'At once')).toMatchObject({ key: 'workers', kind: 'count', unit: 'agent', zero: 'no limit', min: 0, max: 100_000 })
    // The row's name says what is counted: no word follows its number.
    expect(rowOf(first('agent'), 'Tokens')).toEqual({ key: 'tokens', label: 'Tokens', kind: 'tokens', min: 0, max: FACTORY_LIMITS.tokens })
    expect(rowOf(first('agent'), 'Costs')).toMatchObject({ key: 'cost', kind: 'money', unit: 'a visit', max: FACTORY_LIMITS.money })
    expect(rowOf(first('agent'), 'Gives up after')).toMatchObject({ key: 'laps', kind: 'count', unit: 'laps', zero: 'never', max: 1_000 })
    expect(labels(more('agent'))).toEqual([
      'Works',
      'Holds at most',
      'Waits at most',
      'Passes on in batches of',
      'Waits for every part',
      'Costs an hour',
      'Catches flawed work',
      'Crashes',
      'After a crash',
      'Sends to',
      'Turns it into',
      'In a run it',
    ])
  })

  it('worked by a person: Done by, At once, Takes, Varies, Works, Ends as; a reviewer can say no, so "Catches flawed work" leads too', () => {
    expect(labels(first('reviewer'))).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Works', 'Ends as', 'Catches flawed work'])
    expect(rowOf(first('reviewer'), 'At once').unit).toBe('person')
    expect(rowOf(first('reviewer'), 'Done by').options).toEqual([
      { value: 'agent', label: 'An agent' },
      { value: 'code', label: 'Code' },
      { value: 'person', label: 'A person' },
      { value: 'system', label: 'A system' },
    ])
    expect(rowOf(first('reviewer'), 'Varies').options).toEqual([
      { value: 0, label: 'Always the same' },
      { value: 0.3, label: 'A little' },
      { value: 0.6, label: 'A lot' },
      { value: 1, label: 'Sometimes much longer' },
    ])
    const works = rowOf(first('reviewer'), 'Works')
    expect(works.options).toEqual([
      { value: 'always', label: 'All hours' },
      { value: 'office', label: 'Office hours' },
      { value: 'closed', label: 'Closed' },
    ])
    expect(works.hint).toBe('Mon to Fri, 9 to 17')
    expect(rowOf(first('reviewer'), 'Ends as')).toMatchObject({ key: 'outcomes', kind: 'outcomes', zero: 'Always done', max: 8 })
    expect(rowOf(first('reviewer'), 'Takes')).toMatchObject({ key: 'takes', kind: 'span', min: 0, max: 366 * 86_400 })
  })

  it('a decision or a gate: Ends as, Done by, Takes', () => {
    expect(labels(first('router'))).toEqual(['Ends as', 'Done by', 'Takes'])
    // "At once" does not lead here and the last paragraph does not name it: it stands first behind "More".
    expect(labels(more('router')).slice(0, 3)).toEqual(['At once', 'Works', 'Varies'])
    // A decision is counted in no word of its own, and "at once" is said by the row's name: nothing follows the number.
    expect(rowOf(more('router'), 'At once').unit).toBe('')
  })

  it('a check by code: Done by, At once, Takes, Ends as, Gives up after, and last "Catches flawed work"', () => {
    expect(labels(first('ci'))).toEqual(['Done by', 'At once', 'Takes', 'Ends as', 'Gives up after', 'Catches flawed work'])
    expect(rowOf(first('ci'), 'At once').unit).toBe('runs')
  })

  it('a model: At once, Takes, Tokens, Costs', () => {
    expect(labels(first('model'))).toEqual(['At once', 'Takes', 'Tokens', 'Costs'])
    expect(rowOf(first('model'), 'At once').unit).toBe('calls')
    expect(rowOf(first('model'), 'Costs').unit).toBe('a call')
    expect(labels(more('model'))[0]).toBe('Done by')
  })

  it('a store that is called: Takes, At once', () => {
    expect(labels(first('store'))).toEqual(['Takes', 'At once'])
    expect(rowOf(first('store'), 'At once')).toMatchObject({ unit: 'calls', zero: 'no limit' })
  })

  it('a waiting place: Holds at most, Waits at most', () => {
    expect(labels(first('inbox'))).toEqual(['Holds at most', 'Waits at most'])
    expect(rowOf(first('inbox'), 'Holds at most')).toMatchObject({ key: 'holds', kind: 'count', zero: 'no limit', max: FACTORY_LIMITS.work })
    expect(rowOf(first('inbox'), 'Waits at most')).toMatchObject({ key: 'patience', kind: 'span', zero: 'for ever' })
    expect(labels(more('inbox'))).toEqual(['Holds each for', 'Varies', 'Gives up after', 'Passes on in batches of', 'Waits for every part', 'Sends to', 'Turns it into', 'In a run it'])
  })

  it('a Wait leads with "Holds each for"', () => {
    expect(labels(first('wait'))).toEqual(['Holds each for', 'Holds at most', 'Waits at most'])
    expect(rowOf(first('wait'), 'Holds each for')).toMatchObject({ key: 'takes', kind: 'span' })
  })

  it('a Batch leads with "Passes on in batches of" and "Or after"', () => {
    expect(labels(first('batch'))).toEqual(['Passes on in batches of', 'Or after', 'Holds at most'])
    expect(rowOf(first('batch'), 'Passes on in batches of')).toMatchObject({ key: 'gathers', kind: 'count', zero: 'one by one' })
    expect(rowOf(first('batch'), 'Or after')).toMatchObject({ key: 'patience', kind: 'span', zero: 'never' })
  })

  it('a Join leads with "Waits for every part"', () => {
    expect(labels(first('join'))).toEqual(['Waits for every part', 'Holds at most', 'Waits at most'])
    expect(rowOf(first('join'), 'Waits for every part')).toMatchObject({ key: 'joins', kind: 'switch' })
  })

  it('something that is used: At once, Ready in, Costs an hour', () => {
    expect(labels(first('computer'))).toEqual(['At once', 'Ready in', 'Costs an hour'])
    expect(rowOf(first('computer'), 'At once').unit).toBe('machines')
    expect(rowOf(first('computer'), 'Ready in')).toMatchObject({ key: 'takes', kind: 'span' })
    // "An hour" is in the row's name: no word follows the sum.
    expect(rowOf(first('computer'), 'Costs an hour')).toEqual({ key: 'costPerHour', label: 'Costs an hour', kind: 'money', min: 0, max: FACTORY_LIMITS.money })
  })

  it('a budget: May spend, and what it covers', () => {
    expect(labels(first('budget'))).toEqual(['May spend'])
    expect(rowOf(first('budget'), 'May spend')).toMatchObject({ key: 'budget', kind: 'money', unit: 'in a run', zero: 'no limit', hint: 'The whole diagram' })
    expect(more('budget')).toEqual([])
  })

  it('a step in code: Done by, Takes', () => {
    expect(labels(first('step'))).toEqual(['Done by', 'Takes'])
    expect(labels(more('step'))[0]).toBe('At once')
  })

  it('anything else that works: Done by, At once, Takes', () => {
    expect(labels(first('box'))).toEqual(['Done by', 'At once', 'Takes'])
    expect(rowOf(first('box'), 'At once').unit).toBe('')
    expect(labels(more('box'))).toEqual([...MORE.slice(0, 6), 'Passes on in batches of', 'Waits for every part', ...MORE.slice(6)])
  })

  it('a shape that takes no part has no rows', () => {
    expect(first('note')).toEqual([])
    expect(more('note')).toEqual([])
  })

  it('"More" keeps the order of the last paragraph, never repeats a row that leads, and ends with "In a run it"', () => {
    for (const station of graph.stations.values()) {
      const lead = labels(runFields(station, graph))
      const rest = labels(moreFields(station, graph))
      expect(rest.filter((label) => lead.includes(label))).toEqual([])
      expect(new Set(rest).size).toBe(rest.length)
      const named = rest.filter((label) => MORE.includes(label))
      expect(named).toEqual(MORE.filter((label) => named.includes(label)))
      if (rest.length > 0) expect(rest[rest.length - 1]).toBe('In a run it')
      // A key is in one list or the other, once.
      const keys = [...runFields(station, graph), ...moreFields(station, graph)].map((field) => field.key)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('every row of the last paragraph is in one list or the other for a shape that works', () => {
    for (const id of ['agent', 'reviewer', 'router', 'ci', 'model', 'store', 'computer', 'step', 'box']) {
      const all = [...labels(first(id)), ...labels(more(id))]
      // What is used reads its time as "Ready in".
      for (const label of MORE) expect(all, `${id}: ${label}`).toContain(label)
    }
  })

  it('reads "Turns it into" with "It leaves as it came" first, and "In a run it" with its four words', () => {
    const turns = rowOf(more('agent'), 'Turns it into')
    expect(turns).toMatchObject({ key: 'makes', kind: 'workKind' })
    expect(turns.options?.[0]).toEqual({ value: '', label: 'It leaves as it came' })
    expect(turns.options?.length).toBe(graph.kinds.size + 1)
    expect(rowOf(more('agent'), 'In a run it').options).toEqual([
      { value: 'source', label: 'Starts work' },
      { value: 'work', label: 'Does work' },
      { value: 'wait', label: 'Holds work' },
      { value: 'none', label: 'Takes no part' },
    ])
    expect(rowOf(more('agent'), 'Crashes')).toMatchObject({ key: 'fails', kind: 'share', unit: 'of visits', min: 0, max: 1 })
    expect(rowOf(more('agent'), 'After a crash').options).toEqual([
      { value: true, label: 'Carries on where it was' },
      { value: false, label: 'Starts again' },
    ])
    expect(rowOf(more('agent'), 'Sends to').options).toEqual([
      { value: 'one', label: 'One of the ways on' },
      { value: 'all', label: 'Every way on' },
    ])
  })

  it('every number has the limits a file holds it to', () => {
    for (const station of graph.stations.values()) {
      for (const field of [...runFields(station, graph), ...moreFields(station, graph)]) {
        expect(field.min, field.label).toBe(0)
        const most: Record<RunField['kind'], number[]> = {
          count: [FACTORY_LIMITS.workers, FACTORY_LIMITS.work, FACTORY_LIMITS.times],
          span: [FACTORY_LIMITS.seconds],
          share: [1],
          money: [FACTORY_LIMITS.money],
          tokens: [FACTORY_LIMITS.tokens],
          outcomes: [FACTORY_LIMITS.outcomes],
          choice: [0, 1],
          workKind: [0],
          switch: [0],
        }
        expect(most[field.kind], field.label).toContain(field.max)
      }
    }
  })
})

describe('runFields: what follows the numbers of a shape', () => {
  it('says one of something as one, and more as many', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { workers: 2, laps: 1 } }])
    const graph = readFactory(doc)
    const reviewer = stationIn(graph, 'reviewer')
    expect(rowOf(runFields(reviewer, graph), 'At once').unit).toBe('people')
    expect(rowOf(moreFields(reviewer, graph), 'Gives up after').unit).toBe('lap')
  })

  it('reads a value between two words of "Varies" as "Custom", and puts its slider behind "More"', () => {
    const doc = drawing([
      { id: 'agent', concept: 'ephemeral-agent', factory: { varies: 0.45 } },
      { id: 'usual', concept: 'ephemeral-agent' },
    ])
    const graph = readFactory(doc)
    const agent = stationIn(graph, 'agent')
    expect(rowOf(runFields(agent, graph), 'Varies').options?.at(-1)).toEqual({ value: 0.45, label: 'Custom' })
    expect(rowOf(moreFields(agent, graph), 'Varies')).toEqual({ key: 'varies', label: 'Varies', kind: 'share', min: 0, max: 1 })
    const usual = stationIn(graph, 'usual')
    expect(rowOf(runFields(usual, graph), 'Varies').options?.length).toBe(4)
    expect(labels(moreFields(usual, graph))).not.toContain('Varies')
  })

  it('reads the usual "Varies" of every kind of shape as one of the words, never as "Custom"', () => {
    const concepts = ['ci-pipeline', 'unit-tests', 'bedrock', 'llm-inference', 'llm-gateway', 'mcp-server', 'skill', 'agent-session', 'wait', 'code-step', 'merge-queue']
    const doc = drawing(concepts.map((concept) => ({ id: concept, concept })))
    const graph = readFactory(doc)
    const said: Record<string, string> = {}
    for (const concept of concepts) {
      const station = stationIn(graph, concept)
      const row = [...runFields(station, graph), ...moreFields(station, graph)].filter((field) => field.key === 'varies')
      // One row, of four words, and the word for what the shape has is among them: nothing is stored, nothing is custom.
      expect(row.map((field) => field.kind), concept).toEqual(['choice'])
      expect(row[0].options, concept).toHaveLength(4)
      expect(row[0].options?.map((option) => option.label), concept).not.toContain('Custom')
      const chosen = row[0].options?.find((option) => option.value === station.varies)
      expect(chosen, concept).toBeDefined()
      said[concept] = `${station.varies} ${chosen?.label}`
    }
    expect(said).toMatchObject({ 'ci-pipeline': '0.4 A little', 'unit-tests': '0.4 A little', bedrock: '0.5 A lot', 'code-step': '0.2 A little' })
  })

  it('keeps the four words true to their numbers once a person chooses one, and "Custom" for a value between', () => {
    const doc = drawing([
      { id: 'usual', concept: 'ci-pipeline' },
      { id: 'lot', concept: 'ci-pipeline', factory: { varies: 0.6 } },
      { id: 'little', concept: 'ci-pipeline', factory: { varies: 0.3 } },
      { id: 'custom', concept: 'ci-pipeline', factory: { varies: 0.45 } },
    ])
    const graph = readFactory(doc)
    const choices = (id: string) => rowOf(moreFields(stationIn(graph, id), graph), 'Varies').options
    // The usual of a check is 0.4: "A little" stands for it, here and wherever "Use the usual" has to name it.
    expect(choices('usual')).toEqual([
      { value: 0, label: 'Always the same' },
      { value: 0.4, label: 'A little' },
      { value: 0.6, label: 'A lot' },
      { value: 1, label: 'Sometimes much longer' },
    ])
    expect(choices('lot')).toEqual(choices('usual'))
    // A shape that has the word's own number stored reads as that word.
    expect(choices('little')?.[1]).toEqual({ value: 0.3, label: 'A little' })
    expect(choices('little')).toHaveLength(4)
    expect(choices('custom')?.at(-1)).toEqual({ value: 0.45, label: 'Custom' })
  })

  it('where "Varies" is behind "More", a custom value has its slider there, after the row of words', () => {
    const doc = drawing([{ id: 'ci', concept: 'ci-pipeline', factory: { varies: 0.45 } }])
    const graph = readFactory(doc)
    const ci = stationIn(graph, 'ci')
    expect(labels(runFields(ci, graph))).not.toContain('Varies')
    const rows = moreFields(ci, graph)
    const at = rows.findIndex((field) => field.key === 'varies')
    expect(rows.slice(at, at + 2).map((field) => field.kind)).toEqual(['choice', 'share'])
    expect(rows[at + 1]).toEqual({ key: 'varies', label: 'Varies', kind: 'share', min: 0, max: 1 })
    expect(rows.filter((field) => field.key === 'varies')).toHaveLength(2)
  })

  it('labels the wait of a batch "Or after" only while it gathers', () => {
    const doc = drawing([
      { id: 'batch', concept: 'batch', factory: { gathers: 0 } },
      { id: 'agent', concept: 'ephemeral-agent', factory: { gathers: 20 } },
    ])
    const graph = readFactory(doc)
    // Still a Batch, so the row keeps its place; it gathers nothing, so the wait is a wait.
    expect(labels(runFields(stationIn(graph, 'batch'), graph))).toEqual(['Passes on in batches of', 'Waits at most', 'Holds at most'])
    expect(rowOf(moreFields(stationIn(graph, 'agent'), graph), 'Or after').key).toBe('patience')
  })

  it('says the office hours of the document, weekends and half hours too', () => {
    expect(officeWords({ from: 9, to: 17, weekends: false })).toBe('Mon to Fri, 9 to 17')
    expect(officeWords({ from: 8, to: 18, weekends: true })).toBe('Every day, 8 to 18')
    expect(officeWords({ from: 8.5, to: 17.25, weekends: false })).toBe('Mon to Fri, 8:30 to 17:15')
    const doc = drawing([{ id: 'agent', concept: 'ephemeral-agent' }])
    const graph = readFactory(doc)
    // An agent works all hours: no hours to say under the row.
    expect(rowOf(moreFields(stationIn(graph, 'agent'), graph), 'Works').hint).toBeUndefined()
  })

  it('says what a budget covers: its zone, or the whole diagram', () => {
    const graph = factory(
      [
        { id: 'zone', kind: 'zone', label: 'Tenant Acme', x: 0, z: 0, width: 600, depth: 400 },
        { id: 'budget', label: 'Budget', role: 'none', budget: 500, x: 0, z: 0 },
        { id: 'loose', label: 'Loose budget', role: 'none', budget: 100, x: 2000, z: 0 },
        { id: 'worker', label: 'Worker', budget: 50, x: 3000, z: 0 },
      ],
      [],
    )
    expect(rowOf(runFields(stationIn(graph, 'budget'), graph), 'May spend').hint).toBe('Everything in Tenant Acme')
    expect(rowOf(runFields(stationIn(graph, 'loose'), graph), 'May spend').hint).toBe('The whole diagram')
    // A shape that works and has a budget of its own: the row is behind "More", before the last.
    expect(labels(moreFields(stationIn(graph, 'worker'), graph)).slice(-2)).toEqual(['May spend', 'In a run it'])
    expect(runKind(stationIn(graph, 'zone'), graph)).toBe('none')
  })

  it('a shape with a diagram inside that work travels has "At once" alone', () => {
    const graph = factory([{ id: 'start', role: 'source', every: 60 }, { id: 'door', inside: 'inner', workers: 3 }], [{ id: 'in', from: 'start', to: 'door' }], {
      inner: { shapes: [{ id: 'a' }, { id: 'b' }], connectors: [{ id: 'ab', from: 'a', to: 'b' }] },
    })
    const door = stationIn(graph, 'door')
    expect(door.inner).toBeDefined()
    expect(runKind(door, graph)).toBe('inner')
    expect(labels(runFields(door, graph))).toEqual(['At once'])
    expect(runFields(door, graph)[0]).toMatchObject({ key: 'workers', kind: 'count', zero: 'no limit', hint: 'How many may be inside.' })
    expect(moreFields(door, graph)).toEqual([])
  })

  it('tells a decision by its outcomes and no time, a model by the family it runs as, a computer before it is used', () => {
    const doc = drawing([
      { id: 'policy', concept: 'access-policy' },
      { id: 'model', concept: 'model' },
      { id: 'agent', concept: 'agent' },
      { id: 'computer', concept: 'computer' },
      { id: 'approval', concept: 'approval-gate' },
      { id: 'store', concept: 'rag-db' },
    ])
    const graph = readFactory(doc)
    const kind = (id: string): string => runKind(stationIn(graph, id), graph)
    expect(kind('policy')).toBe('decision')
    expect(kind('model')).toBe('model')
    expect(kind('agent')).toBe('agent')
    expect(kind('computer')).toBe('used')
    // A gate a person works at is a person's first.
    expect(kind('approval')).toBe('person')
    // A store nothing calls yet is told when a call ends at it.
    expect(kind('store')).toBe('other')
  })

  it('the shape that only stands in as the start keeps its own rows', () => {
    const doc = drawing([{ id: 'agent', concept: 'ephemeral-agent' }, { id: 'ci', concept: 'ci-pipeline' }], [{ from: 'agent', to: 'ci', role: 'flow' }])
    const graph = readFactory(doc)
    const agent = stationIn(graph, 'agent')
    // In a run it is where work starts, and the engine says so.
    expect(agent.role).toBe('source')
    expect(graph.problems.some((problem) => problem.code === 'noSource')).toBe(true)
    expect(runKind(agent, graph)).toBe('agent')
    expect(labels(runFields(agent, graph))).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(labels(moreFields(agent, graph))).toContain('Turns it into')
    // A queue that stands in is still a waiting place; a real trigger is a start.
    const queue = readFactory(drawing([{ id: 'queue', concept: 'queue' }]))
    expect(runKind(stationIn(queue, 'queue'), queue)).toBe('wait')
    const { graph: whole } = everyRow()
    expect(runKind(stationIn(whole, 'trigger'), whole)).toBe('start')
  })

  it('names any run property of a shape, whether its row is shown or not', () => {
    const { graph } = everyRow()
    const inbox = stationIn(graph, 'inbox')
    expect(runField(inbox, graph, 'workers')?.label).toBe('At once')
    expect(runField(inbox, graph, 'takes')?.label).toBe('Holds each for')
    expect(runField(stationIn(graph, 'computer'), graph, 'takes')?.label).toBe('Ready in')
    expect(runField(stationIn(graph, 'trigger'), graph, 'makes')?.label).toBe('Sends')
    expect(runField(inbox, graph, 'facts')).toBeUndefined()
    expect(runField(inbox, graph, 'nonsense')).toBeUndefined()
    expect(runField(linkIn(graph, 'agent-model'), graph, 'share')?.label).toBe('How often')
    expect(runField(linkIn(graph, 'agent-model'), graph, 'workers')).toBeUndefined()
  })
})

describe('runFields: the rows of a connector, by what it is (3.4)', () => {
  const doc = drawing(
    [
      { id: 'ci', concept: 'ci-pipeline', label: 'CI pipeline', factory: { laps: 3 } },
      { id: 'fixer', concept: 'ci-fixer-agent', label: 'CI fixer' },
      { id: 'merge', concept: 'merge-queue' },
      { id: 'other', concept: 'cd-pipeline' },
      { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
      { id: 'gateway', concept: 'llm-gateway' },
      { id: 'memory', concept: 'long-term-memory' },
      { id: 'computer', concept: 'computer' },
      { id: 'developer', concept: 'developer' },
      { id: 'plain', kind: 'box', label: 'Plain' },
    ],
    [
      { from: 'ci', to: 'fixer', role: 'flow', factory: { on: 'failed' } },
      { from: 'ci', to: 'merge', role: 'flow' },
      { from: 'ci', to: 'other', role: 'flow' },
      { from: 'fixer', to: 'ci', role: 'flow' },
      { from: 'coder', to: 'gateway', role: 'call', factory: { times: 8 } },
      { from: 'coder', to: 'memory', role: 'call', factory: { parks: true } },
      { from: 'coder', to: 'plain', role: 'call' },
      { from: 'coder', to: 'computer', role: 'uses' },
      { from: 'developer', to: 'coder', role: 'link' },
    ],
  )
  const graph = readFactory(doc)
  const first = (id: string): RunField[] => runFields(linkIn(graph, id), graph)
  const more = (id: string): RunField[] => moreFields(linkIn(graph, id), graph)

  it('every connector leads with "This is", its four words and its sentence', () => {
    for (const link of graph.links.values()) {
      const row = runFields(link, graph)[0]
      expect(row).toMatchObject({ key: 'role', label: 'This is', kind: 'choice' })
      expect(row.options).toEqual([
        { value: 'flow', label: 'Hand-off' },
        { value: 'call', label: 'Call' },
        { value: 'uses', label: 'Uses' },
        { value: 'link', label: 'Relation' },
      ])
    }
    expect(first('ci-fixer')[0].hint).toBe('A hand-off: the work travels on to CI fixer.')
    expect(first('coder-gateway')[0].hint).toBe('A call: Coding agent asks LLM gateway and waits for the answer. The work stays at Coding agent.')
    expect(first('coder-computer')[0].hint).toBe('A use: while it works, Coding agent holds one of Cloud computer.')
    expect(first('developer-coder')[0].hint).toBe('A relation: nothing travels. It only says that Developer has to do with Coding agent.')
  })

  it('a hand-off: When, Takes only, Carries', () => {
    expect(labels(first('ci-fixer'))).toEqual(['This is', 'When', 'Takes only', 'Carries'])
    expect(more('ci-fixer')).toEqual([])
    const when = rowOf(first('ci-fixer'), 'When')
    expect(when).toMatchObject({ key: 'on', kind: 'choice' })
    // The usual, then each outcome of the shape it leaves, then what the rules of a run can end a visit as.
    expect(when.options).toEqual([
      { value: '', label: 'Any way that has no connector of its own' },
      { value: 'passed', label: 'It ends as passed' },
      { value: 'failed', label: 'It ends as failed' },
      { value: 'gaveUp', label: 'It ends as gave up' },
    ])
    const carries = rowOf(first('ci-fixer'), 'Carries')
    expect(carries).toMatchObject({ key: 'carries', kind: 'workKind' })
    expect(carries.options?.[0]).toEqual({ value: '', label: 'What it was' })
  })

  it('a hand-off with a sibling for the same outcome has "Share", with what it comes to', () => {
    expect(labels(first('ci-merge'))).toEqual(['This is', 'When', 'Takes only', 'Share', 'Carries'])
    // A weight from 0 to 100 and no percentage; "1 in 2" is the weight as 3.4 says it, with what it comes to beside it.
    expect(rowOf(first('ci-merge'), 'Share')).toEqual({ key: 'share', label: 'Share', kind: 'count', min: 0, max: 100, hint: '1 in 2: 50% of the work goes this way.' })
    // The hand-off for failed has no sibling for failed.
    expect(labels(first('ci-fixer'))).not.toContain('Share')
  })

  it('a call: Times, Carries, Frees its place while it waits; How often behind "More"', () => {
    expect(labels(first('coder-gateway'))).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(rowOf(first('coder-gateway'), 'Times')).toMatchObject({ key: 'times', kind: 'count', unit: 'in one visit', min: 0, max: 1_000 })
    // Its hint is there whichever way the switch stands, and says that way: nobody should have to guess what the switch means.
    expect(rowOf(first('coder-gateway'), 'Frees its place while it waits')).toEqual({ key: 'parks', label: 'Frees its place while it waits', kind: 'switch', min: 0, max: 0, hint: 'Until the answer comes, its place and any computer it runs on stand idle.' })
    // "In 100% of visits": the word before the number, and the words after it.
    expect(more('coder-gateway')).toEqual([{ key: 'share', label: 'How often', kind: 'share', prefix: 'In', unit: 'of visits', min: 0, max: 1 }])
    // The usual kind for what is called, first.
    expect(rowOf(first('coder-gateway'), 'Carries').options?.[0]).toEqual({ value: '', label: 'model call' })
    expect(rowOf(first('coder-plain'), 'Carries').options?.[0]).toEqual({ value: '', label: 'The usual kind' })
  })

  it('a call that frees its place says what that means', () => {
    expect(rowOf(first('coder-memory'), 'Frees its place while it waits').hint).toBe('Until the answer comes, other work can use its place and any computer it runs on.')
  })

  it('a call into a store offers "Reads" and "Writes" first', () => {
    const options = rowOf(first('coder-memory'), 'Carries').options ?? []
    expect(options.slice(0, 3)).toEqual([
      { value: 'context', label: 'Reads' },
      { value: 'memory', label: 'Writes' },
      { value: '', label: 'context read' },
    ])
    expect(options.filter((option) => option.value === 'context' || option.value === 'memory')).toHaveLength(2)
  })

  it('a call into a table offers "Reads" and "Writes" first, as a call into a database does', () => {
    const tables = drawing(
      [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent' },
        { id: 'database', concept: 'database' },
        { id: 'table', concept: 'table' },
      ],
      [
        { from: 'trigger', to: 'coder', role: 'flow' },
        { from: 'coder', to: 'database', role: 'call' },
        { from: 'coder', to: 'table', role: 'call' },
      ],
    )
    const g = readFactory(tables)
    const firstThree = (id: string) => (rowOf(runFields(linkIn(g, id), g), 'Carries').options ?? []).slice(0, 3)
    expect(firstThree('coder-table')).toEqual(firstThree('coder-database'))
    expect(firstThree('coder-table').slice(0, 2)).toEqual([
      { value: 'context', label: 'Reads' },
      { value: readWriteChange(true).factory?.carries, label: 'Writes' },
    ])
  })

  it('"Writes" into a record of what happened stores a trace, as readWriteChange does (7.6, rule 4)', () => {
    const records = drawing(
      [
        { id: 'trigger', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent' },
        { id: 'traces', concept: 'traces' },
        { id: 'audit', concept: 'audit-log' },
        { id: 'memory', concept: 'long-term-memory' },
      ],
      [
        { from: 'trigger', to: 'coder', role: 'flow' },
        { from: 'coder', to: 'traces', role: 'call' },
        { from: 'coder', to: 'audit', role: 'call' },
        { from: 'coder', to: 'memory', role: 'call' },
      ],
    )
    const g = readFactory(records)
    const carries = (id: string) => rowOf(runFields(linkIn(g, id), g), 'Carries').options ?? []
    for (const id of ['coder-traces', 'coder-audit']) {
      expect(carries(id).slice(0, 3), id).toEqual([
        { value: 'context', label: 'Reads' },
        { value: 'trace', label: 'Writes' },
        { value: '', label: 'trace' },
      ])
      // The two big choices are not listed again as kinds.
      expect(carries(id).filter((option) => option.value === 'context' || option.value === 'trace'), id).toHaveLength(2)
      expect(carries(id).find((option) => option.label === 'Writes')?.value).toBe(readWriteChange(true, true).factory?.carries)
    }
    expect(carries('coder-memory')[1]).toEqual({ value: 'memory', label: 'Writes' })
    expect(carries('coder-memory')[1].value).toBe(readWriteChange(true).factory?.carries)
    // Chosen in the row, the connector still writes the record: the lens "What leaves a record" finds it
    // (`readLens` of src/factory/lenses, which Build's own colourings gave way to: the specification's 8.10).
    const written = { ...records, edges: { ...records.edges, 'coder-traces': patched(records.edges['coder-traces'], { carries: 'trace' }) } }
    const leaves = (doc: ArchDocument, graph: FactoryGraph): string[] | undefined => readLens('record', doc, graph, null, '')?.groups[0].nodes
    expect(leaves(records, g)).toContain('coder')
    expect(leaves(written, readFactory(written))).toEqual(leaves(records, g))
  })

  it('says a share as a weight where it is one: "1 in 3", "2 in 5"', () => {
    const fork = (shares: readonly number[]): string | undefined => {
      const doc = drawing(
        [{ id: 'router', concept: 'risk-router' }, ...shares.map((_, i) => ({ id: `way${i}`, concept: 'code-step' }))],
        shares.map((share, i) => ({ from: 'router', to: `way${i}`, role: 'flow' as const, factory: { on: 'risky', share } })),
      )
      const g = readFactory(doc)
      return rowOf(runFields(linkIn(g, 'router-way0'), g), 'Share').hint
    }
    expect(fork([1, 1, 1])).toBe('1 in 3: 33% of risky work goes this way.')
    expect(fork([0.4, 0.6])).toBe('2 in 5: 40% of risky work goes this way.')
    expect(fork([0.137, 0.863])).toBe('14% of risky work goes this way.')
  })

  it('a use and a relation have "This is" alone', () => {
    expect(labels(first('coder-computer'))).toEqual(['This is'])
    expect(more('coder-computer')).toEqual([])
    expect(labels(first('developer-coder'))).toEqual(['This is'])
    expect(more('developer-coder')).toEqual([])
  })

  it('a split has no shares: every way on gets the work', () => {
    const split = drawing(
      [
        { id: 'plan', concept: 'code-step', factory: { sends: 'all' } },
        { id: 'a', concept: 'code-step' },
        { id: 'b', concept: 'code-step' },
      ],
      [
        { from: 'plan', to: 'a', role: 'flow' },
        { from: 'plan', to: 'b', role: 'flow' },
      ],
    )
    const g = readFactory(split)
    expect(labels(runFields(linkIn(g, 'plan-a'), g))).toEqual(['This is', 'When', 'Takes only', 'Carries'])
  })
})

describe('doerChange', () => {
  const sixRows = ['workers', 'takes', 'varies', 'hours', 'tokens', 'cost'] as const

  it('gives a step to a person: office hours, and no tokens', () => {
    const doc = drawing([{ id: 'agent', concept: 'ephemeral-agent' }])
    expect(doerChange(doc, doc.nodes.agent, 'person')).toEqual({ by: 'person', workers: 1, takes: 20 * 60, varies: 1, hours: 'office', tokens: 0, cost: 0 })
  })

  it('has the usual numbers of an agent and of code as the design lists them', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer' }])
    expect(doerChange(doc, doc.nodes.reviewer, 'agent')).toEqual({ by: 'agent', workers: 1, takes: 2 * 60, varies: 0.6, hours: 'always', tokens: 20_000, cost: 0.3 })
    expect(doerChange(doc, doc.nodes.reviewer, 'code')).toEqual({ by: 'code', workers: 0, takes: 5, varies: 0.3, hours: 'always', tokens: 0, cost: 0 })
    expect(DOER_USUAL.system).toEqual({ workers: 0, takes: 1, varies: 0.3, hours: 'always', tokens: 0, cost: 0 })
  })

  it('keeps what the person set', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { workers: 2, takes: 45 * 60, outcomes: { approved: 0.7, changed: 0.3 } } }])
    const patch = doerChange(doc, doc.nodes.reviewer, 'agent')
    expect(patch).toEqual({ by: 'agent', varies: 0.6, hours: 'always', tokens: 20_000, cost: 0.3 })
    const after = patched(doc.nodes.reviewer, patch)
    expect(after.factory).toMatchObject({ by: 'agent', workers: 2, takes: 45 * 60, outcomes: { approved: 0.7, changed: 0.3 } })
  })

  it('keeps a value the person set that equals the usual', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { takes: 20 * 60 } }])
    expect(doerChange(doc, doc.nodes.reviewer, 'agent')).not.toHaveProperty('takes')
  })

  it('there and back leaves nothing stored', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer' }])
    const asAgent = patched(doc.nodes.reviewer, doerChange(doc, doc.nodes.reviewer, 'agent'))
    doc.nodes.reviewer = asAgent
    expect(resolveNodeFactory(doc, asAgent)).toMatchObject({ by: 'agent', tokens: 20_000, hours: 'always' })
    const back = doerChange(doc, asAgent, 'person')
    expect(Object.keys(back).sort()).toEqual(['by', ...sixRows].sort())
    for (const key of ['by', ...sixRows] as const) expect(back[key]).toBeUndefined()
    const again = patched(asAgent, back)
    expect(again.factory).toBeUndefined()
  })

  it('from one doer to the next, the numbers the first change put there follow, and what was typed since stays', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer' }])
    let node = patched(doc.nodes.reviewer, doerChange(doc, doc.nodes.reviewer, 'agent'))
    node = patched(node, { tokens: 35_000 })
    doc.nodes.reviewer = node
    const toCode = doerChange(doc, node, 'code')
    expect(toCode).toEqual({ by: 'code', workers: 0, takes: 5, varies: 0.3, hours: 'always', cost: 0 })
    node = patched(node, toCode)
    doc.nodes.reviewer = node
    expect(resolveNodeFactory(doc, node)).toMatchObject({ by: 'code', workers: 0, takes: 5, tokens: 35_000 })
    // Back to a person: the reviewer's own numbers return, the tokens the person typed stay.
    const back = patched(node, doerChange(doc, node, 'person'))
    expect(back.factory).toEqual({ tokens: 35_000 })
  })

  it('the numbers a change of "Done by" stores are usual numbers: only "Done by" is the person\'s own', () => {
    const doc = drawing([{ id: 'agent', concept: 'always-on-agent' }])
    const given = patched(doc.nodes.agent, doerChange(doc, doc.nodes.agent, 'person'))
    doc.nodes.agent = given
    // A run reads the person's numbers, so they are stored; in the panel they are grey, and "Done by" alone is in ink.
    expect(given.factory).toEqual({ by: 'person', workers: 1, takes: 1200, varies: 1, hours: 'office', tokens: 0, cost: 0 })
    expect(ownKeys(given)).toEqual(['by'])
    for (const key of sixRows) expect(isOwn(given, key), key).toBe(false)
    // What "Use the usual" names is the usual of a person, not the agent's 10 minutes and 60,000 tokens.
    expect(usualOf(doc, given)).toMatchObject({ by: 'agent', workers: 1, takes: 1200, varies: 1, hours: 'office', tokens: 0, cost: 0 })
    // A number the person then types is their own, and going back to the agent keeps it.
    const typed = patched(given, { takes: 2700 })
    doc.nodes.agent = typed
    expect(ownKeys(typed)).toEqual(['by', 'takes'])
    expect(patched(typed, doerChange(doc, typed, 'agent')).factory).toEqual({ takes: 2700 })
  })

  it('choosing the doer a shape already has changes no number', () => {
    const doc = drawing([{ id: 'agent', concept: 'ephemeral-agent' }])
    const patch = doerChange(doc, doc.nodes.agent, 'agent')
    expect(patched(doc.nodes.agent, patch).factory).toBeUndefined()
  })

  it('does not change the shape it is given', () => {
    const doc = drawing([{ id: 'reviewer', concept: 'reviewer', factory: { workers: 2 } }])
    doerChange(doc, doc.nodes.reviewer, 'agent')
    expect(doc.nodes.reviewer.factory).toEqual({ workers: 2 })
  })
})

describe('the shares of outcomes', () => {
  const sum = (outcomes: Record<string, number>): number => Object.values(outcomes).reduce((a, b) => a + b, 0)
  const percents = (outcomes: Record<string, number>): number[] => Object.values(outcomes).map((share) => Math.round(share * 100))

  it('with two outcomes the other follows: approved to 70 makes changed 30', () => {
    expect(rebalance({ approved: 0.8, changed: 0.2 }, 'approved', 0.7)).toEqual({ approved: 0.7, changed: 0.3 })
    expect(rebalance({ approved: 0.8, changed: 0.2 }, 'changed', 0.45)).toEqual({ approved: 0.55, changed: 0.45 })
    expect(rebalance({ approved: 0.8, changed: 0.2 }, 'approved', 1)).toEqual({ approved: 1, changed: 0 })
    expect(rebalance({ approved: 0.8, changed: 0.2 }, 'approved', 0)).toEqual({ approved: 0, changed: 1 })
  })

  it('with more, the others keep their proportions', () => {
    expect(rebalance({ approved: 0.85, changed: 0.1, rejected: 0.05 }, 'approved', 0.7)).toEqual({ approved: 0.7, changed: 0.2, rejected: 0.1 })
    expect(rebalance({ a: 0.4, b: 0.3, c: 0.2, d: 0.1 }, 'a', 0.1)).toEqual({ a: 0.1, b: 0.45, c: 0.3, d: 0.15 })
  })

  it('keeps the order: the first is the main one', () => {
    expect(Object.keys(rebalance({ approved: 0.85, changed: 0.1, rejected: 0.05 }, 'rejected', 0.5))).toEqual(['approved', 'changed', 'rejected'])
  })

  it('adds up to 100 after every edit, with two outcomes and with five', () => {
    let two: Record<string, number> = { passed: 0.92, failed: 0.08 }
    let five: Record<string, number> = { approved: 0.5, changed: 0.2, rejected: 0.15, objected: 0.1, skipped: 0.05 }
    const edits: Array<[number, number]> = [
      [0, 0.7],
      [1, 0.33],
      [0, 0.01],
      [1, 1],
      [0, 0.5],
      [1, 0],
      [0, 0.125],
      [1, 0.999],
      [0, 1 / 3],
    ]
    for (const [at, share] of edits) {
      two = rebalance(two, Object.keys(two)[at], share)
      expect(sum(two)).toBeCloseTo(1, 9)
      five = rebalance(five, Object.keys(five)[at + 2], share)
      expect(sum(five)).toBeCloseTo(1, 9)
      expect(Object.keys(five)).toHaveLength(5)
      for (const value of [...Object.values(two), ...Object.values(five)]) {
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(1)
      }
    }
  })

  it('whole percentages stay whole, so what is shown adds up to 100 as well', () => {
    let five: Record<string, number> = { approved: 0.5, changed: 0.2, rejected: 0.15, objected: 0.1, skipped: 0.05 }
    for (const [name, share] of [
      ['approved', 0.37],
      ['skipped', 0.11],
      ['changed', 0.03],
      ['objected', 0.59],
    ] as const) {
      five = rebalance(five, name, share)
      expect(five[name]).toBe(share)
      expect(percents(five).reduce((a, b) => a + b, 0)).toBe(100)
      for (const value of Object.values(five)) expect(Math.abs(value * 100 - Math.round(value * 100))).toBeLessThan(1e-9)
    }
  })

  it('when the others have nothing, they share what is left alike', () => {
    expect(rebalance({ a: 1, b: 0, c: 0 }, 'a', 0.5)).toEqual({ a: 0.5, b: 0.25, c: 0.25 })
  })

  it('makes shares that did not add up do so, holds a share to the whole, and leaves a name it does not have alone', () => {
    expect(rebalance({ passed: 0.5, failed: 0.2 }, 'passed', 0.5)).toEqual({ passed: 0.5, failed: 0.5 })
    expect(rebalance({ passed: 0.9, failed: 0.1 }, 'passed', 7)).toEqual({ passed: 1, failed: 0 })
    expect(rebalance({ passed: 0.9, failed: 0.1 }, 'passed', -3)).toEqual({ passed: 0, failed: 1 })
    expect(rebalance({ passed: 0.9, failed: 0.1 }, 'passed', Number.NaN)).toEqual({ passed: 0, failed: 1 })
    const same = { passed: 0.9, failed: 0.1 }
    expect(rebalance(same, 'nope', 0.5)).toBe(same)
    expect(rebalance({ done: 0.4 }, 'done', 0.4)).toEqual({ done: 1 })
  })

  it('adds an outcome with 10%, taken in proportion from the others', () => {
    expect(addOutcome({ approved: 0.8, changed: 0.2 }, 'rejected')).toEqual({ approved: 0.72, changed: 0.18, rejected: 0.1 })
    expect(Object.keys(addOutcome({ approved: 0.8, changed: 0.2 }, 'rejected'))).toEqual(['approved', 'changed', 'rejected'])
    // Of the 20 points passed owes 18.4 and failed 1.6: each gives its whole points, and the larger remainder the point that is left.
    expect(addOutcome({ passed: 0.92, failed: 0.08 }, 'skipped', 0.2)).toEqual({ passed: 0.74, failed: 0.06, skipped: 0.2 })
    // Two remainders as large: the first gives.
    expect(addOutcome({ a: 0.55, b: 0.45 }, 'c')).toEqual({ a: 0.49, b: 0.41, c: 0.1 })
  })

  it('a new outcome empties no rare one: each gives its part by whole points, and one that has a share keeps a point', () => {
    const next = addOutcome({ allowed: 0.97, denied: 0.03 }, 'objected')
    expect(next).toEqual({ allowed: 0.87, denied: 0.03, objected: 0.1 })
    expect(sum(next)).toBeCloseTo(1, 9)
    expect(addOutcome({ ok: 0.96, escalated: 0.04 }, 'failed')).toEqual({ ok: 0.86, escalated: 0.04, failed: 0.1 })
    expect(addOutcome({ rare: 0.01, usual: 0.99 }, 'failed')).toEqual({ rare: 0.01, usual: 0.89, failed: 0.1 })
    // Its one point stays, though its remainder is as large as the other's and it stands first.
    expect(addOutcome({ rare: 0.01, usual: 0.99 }, 'failed', 0.5)).toEqual({ rare: 0.01, usual: 0.49, failed: 0.5 })
    // An outcome with no share gives nothing.
    expect(addOutcome({ never: 0, rare: 0.03, usual: 0.97 }, 'failed')).toEqual({ never: 0, rare: 0.03, usual: 0.87, failed: 0.1 })
    // Shares in tenths of a point are taken by tenths.
    expect(addOutcome({ usual: 0.985, rare: 0.015 }, 'failed')).toEqual({ usual: 0.886, rare: 0.014, failed: 0.1 })
  })

  it('where the others cannot each keep a point beside the new share, the proportion alone says which are left with none', () => {
    expect(addOutcome({ a: 0.6, b: 0.4 }, 'c', 0.98)).toEqual({ a: 0.01, b: 0.01, c: 0.98 })
    expect(addOutcome({ a: 0.6, b: 0.4 }, 'c', 0.99)).toEqual({ a: 0.01, b: 0, c: 0.99 })
    expect(addOutcome({ a: 0.6, b: 0.4 }, 'c', 1)).toEqual({ a: 0, b: 0, c: 1 })
  })

  it.each([
    [{ ok: 0.0000012, escalated: 0.0000004 }, [0.675, 0.225], [0.75, 0.25]],
    [{ ok: 3e-7, escalated: 1e-7 }, [0.675, 0.225], [0.75, 0.25]],
    [{ ok: 4.9e-7, escalated: 5.1e-7 }, [0.441, 0.459], [0.49, 0.51]],
    [{ ok: 0.0000014, escalated: 0.0000006 }, [0.63, 0.27], [0.7, 0.3]],
  ])('shares of a few ten-millionths are weighed, not rounded away: %j keeps its proportions with a new outcome, with a third removed and with a third typed', (shares, withNew, alone) => {
    expect(addOutcome(shares, 'failed')).toEqual({ ok: withNew[0], escalated: withNew[1], failed: 0.1 })
    const three = { ...shares, third: 0.0000002 }
    expect(removeOutcome(three, 'third')).toEqual({ ok: alone[0], escalated: alone[1] })
    expect(rebalance(three, 'third', 0.5)).toEqual({ ok: alone[0] / 2, escalated: alone[1] / 2, third: 0.5 })
  })

  it('of the 900 pairs of two ways that each have 1 to 30 ten-millionths, a new outcome empties neither and makes no two unequal ways equal', () => {
    let pairs = 0
    for (let a = 1; a <= 30; a++) {
      for (let b = 1; b <= 30; b++) {
        const next = addOutcome({ a: a / 1e7, b: b / 1e7 }, 'c')
        expect([next.a > 0, next.b > 0, Math.sign(next.a - next.b)], `${a} and ${b}`).toEqual([true, true, Math.sign(a - b)])
        expect(sum(next)).toBeCloseTo(1, 9)
        pairs++
      }
    }
    expect(pairs).toBe(900)
  })

  it('a way that has a share is not left none before a new outcome is weighed: one finer than the grid, or than the finest unit, keeps one unit of the grid', () => {
    // 0.04% is under half a tenth of a point: the way holds one tenth, taken from the way that holds the most, and keeps it. So 0.04% becomes 0.1%.
    expect(addOutcome({ ok: 0.9996, rare: 0.0004 }, 'failed')).toEqual({ ok: 0.899, rare: 0.001, failed: 0.1 })
    // Under half a million-millionth beside a share of whole points: one point.
    expect(addOutcome({ ok: 0.5, rare: 1e-13 }, 'failed')).toEqual({ ok: 0.89, rare: 0.01, failed: 0.1 })
    // Two shares under a million-millionth weigh one unit each: they are not told apart, and neither is emptied.
    expect(addOutcome({ ok: 1.2e-12, escalated: 4e-13 }, 'failed')).toEqual({ ok: 0.45, escalated: 0.45, failed: 0.1 })
    // A way with no share beside one that has the least of shares is given nothing.
    expect(addOutcome({ only: 4e-13, never: 0 }, 'failed')).toEqual({ only: 0.9, never: 0, failed: 0.1 })
  })

  it('a way finer than the grid is not emptied where another is removed; where another is typed larger the plain proportion says what is left of it, and a way typed to nothing is nothing', () => {
    expect(removeOutcome({ a: 0.0004, ok: 0.9992, rare: 0.0004 }, 'a')).toEqual({ ok: 0.999, rare: 0.001 })
    expect(rebalance({ ok: 0.6, rare: 0.001, big: 0.399 }, 'big', 0.9)).toEqual({ ok: 0.1, rare: 0, big: 0.9 })
    expect(rebalance({ ok: 0.9996, rare: 0.0004 }, 'rare', 0)).toEqual({ ok: 1, rare: 0 })
    // More ways with a share than the grid has units (no drawing holds them: a shape ends in eight ways at the most): the proportion alone says who has none.
    const many = Object.fromEntries(Array.from({ length: 1201 }, (_, at) => [`way${at}`, 0.0001]))
    const left = Object.values(removeOutcome(many, 'way1200'))
    expect([left.length, left.filter((share) => share > 0).length]).toEqual([1200, 1000])
    expect(left.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
  })

  it('two or four equal ways beside a way finer than the grid stay equal where that way is removed or typed to nothing: the way that goes is lent no unit of the grid', () => {
    const unequal: string[] = []
    for (const ways of [2, 4]) {
      for (const fine of [5e-324, 1e-13, 1e-9, 0.0001, 0.0004]) {
        for (const first of [true, false]) {
          const equal = Object.fromEntries(Array.from({ length: ways }, (_, at) => [`way${at}`, 1 / ways]))
          const had: Record<string, number> = first ? { rare: fine, ...equal } : { ...equal, rare: fine }
          const { rare, ...typed } = rebalance(had, 'rare', 0)
          for (const [how, left] of [['removed', removeOutcome(had, 'rare')], ['typed to nothing', typed]] as const) {
            if (rare !== 0 || new Set(Object.values(left)).size !== 1) unequal.push(`${JSON.stringify(had)}, rare ${how}: ${JSON.stringify(left)}`)
          }
        }
      }
    }
    expect(unequal).toEqual([])
    expect(removeOutcome({ rare: 5e-324, a: 0.5, b: 0.5 }, 'rare')).toEqual({ a: 0.5, b: 0.5 })
    expect(rebalance({ rare: 5e-324, a: 0.5, b: 0.5 }, 'rare', 0)).toEqual({ rare: 0, a: 0.5, b: 0.5 })
    expect(removeOutcome({ rare: 0.0004, a: 0.4998, b: 0.4998 }, 'rare')).toEqual({ a: 0.5, b: 0.5 })
    // A share typed finer than the grid is nothing too: the way goes.
    expect(rebalance({ rare: 5e-324, a: 0.5, b: 0.5 }, 'rare', 1e-9)).toEqual({ rare: 0, a: 0.5, b: 0.5 })
    // A way finer than the grid that stays is lent its unit as before: only the way that goes is left out.
    expect(removeOutcome({ rare: 5e-324, a: 0.5, small: 1e-13 }, 'rare')).toEqual({ a: 0.99, small: 0.01 })
    // And a way finer than the grid that is typed to a share is weighed as it stood: the others are shared out as they were.
    expect(rebalance({ rare: 1e-13, ok: 1e-9, small: 1e-13 }, 'rare', 0.5)).toEqual({ rare: 0.5, ok: 0.49, small: 0.01 })
  })

  it('a way of the least share that a number holds, 5e-324, keeps one unit of the grid where a new outcome is added; the ways that are too small to show, and the unit of the grid, are told', () => {
    expect(addOutcome({ ok: 0.5, rare: 5e-324 }, 'failed')).toEqual({ ok: 0.89, rare: 0.01, failed: 0.1 })
    expect(tooSmallToShow({ ok: 0.5, rare: 5e-324 })).toEqual(['rare'])
    expect(tooSmallToShow({ ok: 0.9996, rare: 0.0004 })).toEqual(['rare'])
    // Not too small to show: a way that the rounding gives a unit or that holds more than one, and a way with no share.
    expect(tooSmallToShow({ small: 0.0016, ok: 0.9984 })).toEqual([])
    expect(tooSmallToShow({ ok: 1, never: 0 })).toEqual([])
    expect(tooSmallToShow({})).toEqual([])
    expect([gridUnit({ ok: 0.5, rare: 5e-324 }), gridUnit({ ok: 0.9996, rare: 0.0004 }), gridUnit({})]).toEqual([0.01, 0.001, 0.01])
  })

  /** Every way to split `points` whole points over `ways` outcomes that each have at least one. */
  function splits(points: number, ways: number): number[][] {
    if (ways === 1) return [[points]]
    const all: number[][] = []
    for (let first = 1; first <= points - (ways - 1); first++) for (const rest of splits(points - first, ways - 1)) all.push([first, ...rest])
    return all
  }

  it.each([
    [2, 99],
    [3, 4851],
    [4, 156849],
  ])('for every split of 100 whole points over %i outcomes that each have a share, a new outcome takes its 10 points, empties none, and each gives within one point of its proportion: %i states', (ways, states) => {
    const all = splits(100, ways)
    expect(all).toHaveLength(states)
    const wrong: string[] = []
    for (const had of all) {
      const next = addOutcome(Object.fromEntries(had.map((points, at) => [`way${at}`, points / 100])), 'failed')
      const now = had.map((_, at) => Math.round(next[`way${at}`] * 100))
      const gave = had.map((points, at) => points - now[at])
      const taken = gave.reduce((a, b) => a + b, 0) === 10 && Math.round(next.failed * 100) === 10
      if (!taken || now.some((points) => points < 1) || gave.some((points, at) => Math.abs(points - had[at] / 10) >= 1)) wrong.push(`${had.join('/')} becomes ${now.join('/')}`)
    }
    expect({ states: wrong.length, first: wrong.slice(0, 3) }).toEqual({ states: 0, first: [] })
  })

  it('two remainders that are equal are found equal, with three outcomes and in tenths as well: the first of the two gives or gets the unit that is left', () => {
    // Of the 10 points 2, 14 and 84 owe 0.2, 1.4 and 8.4: the second and the third have the same remainder, and the second gives.
    expect(addOutcome({ rare: 0.02, some: 0.14, usual: 0.84 }, 'failed')).toEqual({ rare: 0.02, some: 0.12, usual: 0.76, failed: 0.1 })
    // In tenths: 14.5 and 85.5 owe 1.45 and 8.55 points.
    expect(addOutcome({ a: 0.145, b: 0.855 }, 'c')).toEqual({ a: 0.13, b: 0.77, c: 0.1 })
    // Without the first, 46 and 34 are owed 57.5 and 42.5.
    expect(removeOutcome({ a: 0.2, b: 0.46, c: 0.34 }, 'a')).toEqual({ b: 0.58, c: 0.42 })
    // With the first at 50, 29 and 71 are owed 14.5 and 35.5.
    expect(rebalance({ a: 0, b: 0.29, c: 0.71 }, 'a', 0.5)).toEqual({ a: 0.5, b: 0.15, c: 0.35 })
    // Shares that do not add up are made to by the same rule: of 100 points 5, 20 and 50 are owed 6 2/3, 26 2/3 and 66 2/3.
    expect(removeOutcome({ a: 0.05, b: 0.2, c: 0.5, d: 0.25 }, 'd')).toEqual({ a: 0.07, b: 0.27, c: 0.66 })
  })

  /** Every way to split `total` units over `ways` outcomes, those with none among them. */
  function everySplit(total: number, ways: number): number[][] {
    if (ways === 1) return [[total]]
    const all: number[][] = []
    for (let first = 0; first <= total; first++) for (const rest of everySplit(total - first, ways - 1)) all.push([first, ...rest])
    return all
  }

  /**
   * The rule of the units that rounding leaves over, reckoned in whole numbers: of `total` units a weight is owed
   * `weight * total / sum` and gets the whole units of that; the units that are left go to the largest remainders
   * `(weight * total) % sum`, to the first of two that are equal. So `got` keeps the rule when it adds up to
   * `total` and no weight got an odd unit more than another that has a larger remainder, or the same and stands
   * before it. With `most`, a weight that stands at its bound could take no more: nothing is asked of it.
   */
  function keepsTheRule(weights: readonly number[], total: number, got: readonly number[], most?: readonly number[]): boolean {
    const all = weights.reduce((a, b) => a + b, 0)
    // Weights that are all nothing are owed equal parts.
    const parts = all > 0 ? weights : weights.map(() => 1)
    const sum = all > 0 ? all : weights.length
    const rest = parts.map((weight) => (weight * total) % sum)
    const odd = parts.map((weight, at) => got[at] - (weight * total - rest[at]) / sum)
    if (got.reduce((a, b) => a + b, 0) !== total || odd.some((units) => units < 0)) return false
    for (let one = 0; one < parts.length; one++) {
      for (let other = 0; other < parts.length; other++) {
        const couldTake = most === undefined || got[other] < most[other]
        if (odd[one] > odd[other] && couldTake && !(rest[one] > rest[other] || (rest[one] === rest[other] && one < other))) return false
      }
    }
    return true
  }

  const WAYS = ['way0', 'way1', 'way2', 'way3']
  function outcomesOf(units: readonly number[], grid: number): Record<string, number> {
    const outcomes: Record<string, number> = {}
    units.forEach((value, at) => {
      outcomes[WAYS[at]] = value / grid
    })
    return outcomes
  }
  /** The others' units after one outcome was removed or given another share. */
  const othersOf = (next: Record<string, number>, ways: number, at: number, grid: number): number[] => WAYS.slice(0, ways).flatMap((name, index) => (index === at ? [] : [Math.round(next[name] * grid)]))

  /** Every split of a grid over two to four outcomes: of tenths, those that hold a share in tenths (the others are the splits of whole points). */
  const SPLITS: Array<[string, number, number, number]> = [
    ['100 whole points over 2 outcomes', 101, 100, 2],
    ['100 whole points over 3 outcomes', 5151, 100, 3],
    ['100 whole points over 4 outcomes', 176851, 100, 4],
    ['1,000 tenths of a point over 2 outcomes', 900, 1000, 2],
    ['1,000 tenths of a point over 3 outcomes', 496350, 1000, 3],
  ]
  const splitsOf = (grid: number, ways: number): number[][] => everySplit(grid, ways).filter((had) => grid === 100 || had.some((units) => units % 10 !== 0))
  const none = { states: 0, first: [] }

  it.each(SPLITS)('a new outcome takes the odd unit from the largest remainder, and from the first of two that are equal: every split of %s, %i states', (_, states, grid, ways) => {
    const all = splitsOf(grid, ways)
    expect(all).toHaveLength(states)
    const wrong: string[] = []
    for (const had of all) {
      const next = addOutcome(outcomesOf(had, grid), 'failed')
      const gave = had.map((units, at) => units - Math.round(next[WAYS[at]] * grid))
      // An outcome that has a share keeps a unit wherever the others hold the new share and a unit each (`takenFrom`).
      const kept = grid - had.filter((units) => units > 0).length >= grid / 10 ? 1 : 0
      const most = had.map((units) => Math.max(0, units - kept))
      if (!keepsTheRule(had, grid / 10, gave, most)) wrong.push(`${had.join('/')} gives ${gave.join('/')}`)
    }
    expect({ states: wrong.length, first: wrong.slice(0, 3) }).toEqual(none)
  }, 60_000)

  it.each(SPLITS)('an outcome removed leaves the odd unit to the largest remainder, and to the first of two that are equal: every split of %s, each outcome in turn', (_, __, grid, ways) => {
    const wrong: string[] = []
    for (const had of splitsOf(grid, ways)) {
      const outcomes = outcomesOf(had, grid)
      for (let at = 0; at < ways; at++) {
        const got = othersOf(removeOutcome(outcomes, WAYS[at]), ways, at, grid)
        if (!keepsTheRule(had.filter((_, index) => index !== at), grid, got)) wrong.push(`${had.join('/')} without outcome ${at + 1} is ${got.join('/')}`)
      }
    }
    expect({ states: wrong.length, first: wrong.slice(0, 3) }).toEqual(none)
  }, 60_000)

  it.each(SPLITS)('an outcome given another share leaves the odd unit to the largest remainder, and to the first of two that are equal: every split of %s, each outcome in turn set to 10% and to 50%', (_, __, grid, ways) => {
    const wrong: string[] = []
    for (const had of splitsOf(grid, ways)) {
      const outcomes = outcomesOf(had, grid)
      for (let at = 0; at < ways; at++) {
        const others = had.filter((_, index) => index !== at)
        for (const share of [0.1, 0.5]) {
          const got = othersOf(rebalance(outcomes, WAYS[at], share), ways, at, grid)
          if (!keepsTheRule(others, grid - share * grid, got)) wrong.push(`${had.join('/')} with outcome ${at + 1} at ${share * 100}% leaves ${got.join('/')}`)
        }
      }
    }
    expect({ states: wrong.length, first: wrong.slice(0, 3) }).toEqual(none)
  }, 60_000)

  it('the first outcome of a shape that always ends as done takes its share from "done"', () => {
    expect(addOutcome({}, 'failed')).toEqual({ done: 0.9, failed: 0.1 })
    expect(addOutcome({}, 'done')).toEqual({ done: 1 })
  })

  it('refuses a name an outcome cannot have, one it has already, and a ninth', () => {
    const two = { approved: 0.8, changed: 0.2 }
    expect(addOutcome(two, '')).toBe(two)
    expect(addOutcome(two, '9 lives')).toBe(two)
    expect(addOutcome(two, 'needs-changes')).toBe(two)
    expect(addOutcome(two, 'constructor')).toBe(two)
    expect(addOutcome(two, 'a'.repeat(25))).toBe(two)
    expect(addOutcome(two, 'approved')).toBe(two)
    expect(addOutcome(two, '  rejected ')).toEqual({ approved: 0.72, changed: 0.18, rejected: 0.1 })
    let many: Record<string, number> = {}
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) many = addOutcome(many, `way ${name}`, 0.05)
    expect(Object.keys(many)).toHaveLength(FACTORY_LIMITS.outcomes)
    expect(sum(many)).toBeCloseTo(1, 9)
    // An empty shape gets "done" with its first outcome, so the seventh name is its eighth outcome.
    expect(Object.keys(many)).toEqual(['done', 'way a', 'way b', 'way c', 'way d', 'way e', 'way f', 'way g'])
  })

  it('removing one leaves the others in their proportions', () => {
    const before = { approved: 0.8, changed: 0.2 }
    // 3.4, "Ends as": with more than two, the others keep their proportions. 85, 10 and 5 without the first are 67 and 33.
    expect(removeOutcome({ approved: 0.85, changed: 0.1, rejected: 0.05 }, 'approved')).toEqual({ changed: 0.67, rejected: 0.33 })
    expect(removeOutcome({ approved: 0.85, changed: 0.1, rejected: 0.05 }, 'changed')).toEqual({ approved: 0.94, rejected: 0.06 })
    expect(removeOutcome({ a: 0.5, b: 0.3, c: 0.2 }, 'c')).toEqual({ a: 0.63, b: 0.37 })
    // Others that had nothing share it equally, and the shares add up whatever is taken away.
    expect(removeOutcome({ a: 1, b: 0, c: 0 }, 'a')).toEqual({ b: 0.5, c: 0.5 })
    for (const name of ['approved', 'changed', 'rejected']) expect(sum(removeOutcome({ approved: 0.85, changed: 0.1, rejected: 0.05 }, name))).toBeCloseTo(1, 9)
    expect(removeOutcome(addOutcome(before, 'rejected'), 'rejected')).toEqual({ approved: 0.8, changed: 0.2 })
    expect(removeOutcome({ approved: 0.8, changed: 0.2 }, 'changed')).toEqual({ approved: 1 })
    expect(removeOutcome({ approved: 1 }, 'approved')).toEqual({})
    expect(removeOutcome(before, 'nope')).toBe(before)
  })

  it('adds up after adding and removing, with two outcomes and with five', () => {
    let outcomes: Record<string, number> = { passed: 0.92, failed: 0.08 }
    for (const name of ['skipped', 'changed', 'rejected']) {
      outcomes = addOutcome(outcomes, name)
      expect(sum(outcomes)).toBeCloseTo(1, 9)
    }
    expect(Object.keys(outcomes)).toHaveLength(5)
    for (const name of ['passed', 'changed', 'failed']) {
      outcomes = removeOutcome(outcomes, name)
      expect(sum(outcomes)).toBeCloseTo(1, 9)
      for (const value of Object.values(outcomes)) expect(value).toBeGreaterThanOrEqual(0)
    }
    expect(Object.keys(outcomes)).toEqual(['skipped', 'rejected'])
  })

  it('never changes the outcomes it is given', () => {
    const outcomes = Object.freeze({ approved: 0.8, changed: 0.2 })
    rebalance(outcomes, 'approved', 0.5)
    addOutcome(outcomes, 'rejected')
    removeOutcome(outcomes, 'changed')
    expect(outcomes).toEqual({ approved: 0.8, changed: 0.2 })
  })
})

describe('the sentence over the rows of the shape that only stands in as the start', () => {
  const WHY = (name: string): string =>
    `Nothing in this drawing starts work yet, so ${name} stands in: it starts work every 10 min. Draw a connector into ${name} from the shape that should start, or add a trigger in front of ${name} to set how often.`
  const MEANT = (name: string): string => `${name} is where work starts: it starts work every 10 min and works on what it starts. Add a trigger in front of ${name} to set how often.`
  /** As "Make … the start" leaves the shape that stands in: marked, and nothing else of it changed. */
  const marked = { facts: { [intendedFact('noSource')]: 'yes' } }

  it('a new agent alone in a drawing says why it starts work, over its own rows', () => {
    const graph = readFactory(drawing([{ id: 'agent', concept: 'agent', label: 'Agent' }]))
    expect(runKind(stationIn(graph, 'agent'), graph)).toBe('agent')
    expect(runSentence(stationIn(graph, 'agent'), graph)).toBe(WHY('Agent'))
  })

  it('marked as meant, it is said as the start: it stands in still, with its own rows, and has no row "Every"', () => {
    const graph = readFactory(drawing([{ id: 'agent', concept: 'agent', label: 'Agent', factory: marked }]))
    const agent = stationIn(graph, 'agent')
    expect(runKind(agent, graph)).toBe('agent')
    expect(runSentence(agent, graph)).toBe(MEANT('Agent'))
    expect(labels(runFields(agent, graph))).not.toContain('Every')
  })

  it('a connector drawn into it from another shape ends both: that shape stands in, and says so by its own name', () => {
    for (const run of [undefined, marked]) {
      const graph = readFactory(
        drawing(
          [
            { id: 'agent', concept: 'agent', label: 'Agent', ...(run ? { factory: run } : {}) },
            { id: 'first', concept: 'agent', label: 'Intake' },
          ],
          [{ from: 'first', to: 'agent' }],
        ),
      )
      expect(runSentence(stationIn(graph, 'agent'), graph)).toBeNull()
      expect(runSentence(stationIn(graph, 'first'), graph)).toBe(WHY('Intake'))
    }
  })

  it('a trigger in front ends both, and says neither itself: it has the row "Every"', () => {
    for (const run of [undefined, marked]) {
      const graph = readFactory(
        drawing(
          [
            { id: 'agent', concept: 'agent', label: 'Agent', ...(run ? { factory: run } : {}) },
            { id: 'trigger', concept: 'agent', label: 'Chat message', factory: { role: 'source', every: 600, makes: 'task' } },
          ],
          [{ from: 'trigger', to: 'agent' }],
        ),
      )
      expect(runSentence(stationIn(graph, 'agent'), graph)).toBeNull()
      expect(runKind(stationIn(graph, 'trigger'), graph)).toBe('start')
      expect(runSentence(stationIn(graph, 'trigger'), graph)).toBeNull()
      expect(labels(runFields(stationIn(graph, 'trigger'), graph))).toContain('Every')
    }
  })

  it('a shape with no name of its own is said by what it is', () => {
    const graph = readFactory(drawing([{ id: 'agent', concept: 'agent', label: '' }]))
    expect(runSentence(stationIn(graph, 'agent'), graph)).toBe(WHY('AI agent'))
  })
})

describe('the three sentences of "In a run"', () => {
  it('a shape that takes no part says so; a budget has its row instead', () => {
    const { graph } = everyRow()
    expect(runSentence(stationIn(graph, 'note'), graph)).toBe('Takes no part in a run.')
    expect(runSentence(stationIn(graph, 'budget'), graph)).toBeNull()
    expect(runSentence(stationIn(graph, 'agent'), graph)).toBeNull()
  })

  it('a shape with a diagram inside that work travels says what runs in its place', () => {
    const graph = factory([{ id: 'start', role: 'source', every: 60 }, { id: 'door', inside: 'inner' }], [{ id: 'in', from: 'start', to: 'door' }], {
      inner: { shapes: [{ id: 'a' }], connectors: [] },
    })
    const door = stationIn(graph, 'door')
    expect(runSentence(door, graph, 'Inside an agent')).toBe("Work goes inside: 'Inside an agent' runs in its place. Its own time, outcomes and cost are not used.")
    expect(runSentence(door, graph)).toBe('Work goes inside: the diagram inside runs in its place. Its own time, outcomes and cost are not used.')
  })

  it('a shape in a zone that holds a budget says what its spending counts against', () => {
    const graph = factory(
      [
        { id: 'zone', kind: 'zone', label: 'Tenant Acme', x: 0, z: 0, width: 600, depth: 400 },
        { id: 'budget', label: 'Budget', role: 'none', budget: 500, x: -100, z: 0 },
        { id: 'inside', label: 'Inside', x: 100, z: 0 },
        { id: 'outside', label: 'Outside', x: 2000, z: 0 },
      ],
      [],
    )
    expect(stationIn(graph, 'inside').zone).toBe('zone')
    expect(budgetLine(stationIn(graph, 'inside'), graph)).toBe('Its spending counts against Budget, $500.')
    expect(budgetLine(stationIn(graph, 'outside'), graph)).toBeNull()
    expect(budgetLine(stationIn(graph, 'zone'), graph)).toBeNull()
    expect(budgetsOver(stationIn(graph, 'budget'), graph)).toEqual([])
  })

  it('a budget that stands in no zone watches the whole diagram, beside the one of a zone', () => {
    const graph = factory(
      [
        { id: 'zone', kind: 'zone', label: 'Tenant Acme', x: 0, z: 0, width: 600, depth: 400 },
        { id: 'budget', label: 'Budget', role: 'none', budget: 500, x: -100, z: 0 },
        { id: 'inside', label: 'Inside', x: 100, z: 0 },
        { id: 'outside', label: 'Outside', x: 2000, z: 0 },
        { id: 'all', label: 'Factory budget', role: 'none', budget: 2000, x: 3000, z: 0 },
      ],
      [],
    )
    expect(budgetLine(stationIn(graph, 'outside'), graph)).toBe('Its spending counts against Factory budget, $2,000.')
    expect(budgetLine(stationIn(graph, 'inside'), graph)).toBe('Its spending counts against Budget, $500 and Factory budget, $2,000.')
    expect(budgetsOver(stationIn(graph, 'inside'), graph).map((budget) => budget.id)).toEqual(['budget', 'all'])
  })
})

describe('the rows the specification added (8.4): what a gate is worth, what a hand-off takes, "Closed"', () => {
  const { graph } = everyRow()
  const first = (id: string): RunField[] => runFields(stationIn(graph, id), graph)
  const more = (id: string): RunField[] => moreFields(stationIn(graph, id), graph)

  it('"Makes it flawed" is a share of visits with its line, last of the rows that lead for an agent', () => {
    const flaws = rowOf(first('agent'), 'Makes it flawed')
    expect(flaws).toEqual({
      key: 'flaws',
      label: 'Makes it flawed',
      kind: 'share',
      unit: 'of visits',
      min: 0,
      max: 1,
      hint: 'Share of visits that leave the work wrong without anyone knowing.',
    })
    expect(labels(first('agent')).at(-1)).toBe('Makes it flawed')
  })

  it('"Makes it flawed" is behind "More" for every other shape that works, between what a visit costs and "Crashes"', () => {
    for (const id of ['reviewer', 'ci', 'router', 'model', 'store', 'computer', 'step', 'box']) {
      expect(labels(first(id)), id).not.toContain('Makes it flawed')
      const rest = labels(more(id))
      expect(rest, id).toContain('Makes it flawed')
      expect(rest.indexOf('Makes it flawed'), id).toBeLessThan(rest.indexOf('Crashes'))
      expect(rest.indexOf('Makes it flawed'), id).toBeGreaterThan(rest.indexOf('Costs an hour'))
    }
  })

  it('"Catches flawed work" names the first outcome that says no, and leads for a shape that has one', () => {
    // A reviewer ends as approved or changed: changed is the warning it catches with, said as every list says it.
    expect(Object.keys(stationIn(graph, 'reviewer').outcomes)).toEqual(['approved', 'changed'])
    expect(rowOf(first('reviewer'), 'Catches flawed work')).toEqual({
      key: 'catches',
      label: 'Catches flawed work',
      kind: 'share',
      min: 0,
      max: 1,
      hint: 'The chance that wrong work is caught here and ends as changed.',
    })
    // CI ends as passed or failed.
    expect(rowOf(first('ci'), 'Catches flawed work').hint).toBe('The chance that wrong work is caught here and ends as failed.')
    expect(labels(first('ci')).at(-1)).toBe('Catches flawed work')
  })

  it('a shape that cannot say no has "Catches flawed work" behind "More", and is told how to give it a way', () => {
    expect(stationIn(graph, 'box').outcomes).toEqual({})
    expect(labels(first('box'))).not.toContain('Catches flawed work')
    expect(rowOf(more('box'), 'Catches flawed work').hint).toBe('Give it a way to say no first: add an outcome under Ends as.')
    expect(labels(more('agent'))).toContain('Catches flawed work')
  })

  it('the outcome it names is the first bad or warning one in the order written, whatever its share', () => {
    const doc = drawing([
      { id: 'a', concept: 'code-step', factory: { outcomes: { done: 0.7, skipped: 0.1, timedOut: 0, rejected: 0.2 } } },
      { id: 'b', concept: 'code-step', factory: { outcomes: { done: 0.9, skipped: 0.1 } } },
      { id: 'c', concept: 'code-step', factory: { catches: 0.4 } },
    ])
    const g = readFactory(doc)
    const row = (id: string): RunField => {
      const station = stationIn(g, id)
      return rowOf([...runFields(station, g), ...moreFields(station, g)], 'Catches flawed work')
    }
    expect(row('a').hint).toBe('The chance that wrong work is caught here and ends as timed out.')
    expect(labels(runFields(stationIn(g, 'a'), g))).toContain('Catches flawed work')
    // Done and skipped say no to nothing.
    expect(row('b').hint).toBe('Give it a way to say no first: add an outcome under Ends as.')
    expect(labels(runFields(stationIn(g, 'b'), g))).not.toContain('Catches flawed work')
    // A chance a person set stays in reach among the first rows, with the line that says what is missing.
    expect(labels(runFields(stationIn(g, 'c'), g)).at(-1)).toBe('Catches flawed work')
    expect(row('c').hint).toBe('Give it a way to say no first: add an outcome under Ends as.')
  })

  it('neither row stands at a waiting place, at a shape that starts work, in a budget or for a shape that takes no part', () => {
    for (const id of ['trigger', 'wait', 'batch', 'join', 'inbox', 'budget', 'note']) {
      const all = [...labels(first(id)), ...labels(more(id))]
      expect(all, id).not.toContain('Makes it flawed')
      expect(all, id).not.toContain('Catches flawed work')
    }
  })

  it('names both by their key, for a view that speaks of one', () => {
    expect(runField(stationIn(graph, 'agent'), graph, 'flaws')?.label).toBe('Makes it flawed')
    expect(runField(stationIn(graph, 'agent'), graph, 'catches')?.label).toBe('Catches flawed work')
  })

  it('"Works" offers "All hours", "Office hours" and "Closed"', () => {
    const works = runField(stationIn(graph, 'agent'), graph, 'hours')
    expect(works?.options).toEqual([
      { value: 'always', label: 'All hours' },
      { value: 'office', label: 'Office hours' },
      { value: 'closed', label: 'Closed' },
    ])
  })

  it('"Takes only" follows "When" on a hand-off, with "Any kind of work" first; a call, a use and a relation have none', () => {
    const only = rowOf(runFields(linkIn(graph, 'agent-ci'), graph), 'Takes only')
    expect(only).toMatchObject({ key: 'only', kind: 'workKind' })
    expect(only.options?.[0]).toEqual({ value: '', label: 'Any kind of work' })
    expect(only.options?.map((option) => option.value)).toContain('pull-request')
    const leads = labels(runFields(linkIn(graph, 'agent-ci'), graph))
    expect(leads.indexOf('Takes only')).toBe(leads.indexOf('When') + 1)
    for (const id of ['agent-model', 'agent-computer', 'note-agent']) {
      const link = linkIn(graph, id)
      expect([...labels(runFields(link, graph)), ...labels(moreFields(link, graph))], id).not.toContain('Takes only')
    }
    expect(runField(linkIn(graph, 'agent-ci'), graph, 'only')?.label).toBe('Takes only')
  })

  it('a hand-off\'s share is a weight from 0 to 100; how often a call is made stays a share from 0 to 1', () => {
    expect(runField(linkIn(graph, 'agent-ci'), graph, 'share')).toMatchObject({ label: 'Share', kind: 'count', min: 0, max: 100 })
    expect(runField(linkIn(graph, 'agent-model'), graph, 'share')).toEqual({ key: 'share', label: 'How often', kind: 'share', prefix: 'In', unit: 'of visits', min: 0, max: 1 })
  })

  it('says what a weight comes to among the hand-offs for the same outcome, for weights above 1 as well', () => {
    const doc = drawing(
      [
        { id: 'ci', concept: 'ci-pipeline' },
        { id: 'a', concept: 'code-step' },
        { id: 'b', concept: 'code-step' },
      ],
      [
        { from: 'ci', to: 'a', role: 'flow', factory: { on: 'failed', share: 1 } },
        { from: 'ci', to: 'b', role: 'flow', factory: { on: 'failed', share: 2 } },
      ],
    )
    const g = readFactory(doc)
    expect(linkIn(g, 'ci-b').share).toBe(2)
    expect(runField(linkIn(g, 'ci-a'), g, 'share')?.hint).toBe('1 in 3: 33% of failed work goes this way.')
    expect(runField(linkIn(g, 'ci-b'), g, 'share')?.hint).toBe('2 in 3: 67% of failed work goes this way.')
  })

  it('gives the word after a number for several when asked, whatever the shape\'s own number', () => {
    const agent = stationIn(graph, 'agent')
    expect(agent.workers).toBe(1)
    expect(rowOf(runFields(agent, graph), 'At once').unit).toBe('agent')
    expect(rowOf(runFields(agent, graph, true), 'At once').unit).toBe('agents')
    expect(rowOf(runFields(stationIn(graph, 'reviewer'), graph, true), 'At once').unit).toBe('people')
    const laps = drawing([{ id: 'a', concept: 'ephemeral-agent', factory: { laps: 1 } }])
    const g = readFactory(laps)
    expect(rowOf(runFields(stationIn(g, 'a'), g), 'Gives up after').unit).toBe('lap')
    expect(rowOf(runFields(stationIn(g, 'a'), g, true), 'Gives up after').unit).toBe('laps')
    // A row whose name says what is counted has no word after its number, for several either.
    expect(rowOf(moreFields(stationIn(graph, 'box'), graph, true), 'Tokens').unit).toBeUndefined()
  })
})
