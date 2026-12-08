import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeFactory, LinkRole, NodeFactory, ShapeKind } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { readFactory } from '../engine'
import type { FactoryGraph, Link, Station } from '../engine'
import { factoryDoc } from '../engine/testkit'
import { runFields } from './fields'
import type { KindOption, RunField } from './fields'
import { moreFields, runFields as rows, usualOf, usualOfEdge } from './usual'
import { SPAN_LADDER } from './words'

/**
 * What the other views borrow from Build to edit a run number (docs/design/ai-factory-spec.md, 8.4): the name,
 * the signature and the shape of a field, and that the fields ARE the rows of the Design tab: the same ones, in
 * the same order, for one shape of every row of Build's table of first rows (7.5) and for each kind of connector.
 */

/** The signature of 8.4: an export that takes or gives anything else does not compile. */
const fields: (target: Station | Link, graph: FactoryGraph) => { first: RunField[]; more: RunField[] } = runFields

/** Every kind of field, once: a missing or an extra key does not compile. */
const EVERY_KIND: Record<RunField['kind'], true> = { count: true, span: true, share: true, money: true, tokens: true, select: true, switch: true, outcomes: true, kind: true }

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

/**
 * One shape of every row of Build's table "'In a run': which rows come first" (7.5), and one connector of each
 * kind: a hand-off, a hand-off beside a sibling for the same outcome, a call, a call into a store, a use, a
 * relation. Reviewer has two at once set by a person; the call into the model is made eight times.
 */
function everyRow(): { doc: ArchDocument; graph: FactoryGraph } {
  const doc = drawing(
    [
      { id: 'trigger', concept: 'chat-message' },
      { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
      { id: 'ci', concept: 'ci-pipeline' },
      { id: 'reviewer', concept: 'reviewer', label: 'Reviewer', factory: { workers: 2 } },
      { id: 'router', concept: 'risk-router' },
      { id: 'box', kind: 'box', label: 'Plain box' },
      { id: 'wait', concept: 'wait' },
      { id: 'batch', concept: 'batch' },
      { id: 'join', concept: 'join' },
      { id: 'step', concept: 'code-step' },
      { id: 'fixer', concept: 'ephemeral-agent', label: 'Fixer' },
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
      { from: 'ci', to: 'fixer', role: 'flow', factory: { on: 'failed' } },
      { from: 'ci', to: 'agent', role: 'flow', factory: { on: 'failed', share: 2 } },
      { from: 'reviewer', to: 'router', role: 'flow' },
      { from: 'router', to: 'box', role: 'flow' },
      { from: 'box', to: 'wait', role: 'flow' },
      { from: 'wait', to: 'batch', role: 'flow' },
      { from: 'batch', to: 'join', role: 'flow' },
      { from: 'join', to: 'step', role: 'flow' },
      { from: 'agent', to: 'model', role: 'call', factory: { times: 8 } },
      { from: 'agent', to: 'store', role: 'call' },
      { from: 'agent', to: 'inbox', role: 'call' },
      { from: 'agent', to: 'computer', role: 'uses' },
      { from: 'note', to: 'agent' },
    ],
  )
  return { doc, graph: readFactory(doc) }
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
const labels = (list: readonly { label: string }[]): string[] => list.map((field) => field.label)
function fieldOf(list: readonly RunField[], key: string): RunField {
  const field = list.find((each) => each.key === key)
  if (!field) throw new Error(`no field "${key}" among ${list.map((each) => each.key).join(', ')}`)
  return field
}

const SHAPES = ['trigger', 'agent', 'ci', 'reviewer', 'router', 'box', 'wait', 'batch', 'join', 'step', 'model', 'store', 'inbox', 'computer', 'budget', 'note']
const CONNECTORS = ['agent-ci', 'ci-fixer', 'ci-agent', 'agent-model', 'agent-store', 'agent-inbox', 'agent-computer', 'note-agent']

describe('the fields of a run number, for every view', () => {
  const graph = readFactory(
    factoryDoc(
      [
        { id: 'chat', role: 'source', by: 'system', every: 600 },
        { id: 'agent', by: 'agent', takes: 60 },
      ],
      [{ id: 'e1', from: 'chat', to: 'agent' }],
    ),
  )

  it('lists the fields of a shape and of a connector in two parts, each field of a kind of 8.4 with a key and a label', () => {
    const agent = graph.stations.get('agent')
    const link = [...graph.links.values()][0]
    expect(agent).toBeDefined()
    expect(link).toBeDefined()
    if (!agent || !link) return
    for (const target of [agent, link]) {
      const { first, more } = fields(target, graph)
      expect(first.length).toBeGreaterThan(0)
      for (const field of [...first, ...more]) {
        expect(Object.keys(EVERY_KIND)).toContain(field.kind)
        expect(field.key.length).toBeGreaterThan(0)
        expect(field.label.length).toBeGreaterThan(0)
      }
    }
  })
})

describe('runFields: the rows of the Design tab, in its order', () => {
  const { doc, graph } = everyRow()

  it('leads with the rows the Design tab leads with, in its order, for one shape of every row of 7.5', () => {
    const first = (id: string): string[] => labels(runFields(stationIn(graph, id), graph).first)
    expect(first('trigger')).toEqual(['Every', 'Sends', 'Varies', 'Works'])
    expect(first('agent')).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(first('reviewer')).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Works', 'Ends as', 'Catches flawed work'])
    expect(first('router').slice(0, 3)).toEqual(['Ends as', 'Done by', 'Takes'])
    expect(first('ci')).toEqual(['Done by', 'At once', 'Takes', 'Ends as', 'Gives up after', 'Catches flawed work'])
    expect(first('model')).toEqual(['At once', 'Takes', 'Tokens', 'Costs'])
    expect(first('store')).toEqual(['Takes', 'At once'])
    expect(first('inbox')).toEqual(['Holds at most', 'Waits at most'])
    expect(first('wait')).toEqual(['Holds each for', 'Holds at most', 'Waits at most'])
    expect(first('batch')).toEqual(['Passes on in batches of', 'Or after', 'Holds at most'])
    expect(first('join')).toEqual(['Waits for every part', 'Holds at most', 'Waits at most'])
    expect(first('computer')).toEqual(['At once', 'Ready in', 'Costs an hour'])
    expect(first('budget')).toEqual(['May spend'])
    expect(first('step')).toEqual(['Done by', 'Takes'])
    expect(first('box')).toEqual(['Done by', 'At once', 'Takes'])
    expect(first('note')).toEqual([])
  })

  it('leads with the rows of each kind of connector, in the order of the Design tab', () => {
    const first = (id: string): string[] => labels(runFields(linkIn(graph, id), graph).first)
    const more = (id: string): string[] => labels(runFields(linkIn(graph, id), graph).more)
    // A hand-off; one beside a sibling for the same outcome; a call; a call into a store; a use; a relation.
    expect(first('agent-ci')).toEqual(['This is', 'When', 'Takes only', 'Carries'])
    expect(first('ci-fixer')).toEqual(['This is', 'When', 'Takes only', 'Share', 'Carries'])
    expect(first('agent-model')).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(more('agent-model')).toEqual(['How often'])
    expect(first('agent-store')).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(first('agent-computer')).toEqual(['This is'])
    expect(first('note-agent')).toEqual(['This is'])
    expect(more('agent-ci')).toEqual([])
  })

  it('is the same rows as the panel stands on, first and more, for every shape and connector of the drawing', () => {
    for (const target of [...SHAPES.map((id) => stationIn(graph, id)), ...CONNECTORS.map((id) => linkIn(graph, id))]) {
      for (const with_ of [undefined, doc]) {
        const { first, more } = runFields(target, graph, with_)
        expect(first.map((field) => field.key)).toEqual(rows(target, graph).map((row) => row.key))
        expect(labels(first)).toEqual(labels(rows(target, graph)))
        expect(more.map((field) => field.key)).toEqual(moreFields(target, graph).map((row) => row.key))
        expect(labels(more)).toEqual(labels(moreFields(target, graph)))
      }
    }
  })

  it('what Simulate\'s card takes: the first two of kind count, span or share', () => {
    const two = (target: Station | Link): string[] =>
      labels(
        runFields(target, graph)
          .first.filter((field) => field.kind === 'count' || field.kind === 'span' || field.kind === 'share')
          .slice(0, 2),
      )
    expect(two(stationIn(graph, 'agent'))).toEqual(['At once', 'Takes'])
    expect(two(stationIn(graph, 'reviewer'))).toEqual(['At once', 'Takes'])
    expect(two(stationIn(graph, 'trigger'))).toEqual(['Every'])
    expect(two(stationIn(graph, 'inbox'))).toEqual(['Holds at most', 'Waits at most'])
    expect(two(linkIn(graph, 'agent-model'))).toEqual(['Times'])
    expect(fieldOf(runFields(linkIn(graph, 'agent-model'), graph).first, 'parks')).toMatchObject({ label: 'Frees its place while it waits', kind: 'switch', value: false })
  })
})

describe('runFields: what a field says', () => {
  const { doc, graph } = everyRow()
  const of = (id: string, with_?: ArchDocument): RunField[] => {
    const target: Station | Link = graph.stations.get(id) ?? linkIn(graph, id)
    const { first, more } = runFields(target, graph, with_)
    return [...first, ...more]
  }

  it('names a number as the Design tab does: its label, its unit for several, what 0 reads as, its limits', () => {
    expect(fieldOf(of('agent'), 'workers')).toMatchObject({ label: 'At once', kind: 'count', unit: 'agents', zero: 'no limit', min: 0, max: FACTORY_LIMITS.workers, value: 1 })
    // Two reviewers, and one agent: the word is for several either way, and whoever draws it says "1 agent".
    expect(fieldOf(of('reviewer'), 'workers')).toMatchObject({ unit: 'people', value: 2 })
    expect(fieldOf(of('ci'), 'workers').unit).toBe('runs')
    expect(fieldOf(of('model'), 'workers').unit).toBe('calls')
    expect(fieldOf(of('computer'), 'workers').unit).toBe('machines')
    expect(fieldOf(of('agent'), 'laps')).toMatchObject({ label: 'Gives up after', kind: 'count', unit: 'laps', zero: 'never', max: FACTORY_LIMITS.times })
    expect(fieldOf(of('agent'), 'tokens')).toMatchObject({ label: 'Tokens', kind: 'tokens', max: FACTORY_LIMITS.tokens })
    expect(fieldOf(of('agent'), 'cost')).toMatchObject({ label: 'Costs', kind: 'money', unit: 'a visit' })
    expect(fieldOf(of('model'), 'cost').unit).toBe('a call')
    expect(fieldOf(of('computer'), 'costPerHour')).toMatchObject({ label: 'Costs an hour', kind: 'money' })
    // "Tokens" and "Costs an hour" say in their names what the number is of: the field has no unit.
    for (const [id, key] of [['agent', 'tokens'], ['computer', 'costPerHour']] as const) expect(fieldOf(of(id), key).unit, key).toBeUndefined()
    expect(fieldOf(of('trigger'), 'every')).toMatchObject({ label: 'Every', kind: 'span', zero: 'Only when asked' })
    expect(fieldOf(of('inbox'), 'holds')).toMatchObject({ label: 'Holds at most', kind: 'count', zero: 'no limit' })
    expect(fieldOf(of('inbox'), 'patience')).toMatchObject({ label: 'Waits at most', kind: 'span', zero: 'for ever' })
    expect(fieldOf(of('batch'), 'gathers')).toMatchObject({ label: 'Passes on in batches of', kind: 'count', zero: 'one by one' })
    expect(fieldOf(of('batch'), 'patience')).toMatchObject({ label: 'Or after', zero: 'never' })
    expect(fieldOf(of('join'), 'joins')).toMatchObject({ label: 'Waits for every part', kind: 'switch', value: true })
    expect(fieldOf(of('budget'), 'budget')).toMatchObject({ label: 'May spend', kind: 'money', unit: 'in a run', zero: 'no limit', hint: 'The whole diagram' })
    expect(fieldOf(of('agent'), 'fails')).toMatchObject({ label: 'Crashes', kind: 'share', unit: 'of visits', min: 0, max: 1 })
    expect(fieldOf(of('agent'), 'flaws')).toMatchObject({ label: 'Makes it flawed', kind: 'share', unit: 'of visits', hint: 'Share of visits that leave the work wrong without anyone knowing.' })
    expect(fieldOf(of('reviewer'), 'catches')).toMatchObject({ label: 'Catches flawed work', kind: 'share', hint: 'The chance that wrong work is caught here and ends as changed.' })
    expect(fieldOf(of('agent-model'), 'times')).toMatchObject({ label: 'Times', kind: 'count', unit: 'in one visit', value: 8, max: FACTORY_LIMITS.times })
    expect(fieldOf(of('agent-model'), 'share')).toMatchObject({ label: 'How often', kind: 'share', unit: 'of visits', min: 0, max: 1, value: 1 })
  })

  it('a time brings the ladder its arrows step along; nothing else does', () => {
    expect(fieldOf(of('agent'), 'takes').steps).toBe(SPAN_LADDER)
    expect(fieldOf(of('trigger'), 'every').steps).toBe(SPAN_LADDER)
    for (const field of of('agent')) if (field.kind !== 'span') expect(field.steps, field.key).toBeUndefined()
  })

  it('a choice is a select and a kind of work a kind; neither has a least or a most, and a switch has none either', () => {
    const by = fieldOf(of('agent'), 'by')
    expect(by).toMatchObject({ label: 'Done by', kind: 'select', value: 'agent' })
    expect(by.options).toEqual([
      { value: 'agent', label: 'An agent' },
      { value: 'code', label: 'Code' },
      { value: 'person', label: 'A person' },
      { value: 'system', label: 'A system' },
    ])
    expect(fieldOf(of('agent'), 'hours').options?.map((option) => option.label)).toEqual(['All hours', 'Office hours', 'Closed'])
    expect(fieldOf(of('reviewer'), 'hours')).toMatchObject({ label: 'Works', value: 'office', hint: 'Mon to Fri, 9 to 17' })
    expect(fieldOf(of('agent'), 'varies')).toMatchObject({ label: 'Varies', kind: 'select' })
    expect(fieldOf(of('agent-ci'), 'role')).toMatchObject({ label: 'This is', kind: 'select', value: 'flow', hint: 'A hand-off: the work travels on to CI pipeline.' })
    expect(fieldOf(of('agent-ci'), 'on')).toMatchObject({ label: 'When', kind: 'select', value: '' })
    for (const field of [...of('agent'), ...of('agent-ci'), ...of('agent-model'), ...of('join')]) {
      if (field.kind !== 'select' && field.kind !== 'kind' && field.kind !== 'switch') continue
      expect(field.min, field.key).toBeUndefined()
      expect(field.max, field.key).toBeUndefined()
    }
  })

  it('a choice of yes or no lists 1 and 0, and holds the true or false the model holds', () => {
    const resumes = fieldOf(of('agent'), 'resumes')
    expect(resumes.kind).toBe('select')
    expect(resumes.options).toEqual([
      { value: 1, label: 'Carries on where it was' },
      { value: 0, label: 'Starts again' },
    ])
    expect(typeof resumes.value).toBe('boolean')
    expect(resumes.value).toBe(stationIn(graph, 'agent').resumes)
  })

  it('a kind of work lists the kinds by id, each with the colour and the glyph of its tile, and its first entry in words', () => {
    const only = fieldOf(of('agent-ci'), 'only')
    expect(only).toMatchObject({ label: 'Takes only', kind: 'kind', value: '' })
    const options = (only.options ?? []) as readonly KindOption[]
    expect(options[0]).toEqual({ value: '', label: 'Any kind of work' })
    expect(options.find((option) => option.value === 'pull-request')).toEqual({ value: 'pull-request', label: 'pull request', color: '#2fc55e', glyph: 'git-pull-request' })
    expect(fieldOf(of('agent-ci'), 'carries').options?.[0]).toEqual({ value: '', label: 'What it was' })
    expect(fieldOf(of('agent'), 'makes')).toMatchObject({ label: 'Turns it into', kind: 'kind' })
    expect(fieldOf(of('agent'), 'makes').options?.[0]).toEqual({ value: '', label: 'It leaves as it came' })
    expect(fieldOf(of('trigger'), 'makes').label).toBe('Sends')
    // A call into a store offers "Reads" and "Writes" first.
    expect(fieldOf(of('agent-store'), 'carries').options?.slice(0, 2).map((option) => option.label)).toEqual(['Reads', 'Writes'])
  })

  it('a hand-off\'s share is a weight from 0 to 100 with what it comes to under it', () => {
    const share = fieldOf(of('ci-fixer'), 'share')
    expect(share).toMatchObject({ label: 'Share', kind: 'count', min: 0, max: 100, value: 1, hint: '1 in 3: 33% of failed work goes this way.' })
    expect(fieldOf(of('ci-agent'), 'share')).toMatchObject({ value: 2, hint: '2 in 3: 67% of failed work goes this way.' })
  })

  it('a weight has no words after it: what it comes to is under it, and depends on the weights in force', () => {
    // A borrower may show the row with another number than the graph's (a what-if's): words worked out here
    // from the graph's weights would then be false beside it ("4 in 3, 33%"). So the field says none.
    expect(fieldOf(of('ci-fixer'), 'share').unit).toBeUndefined()
    // The share of visits that make a call is no weight: its words are "of visits".
    expect(fieldOf(of('agent-model'), 'share').unit).toBe('of visits')
  })

  it('outcomes are the whole of them, with how many a shape may have', () => {
    const ends = fieldOf(of('reviewer'), 'outcomes')
    expect(ends).toMatchObject({ label: 'Ends as', kind: 'outcomes', zero: 'Always done', min: 0, max: FACTORY_LIMITS.outcomes })
    expect(ends.value).toEqual(stationIn(graph, 'reviewer').outcomes)
  })

  it('the value is the one in force: the station\'s or the link\'s, for every field', () => {
    for (const id of [...SHAPES, ...CONNECTORS]) {
      const target: Station | Link = graph.stations.get(id) ?? linkIn(graph, id)
      for (const field of of(id, doc)) expect(field.value, `${id}: ${field.key}`).toBe((target as unknown as Record<string, unknown>)[field.key])
    }
  })
})

describe('runFields: what is usual and what a person set', () => {
  const { doc, graph } = everyRow()
  const of = (id: string, with_?: ArchDocument): RunField[] => {
    const target: Station | Link = graph.stations.get(id) ?? linkIn(graph, id)
    const { first, more } = runFields(target, graph, with_)
    return [...first, ...more]
  }

  it('with the document: usual is what the shape has with nothing set on it, and set whether a person set it', () => {
    // Reviewer was given two at once: the usual for a reviewer is one.
    expect(fieldOf(of('reviewer', doc), 'workers')).toMatchObject({ value: 2, usual: 1, set: true })
    expect(fieldOf(of('reviewer', doc), 'takes')).toMatchObject({ value: 20 * 60, usual: 20 * 60, set: false })
    expect(fieldOf(of('agent', doc), 'workers')).toMatchObject({ value: 1, usual: 1, set: false })
    // A call made eight times where a call is usually made once; a weight of 2 beside the usual 1.
    expect(fieldOf(of('agent-model', doc), 'times')).toMatchObject({ value: 8, usual: 1, set: true })
    expect(fieldOf(of('agent-model', doc), 'parks')).toMatchObject({ value: false, usual: false, set: false })
    expect(fieldOf(of('ci-agent', doc), 'share')).toMatchObject({ value: 2, usual: 1, set: true })
    expect(fieldOf(of('ci-fixer', doc), 'share')).toMatchObject({ value: 1, usual: 1, set: false })
    // What the drawing says a connector is is its usual; stored here, so it is the person's own.
    expect(fieldOf(of('ci-fixer', doc), 'on')).toMatchObject({ value: 'failed', usual: '', set: true })
    expect(fieldOf(of('agent-ci', doc), 'role')).toMatchObject({ value: 'flow', set: true })
  })

  it('with the document, for every field of every shape and connector: usual is usualOf and set is what is stored', () => {
    for (const id of SHAPES) {
      const node = doc.nodes[id]
      const usual = usualOf(doc, node) as unknown as Record<string, unknown>
      for (const field of of(id, doc)) {
        expect(field.usual, `${id}: ${field.key}`).toEqual(usual[field.key])
        expect(field.set, `${id}: ${field.key}`).toBe(Object.hasOwn(node.factory ?? {}, field.key))
      }
    }
    for (const id of CONNECTORS) {
      const edge = doc.edges[id]
      const usual = usualOfEdge(doc, edge) as unknown as Record<string, unknown>
      for (const field of of(id, doc)) {
        // What a call carries when nobody said is the kind of what is called: see the next test.
        if (!(field.key === 'carries' && linkIn(graph, id).role === 'call')) expect(field.usual, `${id}: ${field.key}`).toEqual(usual[field.key])
        expect(field.set, `${id}: ${field.key}`).toBe(Object.hasOwn(edge.factory ?? {}, field.key))
      }
    }
  })

  it('with nothing set the value and the usual are the same thing, said the same way: a call\'s "Carries" too', () => {
    for (const id of [...SHAPES, ...CONNECTORS]) {
      for (const field of of(id, doc)) if (!field.set) expect(field.usual, `${id}: ${field.key}`).toEqual(field.value)
    }
    // A call that does not say what it carries carries the kind of what is called: that kind is its usual, by its id.
    expect(fieldOf(of('agent-store', doc), 'carries')).toMatchObject({ value: 'context', usual: 'context', set: false })
    expect(fieldOf(of('agent-model', doc), 'carries')).toMatchObject({ value: 'model-call', usual: 'model-call', set: false })
    // A hand-off carries the work as it was: '' both ways.
    expect(fieldOf(of('agent-ci', doc), 'carries')).toMatchObject({ value: '', usual: '', set: false })
    // Once a person said what the call carries, the usual is still the kind of what is called.
    const written = structuredClone(doc)
    written.edges['agent-store'].factory = { ...written.edges['agent-store'].factory, carries: 'memory' }
    const read = readFactory(written)
    const carries = fieldOf(runFields(linkIn(read, 'agent-store'), read, written).first, 'carries')
    expect(carries).toMatchObject({ value: 'memory', usual: 'context', set: true })
    // And the usual is one of the row's own choices, so that "Use the usual" can say it: "Reads".
    expect(carries.options?.find((option) => option.value === carries.usual)?.label).toBe('Reads')
  })

  it('without the document: usual is the value in force and nothing is known to be set', () => {
    for (const id of [...SHAPES, ...CONNECTORS]) {
      for (const field of of(id)) {
        expect(field.usual, `${id}: ${field.key}`).toBe(field.value)
        expect(field.set, `${id}: ${field.key}`).toBe(false)
      }
    }
    expect(fieldOf(of('reviewer'), 'workers')).toMatchObject({ value: 2, usual: 2, set: false })
  })

  it('a document that does not have the shape answers as none would', () => {
    const other = drawing([{ id: 'someone', concept: 'reviewer' }])
    expect(fieldOf(of('reviewer', other), 'workers')).toMatchObject({ value: 2, usual: 2, set: false })
    expect(fieldOf(of('agent-model', other), 'times')).toMatchObject({ value: 8, usual: 8, set: false })
  })

  it('after "Done by" was changed, the usual is the new doer\'s and only "Done by" is the person\'s own', () => {
    const given = drawing([{ id: 'step', concept: 'ephemeral-agent', factory: { by: 'person', workers: 1, takes: 20 * 60, varies: 1, hours: 'office', tokens: 0, cost: 0 } }])
    const g = readFactory(given)
    const all = [...runFields(stationIn(g, 'step'), g, given).first, ...runFields(stationIn(g, 'step'), g, given).more]
    expect(fieldOf(all, 'by')).toMatchObject({ value: 'person', usual: 'agent', set: true })
    expect(fieldOf(all, 'takes')).toMatchObject({ value: 20 * 60, usual: 20 * 60, set: false })
    expect(fieldOf(all, 'hours')).toMatchObject({ value: 'office', usual: 'office', set: false })
  })

  it('reads a shape inside another shape\'s diagram from that diagram', () => {
    const inside = factoryDoc(
      [
        { id: 'entry', role: 'source', every: 600 },
        { id: 'outer', inside: 'g1' },
      ],
      [{ id: 'e1', from: 'entry', to: 'outer' }],
      { g1: { shapes: [{ id: 'part', workers: 3 }], connectors: [] } },
    )
    const g = readFactory(inside)
    const part = [...g.stations.values()].find((station) => station.nodeId === 'part')
    expect(part).toBeDefined()
    const content = inside.diagrams?.g1
    if (!part || !content) return
    expect(part.diagram).toBe('g1')
    const workers = fieldOf(runFields(part, g, inside).first.concat(runFields(part, g, inside).more), 'workers')
    expect(workers).toMatchObject({ value: 3, set: true })
    expect(workers.usual).toBe(usualOf(content, content.nodes.part).workers)
    // The shape of the same id is not looked for in the main diagram.
    expect(Object.hasOwn(inside.nodes, 'part')).toBe(false)
  })

  it('changes neither the graph nor the document it is given', () => {
    const before = JSON.stringify(doc)
    for (const id of [...SHAPES, ...CONNECTORS]) of(id, doc)
    expect(JSON.stringify(doc)).toBe(before)
  })
})
