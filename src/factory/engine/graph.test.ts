import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument, EdgeFactory, NodeFactory, SubDiagram } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { loadSample } from '../../samples'
import { countingShapes } from '../../model/testing/countingShapes'
import { NOTE_TYPED_ON_ONE_LINE, NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import { readingOrder } from '../advice/read'
import { checkScenario, fingerprintOf, readFactory } from './graph'
import { PROBLEM_TITLES } from './problems'
import { SINGLE_LAPS, simulate } from './simulate'
import { factory, factoryDoc, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import { ENGINE_VERSION } from './types'
import type { ProblemCode, Station } from './types'

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const codes = (problems: ReadonlyArray<{ code: string }>): string[] => problems.map((problem) => problem.code)

/**
 * What reading a drawing costs, as a count: how many shapes its walks take in. Each walk keeps the shapes it has
 * seen in a set, so a walk made again for every pair of shapes shows here, with the same figure on every machine.
 */
function shapesWalkedByRead(doc: ArchDocument): number {
  const kept = vi.spyOn(Set.prototype, 'add')
  try {
    readFactory(doc)
    return kept.mock.calls.length
  } finally {
    kept.mockRestore()
  }
}

describe('readFactory', () => {
  const doc = () =>
    factoryDoc(
      [src, { id: 'agent', by: 'agent', workers: 2, takes: 60, label: 'Coding\n  agent' }, { id: 'model', takes: 6 }, { id: 'pool', workers: 4 }, { id: 'note', role: 'none' }, { id: 'end' }],
      [
        flow('e1', 'src', 'agent'),
        { id: 'c', from: 'agent', to: 'model', role: 'call', carries: 'model-call' },
        { id: 'u', from: 'agent', to: 'pool', role: 'uses' },
        { id: 'r', from: 'agent', to: 'end', role: 'link' },
        flow('e2', 'agent', 'end', { on: 'done', share: 2 }),
      ],
    )

  it('gives every shape as a station, those that take no part included, with every run property decided', () => {
    const graph = readFactory(doc())
    expect([...graph.stations.keys()]).toEqual(['src', 'agent', 'model', 'pool', 'note', 'end'])
    expect(graph.stations.get('agent')).toMatchObject({
      id: 'agent', nodeId: 'agent', diagram: null, parent: null, label: 'Coding agent', zone: null,
      role: 'work', by: 'agent', workers: 2, takes: 60, varies: 0, hours: 'always', sends: 'one', outcomes: {},
      flows: ['e2'], calls: ['c'], uses: ['u'],
    })
    expect(graph.stations.get('note')?.role).toBe('none')
    expect(graph.stations.get('agent')?.inner).toBeUndefined()
  })

  it('gives every connector as a link, with what it is in a run', () => {
    const graph = readFactory(doc())
    expect([...graph.links.keys()]).toEqual(['e1', 'c', 'u', 'r', 'e2'])
    expect(graph.links.get('e2')).toMatchObject({ id: 'e2', edgeId: 'e2', diagram: null, from: 'agent', to: 'end', role: 'flow', on: 'done', share: 2, times: 1, parks: false })
    expect(graph.links.get('c')).toMatchObject({ role: 'call', carries: 'model-call' })
    expect(graph.links.get('r')?.role).toBe('link')
  })

  it('reads the kinds of work, the document’s own before the built-in ones, and the office hours', () => {
    const own = doc()
    own.factory = { scenarios: [], kinds: [{ id: 'tax-form', name: 'tax form', color: '#ffffff', glyph: 'file' }], office: { from: 8, to: 16, weekends: true }, kept: [] }
    const graph = readFactory(own)
    expect(graph.kinds.get('tax-form')?.name).toBe('tax form')
    expect(graph.kinds.get('pull-request')?.name).toBe('pull request')
    expect(graph.office).toEqual({ from: 8, to: 16, weekends: true })
    expect(readFactory(doc()).office).toEqual({ from: 9, to: 17, weekends: false })
  })

  it('lists the sources of the main diagram in reading order: the one nearest the top left first', () => {
    const graph = factory(
      [
        { id: 'low', role: 'source', x: 0, z: 400 },
        { id: 'right', role: 'source', x: 600, z: 10 },
        { id: 'left', role: 'source', x: 0, z: 0 },
        { id: 'work', x: 300, z: 200 },
      ],
      [flow('a', 'low', 'work'), flow('b', 'right', 'work'), flow('c', 'left', 'work')],
    )
    expect(graph.entries).toEqual(['left', 'right', 'low'])
    // One piece of work starts at the first of them.
    expect(simulate(graph, scenario()).spans[0].at).toBe('left')
  })

  it('with no source at all, the first shape in reading order that no hand-off arrives at stands in as one, every 10 minutes, and says so', () => {
    const graph = factory([{ id: 'b', x: 300 }, { id: 'a', x: 0, label: 'Intake' }, { id: 'c', x: 600 }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'c')])
    // The one entry, with `noSource` said of it: by these two a run knows the shape that stands in.
    expect(graph.entries).toEqual(['a'])
    expect(graph.stations.get('a')).toMatchObject({ role: 'source', every: 600 })
    expect(graph.problems).toEqual([
      { level: 'warning', code: 'noSource', at: { node: 'a' }, say: 'Nothing starts work here, so Intake stands in as the start. Add a trigger, or make one shape a source.' },
    ])
    expect(simulate(graph, scenario()).items[0].fate).toBe('done')
  })

  it('an empty document is an empty factory, and a run of it is empty', () => {
    const graph = readFactory(createDocument())
    expect([graph.stations.size, graph.links.size, graph.entries.length, graph.problems.length]).toEqual([0, 0, 0, 0])
    const run = simulate(graph, scenario({ load: 'stream' }))
    expect([run.items.length, run.spans.length, run.stopped, run.ended]).toEqual([0, 0, 'finished', 0])
    expect(run.totals).toMatchObject({ started: 0, done: 0, leadTime: null, costPerDone: null })
  })

  it('reads the document whatever diagram is open on the stage', () => {
    const closed = factoryDoc([src, { id: 'door', inside: 'in' }], [flow('e1', 'src', 'door')], { in: { shapes: [{ id: 'step', takes: 5 }], connectors: [] } })
    const sub = (closed.diagrams ?? {}).in
    const { diagrams: _all, ...rest } = closed
    // The same document with the inner diagram open: its content on top, the main diagram on the trail.
    const open: ArchDocument = { ...rest, ...contentOf(sub), diagrams: { in: { ...sub, nodes: {}, edges: {} } }, openDiagramId: 'in', trail: [{ ...contentOf(closed), diagramId: null, viaNodeId: 'door' }] }
    const a = readFactory(closed)
    const b = readFactory(open)
    expect([...b.stations.keys()]).toEqual(['src', 'door', 'door/step'])
    expect(b.basis).toBe(a.basis)
  })
})

describe('the fingerprint', () => {
  const shapes: ShapeSpec[] = [{ ...src, x: 0 }, { id: 'other', role: 'source', x: 0, z: 300 }, { id: 'a', takes: 60, x: 300, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'b', x: 600 }]
  const lines = [flow('e1', 'src', 'a'), flow('e0', 'other', 'a'), flow('e2', 'a', 'b', { on: 'passed' })]
  const basis = (edit: (doc: ArchDocument) => void = () => {}): string => {
    const doc = factoryDoc(shapes, lines)
    edit(doc)
    return readFactory(doc).basis
  }

  it('is the same for the same factory', () => {
    expect(basis()).toBe(basis())
    expect(basis()).toMatch(/^f1-[0-9a-f]{16}$/)
  })

  it('does not change with where shapes stand, their looks or their names', () => {
    const same = basis()
    expect(basis((doc) => { doc.nodes.a.position = { x: 320, z: 40 } })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.label = 'Another name' })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.style.fill = '#ff0000'; doc.nodes.a.size.width = 300; doc.nodes.a.rotation = 30 })).toBe(same)
    expect(basis((doc) => { doc.edges.e1.style.dash = 'dotted'; doc.edges.e1.label = 'hello'; doc.edges.e1.routing = 'curved' })).toBe(same)
    expect(basis((doc) => { doc.name = 'Renamed'; doc.settings.background = '#000000'; doc.layers[0].visible = false })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, facts: { owner: 'Ada' } } })).toBe(same)
  })

  it('changes with everything a run depends on', () => {
    const same = basis()
    const changed = [
      basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, takes: 61 } }),
      basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, workers: 3 } }),
      basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, outcomes: { failed: 0.1, passed: 0.9 } } }),
      basis((doc) => { doc.edges.e2.factory = { ...doc.edges.e2.factory, on: 'failed' } }),
      basis((doc) => { doc.edges.e2.factory = { ...doc.edges.e2.factory, role: 'call' } }),
      basis((doc) => { delete doc.edges.e2 }),
      basis((doc) => { doc.factory = { scenarios: [], kinds: [], kept: [], office: { from: 8, to: 17, weekends: false } } }),
      // Where shapes stand counts only for the order of the entries.
      basis((doc) => { doc.nodes.other.position = { x: 0, z: -300 } }),
    ]
    for (const one of changed) expect(one).not.toBe(same)
    expect(new Set(changed).size).toBe(changed.length)
  })

  it('counts the zones only when something has a budget', () => {
    const zoned = (budget: number, x: number): string =>
      readFactory(factoryDoc([src, { id: 'zone', kind: 'zone', x: 300, z: 0, width: 200, depth: 200 }, { id: 'a', x, z: 0, takes: 5 }, { id: 'cap', role: 'none', budget, x: 300, z: 50 }], [flow('e1', 'src', 'a')])).basis
    expect(zoned(0, 300)).toBe(zoned(0, 900))
    expect(zoned(10, 300)).not.toBe(zoned(10, 900))
  })
})

describe('the problems', () => {
  it('a factory with nothing wrong has none', () => {
    const graph = factory(
      [src, { id: 'a', takes: 10, laps: 3, outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'b' }, { id: 'pool', workers: 2 }, { id: 'tool' }],
      [flow('e1', 'src', 'a'), flow('e2', 'a', 'b', { on: 'passed' }), flow('e3', 'a', 'a', { on: 'failed' }), flow('e4', 'a', 'b', { on: 'gaveUp' }), { id: 'u', from: 'a', to: 'pool', role: 'uses' }, { id: 'c', from: 'a', to: 'tool', role: 'call', carries: 'tool-call' }],
    )
    expect(graph.problems).toEqual([])
  })

  it('noSource: nothing starts work, and nothing can stand in', () => {
    // Each of the two only answers the other's call: neither takes work first.
    const graph = factory([{ id: 'a' }, { id: 'b' }], [{ id: 'c1', from: 'a', to: 'b', role: 'call' }, { id: 'c2', from: 'b', to: 'a', role: 'call' }])
    expect(graph.entries).toEqual([])
    const found = graph.problems.find((problem) => problem.code === 'noSource')
    expect(found).toEqual({ level: 'warning', code: 'noSource', at: { node: 'a' }, say: 'Nothing starts work here: add a trigger, or make one shape a source.' })
    // Nothing enters, so a run of it is empty, and says nothing went wrong on the way.
    expect(simulate(graph, scenario()).items).toEqual([])
  })

  it('unreached: no work can get to this shape', () => {
    const graph = factory([src, { id: 'a' }, { id: 'island', label: 'Island' }, { id: 'tool' }], [flow('e1', 'src', 'a'), { id: 'c', from: 'island', to: 'tool', role: 'call', carries: 'tool-call' }])
    expect(graph.problems.filter((problem) => problem.code === 'unreached').map((problem) => [problem.level, problem.at, problem.say])).toEqual([
      ['warning', { node: 'island' }, 'No work can get to Island: draw a hand-off or a call into it, or make it a source.'],
      ['warning', { node: 'tool' }, 'No work can get to tool: draw a hand-off or a call into it, or make it a source.'],
    ])
  })

  it('badEndsHere: a bad outcome of this shape has no way on', () => {
    const graph = factory([src, { id: 'ci', outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'end' }], [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end')])
    expect(graph.problems).toEqual([
      { level: 'warning', code: 'badEndsHere', at: { node: 'ci' }, say: 'Work that ends as "failed" at ci has no way on: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.', outcome: 'failed' },
    ])
    // A bad answer travels back to whoever asked: the place it ends at is the shape that called.
    const asked = factory([src, { id: 'agent' }, { id: 'guard', outcomes: { allowed: 0.9, denied: 0.1 } }], [flow('e1', 'src', 'agent'), { id: 'c', from: 'agent', to: 'guard', role: 'call', carries: 'tool-call' }])
    expect(asked.problems.map((problem) => [problem.code, problem.at, problem.outcome])).toEqual([['badEndsHere', { node: 'agent' }, 'denied']])
  })

  it('outcomeNeverGiven: a connector asks for an outcome its shape never gives', () => {
    const graph = factory([src, { id: 'ci', outcomes: { passed: 1 } }, { id: 'end' }], [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end', { on: 'approved' })])
    expect(graph.problems).toEqual([
      { level: 'warning', code: 'outcomeNeverGiven', at: { edge: 'e2' }, say: 'This connector waits for the outcome "approved", which ci never gives. Add that outcome to the shape, or change what the connector asks for.', outcome: 'approved', involves: { nodes: ['ci', 'end'], edges: ['e2'] } },
    ])
  })

  it('loopWithoutLimit: work can come back here for ever', () => {
    const shapes = (laps: number): ShapeSpec[] => [src, { id: 'agent', laps, label: 'Agent' }, { id: 'ci', outcomes: { failed: 1 } }]
    const lines = [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'ci'), flow('e3', 'ci', 'agent', { on: 'failed' })]
    expect(factory(shapes(0), lines).problems).toEqual([
      { level: 'warning', code: 'loopWithoutLimit', at: { node: 'agent' }, say: 'Work can come back to Agent for ever: give the shape a number of laps.', involves: { nodes: ['agent', 'ci'], edges: ['e2', 'e3'] } },
    ])
    expect(codes(factory(shapes(3), lines).problems)).toEqual(['badEndsHere'])
  })

  it('joinWithoutSplit: a join with nothing to join', () => {
    const graph = factory([src, { id: 'a' }, { id: 'join', joins: true }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'join')])
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at])).toEqual([['warning', 'joinWithoutSplit', { node: 'join' }]])
    const split = factory([{ ...src, sends: 'all' }, { id: 'a' }, { id: 'b' }, { id: 'join', joins: true }], [flow('s1', 'src', 'a'), flow('s2', 'src', 'b'), flow('e2', 'a', 'join'), flow('e3', 'b', 'join')])
    expect(split.problems).toEqual([])
  })

  it('callIntoNothing: a call into a shape that takes no part, or a waiting place nobody serves', () => {
    const graph = factory(
      [src, { id: 'a' }, { id: 'note', role: 'none' }, { id: 'inbox', role: 'wait' }],
      [flow('e1', 'src', 'a'), { id: 'c1', from: 'a', to: 'note', role: 'call' }, { id: 'c2', from: 'a', to: 'inbox', role: 'call' }],
    )
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at])).toEqual([
      ['error', 'callIntoNothing', { edge: 'c2' }],
      ['error', 'callIntoNothing', { edge: 'c1' }],
    ])
    // Such a call is not made: the run goes on without it.
    expect(simulate(graph, scenario()).items.map((item) => [item.call, item.fate])).toEqual([
      [false, 'done'],
      [true, 'done'],
    ])
  })

  it('usesWithoutUnits: what is used has no limit, so it is never short', () => {
    const graph = factory([src, { id: 'a' }, { id: 'pool', workers: 0 }], [flow('e1', 'src', 'a'), { id: 'u', from: 'a', to: 'pool', role: 'uses' }])
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at])).toEqual([['warning', 'usesWithoutUnits', { edge: 'u' }]])
  })

  it('innerWithoutEntry: a diagram inside with no way in', () => {
    // Every shape inside only answers a call: none of them takes the work first.
    const inner = { shapes: [{ id: 'x' }, { id: 'y' }] as ShapeSpec[], connectors: [{ id: 'i1', from: 'x', to: 'y', role: 'call' as const }, { id: 'i2', from: 'y', to: 'x', role: 'call' as const }] }
    const graph = readFactory(factoryDoc([src, { id: 'door', inside: 'in', takes: 7 }], [flow('e1', 'src', 'door')], { in: inner }))
    expect(graph.problems.filter((problem) => problem.code === 'innerWithoutEntry').map((problem) => [problem.level, problem.at])).toEqual([['error', { node: 'door' }]])
    // The shape then works as a plain shape.
    expect(graph.stations.get('door')?.inner).toBeUndefined()
    expect(simulate(graph, scenario()).ended).toBe(7)
  })

  it('every problem has a title, and its sentence says what to do', () => {
    const all: ProblemCode[] = ['noSource', 'unreached', 'badEndsHere', 'outcomeNeverGiven', 'loopWithoutLimit', 'joinWithoutSplit', 'callIntoNothing', 'usesWithoutUnits', 'stepCannotHappen', 'stepWithoutConnector', 'innerWithoutEntry', 'namesNothing', 'sourceGoesNowhere', 'insideNamesNothing', 'tooMuchInside']
    expect(Object.keys(PROBLEM_TITLES).sort()).toEqual([...all].sort())
    for (const title of Object.values(PROBLEM_TITLES)) expect(title).not.toMatch(/station|link|queue/i)
  })
})

describe('checkScenario', () => {
  const graph = () => factory([src, { id: 'a', takes: 10 }, { id: 'b' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'b')])

  it('a scenario that fits the drawing has no problems', () => {
    expect(checkScenario(graph(), scenario())).toEqual([])
    expect(checkScenario(graph(), scenario({ starts: [{ at: { node: 'a' }, when: 0 }], steps: [{ id: '1', hops: [{ edge: 'e2' }], say: 'On.' }] }))).toEqual([])
  })

  it('a start at a shape that is gone', () => {
    const problems = checkScenario(graph(), scenario({ starts: [{ at: { node: 'gone' }, when: 0 }] }))
    // Core 11, row 6: it names what is not there, which is not the same as a drawing with no source.
    expect(problems).toEqual([{ level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'This scenario starts work at a shape that is not in the diagram any more: choose where the work starts.' }])
    // The run does not fall over: nothing is sent, and it says so.
    const run = simulate(graph(), scenario({ starts: [{ at: { node: 'gone' }, when: 5 }] }))
    expect(run.items).toEqual([])
    expect(run.marks).toEqual([{ time: 5, kind: 'problem', say: 'This scenario starts work at a shape that is not in the diagram: nothing was sent.' }])
  })

  it('a scenario that names what is not there does not stop a run', () => {
    const run = simulate(
      graph(),
      scenario({
        changes: [{ target: { node: 'gone' }, set: { workers: 3 } }, { target: { edge: 'gone' }, set: { share: 2 } }, { target: { concept: 'nothing' }, set: { takes: 1 } }],
        steps: [{ id: '1', hops: [{ edge: 'e1' }], say: 'In.' }, { id: '2', hops: [{ edge: 'gone' }], say: 'Lost.' }, { id: '3', hops: [{ edge: 'e2' }], say: 'On.' }],
        expects: [{ measure: 'done', at: { node: 'gone' }, is: 'over', value: 0 }],
      }),
    )
    expect(run.items[0].fate).toBe('done')
    expect(run.checks).toEqual([{ check: { measure: 'done', at: { node: 'gone' }, is: 'over', value: 0 }, value: null, passed: null }])
  })
})

/* ------------------------------------------------------------------ the specification's corrections (3.2, 4.8) */

interface Drawn {
  id: string
  concept?: string
  label?: string
  x?: number
  z?: number
  layer?: string
  factory?: Partial<NodeFactory>
  inside?: string
}
interface Line {
  id: string
  from: string
  to: string
  factory?: Partial<EdgeFactory>
}

/** Shapes and connectors as a person draws them: a concept and a place, and nothing stored but what the test says. */
function draw(into: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: string, shapes: readonly Drawn[], lines: readonly Line[]): void {
  shapes.forEach((spec, index) => {
    const node = createNode({ concept: spec.concept, kind: spec.concept ? undefined : 'roundedBox', layerId: spec.layer ?? layerId, id: spec.id, label: spec.label ?? spec.id, x: spec.x ?? index * 240, z: spec.z ?? 0 })
    if (spec.factory) node.factory = spec.factory
    if (spec.inside) node.explodesTo = spec.inside
    into.nodes[spec.id] = node
  })
  for (const spec of lines) {
    const edge = createEdge({ id: spec.id, source: spec.from, target: spec.to })
    if (spec.factory) edge.factory = spec.factory
    into.edges[spec.id] = edge
  }
}

function drawing(shapes: readonly Drawn[], lines: readonly Line[], inner: Record<string, { shapes: readonly Drawn[]; lines: readonly Line[] }> = {}): ArchDocument {
  const doc = createDocument('A drawing')
  draw(doc, doc.groundLayerId, shapes, lines)
  const diagrams: Record<string, SubDiagram> = {}
  for (const [id, content] of Object.entries(inner)) {
    const sub: SubDiagram = { id, name: `Inside ${id}`, layers: [{ ...doc.layers[0], id: `${id}-layer` }], groundLayerId: `${id}-layer`, nodes: {}, edges: {}, views: [] }
    draw(sub, sub.groundLayerId, content.shapes, content.lines)
    diagrams[id] = sub
  }
  if (Object.keys(diagrams).length > 0) doc.diagrams = diagrams
  return doc
}

const brief = (problems: ReadonlyArray<{ level: string; code: string; at: object }>): string[] =>
  problems.map((problem) => `${problem.level} ${problem.code} ${'node' in problem.at ? (problem.at as { node: string }).node : 'edge' in problem.at ? (problem.at as { edge: string }).edge : 'scenario'}`)

describe('3.2 a: a source by default that no hand-off leaves', () => {
  it('test 7 (4.8): it sends nothing and is not an entry; the graph has one sourceGoesNowhere, a hint, and no unreached for it', () => {
    const graph = readFactory(
      drawing(
        [{ id: 'chat', concept: 'chat-message' }, { id: 'product', concept: 'product-person', label: 'Product', z: 400 }, { id: 'agent', concept: 'ephemeral-agent' }, { id: 'note', concept: 'boundary' }],
        // Product's only connector is a relation: it leads to a shape that takes no part.
        [{ id: 'e1', from: 'chat', to: 'agent' }, { id: 'r', from: 'product', to: 'note' }],
      ),
    )
    expect(graph.stations.get('product')?.role).toBe('source')
    expect(graph.entries).toEqual(['chat'])
    expect(graph.problems).toEqual([
      { level: 'hint', code: 'sourceGoesNowhere', at: { node: 'product' }, say: 'Product starts work, but no hand-off leads on from it, so it sends nothing. Draw a hand-off from it to the shape that takes its work, or leave it out of runs.' },
    ])
    // A day of it: everything that entered came from the chat.
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 8 * 3600 } }))
    expect(run.items.length).toBeGreaterThan(1)
    expect(new Set(run.items.filter((item) => item.parent === null).map((item) => run.spans.find((span) => span.item === item.id)?.at))).toEqual(new Set(['chat']))
  })

  it('a source whose role somebody stored stays an entry, and nothing is said of it', () => {
    const graph = readFactory(drawing([{ id: 'chat', concept: 'chat-message' }, { id: 'product', concept: 'product-person', z: 400, factory: { role: 'source' } }, { id: 'agent', concept: 'ephemeral-agent' }], [{ id: 'e1', from: 'chat', to: 'agent' }]))
    expect(graph.entries).toEqual(['chat', 'product'])
    expect(graph.problems).toEqual([])
  })

  it('it never stands in as the start: the first shape that can take the work does, and with none nothing starts work', () => {
    const graph = readFactory(drawing([{ id: 'product', concept: 'product-person' }, { id: 'chief', concept: 'chief-of-staff', label: 'Chief of staff' }, { id: 'coder', concept: 'ephemeral-agent' }], [{ id: 'e1', from: 'chief', to: 'coder' }]))
    expect(graph.entries).toEqual(['chief'])
    expect(graph.stations.get('chief')).toMatchObject({ role: 'source', every: 600 })
    expect(brief(graph.problems)).toEqual(['warning noSource chief', 'hint sourceGoesNowhere product'])
    // Alone in the drawing it starts nothing, and a run of it is empty.
    const alone = readFactory(drawing([{ id: 'product', concept: 'product-person' }], []))
    expect(alone.entries).toEqual([])
    expect(brief(alone.problems)).toEqual(['warning noSource product', 'hint sourceGoesNowhere product'])
    expect(simulate(alone, scenario({ load: 'stream', clock: { lasts: 8 * 3600 } })).items).toEqual([])
  })

  it('the same inside a shape: it is no way in, the next shape that can take the work is, and the hint names the inner diagram', () => {
    const inner = { shapes: [{ id: 'timer', concept: 'schedule', label: 'Timer' }, { id: 'build', concept: 'code-step' }, { id: 'test', concept: 'code-step' }], lines: [{ id: 'i1', from: 'build', to: 'test' }] }
    const graph = readFactory(drawing([{ id: 'chat', concept: 'chat-message' }, { id: 'door', concept: 'ci-pipeline', inside: 'in' }], [{ id: 'e1', from: 'chat', to: 'door' }], { in: inner }))
    expect(graph.stations.get('door')?.inner).toEqual({ entries: ['door/build'] })
    expect(graph.problems.filter((problem) => problem.code !== 'badEndsHere')).toEqual([
      { level: 'hint', code: 'sourceGoesNowhere', at: { node: 'timer', diagram: 'in' }, say: 'Timer starts work, but no hand-off leads on from it, so it sends nothing. Draw a hand-off from it to the shape that takes its work, or leave it out of runs.' },
    ])
    // With nothing inside but such a source the shape works as a plain shape, and only the hint is said.
    const only = readFactory(drawing([{ id: 'chat', concept: 'chat-message' }, { id: 'door', concept: 'code-step', inside: 'in' }], [{ id: 'e1', from: 'chat', to: 'door' }], { in: { shapes: [{ id: 'timer', concept: 'schedule' }], lines: [] } }))
    expect(only.stations.get('door')?.inner).toBeUndefined()
    expect(brief(only.problems)).toEqual(['hint sourceGoesNowhere timer'])
  })
})

describe('a connector from a shape to itself that says nothing', () => {
  const shapes: Drawn[] = [{ id: 'chat', concept: 'chat-message' }, { id: 'agent', concept: 'ephemeral-agent' }, { id: 'tests', concept: 'code-step', label: 'Tests' }, { id: 'merge', concept: 'code-step', label: 'Merge' }]
  const lines: Line[] = [{ id: 'e1', from: 'chat', to: 'agent' }, { id: 'e2', from: 'agent', to: 'tests' }, { id: 'e3', from: 'tests', to: 'merge' }]
  const waysOf = (doc: ArchDocument) => [...readFactory(doc).links.values()].filter((link) => link.id !== 'loop').map((link) => [link.id, link.from, link.to, link.role])

  it('is a relation: the drawing has the ways, the start and the findings it had without it', () => {
    const plain = drawing(shapes, lines)
    const looped = drawing(shapes, [...lines, { id: 'loop', from: 'tests', to: 'tests' }])
    expect(readFactory(looped).links.get('loop')).toMatchObject({ from: 'tests', to: 'tests', role: 'link' })
    expect(waysOf(looped)).toEqual(waysOf(plain))
    expect(readFactory(looped).entries).toEqual(readFactory(plain).entries)
    expect(readFactory(looped).problems).toEqual(readFactory(plain).problems)
  })

  it('nothing travels round it: a day of the drawing is the day it was without it, visit for visit', () => {
    const day = scenario({ load: 'stream', clock: { lasts: 8 * 3600 } })
    const plain = simulate(readFactory(drawing(shapes, lines)), day)
    const looped = simulate(readFactory(drawing(shapes, [...lines, { id: 'loop', from: 'tests', to: 'tests' }])), day)
    expect(plain.items.length).toBeGreaterThan(1)
    expect(looped.items).toEqual(plain.items)
    expect(looped.spans).toEqual(plain.spans)
  })

  it('made a hand-off by hand it is a lap with its bound, as before: one piece of work comes to its shape three times and the fourth arrival gives up', () => {
    const graph = readFactory(drawing(shapes.slice(0, 3), [...lines.slice(0, 2), { id: 'loop', from: 'tests', to: 'tests', factory: { role: 'flow' } }]))
    expect(graph.links.get('loop')).toMatchObject({ from: 'tests', to: 'tests', role: 'flow' })
    expect(brief(graph.problems)).toContain('warning loopWithoutLimit tests')
    const run = simulate(graph, scenario())
    expect(run.stopped).toBe('finished')
    expect(run.spans.filter((span) => span.at === 'tests' && span.kind === 'work')).toHaveLength(SINGLE_LAPS)
    expect(run.marks.map((mark) => mark.say)).toEqual(['The work came to Tests a fourth time and gave up: give Tests a number of laps, or the loop a way out.'])
  })

  it('made a call by hand on a shape that works on one thing at a time, a run of one piece of work ends: it stalled, with two pieces of work in it', () => {
    const graph = readFactory(drawing(shapes, [...lines, { id: 'loop', from: 'agent', to: 'agent', factory: { role: 'call' } }]))
    expect(graph.links.get('loop')).toMatchObject({ from: 'agent', to: 'agent', role: 'call' })
    const run = simulate(graph, scenario())
    expect(run.stopped).toBe('stalled')
    expect(run.items).toHaveLength(2)
  })
})

describe('a shape that is only ever called never stands in as the start', () => {
  it('an agent and a model with a connector each way, the roles stored: the agent is the entry, and one piece of work ends', () => {
    const graph = readFactory(
      drawing(
        // The model is first in reading order: by the old rule it stood in, because only a call arrives at it.
        [{ id: 'model', concept: 'bedrock', x: 0 }, { id: 'agent', concept: 'ephemeral-agent', x: 240 }],
        [{ id: 'ask', from: 'agent', to: 'model', factory: { role: 'call' } }, { id: 'answer', from: 'model', to: 'agent', factory: { role: 'flow' } }],
      ),
    )
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent'])
    const run = simulate(graph, scenario())
    expect(run.items.filter((item) => item.parent === null).map((item) => item.fate)).toEqual(['done'])
  })

  it('a user and an agent with a connector each way: the user is the entry, and the way straight back is not a call into nothing', () => {
    const stored = readFactory(
      drawing([{ id: 'user', concept: 'user' }, { id: 'agent', concept: 'ephemeral-agent' }], [{ id: 'ask', from: 'user', to: 'agent', factory: { role: 'flow' } }, { id: 'answer', from: 'agent', to: 'user', factory: { role: 'call' } }]),
    )
    expect(stored.entries).toEqual(['user'])
    expect(stored.problems).toEqual([])
    // With nothing stored the connectors read the same way (`src/model/factory.ts`).
    const drawn = readFactory(drawing([{ id: 'user', concept: 'user' }, { id: 'agent', concept: 'ephemeral-agent' }], [{ id: 'ask', from: 'user', to: 'agent' }, { id: 'answer', from: 'agent', to: 'user' }]))
    expect([...drawn.links.values()].map((link) => [link.id, link.role])).toEqual([['ask', 'flow'], ['answer', 'call']])
    expect(drawn.entries).toEqual(['user'])
    expect(drawn.problems).toEqual([])
    // And one piece of work ends: the agent's call is answered by the user, who starts nothing with it.
    const lead = simulate(drawn, scenario())
    expect(lead.items.filter((item) => item.parent === null).map((item) => item.fate)).toEqual(['done'])
    expect(lead.items.filter((item) => item.call).map((item) => item.fate)).toEqual(['done'])
    // Nor is any other call into a shape that starts work: the call is worked and answered, and the run ends.
    const other = factory([src, { id: 'a' }, { id: 'timer', role: 'source' }, { id: 'b' }], [flow('e1', 'src', 'a'), flow('e2', 'timer', 'b'), { id: 'c', from: 'a', to: 'timer', role: 'call' }])
    expect(other.problems).toEqual([])
    expect(simulate(other, scenario()).items.map((item) => [item.call, item.fate])).toEqual([[false, 'done'], [true, 'done']])
  })

  it('a user who can say no and an agent with a connector each way: what the user rejects ends the agent’s visit, and that is worth fixing at the agent', () => {
    // The same drawing as a person makes it in Build, with nothing stored but the user’s two outcomes.
    const pair = (more: Drawn[] = [], lines: Line[] = []): ReturnType<typeof readFactory> =>
      readFactory(
        drawing(
          [{ id: 'user', concept: 'user', label: 'User', factory: { outcomes: { approved: 0.5, rejected: 0.5 } } }, { id: 'agent', concept: 'ephemeral-agent', label: 'Agent' }, ...more],
          [{ id: 'ask', from: 'user', to: 'agent' }, { id: 'answer', from: 'agent', to: 'user' }, ...lines],
        ),
      )
    const graph = pair()
    expect([...graph.links.values()].map((link) => [link.id, link.role])).toEqual([['ask', 'flow'], ['answer', 'call']])
    expect(graph.entries).toEqual(['user'])
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at, problem.outcome])).toEqual([['warning', 'badEndsHere', { node: 'agent' }, 'rejected']])
    // That is what a run does: of forty requests some end at the agent, failed, as rejected; none ends at the user.
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'user' }, when: 0, count: 40 }], clock: { lasts: 8 * 3600 } }))
    const failed = run.items.filter((item) => item.parent === null && item.fate === 'failed')
    expect(failed.length).toBeGreaterThan(0)
    expect(new Set(failed.map((item) => item.outcome))).toEqual(new Set(['rejected']))
    expect(new Set(failed.map((item) => run.spans.filter((span) => span.item === item.id && span.kind === 'work').at(-1)?.at))).toEqual(new Set(['agent']))
    // With a way on for what was rejected nothing is said.
    const taken = pair([{ id: 'redo', x: 480 }], [{ id: 'on', from: 'agent', to: 'redo', factory: { role: 'flow', on: 'rejected' } }])
    expect([...taken.links.values()].map((link) => [link.id, link.role])).toEqual([['ask', 'flow'], ['answer', 'call'], ['on', 'flow']])
    expect(taken.problems).toEqual([])
  })

  it('an agent and a model with a connector each way, nothing stored: the agent is the entry, and one piece of work ends', () => {
    const graph = readFactory(drawing([{ id: 'model', concept: 'bedrock', x: 0 }, { id: 'agent', concept: 'ephemeral-agent', x: 240 }], [{ id: 'ask', from: 'agent', to: 'model' }, { id: 'answer', from: 'model', to: 'agent' }]))
    expect([...graph.links.values()].map((link) => [link.id, link.role])).toEqual([['ask', 'call'], ['answer', 'flow']])
    expect(graph.entries).toEqual(['agent'])
    expect(simulate(graph, scenario()).items.filter((item) => item.parent === null).map((item) => item.fate)).toEqual(['done'])
  })

  it('a reviewer behind an inbox that is only called does not stand in either: the shape that asks does', () => {
    const graph = factory(
      [{ id: 'reviewer', by: 'person', x: 0 }, { id: 'inbox', role: 'wait', x: 240 }, { id: 'asker', x: 480 }],
      [{ id: 'c', from: 'asker', to: 'inbox', role: 'call' }, flow('e', 'inbox', 'reviewer')],
    )
    expect(graph.entries).toEqual(['asker'])
  })

  it('nor does a shape that is only ever used: a computer and the agent that uses it start at the agent, and the agent is reached', () => {
    // The computer is first in reading order: by the old rule it stood in, and no work could get to the agent.
    const shapes: Drawn[] = [{ id: 'computer', concept: 'computer', x: 0 }, { id: 'agent', concept: 'ephemeral-agent', x: 240 }, { id: 'pr', concept: 'pull-request', x: 480 }]
    const graph = readFactory(drawing(shapes, [{ id: 'u', from: 'agent', to: 'computer' }, { id: 'e', from: 'agent', to: 'pr' }]))
    expect([...graph.links.values()].map((link) => [link.id, link.role])).toEqual([['u', 'uses'], ['e', 'flow']])
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent'])
    // The work is at the agent and then at the pull request (a unit of the computer the agent holds meanwhile is a span of its own).
    expect(simulate(graph, scenario()).spans.filter((span) => span.kind === 'work' && span.via === undefined).map((span) => span.at)).toEqual(['agent', 'pr'])
    // The same with the use stored on a connector between two shapes of no concept.
    const stored = factory([{ id: 'pool', workers: 2, x: 0 }, { id: 'a', x: 240 }, { id: 'b', x: 480 }], [{ id: 'u', from: 'a', to: 'pool', role: 'uses' }, flow('e', 'a', 'b')])
    expect(stored.entries).toEqual(['a'])
    // A shape that is used and that a hand-off brings work to is no start either way; one that nothing arrives at still is.
    const handed = factory([{ id: 'first', x: 0 }, { id: 'pool', workers: 2, x: 240 }, { id: 'a', x: 480 }], [flow('e1', 'first', 'pool'), { id: 'u', from: 'a', to: 'pool', role: 'uses' }])
    expect(handed.entries).toEqual(['first'])
  })

  it('a hand-off from a shape that work stands at is still an arrival: of two shapes in a circle the first as the drawing is read stands in, never the tool one of them calls', () => {
    const graph = factory([{ id: 'tool', x: 0 }, { id: 'b', x: 200 }, { id: 'a', x: 400 }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'a'), { id: 'c', from: 'a', to: 'tool', role: 'call' }])
    expect(graph.entries).toEqual(['b'])
  })

  it('the way straight back from a shape that only answers is no arrival where another shape is read first: the agent takes the work, not the pull request it hands on to', () => {
    // The pull request is read before both and a hand-off arrives at it; the model's answer is all that arrives at the agent.
    const graph = factory([{ id: 'pr', x: 0 }, { id: 'model', x: 200 }, { id: 'agent', x: 400 }], [{ id: 'ask', from: 'agent', to: 'model', role: 'call' }, flow('answer', 'model', 'agent'), flow('e', 'agent', 'pr')])
    expect(graph.entries).toEqual(['agent'])
  })
})

describe('3.2 e: the reading order of the entries', () => {
  const triggers = (shapes: readonly Drawn[], edit: (doc: ArchDocument) => void = () => {}): { doc: ArchDocument; entries: readonly string[] } => {
    const doc = drawing([...shapes, { id: 'work', concept: 'ephemeral-agent', x: 2000, z: 2000 }], shapes.map((shape) => ({ id: `e-${shape.id}`, from: shape.id, to: 'work' })))
    edit(doc)
    return { doc, entries: readFactory(doc).entries }
  }

  it('rows of 200 units from north to south, each from west to east, ties by id', () => {
    const { entries } = triggers([
      { id: 'd', concept: 'webhook', x: 0, z: 200 },
      { id: 'c', concept: 'webhook', x: 500, z: 0 },
      { id: 'b', concept: 'webhook', x: 100, z: 199 },
      { id: 'a2', concept: 'webhook', x: 300, z: 60 },
      { id: 'a1', concept: 'webhook', x: 300, z: 60 },
    ])
    // The first row begins at z 0 and holds what is less than 200 south of it: b (x 100), a1 and a2 (x 300, by id), c (x 500). Then d.
    expect(entries).toEqual(['b', 'a1', 'a2', 'c', 'd'])
  })

  it('a row begins at the northernmost shape not yet read, so moving the whole drawing changes nothing', () => {
    const shapes: Drawn[] = [{ id: 'a', concept: 'webhook', x: 0, z: 150 }, { id: 'b', concept: 'webhook', x: -300, z: 340 }, { id: 'c', concept: 'webhook', x: 600, z: 360 }]
    const here = triggers(shapes)
    expect(here.entries).toEqual(['b', 'a', 'c'])
    const moved = triggers(shapes.map((shape) => ({ ...shape, x: (shape.x ?? 0) + 777, z: (shape.z ?? 0) - 12_345 })))
    expect(moved.entries).toEqual(here.entries)
    expect(readFactory(moved.doc).basis).toBe(readFactory(here.doc).basis)
  })

  it('the layers from the top one down: a trigger on the top layer is read before one further north on the ground', () => {
    const shapes: Drawn[] = [{ id: 'ground', concept: 'webhook', x: 0, z: -500 }, { id: 'top', concept: 'webhook', x: 0, z: 500, layer: 'upper' }, { id: 'lost', concept: 'webhook', x: -900, z: -900, layer: 'gone' }]
    const { entries, doc } = triggers(shapes, (doc) => { doc.layers.push({ ...doc.layers[0], id: 'upper', name: 'Upper' }) })
    // A shape on a layer the diagram does not have comes last.
    expect(entries).toEqual(['top', 'ground', 'lost'])
    // The lead starts at the first of them.
    expect(simulate(readFactory(doc), scenario()).spans[0].at).toBe('top')
  })

  it('an inner diagram is read by its own layers', () => {
    const inner = { shapes: [{ id: 'south', concept: 'webhook', x: 0, z: 300 }, { id: 'north', concept: 'webhook', x: 500, z: 0 }, { id: 'step', concept: 'code-step', x: 900 }], lines: [{ id: 'i1', from: 'south', to: 'step' }, { id: 'i2', from: 'north', to: 'step' }] }
    const graph = readFactory(drawing([{ id: 'chat', concept: 'chat-message' }, { id: 'door', concept: 'code-step', inside: 'in' }], [{ id: 'e1', from: 'chat', to: 'door' }], { in: inner }))
    expect(graph.stations.get('door')?.inner?.entries).toEqual(['door/north', 'door/south'])
  })

  it('is the order Build reads in, on the drawings made before AI factory, and none of their entries leads nowhere', () => {
    const old = ['ai-software-factory', 'workflow-3d', 'dev-workflow', 'whiteboard-workflow'].map((id) => [id, loadSample(id)] as const)
    const files = ['dev-workflow', 'kitchen', 'tiny'].map((name) => [`old/${name}`, parseDocument(JSON.parse(readFileSync(`src/persistence/testing/old/${name}.arch3d.json`, 'utf8'))).doc] as const)
    for (const [name, doc] of [...old, ...files]) {
      expect(doc, name).not.toBeNull()
      if (!doc) continue
      const graph = readFactory(doc)
      const starts = [...graph.stations.values()].filter((station) => station.parent === null && graph.entries.includes(station.id))
      expect(graph.entries, name).toEqual(readingOrder(doc, starts).map((station) => station.id))
      expect(graph.entries.length, name).toBeGreaterThan(0)
      for (const id of graph.entries) expect(graph.stations.get(id)?.flows.length, `${name}: ${id}`).toBeGreaterThan(0)
      // And every shape, not only the starts: the two orders are one.
      const all = [...graph.stations.values()].filter((station) => station.parent === null)
      const ranked = readingOrder(doc, all).map((station) => station.id)
      const mine = [...graph.entries]
      expect(ranked.filter((id) => mine.includes(id)), name).toEqual(mine)
    }
  })

  it('"AI software factory": Product, whose only connector is a relation, is no entry any more and says so once', () => {
    const doc = loadSample('ai-software-factory')
    expect(doc).not.toBeNull()
    if (!doc) return
    const graph = readFactory(doc)
    expect(graph.entries.map((id) => graph.stations.get(id)?.label)).toEqual(['Chat message', 'Webhook', 'Schedule'])
    expect(graph.problems.filter((problem) => problem.code === 'sourceGoesNowhere').map((problem) => [problem.level, problem.at])).toEqual([['hint', { node: 'n_product' }]])
    expect(graph.problems.some((problem) => problem.code === 'unreached' && 'node' in problem.at && problem.at.node === 'n_product')).toBe(false)
  })
})

describe('4.8: the basis', () => {
  const shapes: ShapeSpec[] = [src, { id: 'a', takes: 60, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'b' }]
  const lines = [flow('e1', 'src', 'a'), flow('e2', 'a', 'b', { on: 'passed' }), flow('e3', 'a', 'src', { on: 'failed' })]
  const basis = (edit: (doc: ArchDocument) => void = () => {}): string => {
    const doc = factoryDoc(shapes, lines)
    edit(doc)
    return readFactory(doc).basis
  }

  it('changes with flaws, catches and only, each by itself', () => {
    const same = basis()
    const changed = [
      basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, flaws: 0.2 } }),
      basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, catches: 0.5 } }),
      basis((doc) => { doc.nodes.b.factory = { ...doc.nodes.b.factory, catches: 0.5 } }),
      basis((doc) => { doc.edges.e2.factory = { ...doc.edges.e2.factory, only: 'pull-request' } }),
      basis((doc) => { doc.edges.e2.factory = { ...doc.edges.e2.factory, only: 'task' } }),
    ]
    for (const one of changed) expect(one).not.toBe(same)
    expect(new Set(changed).size).toBe(changed.length)
  })

  it('has the version of the engine in it: the fingerprint is of a text that begins with ENGINE_VERSION', () => {
    expect(ENGINE_VERSION).toBe(2)
    const graph = readFactory(factoryDoc([{ id: 'only', role: 'source' }], []))
    const station = graph.stations.get('only') as Station
    const row = [
      station.id, station.role, station.by, station.workers, station.takes, station.varies, station.hours, station.holds, station.patience, station.gathers, station.joins, Object.entries(station.outcomes),
      station.sends, station.laps, station.makes, station.every, station.cost, station.costPerHour, station.tokens, station.fails, station.resumes, station.budget, 0, 0, station.flaws, station.catches, 0, 0,
    ]
    const text = (version: number): string => JSON.stringify([version, [row], [], ['only'], [9, 17, false]])
    expect(graph.basis).toBe(`f1-${fingerprintOf(text(ENGINE_VERSION))}`)
    expect(graph.basis).not.toBe(`f1-${fingerprintOf(text(ENGINE_VERSION - 1))}`)
  })

  it('changes with a shape’s concept, which a scenario’s change can name: the same numbers, another run', () => {
    // Every number of `a` is stored, so its concept changes nothing but what the shape is called by.
    const reviewers = scenario({ changes: [{ target: { concept: 'reviewer' }, set: { takes: 600 } }] })
    const plain = factoryDoc(shapes, lines)
    const named = factoryDoc(shapes, lines)
    named.nodes.a.concept = 'reviewer'
    const [one, other] = [readFactory(plain), readFactory(named)]
    expect({ ...other.stations.get('a'), concept: undefined, family: undefined }).toEqual({ ...one.stations.get('a'), concept: undefined, family: undefined })
    expect([simulate(one, reviewers).ended, simulate(other, reviewers).ended]).toEqual([60, 600])
    expect(other.basis).not.toBe(one.basis)
  })

  it('changes with the diagram a shape is in, which a scenario names its shapes by', () => {
    const inside = { shapes: [{ id: 'step', takes: 5 }] as ShapeSpec[], connectors: [] }
    const door = (to: string): string => readFactory(factoryDoc([src, { id: 'door', inside: to }], [flow('e1', 'src', 'door')], { one: inside, two: inside })).basis
    expect(door('one')).toBe(door('one'))
    expect(door('two')).not.toBe(door('one'))
  })

  it('a label, a look, a position and a fact still do not change it; nor do the words of a scenario, which it never reads', () => {
    const same = basis()
    expect(basis((doc) => { doc.nodes.a.label = 'Another name'; doc.edges.e2.label = 'when it passed' })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.style.fill = '#ff0000'; doc.edges.e1.style.dash = 'dotted' })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.position = { x: 205, z: 30 }; doc.nodes.b.position = { x: 900, z: -20 } })).toBe(same)
    expect(basis((doc) => { doc.nodes.a.factory = { ...doc.nodes.a.factory, facts: { owner: 'Ada', 'intended.badEndsHere': 'yes' } } })).toBe(same)
    expect(basis((doc) => { doc.factory = { scenarios: [scenario({ id: 'told', name: 'A name', about: 'About', whatIfs: [{ id: 'w', name: 'What if', about: 'Why', changes: [] }] })], kinds: [], kept: [], office: { from: 9, to: 17, weekends: false } } })).toBe(same)
  })

  it('a call drawn into a shape that takes no part is told from a relation: what will not run is remembered by the basis (5.5)', () => {
    // 8.5's own example, drawn with concepts: Coding agent calls Sandbox, which takes no part. Nothing travels along
    // the connector whatever it is, so only the list of what is wrong tells the drawings apart.
    const drawn = (role?: EdgeFactory['role'], to = 'sandbox'): ArchDocument =>
      drawing(
        [{ id: 'chat', concept: 'chat-message' }, { id: 'agent', concept: 'ephemeral-agent' }, { id: 'sandbox', concept: 'boundary' }, { id: 'other', concept: 'boundary', z: 300 }],
        [{ id: 'e1', from: 'chat', to: 'agent' }, { id: 'c', from: 'agent', to, ...(role ? { factory: { role } } : {}) }],
      )
    const [relation, call, other] = [readFactory(drawn()), readFactory(drawn('call')), readFactory(drawn('call', 'other'))]
    expect([relation.links.get('c')?.role, call.links.get('c')?.role]).toEqual(['link', 'link'])
    expect(brief(relation.problems)).toEqual([])
    expect(brief(call.problems)).toEqual(['error callIntoNothing c'])
    expect(call.basis).not.toBe(relation.basis)
    // "Make it a relation" stores the role: the drawing is again what it was before the call, and its row goes.
    expect(readFactory(drawn('link')).basis).toBe(relation.basis)
    // The same call into another shape that takes no part is another finding: it names that shape.
    expect(brief(other.problems)).toEqual(['error callIntoNothing c'])
    expect(new Set([relation.basis, call.basis, other.basis]).size).toBe(3)
    // A hand-off or a use stored on that connector carries nothing and nothing is said of it: the relation's basis.
    expect([readFactory(drawn('flow')).basis, readFactory(drawn('uses')).basis]).toEqual([relation.basis, relation.basis])
    // And a run is the same run with the call and without it.
    const record = (graph: ReturnType<typeof readFactory>): string => JSON.stringify(simulate(graph, scenario()).spans)
    expect(record(call)).toBe(record(relation))
  })

  it('the shape that stands in as the start is told from the same shape made a source: it works on what it starts, so they are two runs', () => {
    const line = (more: Partial<ShapeSpec>): ArchDocument => factoryDoc([{ id: 'agent', by: 'agent', takes: 600, cost: 1, ...more }, { id: 'pr' }], [flow('e', 'agent', 'pr')])
    const [standsIn, made] = [readFactory(line({})), readFactory(line({ role: 'source', every: 600, makes: 'task' }))]
    // Every number of the two shapes is the same: one of them is a source because somebody said so.
    expect(standsIn.stations.get('agent')).toEqual(made.stations.get('agent'))
    expect([standsIn.entries, made.entries]).toEqual([['agent'], ['agent']])
    expect([codes(standsIn.problems), codes(made.problems)]).toEqual([['noSource'], []])
    const lead = (graph: ReturnType<typeof readFactory>): Array<number | null> => simulate(graph, scenario()).items.map((item) => item.ended)
    expect([lead(standsIn), lead(made)]).toEqual([[600], [0]])
    expect(standsIn.basis).not.toBe(made.basis)
  })

  it('drawings that share a basis are one drawing to a run and to the list of what is wrong with it: 600 variants of one drawing', () => {
    // One drawing with a little of everything, and variants of it with one to three things stored otherwise: a
    // shape's role or limits, a connector's role, what it asks for or where it leads. Many of them change nothing a
    // run reads (a connector at a shape that takes no part, a role stored as it was read): those share a basis, and
    // must then share the problems (names and places apart, which the basis never held) and the lead's record.
    const base = (): ArchDocument =>
      factoryDoc(
        [
          { id: 'start', role: 'source', by: 'system' },
          { id: 'agent', by: 'agent', takes: 60, outcomes: { passed: 0.7, failed: 0.3 } },
          { id: 'line', role: 'wait' },
          { id: 'review', by: 'person', takes: 30 },
          { id: 'tool', takes: 5, z: 300 },
          { id: 'pool', workers: 2, z: 300 },
          { id: 'note', role: 'none', z: 300 },
          { id: 'frame', role: 'none', z: 600 },
          { id: 'door', inside: 'in', z: 600 },
        ],
        [
          flow('f1', 'start', 'agent'), flow('f2', 'agent', 'line', { on: 'passed' }), flow('f3', 'line', 'review'), flow('f4', 'review', 'door'),
          { id: 'c1', from: 'agent', to: 'tool', role: 'call' }, { id: 'u1', from: 'agent', to: 'pool', role: 'uses' },
          { id: 'r1', from: 'agent', to: 'note', role: 'link' }, { id: 'r2', from: 'note', to: 'frame', role: 'link' }, { id: 'r3', from: 'review', to: 'frame', role: 'link' },
        ],
        { in: { shapes: [{ id: 'x', takes: 10 }, { id: 'y', role: 'none' }], connectors: [{ id: 'ix', from: 'x', to: 'y', role: 'link' }] } },
      )
    let state = 20261123
    const next = (): number => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0), state / 4294967296)
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
    const edits: Array<(doc: ArchDocument) => void> = [
      (doc) => { const node = pick(Object.values(doc.nodes)); node.factory = { ...node.factory, role: pick(['source', 'work', 'wait', 'none'] as const) } },
      (doc) => { const edge = pick(Object.values(doc.edges)); edge.factory = { ...edge.factory, role: pick(['flow', 'call', 'uses', 'link'] as const) } },
      (doc) => { const edge = pick(Object.values(doc.edges)); edge.target = { ...edge.target, nodeId: pick(Object.keys(doc.nodes)) } },
      (doc) => { const edge = pick(Object.values(doc.edges)); edge.factory = { ...edge.factory, on: pick(['', 'passed', 'failed', 'gaveUp']) } },
      (doc) => { const node = pick(Object.values(doc.nodes)); node.factory = { ...node.factory, ...pick([{ laps: 2 }, { patience: 30 }, { holds: 1 }, { joins: true }, { sends: 'all' as const }, { workers: 0 }, { outcomes: { approved: 0.5, rejected: 0.5 } }, { every: 600, makes: 'task' }]) } },
      (doc) => { const inner = doc.diagrams?.in; if (inner) { const edge = inner.edges.ix; edge.factory = { ...edge.factory, role: pick(['flow', 'call', 'uses', 'link'] as const) } } },
    ]
    const said = new Map<string, { what: string; docs: Set<string> }>()
    let shared = 0
    for (let i = 0; i < 600; i++) {
      const doc = base()
      for (let n = 1 + Math.floor(next() * 3); n > 0; n--) pick(edits)(doc)
      const graph = readFactory(doc)
      const run = simulate(graph, scenario(), { limits: { spans: 4000, items: 2000 } })
      const what = JSON.stringify([graph.problems.map((p) => [p.level, p.code, p.at, p.outcome ?? '', p.involves ?? 0]), run.spans, run.items])
      const text = JSON.stringify([doc.nodes, doc.edges, doc.diagrams])
      const known = said.get(graph.basis)
      if (!known) said.set(graph.basis, { what, docs: new Set([text]) })
      else {
        expect(what, `variant ${i} shares the basis ${graph.basis} with another drawing`).toBe(known.what)
        if (!known.docs.has(text)) shared++
        known.docs.add(text)
      }
    }
    // The sweep is not empty-handed: many drawings that are stored differently do share a basis, and many bases are met.
    expect(shared).toBeGreaterThan(50)
    expect(said.size).toBeGreaterThan(100)
  })
})

describe('5.5: what reading a drawing may cost', () => {
  it('readFactory asks for the shapes of a drawing of 100 under twenty times each', () => {
    const shapes: Drawn[] = []
    const lines: Line[] = []
    const concepts = ['ephemeral-agent', 'pull-request', 'ci-pipeline', 'reviewer', 'code-step', 'inbox', 'evaluator', 'llm-gateway', 'computer', 'long-term-memory']
    for (let i = 0; i < 100; i++) {
      shapes.push({ id: `n${i}`, concept: i % 25 === 0 ? 'new-ticket' : concepts[i % concepts.length], x: (i % 10) * 240, z: Math.floor(i / 10) * 240 })
      if (i % 25 !== 0) lines.push({ id: `e${i}`, from: `n${i - 1}`, to: `n${i}` })
      if (i % 7 === 3) lines.push({ id: `b${i}`, from: `n${i}`, to: `n${i - 2}`, factory: { on: 'failed' } })
    }
    const doc = drawing(shapes, lines)
    expect(readFactory(doc).stations.size).toBe(100)
    // A copy that nobody has read, its shapes behind a counter: an ask of one shape counts 1, a walk of them all 100.
    const fresh = structuredClone(doc)
    let asks = 0
    readFactory({ ...fresh, nodes: countingShapes(fresh.nodes, (shapes) => void (asks += shapes)) })
    expect(asks).toBeLessThan(20 * 100)
  })
})

describe('7.4 H: "A line to finish", drawn with concepts and nothing stored but what its connectors ask for', () => {
  const line = (agent: Partial<NodeFactory> | undefined = undefined): ArchDocument =>
    drawing(
      [
        { id: 'ticket', concept: 'new-ticket', label: 'New ticket', x: 0 },
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent', x: 240, factory: agent },
        { id: 'pr', concept: 'pull-request', label: 'Pull request', x: 480 },
        { id: 'ci', concept: 'ci-pipeline', label: 'CI pipeline', x: 720 },
        { id: 'reviewer', concept: 'reviewer', label: 'Reviewer', x: 960 },
        { id: 'main', concept: 'source-control', label: 'Main branch', x: 1200 },
        { id: 'staging', concept: 'staging', label: 'Staging', x: 1440 },
        { id: 'production', concept: 'production', label: 'Production', x: 1680 },
        { id: 'computers', concept: 'computer', label: 'Cloud computers', x: 240, z: 240 },
        { id: 'gateway', concept: 'llm-gateway', label: 'LLM gateway', x: 480, z: 240 },
        { id: 'bedrock', concept: 'bedrock', label: 'Bedrock', x: 720, z: 240 },
      ],
      [
        { id: 'e1', from: 'ticket', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'pr' },
        { id: 'e3', from: 'pr', to: 'ci' },
        { id: 'e4', from: 'ci', to: 'reviewer', factory: { on: 'passed' } },
        { id: 'e5', from: 'reviewer', to: 'main', factory: { on: 'approved' } },
        { id: 'e6', from: 'reviewer', to: 'agent', factory: { on: 'changed' } },
        { id: 'e7', from: 'staging', to: 'production' },
        { id: 'u', from: 'agent', to: 'computers' },
        { id: 'c1', from: 'agent', to: 'gateway', factory: { times: 8 } },
        { id: 'c2', from: 'gateway', to: 'bedrock' },
      ],
    )

  it('reads as the specification draws it: seven hand-offs, two calls, one use', () => {
    const graph = readFactory(line())
    const roles = (role: string): string[] => [...graph.links.values()].filter((link) => link.role === role).map((link) => link.id)
    expect(roles('flow')).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7'])
    expect(roles('call')).toEqual(['c1', 'c2'])
    expect(roles('uses')).toEqual(['u'])
    expect(graph.entries).toEqual(['ticket'])
  })

  it('has exactly its three things to fix: the loop, what CI fails, and the two shapes nothing leads to', () => {
    const graph = readFactory(line())
    expect(graph.problems).toEqual([
      {
        level: 'warning', code: 'badEndsHere', at: { node: 'ci' }, outcome: 'failed',
        say: 'Work that ends as "failed" at CI pipeline has no way on: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.',
      },
      { level: 'warning', code: 'unreached', at: { node: 'staging' }, say: 'No work can get to Staging: draw a hand-off or a call into it, or make it a source.', involves: { nodes: ['staging', 'production'], edges: ['e7'] } },
      { level: 'warning', code: 'unreached', at: { node: 'production' }, say: 'No work can get to Production: draw a hand-off or a call into it, or make it a source.', involves: { nodes: ['production'], edges: [] } },
      {
        level: 'warning', code: 'loopWithoutLimit', at: { node: 'agent' }, say: 'Work can come back to Coding agent for ever: give the shape a number of laps.',
        // Coding agent, Pull request, CI pipeline and Reviewer, in the order work goes round, and the hand-offs between them.
        involves: { nodes: ['agent', 'pr', 'ci', 'reviewer'], edges: ['e2', 'e3', 'e4', 'e6'] },
      },
    ])
  })

  it('with three laps at Coding agent the loop is gone and one thing is new: what it gave up on has no way on', () => {
    const graph = readFactory(line({ laps: 3 }))
    expect(graph.problems.map((problem) => [problem.level, problem.code, problem.at, problem.outcome])).toEqual([
      ['warning', 'badEndsHere', { node: 'agent' }, 'gaveUp'],
      ['warning', 'badEndsHere', { node: 'ci' }, 'failed'],
      ['warning', 'unreached', { node: 'staging' }, undefined],
      ['warning', 'unreached', { node: 'production' }, undefined],
    ])
  })

  it('the loop is named from its first shape as the drawing is read, whatever order the shapes were made in', () => {
    const doc = line()
    // The same drawing with its shapes in another order in the file.
    doc.nodes = Object.fromEntries(Object.entries(doc.nodes).reverse())
    const loop = readFactory(doc).problems.find((problem) => problem.code === 'loopWithoutLimit')
    expect(loop?.at).toEqual({ node: 'agent' })
    expect(loop?.involves).toEqual({ nodes: ['agent', 'pr', 'ci', 'reviewer'], edges: ['e2', 'e3', 'e4', 'e6'] })
  })
})

describe('a case met in use: a line of four steps inside CI pipeline on "Ticket to merged pull request"', () => {
  /** The example as it ships, with Build, Lint, Unit tests and Integration tests in a line inside CI pipeline. */
  const withInside = (): ArchDocument => {
    const doc = loadSample('ticket-to-pull-request') as ArchDocument
    const sub: SubDiagram = { id: 'g1', name: 'Inside CI pipeline', layers: [{ ...doc.layers[0], id: 'g1-layer' }], groundLayerId: 'g1-layer', nodes: {}, edges: {}, views: [] }
    draw(
      sub,
      sub.groundLayerId,
      [{ id: 'build', concept: 'code-step', label: 'Build' }, { id: 'lint', concept: 'code-step', label: 'Lint' }, { id: 'unit', concept: 'unit-tests', label: 'Unit tests' }, { id: 'integration', concept: 'unit-tests', label: 'Integration tests' }],
      [{ id: 'i1', from: 'build', to: 'lint' }, { id: 'i2', from: 'lint', to: 'unit' }, { id: 'i3', from: 'unit', to: 'integration' }],
    )
    doc.diagrams = { ...doc.diagrams, g1: sub }
    doc.nodes.n_ci.explodesTo = 'g1'
    return doc
  }

  it('nothing is worth fixing: what fails inside comes out of CI pipeline as failed and leaves by its own way back', () => {
    const doc = withInside()
    const graph = readFactory(doc)
    expect(graph.stations.get('n_ci')?.inner).toEqual({ entries: ['n_ci/build'] })
    // The tests inside can fail, and nothing inside takes what failed.
    expect(Object.keys(graph.stations.get('n_ci/unit')?.outcomes ?? {})).toContain('failed')
    expect(graph.stations.get('n_ci/unit')?.flows.map((id) => graph.links.get(id)?.on)).toEqual([''])
    expect(graph.problems).toEqual([])
    // As the example ships, with nothing inside, it has nothing to fix either.
    expect(readFactory(loadSample('ticket-to-pull-request') as ArchDocument).problems).toEqual([])
  })

  it('with CI pipeline’s way back taken out it is said once, of CI pipeline, and of no shape inside it', () => {
    const doc = withInside()
    const back = Object.values(doc.edges).filter((edge) => edge.source.nodeId === 'n_ci' && edge.factory?.on === 'failed')
    expect(back.length).toBe(1)
    delete doc.edges[back[0].id]
    const found = readFactory(doc).problems.filter((problem) => problem.code === 'badEndsHere')
    expect(found.map((problem) => [problem.level, problem.at, problem.outcome])).toEqual([['warning', { node: 'n_ci' }, 'failed']])
    expect(found[0].say).toBe(
      'Work that ends as "failed" in the diagram inside CI pipeline comes out of CI pipeline that way, and has no way on from there: it would end here, failed. Draw a hand-off for that outcome, or leave it when that is what you mean.',
    )
  })
})

describe('a way back to the first shape does not take the way in away', () => {
  it('the owner’s CI pipeline with failed work sent back to Build: Build is still the way in, and a run goes through all four inner shapes', () => {
    const doc = loadSample('ticket-to-pull-request') as ArchDocument
    const sub: SubDiagram = { id: 'g1', name: 'Inside CI pipeline', layers: [{ ...doc.layers[0], id: 'g1-layer' }], groundLayerId: 'g1-layer', nodes: {}, edges: {}, views: [] }
    draw(
      sub,
      sub.groundLayerId,
      [{ id: 'build', concept: 'code-step', label: 'Build' }, { id: 'lint', concept: 'code-step', label: 'Lint' }, { id: 'unit', concept: 'unit-tests', label: 'Unit tests' }, { id: 'integration', concept: 'unit-tests', label: 'Integration tests' }],
      [{ id: 'i1', from: 'build', to: 'lint' }, { id: 'i2', from: 'lint', to: 'unit' }, { id: 'i3', from: 'unit', to: 'integration', factory: { on: 'passed' } }, { id: 'back', from: 'unit', to: 'build', factory: { on: 'failed' } }],
    )
    doc.diagrams = { ...doc.diagrams, g1: sub }
    doc.nodes.n_ci.explodesTo = 'g1'
    const graph = readFactory(doc)
    // A hand-off arrives at every shape inside: the first of them as the diagram is read takes the work.
    expect(graph.stations.get('n_ci')?.inner).toEqual({ entries: ['n_ci/build'] })
    expect(graph.problems.filter((problem) => problem.code === 'innerWithoutEntry' || problem.code === 'unreached')).toEqual([])
    // What is left to say is true of the drawing: nothing limits the laps of the way back.
    expect(brief(graph.problems)).toEqual(['warning loopWithoutLimit build'])
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 8 * 3600 } }))
    const inside = new Set(run.spans.filter((span) => span.kind === 'work' && span.at.startsWith('n_ci/')).map((span) => span.at))
    expect(inside).toEqual(new Set(['n_ci/build', 'n_ci/lint', 'n_ci/unit', 'n_ci/integration']))
  })

  it('"Ticket to merged pull request" with its trigger deleted: Coding agent stands in, not the reviewer on the top layer', () => {
    const doc = loadSample('ticket-to-pull-request') as ArchDocument
    for (const edge of Object.values(doc.edges)) if (edge.source.nodeId === 'n_new_ticket' || edge.target.nodeId === 'n_new_ticket') delete doc.edges[edge.id]
    delete doc.nodes.n_new_ticket
    const graph = readFactory(doc)
    // Every hand-off that arrives at the agent brings work back (failed, changed, gave up): none of them is an arrival.
    const back = [...graph.links.values()].filter((link) => link.role === 'flow' && link.to === 'n_agent').map((link) => link.on)
    expect(back.length).toBeGreaterThan(0)
    for (const on of back) expect(['failed', 'changed', 'rejected', 'gaveUp']).toContain(on)
    expect(graph.entries).toEqual(['n_agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource n_agent'])
    // The lead starts at the agent and comes to the pull request and to CI.
    const places = simulate(graph, scenario()).spans.filter((span) => span.kind === 'work' && span.via === undefined).map((span) => span.at)
    expect(places[0]).toBe('n_agent')
    expect(places).toEqual(expect.arrayContaining(['n_pull_request', 'n_ci']))
  })

  it('the way in of an inner diagram is the head of its line wherever the shapes stand; a way back that asks for a warning counts as one too', () => {
    // Build is the easternmost shape here, and the only one that nothing but a way back arrives at.
    const inside = {
      shapes: [{ id: 'integration', x: 0, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'unit', x: 200, outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'lint', x: 400 }, { id: 'build', x: 600 }] as ShapeSpec[],
      connectors: [flow('i1', 'build', 'lint'), flow('i2', 'lint', 'unit'), flow('i3', 'unit', 'integration', { on: 'passed' }), flow('back', 'unit', 'build', { on: 'failed' }), flow('again', 'integration', 'build', { on: 'failed' })],
    }
    const graph = factory([src, { id: 'ci', inside: 'in' }, { id: 'end' }], [flow('e1', 'src', 'ci'), flow('e2', 'ci', 'end')], { in: inside })
    expect(graph.stations.get('ci')?.inner).toEqual({ entries: ['ci/build'] })
    // A reviewer who sends work back with changes: "changed" is a warning, and its hand-off a way back.
    const review = factory([{ id: 'reviewer', x: 0, outcomes: { approved: 0.8, changed: 0.2 } }, { id: 'agent', x: 200, laps: 3 }, { id: 'end', x: 400 }], [flow('e1', 'agent', 'reviewer'), flow('e2', 'reviewer', 'agent', { on: 'changed' }), flow('e3', 'reviewer', 'end', { on: 'approved' }), flow('e4', 'agent', 'end', { on: 'gaveUp' })])
    expect(review.entries).toEqual(['agent'])
    // A hand-off back that asks for nothing, or for a good outcome, is an arrival like any other: reading order decides.
    const plain = factory([{ id: 'reviewer', x: 0 }, { id: 'agent', x: 200, laps: 3 }, { id: 'end', x: 400 }], [flow('e1', 'agent', 'reviewer'), flow('e2', 'reviewer', 'agent'), flow('e4', 'agent', 'end', { on: 'gaveUp' })])
    expect(plain.entries).toEqual(['reviewer'])
  })

  it('a shape that only takes what failed or gave up is no head of a line, though it stands first as the drawing is read', () => {
    // The person is west of everything and takes what the agent gave up on; nothing leads back from the person.
    const shapes: ShapeSpec[] = [{ id: 'person', x: 0, by: 'person' }, { id: 'agent', x: 200, laps: 3 }, { id: 'ci', x: 400, outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'end', x: 600 }]
    const lines = [flow('e1', 'agent', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' }), flow('e4', 'agent', 'person', { on: 'gaveUp' })]
    // Nothing arrives at the agent: it takes the work first, as it always did.
    expect(factory(shapes, lines).entries).toEqual(['agent'])
    // With failed work sent back to the agent a hand-off arrives at every shape: the agent's is a way back, the person's is not.
    expect(factory(shapes, [...lines, flow('e3', 'ci', 'agent', { on: 'failed' })]).entries).toEqual(['agent'])
  })

  it('in a main diagram with no source: of shapes in a circle the first as the drawing is read stands in', () => {
    const circle = factory([{ id: 'b', x: 200 }, { id: 'a', x: 0, label: 'Agent' }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'a')])
    expect(circle.entries).toEqual(['a'])
    expect(circle.stations.get('a')).toMatchObject({ role: 'source', every: 600 })
    expect(circle.problems.map((problem) => [problem.level, problem.code, problem.at, problem.say.startsWith('Nothing starts work here, so Agent stands in as the start.')])).toEqual([
      ['warning', 'noSource', { node: 'a' }, true],
      ['warning', 'loopWithoutLimit', { node: 'a' }, false],
    ])
    // A line whose rework comes back to its first shape: that shape still stands in, as it did without the way back.
    const line = (back: ConnectorSpec[]): readonly string[] =>
      factory([{ id: 'agent', laps: 3 }, { id: 'ci', outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'end' }], [flow('e1', 'agent', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' }), flow('e4', 'agent', 'end', { on: 'gaveUp' }), ...back]).entries
    expect(line([])).toEqual(['agent'])
    expect(line([flow('e3', 'ci', 'agent', { on: 'failed' })])).toEqual(['agent'])
  })

  it('a shape that no hand-off arrives at still comes before one in a circle, and a hand-off from a shape to itself is no arrival', () => {
    // `first` is east of the circle and nothing arrives at it: it stands in, not the westernmost shape of the circle.
    const free = factory([{ id: 'a', x: 0 }, { id: 'b', x: 200 }, { id: 'first', x: 400 }], [flow('e1', 'a', 'b'), flow('e2', 'b', 'a'), flow('e3', 'first', 'a')])
    expect(free.entries).toEqual(['first'])
    // `retry` tries again by itself and hands on to `next`, which is west of it: `retry` takes the work first.
    const self = factory([{ id: 'next', x: 0 }, { id: 'retry', x: 200, laps: 3, outcomes: { passed: 0.5, failed: 0.5 } }], [flow('e1', 'retry', 'retry', { on: 'failed' }), flow('e2', 'retry', 'next', { on: 'passed' }), flow('e3', 'retry', 'next', { on: 'gaveUp' })])
    expect(self.entries).toEqual(['retry'])
  })

  it('a way back never moves the start: beside a second line that no hand-off arrives at, failed work sent back to the shape that stands in leaves it standing in', () => {
    // A line with no trigger (an agent, a pull request, CI) and, lower down, a second line that no hand-off arrives at.
    const shapes: ShapeSpec[] = [{ id: 'agent', by: 'agent', takes: 60 }, { id: 'pr' }, { id: 'ci', outcomes: { passed: 0.5, failed: 0.5 } }, { id: 'docs', by: 'agent', x: 0, z: 300 }, { id: 'wiki', x: 200, z: 300 }]
    const lines = [flow('e1', 'agent', 'pr'), flow('e2', 'pr', 'ci'), flow('e3', 'docs', 'wiki')]
    /** The shapes the lead is worked at, in the order it comes to them. */
    const visited = (graph: ReturnType<typeof factory>): string[] => [...new Set(simulate(graph, scenario()).spans.filter((span) => span.kind === 'work').map((span) => span.at))]
    const drawn = factory(shapes, lines)
    expect(drawn.entries).toEqual(['agent'])
    expect(brief(drawn.problems)).toEqual(['warning noSource agent', 'warning badEndsHere ci', 'warning unreached docs', 'warning unreached wiki'])
    expect(visited(drawn)).toEqual(['agent', 'pr', 'ci'])
    // "Failed work back to the agent", drawn by hand: the agent goes on standing in, and the lead still comes to it.
    const back = factory(shapes, [...lines, flow('back', 'ci', 'agent', { on: 'failed' })])
    expect(back.entries).toEqual(['agent'])
    expect(brief(back.problems)).toEqual(['warning noSource agent', 'warning unreached docs', 'warning unreached wiki', 'warning loopWithoutLimit agent'])
    expect(visited(back)).toEqual(['agent', 'pr', 'ci'])
    // A hand-off back that asks for nothing is an arrival like any other: then the line nothing arrives at takes the work.
    expect(factory(shapes, [...lines, flow('back', 'ci', 'agent')]).entries).toEqual(['docs'])
  })
})

describe('who takes the work first when no trigger is drawn (its nine cases; the fourth is the test "a way back never moves the start" above)', () => {
  // A line with no trigger: an agent, CI and the end in one row. What is drawn beside it stands a row above the
  // line, where the drawing is read first, or a row below it.
  const agent: ShapeSpec = { id: 'agent', by: 'agent', takes: 60, x: 0, z: 300 }
  const ci: ShapeSpec = { id: 'ci', x: 200, z: 300, outcomes: { passed: 0.8, failed: 0.2 } }
  const end: ShapeSpec = { id: 'end', x: 400, z: 300 }
  const line = [flow('e1', 'agent', 'ci'), flow('e2', 'ci', 'end', { on: 'passed' })]
  const fixerAbove: ShapeSpec = { id: 'fixer', by: 'agent', takes: 30, x: 200, z: 0 }
  const fixerBelow: ShapeSpec = { ...fixerAbove, z: 600 }
  /** The fixer's loop: what failed at CI goes to the fixer, and the fixer hands it back to CI. */
  const loop = [flow('f1', 'ci', 'fixer', { on: 'failed' }), flow('f2', 'fixer', 'ci')]
  /** The shapes the lead is worked at, in the order it comes to them. */
  const visited = (graph: ReturnType<typeof factory>): string[] => [...new Set(simulate(graph, scenario()).spans.filter((span) => span.kind === 'work').map((span) => span.at))]

  it('case 1: a fixer a row above the line takes failed work from CI and hands it back to CI: the agent takes the work, and the lead comes to it', () => {
    const graph = factory([fixerAbove, agent, ci, end], [...line, ...loop])
    // The fixer is read first (case 7) and only a way back arrives at it, but the agent's work comes to it and it never leads back to the agent.
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent', 'warning loopWithoutLimit fixer'])
    expect(visited(graph)).toEqual(['agent', 'ci', 'end'])
  })

  it('case 2: the same fixer a row below the line: the agent, as it was', () => {
    const graph = factory([agent, ci, end, fixerBelow], [...line, ...loop])
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent', 'warning loopWithoutLimit ci'])
    expect(visited(graph)).toEqual(['agent', 'ci', 'end'])
  })

  it('case 3: inside a shape, Build, Lint and Unit tests in a row and a fixer a row above that takes failed Unit tests back to Lint: Build is the way in', () => {
    const inside = {
      shapes: [{ id: 'fix', by: 'agent', x: 200, z: 0 }, { id: 'build', x: 0, z: 300 }, { id: 'lint', x: 200, z: 300 }, { id: 'unit', x: 400, z: 300, outcomes: { passed: 0.8, failed: 0.2 } }] as ShapeSpec[],
      connectors: [flow('i1', 'build', 'lint'), flow('i2', 'lint', 'unit'), flow('i3', 'unit', 'fix', { on: 'failed' }), flow('i4', 'fix', 'lint')],
    }
    const graph = factory([src, { id: 'pipeline', inside: 'in' }, { id: 'done' }], [flow('m1', 'src', 'pipeline'), flow('m2', 'pipeline', 'done')], { in: inside })
    expect(graph.stations.get('pipeline')?.inner).toEqual({ entries: ['pipeline/build'] })
    // Build is not "unreached", and no way in is missing: what is left to say is that nothing limits the fixer's laps.
    expect(brief(graph.problems)).toEqual(['warning loopWithoutLimit fix'])
    expect(visited(graph)).toEqual(['src', 'pipeline', 'pipeline/build', 'pipeline/lint', 'pipeline/unit', 'done'])
  })

  it('case 5: a person a row above takes what the agent gave up on and hands it to CI: the agent, before and after failed work from CI is sent back to the agent', () => {
    const person: ShapeSpec = { id: 'person', by: 'person', takes: 300, x: 0, z: 0 }
    const shapes = [person, { ...agent, laps: 3 }, ci, end]
    const lines = [...line, flow('g1', 'agent', 'person', { on: 'gaveUp' }), flow('g2', 'person', 'ci')]
    const before = factory(shapes, lines)
    expect(before.entries).toEqual(['agent'])
    expect(brief(before.problems)).toEqual(['warning noSource agent', 'warning badEndsHere ci'])
    expect(visited(before)).toEqual(['agent', 'ci', 'end'])
    // The way back to the agent makes no way back of the person's hand-off: the person is not where the agent's
    // work came from because CI, further on, sends what failed to the agent.
    const after = factory(shapes, [...lines, flow('back', 'ci', 'agent', { on: 'failed' })])
    expect(after.entries).toEqual(['agent'])
    expect(brief(after.problems)).toEqual(['warning noSource agent'])
    expect(visited(after)).toEqual(['agent', 'ci', 'end'])
  })

  it('case 6: the agent’s own rework comes back from the end of the line and a fixer a row above loops at CI: the agent, whose loop the fixer’s is inside', () => {
    const reviewed: ShapeSpec = { ...end, outcomes: { approved: 0.8, rejected: 0.2 } }
    const graph = factory([fixerAbove, { ...agent, laps: 3 }, ci, reviewed], [...line, ...loop, flow('r', 'end', 'agent', { on: 'rejected' }), flow('out', 'agent', 'end', { on: 'gaveUp' })])
    // Only ways back arrive at either, and each leads to the other: the fixer's rework turns back at CI, before the end of the line.
    expect(graph.entries).toEqual(['agent'])
    // The agent gives up after three laps, and it is on the one loop both ways back make: nothing else is said.
    expect(brief(graph.problems)).toEqual(['warning noSource agent'])
    expect(visited(graph)).toEqual(['agent', 'ci', 'end'])
    // The same the other way round, with the names changed over: where the other shape takes what the end of the line
    // rejects and the agent's rework turns back at CI, the agent's loop is the one inside. The other shape takes the
    // work though it stands a row below the line, where the drawing is read last.
    const outer = factory([{ ...agent, laps: 3 }, ci, reviewed, fixerBelow], [...line, flow('f1', 'end', 'fixer', { on: 'rejected' }), flow('f2', 'fixer', 'ci'), flow('r', 'ci', 'agent', { on: 'failed' }), flow('out', 'agent', 'end', { on: 'gaveUp' })])
    expect(outer.entries).toEqual(['fixer'])
  })

  it('case 7: the fixer above with only its way out drawn, no way back yet: two heads, and the first as the drawing is read takes the work, as it did', () => {
    const graph = factory([fixerAbove, agent, ci, end], [...line, flow('f2', 'fixer', 'ci')])
    expect(graph.entries).toEqual(['fixer'])
    expect(brief(graph.problems)).toEqual(['warning noSource fixer', 'warning unreached agent', 'warning badEndsHere ci'])
    // No way back is drawn, so nothing is passed over: below the line the same fixer leaves the start with the agent.
    expect(factory([agent, ci, end, fixerBelow], [...line, flow('f2', 'fixer', 'ci')]).entries).toEqual(['agent'])
  })

  it('case 8: a way back to the first shape inside a shape leaves it the way in, wherever it stands', () => {
    const inside = (x: [number, number, number]) => ({
      shapes: [{ id: 'build', x: x[0] }, { id: 'lint', x: x[1] }, { id: 'unit', x: x[2], outcomes: { passed: 0.8, failed: 0.2 } }] as ShapeSpec[],
      connectors: [flow('i1', 'build', 'lint'), flow('i2', 'lint', 'unit'), flow('back', 'unit', 'build', { on: 'failed' })],
    })
    // Build first as the diagram is read, and Build last: the loop is named from the shape that is read first.
    for (const [places, first] of [[[0, 200, 400], 'build'], [[400, 200, 0], 'unit']] as Array<[[number, number, number], string]>) {
      const graph = factory([src, { id: 'pipeline', inside: 'in' }, { id: 'done' }], [flow('m1', 'src', 'pipeline'), flow('m2', 'pipeline', 'done')], { in: inside(places) })
      expect(graph.stations.get('pipeline')?.inner).toEqual({ entries: ['pipeline/build'] })
      expect(brief(graph.problems)).toEqual([`warning loopWithoutLimit ${first}`])
    }
  })

  it('case 9: CI sends failed work to a fixer and rejected work to the agent: both come back from the same shape, nothing tells them apart, and the first as the drawing is read takes the work', () => {
    const judges: ShapeSpec = { ...ci, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    const lines = [...line, ...loop, flow('r', 'ci', 'agent', { on: 'rejected' })]
    expect(factory([fixerAbove, agent, judges, end], lines).entries).toEqual(['fixer'])
    expect(factory([agent, judges, end, fixerBelow], lines).entries).toEqual(['agent'])
  })

  it('a way back drawn somewhere never makes a way back of another connector: only hand-offs that go forward say where the work can have come from', () => {
    // Triage is read first and takes what CI rejects; it hands it on to the end, and never to CI again.
    const triage: ShapeSpec = { id: 'triage', by: 'person', x: 200, z: 0 }
    const judges: ShapeSpec = { ...ci, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    const lines = [...line, flow('t1', 'ci', 'triage', { on: 'rejected' }), flow('t2', 'triage', 'end')]
    expect(factory([triage, agent, judges, end], lines).entries).toEqual(['agent'])
    // With the end's failed work sent back to CI, triage can be followed round to CI, but only along that way back:
    // the hand-off into triage is still an arrival, and the agent goes on taking the work.
    const failing: ShapeSpec = { ...end, outcomes: { done: 0.8, failed: 0.2 } }
    expect(factory([triage, agent, judges, failing], [...lines, flow('again', 'end', 'ci', { on: 'failed' })]).entries).toEqual(['agent'])
  })

  it('a shape that no hand-off arrives at is never passed over, and one that another head leads to is, however many stand between them', () => {
    // Two fixers above the line, each with its loop at CI, and a second line below that nothing arrives at.
    const second: ShapeSpec = { id: 'second', by: 'agent', takes: 30, x: 400, z: 0 }
    const judges: ShapeSpec = { ...ci, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    const lines = [...line, ...loop, flow('s1', 'ci', 'second', { on: 'rejected' }), flow('s2', 'second', 'ci')]
    expect(factory([fixerAbove, second, agent, judges, end], lines).entries).toEqual(['agent'])
    // With the agent gone, the two fixers are all that could stand in, each leads to the other and both come back
    // from CI: the first as the drawing is read.
    expect(factory([fixerAbove, second, judges, end], lines.slice(1)).entries).toEqual(['fixer'])
    // A second line that joins nothing is a head like the agent, and no head leads to it: of the two the first as the drawing is read.
    const docs: ShapeSpec[] = [{ id: 'docs', by: 'agent', x: 0, z: 600 }, { id: 'wiki', x: 200, z: 600 }]
    expect(factory([fixerAbove, second, agent, judges, end, ...docs], [...lines, flow('d1', 'docs', 'wiki')]).entries).toEqual(['agent'])
    expect(factory([fixerAbove, second, { ...agent, z: 900 }, { ...judges, z: 900 }, { ...end, z: 900 }, ...docs], [...lines, flow('d1', 'docs', 'wiki')]).entries).toEqual(['docs'])
  })

  it('where a second line with a head of its own joins the line, failed work sent back to the first head makes that head the second line’s fixer: it is case 1 under other names', () => {
    // An agent, a pull request and CI in a row; lower down a docs agent that opens pull requests too.
    const shapes: ShapeSpec[] = [{ id: 'agent', by: 'agent', takes: 60 }, { id: 'pr' }, { id: 'ci', outcomes: { passed: 0.8, failed: 0.2 } }, { id: 'docs', by: 'agent', x: 0, z: 300 }]
    const lines = [flow('e1', 'agent', 'pr'), flow('e2', 'pr', 'ci'), flow('e3', 'docs', 'pr')]
    // No hand-off arrives at either agent: the first as the drawing is read.
    expect(factory(shapes, lines).entries).toEqual(['agent'])
    // With the way back, the docs agent's work comes to the agent and the agent never leads back to the docs agent.
    // The drawing is case 1 with "docs" for its agent and "agent" for its fixer, and nothing in it tells the two
    // apart: unlike the second line of the test "a way back never moves the start", which joins nothing, this one takes the start.
    expect(factory(shapes, [...lines, flow('back', 'ci', 'agent', { on: 'failed' })]).entries).toEqual(['docs'])
  })

  it('the first rule by itself: two shapes that send each other what went wrong have no way back between them, for nothing goes forward from either: a hand-off arrives at each, and a line read after them takes the work', () => {
    // `a` sends what failed to `b`, and `b` what it rejects to `a`: neither can have had the work first by going forward.
    const shapes: ShapeSpec[] = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 200, z: 0 }, { id: 'lone', x: 0, z: 300 }, { id: 'next', x: 200, z: 300 }]
    const lines = [flow('x', 'a', 'b', { on: 'failed' }), flow('y', 'b', 'a', { on: 'rejected' }), flow('z', 'lone', 'next')]
    // Were the way followed along every hand-off, each of the two would be come to by a way back, and `a` would take the work.
    expect(factory(shapes, lines).entries).toEqual(['lone'])
    // By themselves the two are shapes in a circle: the first as the drawing is read.
    expect(factory(shapes.slice(0, 2), lines.slice(0, 2)).entries).toEqual(['a'])
  })

  it('one hand-off that is no way back is an arrival, whatever way back arrives beside it: the shape could not stand in, and where that leaves none the first as the drawing is read takes the work', () => {
    // What fails at CI goes back to the agent, or to a person a row above who sends it on to the agent with
    // objections. The agent's work comes to the person only as what failed, never by going forward, so the
    // person's hand-off is no way back: it arrives at the agent, as CI's does at the person and the agent's at CI.
    const person: ShapeSpec = { id: 'person', by: 'person', takes: 300, x: 400, z: 0 }
    const lines = [...line, flow('back', 'ci', 'agent', { on: 'failed' }), flow('p1', 'ci', 'person', { on: 'failed' }), flow('p2', 'person', 'agent', { on: 'objected' })]
    expect(factory([person, agent, ci, end], lines).entries).toEqual(['person'])
    expect(factory([agent, ci, end, { ...person, z: 600 }], lines).entries).toEqual(['agent'])
    // Until the person hands it on, only the way back arrives at the agent, which takes the work wherever the person stands.
    expect(factory([person, agent, ci, end], lines.slice(0, -1)).entries).toEqual(['agent'])
  })

  it('nor could a shape stand in that work comes to by going forward, though a way back arrives at it too: of shapes in a circle with a way back inside it, the first as the drawing is read', () => {
    // A board hands a task to the agent, the agent hands it to CI, and CI hands what passed on to the board again;
    // what failed goes back to the agent. The way back is drawn first, the hand-off from the board after it.
    const board: ShapeSpec = { id: 'board', x: 0, z: 0 }
    const round = [flow('back', 'ci', 'agent', { on: 'failed' }), flow('b1', 'board', 'agent'), line[0], flow('b2', 'ci', 'board', { on: 'passed' })]
    expect(factory([board, agent, ci], round).entries).toEqual(['board'])
    expect(factory([agent, ci, { ...board, z: 600 }], round).entries).toEqual(['agent'])
  })

  it('the first half between two shapes that each have a way back: the agent’s rework comes back from Lint, and a fixer a row above loops at CI, further on: the agent’s work comes to the fixer, which never leads back to the agent, so the agent takes the work', () => {
    const lint: ShapeSpec = { id: 'lint', x: 100, z: 300, outcomes: { passed: 0.8, changed: 0.2 } }
    const graph = factory([fixerAbove, agent, lint, ci, end], [flow('l1', 'agent', 'lint'), flow('l2', 'lint', 'ci', { on: 'passed' }), line[1], flow('back', 'lint', 'agent', { on: 'changed' }), ...loop])
    // A way back arrives at the agent too, so it is not given at once as in case 1: the fixer is passed over for it
    // because the agent leads to the fixer, and from the fixer the way leads to CI and the end and never to the agent.
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent', 'warning loopWithoutLimit fixer', 'warning loopWithoutLimit agent'])
  })

  it('the second half’s "is, or leads forward to": CI sends what failed to a fixer a row above and to the agent, and a reviewer beside the line sends the agent’s work back as well: the fixer’s rework turns back where the agent’s does, and not the other way round, so the agent takes the work', () => {
    const review: ShapeSpec = { id: 'review', by: 'person', takes: 300, x: 0, z: 600, outcomes: { approved: 0.8, changed: 0.2 } }
    const lines = [...line, ...loop, flow('back', 'ci', 'agent', { on: 'failed' }), flow('r1', 'agent', 'review'), flow('r2', 'review', 'agent', { on: 'changed' })]
    const graph = factory([fixerAbove, agent, ci, end, review], lines)
    // CI, which sends work back to the fixer, IS a shape that sends work back to the agent, though it leads forward
    // to no such shape. The reviewer sends work back to the agent, and neither is CI nor leads forward to it.
    expect(graph.entries).toEqual(['agent'])
    expect(brief(graph.problems)).toEqual(['warning noSource agent', 'warning loopWithoutLimit fixer'])
    // Without the reviewer's way back both come back from CI alone, and nothing tells them apart (case 9).
    expect(factory([fixerAbove, agent, ci, end, review], lines.slice(0, -1)).entries).toEqual(['fixer'])
  })

  it('two that lead to each other with loops side by side, neither inside the other: neither is passed over, and the first of the two as the drawing is read takes the work', () => {
    // The agent hands to a reviewer, who sends it back with changes, and to CI; a fixer loops at CI; what CI rejects
    // goes to the reviewer, so each of the two leads to the other. The reviewer neither is CI nor leads forward to
    // it, nor CI to the reviewer. The reviewer is read before both, and a hand-off arrives at it.
    const review: ShapeSpec = { id: 'review', by: 'person', takes: 300, x: 0, z: 0, outcomes: { approved: 0.8, changed: 0.2 } }
    const judges: ShapeSpec = { ...ci, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    const lines = [...line, ...loop, flow('r1', 'agent', 'review'), flow('r2', 'review', 'agent', { on: 'changed' }), flow('x', 'ci', 'review', { on: 'rejected' })]
    expect(factory([review, agent, judges, end, fixerBelow], lines).entries).toEqual(['agent'])
    expect(factory([review, fixerAbove, agent, judges, end], lines).entries).toEqual(['fixer'])
  })

  it('"and not the other way round": case 9 with CI drawn a row above the two, where it is read before both: still the first of the two as the drawing is read, never CI', () => {
    const judges: ShapeSpec = { ...ci, z: 0, outcomes: { passed: 0.6, failed: 0.2, rejected: 0.2 } }
    const lines = [...line, ...loop, flow('r', 'ci', 'agent', { on: 'rejected' })]
    // Each one's rework comes back from where the other's does, so neither is passed over. Were both, none would
    // be left, and the first shape of all as the drawing is read would take the work: CI.
    expect(factory([judges, { ...end, z: 0 }, agent, { ...fixerAbove, z: 300 }], lines).entries).toEqual(['agent'])
    expect(factory([judges, { ...end, z: 0 }, { ...agent, x: 200 }, { ...fixerAbove, x: 0, z: 300 }], lines).entries).toEqual(['fixer'])
  })

  it('costs no more than 5.5 allows where sixty shapes could stand in: a line of forty with sixty fixers above it, read with a few walks for each of the sixty and never one for each pair of them, where each loops at its own shape of the line and where all sixty lead to each other', () => {
    /** A line of forty and sixty fixers above it: each takes what one shape of the line fails and hands it back there or, with `home`, to the head of the line. */
    const sixty = (home: boolean): ArchDocument => {
      const shapes: ShapeSpec[] = []
      const lines: ConnectorSpec[] = []
      for (let i = 0; i < 40; i++) {
        shapes.push({ id: `l${i}`, x: i * 240, z: 300, outcomes: { passed: 0.8, failed: 0.2 } })
        if (i > 0) lines.push(flow(`e${i}`, `l${i - 1}`, `l${i}`, { on: 'passed' }))
      }
      for (let f = 0; f < 60; f++) {
        const at = 1 + (f % 39)
        shapes.push({ id: `f${f}`, by: 'agent', x: f * 160, z: 0 })
        lines.push(flow(`t${f}`, `l${at}`, `f${f}`, { on: 'failed' }), flow(`r${f}`, `f${f}`, home ? 'l0' : `l${at}`))
      }
      return factoryDoc(shapes, lines)
    }
    // Each with its loop at one shape of the line, as in case 1: sixty shapes that only a way back arrives at, each
    // read before the head of the line and each passed over for it, by the one walk from the head.
    // Each handing what it took to the head of the line: a hand-off arrives at the head, so the sixty are all that
    // could stand in, each leads to every other, and their loops are compared one with another (about twice the
    // work). The one that takes what the last shape of the line fails is left, after the thirty-eight read before it.
    // A walk takes in a hundred shapes at the most. Where each loops at its own shape, one walk forward for each
    // of the sixty and one from the head; where all lead to each other, at the most four for each of the sixty:
    // forward, both ways round, and back from where its work returns. A walk for each pair would be 3,540 walks.
    const SHAPES = 100
    for (const [doc, first, walks] of [[sixty(false), 'l0', 61], [sixty(true), 'f38', 4 * 60]] as Array<[ArchDocument, string, number]>) {
      expect(readFactory(doc).entries).toEqual([first])
      const walked = shapesWalkedByRead(structuredClone(doc))
      expect(walked, `${first} takes the work`).toBeLessThan(walks * SHAPES)
    }
  })
})

describe('checkScenario: levels, what-ifs and what to light', () => {
  const graph = () => factory([src, { id: 'a', takes: 10 }, { id: 'b' }, { id: 'c' }, { id: 'note', role: 'none' }], [flow('e1', 'src', 'a'), flow('e2', 'a', 'b'), flow('e3', 'b', 'c'), { id: 'r', from: 'a', to: 'c', role: 'link' }])

  it('a start at a shape that takes no part, a change and an expectation that name nothing: each a warning', () => {
    const problems = checkScenario(
      graph(),
      scenario({
        starts: [{ at: { node: 'note' }, when: 0 }],
        changes: [{ target: { node: 'gone' }, set: { workers: 3 } }, { target: { edge: 'gone' }, set: { share: 2 } }, { target: { concept: 'nothing' }, set: { takes: 1 } }],
        expects: [{ measure: 'done', at: { node: 'gone' }, is: 'over', value: 0 }],
      }),
    )
    expect(problems.map((problem) => [problem.level, problem.code])).toEqual([['warning', 'noSource'], ['warning', 'namesNothing'], ['warning', 'namesNothing'], ['warning', 'namesNothing'], ['warning', 'namesNothing']])
  })

  it('a change of a what-if that names a shape or a connector that is not there is namesNothing, a warning that names the what-if', () => {
    const problems = checkScenario(
      graph(),
      scenario({
        whatIfs: [
          { id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'a' }, set: { workers: 2 } }, { target: { node: 'gone' }, set: { workers: 2 } }] },
          { id: 'w2', name: '', changes: [{ target: { edge: 'gone' }, set: { share: 2 } }, { target: { concept: 'nothing' }, set: { takes: 1 } }] },
        ],
      }),
    )
    expect(problems).toEqual([
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 2 of the what-if "A second reviewer" is to a shape that is not in the diagram any more: choose its shape again, or take the change out.' },
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 1 of what-if 2 of this scenario is to a connector that is not in the diagram any more: choose its connector again, or take the change out.' },
      { level: 'warning', code: 'namesNothing', at: { scenario: 's' }, say: 'Change 2 of what-if 2 of this scenario is to every shape of a concept the diagram has none of: choose a shape, or take the change out.' },
    ])
    // A what-if that names what is there says nothing.
    expect(checkScenario(graph(), scenario({ whatIfs: [{ id: 'w', name: 'More', changes: [{ target: { node: 'a' }, set: { workers: 2 } }] }] }))).toEqual([])
  })

  it('a step with no connector will not run; a step that cannot happen is worth fixing, and lights its connectors and the shape it would start at', () => {
    const problems = checkScenario(
      graph(),
      scenario({
        steps: [
          { id: '1', hops: [{ edge: 'e1' }], say: 'In.' },
          { id: '2', hops: [{ edge: 'e3' }], say: 'Too early: the work is at a.' },
          { id: '3', hops: [{ edge: 'gone' }], say: 'Lost.' },
          { id: '4', hops: [{ edge: 'r' }], say: 'Along a relation.' },
        ],
      }),
    )
    expect(problems.map((problem) => [problem.level, problem.code, problem.at, problem.involves])).toEqual([
      ['error', 'stepWithoutConnector', { scenario: 's', step: '3' }, undefined],
      ['error', 'stepWithoutConnector', { scenario: 's', step: '4' }, undefined],
      ['warning', 'stepCannotHappen', { scenario: 's', step: '2' }, { nodes: ['b'], edges: ['e3'] }],
    ])
  })
})

describe('what a sticky note is called in a run', () => {
  const called = (as: 'document' | 'plain'): string | undefined => {
    const doc = createDocument('Notes')
    const note = stickyNote(doc.groundLayerId, as)
    doc.nodes[note.id] = note
    return [...readFactory(doc).stations.values()].find((station) => station.nodeId === note.id)?.label
  }

  it('is its words on one line where it is a small document, and its text as typed where it is plain', () => {
    expect(called('document')).toBe(NOTE_WORDS)
    expect(called('plain')).toBe(NOTE_TYPED_ON_ONE_LINE)
  })
})
