import { describe, expect, it } from 'vitest'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC, resolveEdgeFactory } from './factory'
import { footprintBounds, rectsIntersect } from './geometry'
import { homeLoopsOf, putHomeLoop } from './homeLoop'
import { lostInsides } from './insideEnds'
import { applyMoveInto, moveIntoRefusal, planMoveInto, readyMoveInto } from './moveInto'
import type { MoveIntoHints, MoveIntoIds, MoveIntoPlan } from './moveInto'
import { NOTE_WORDS, stickyNote } from './testing/documentNote'
import { withSankeyOf } from './testing/sankeys'
import type { ArchDocument, ID, Scenario, SubDiagram } from './types'
import { applyUnwrap, planUnwrap, wayOutFor } from './unwrap'
import { LIMITS, parseDocument, serializeDocument } from './validate'

/** The move on a copy of the document's open diagram: the document after it, the plan and what it was carried out with. */
function moved(doc: ArchDocument, ids: readonly ID[], target: ID, hints: MoveIntoHints = {}): { next: ArchDocument; plan: MoveIntoPlan; ids: MoveIntoIds } {
  const ready = readyMoveInto(doc, ids, target, hints)
  if (!ready) throw new Error(`no plan: ${moveIntoRefusal(doc, doc, ids, target)}`)
  const next = structuredClone(doc)
  applyMoveInto(next, next, next.openDiagramId ?? null, ready.plan, ready.ids)
  return { next, ...ready }
}

const inside = (doc: ArchDocument, shape: ID): SubDiagram => doc.diagrams?.[doc.nodes[shape].explodesTo as ID] as SubDiagram

function readsBack(doc: ArchDocument): void {
  const read = parseDocument(serializeDocument(doc))
  expect(read.warnings).toEqual([])
  expect(read.repairs).toBe(0)
  expect(read.doc).toEqual(doc)
}

const scenario = (more: Partial<Scenario>): Scenario => ({ id: 's', name: 'Told', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, ...more })

/**
 * A yard: A → B → T → X on the ground layer, X → A, and T hands failed work back to A. A → B is bent. T holds
 * the diagram "g": First → Last on a layer named as the ground layer; First can end failed.
 */
function yard(): ArchDocument {
  const doc = createDocument('Yard')
  const ground = doc.groundLayerId
  const shape = (id: ID, label: string, x: number): void => {
    doc.nodes[id] = createNode({ id, concept: 'step', label, layerId: ground, x, z: 0, theme: 'classic' })
  }
  shape('a', 'A', 0)
  shape('b', 'B', 300)
  shape('t', 'T', 600)
  shape('x', 'X', 900)
  const link = (id: ID, source: ID, target: ID): void => {
    doc.edges[id] = createEdge({ id, source, target })
  }
  link('ab', 'a', 'b')
  doc.edges.ab.waypoints = [{ x: 140, z: -100 }]
  link('bt', 'b', 't')
  link('tx', 't', 'x')
  link('xa', 'x', 'a')
  doc.edges.xa.waypoints = [{ x: 460, z: 200 }]
  link('ta', 't', 'a')
  doc.edges.ta.factory = { on: 'failed' }
  const layer = createLayer(doc.layers[0].name, 0, 'gl')
  const first = createNode({ id: 'first', concept: 'step', label: 'First', layerId: 'gl', x: 0, z: 0, theme: 'classic' })
  first.factory = { outcomes: { done: 0.8, failed: 0.2 } }
  const last = createNode({ id: 'last', concept: 'step', label: 'Last', layerId: 'gl', x: 300, z: 0, theme: 'classic' })
  doc.diagrams = { g: { id: 'g', name: 'Inside T', layers: [layer], groundLayerId: 'gl', nodes: { first, last }, edges: { fl: createEdge({ id: 'fl', source: 'first', target: 'last' }) }, views: [] } }
  doc.nodes.t.explodesTo = 'g'
  return doc
}

describe('case A: a shape into a shape that has no diagram ("Pull request" into "CI pipeline")', () => {
  const doc = ticketToPullRequest('classic')
  const { next, plan } = moved(doc, ['n_pull_request'], 'n_ci')

  it('plans a diagram, one layer, the connector that crosses and the one that is removed, and counts the steps of the stories that named it', () => {
    expect(plan).toEqual({ target: 'n_ci', makes: true, going: ['n_pull_request'], between: [], crossing: ['e_agent_to_pull_request'], joined: [], gone: ['e_pull_request_to_ci'], shared: 0, forgot: 0, layersAdded: 1, crowded: 0, storySteps: 3, stalled: [{ edge: 'e_ci_to_reviewer_agent', on: 'passed' }, { edge: 'e_ci_to_agent', on: 'failed' }] })
    expect(planMoveInto(doc, doc, ['n_pull_request'], 'n_ci')).toEqual(plan)
  })

  it('makes the diagram, named after the shape, with one layer named as the shape\'s own was, the shape at its place', () => {
    const made = inside(next, 'n_ci')
    const own = doc.layers.find((layer) => layer.id === doc.nodes.n_pull_request.layerId)
    expect(made.name).toBe('Inside CI pipeline')
    expect(made.layers.map((layer) => [layer.name, layer.color, layer.visible, layer.locked])).toEqual([[own?.name, own?.color, true, false]])
    expect(made.groundLayerId).toBe(made.layers[0].id)
    expect(made.nodes.n_pull_request).toEqual({ ...doc.nodes.n_pull_request, layerId: made.layers[0].id })
    expect(next.nodes.n_pull_request).toBeUndefined()
    expect(next.nodes.n_ci).toEqual({ ...doc.nodes.n_ci, explodesTo: made.id })
  })

  it('ends the connector from the shape that stays at the target, under its id, saying the shape it had', () => {
    expect(next.edges.e_agent_to_pull_request).toEqual({ ...doc.edges.e_agent_to_pull_request, target: { nodeId: 'n_ci', side: 'w', inside: 'n_pull_request' } })
  })

  it('removes the connector between the two, and the stories lose that hop and keep their steps', () => {
    expect(next.edges.e_pull_request_to_ci).toBeUndefined()
    const hops = (of: ArchDocument): number => (of.factory?.scenarios ?? []).flatMap((one) => one.steps).filter((step) => step.hops.some((hop) => hop.edge === 'e_pull_request_to_ci')).length
    expect(hops(doc)).toBe(3)
    expect(hops(next)).toBe(0)
    expect(next.factory?.scenarios.map((one) => one.steps.length)).toEqual(doc.factory?.scenarios.map((one) => one.steps.length))
  })

  it('leaves a file that reads back with nothing repaired, and no end that lost what it said', () => {
    readsBack(next)
    expect(lostInsides(doc, next)).toEqual([])
  })

  describe('case B, after A: a shape into the diagram that is there ("Reviewer agent" into "CI pipeline")', () => {
    const second = moved(next, ['n_reviewer_agent'], 'n_ci')

    it('takes the connector that left the target inside, from the shape inside to the shape that came', () => {
      expect(second.plan.joined).toEqual([{ edge: 'e_ci_to_reviewer_agent', at: 'n_pull_request', name: 'Pull request' }])
      expect(second.plan.gone).toEqual([])
      const went = inside(second.next, 'n_ci').edges.e_ci_to_reviewer_agent
      expect(went.source).toEqual({ nodeId: 'n_pull_request', side: 'auto' })
      expect(went.target).toEqual(next.edges.e_ci_to_reviewer_agent.target)
      expect(went.factory).toEqual(next.edges.e_ci_to_reviewer_agent.factory)
      expect(second.next.edges.e_ci_to_reviewer_agent).toBeUndefined()
    })

    it('lets the two connectors that left the shape leave the target, each saying the shape', () => {
      expect(second.plan.crossing).toEqual(['e_reviewer_agent_to_reviewer', 'e_reviewer_agent_to_agent'])
      for (const id of second.plan.crossing) {
        expect(second.next.edges[id].source).toMatchObject({ nodeId: 'n_ci', inside: 'n_reviewer_agent' })
        expect(second.next.edges[id].waypoints).toBeUndefined()
        expect(second.next.edges[id].target).toEqual(next.edges[id].target)
      }
    })

    it('stands the shape at a free place beside what is inside, on the layer that is there', () => {
      const held = inside(second.next, 'n_ci')
      expect(held.layers).toHaveLength(1)
      expect(held.nodes.n_reviewer_agent.layerId).toBe(held.layers[0].id)
      expect(rectsIntersect(footprintBounds(held.nodes.n_reviewer_agent), footprintBounds(held.nodes.n_pull_request))).toBe(false)
      expect(held.nodes.n_pull_request).toEqual(inside(next, 'n_ci').nodes.n_pull_request)
      readsBack(second.next)
    })

    it('the scenarios follow: what they said of the shape and of the connector that went inside they say of them there', () => {
      const g = inside(second.next, 'n_ci').id
      const hops = (second.next.factory?.scenarios ?? []).flatMap((one) => one.steps).flatMap((step) => step.hops)
      expect(hops.filter((hop) => hop.edge === 'e_ci_to_reviewer_agent').map((hop) => hop.diagram)).toEqual([g, g])
      expect(hops.filter((hop) => hop.edge === 'e_reviewer_agent_to_reviewer').every((hop) => hop.diagram === undefined)).toBe(true)
    })

    it('an Unwrap of the target gives each crossing connector its shape back (U5)', () => {
      const doc2 = structuredClone(second.next)
      const unwrap = planUnwrap(doc2, doc2, 'n_ci')
      if (!unwrap) throw new Error('no plan')
      applyUnwrap(doc2, doc2, null, unwrap)
      expect(doc2.edges.e_agent_to_pull_request.target.nodeId).toBe('n_pull_request')
      expect(doc2.edges.e_reviewer_agent_to_reviewer.source.nodeId).toBe('n_reviewer_agent')
      expect(doc2.edges.e_reviewer_agent_to_agent.source.nodeId).toBe('n_reviewer_agent')
      expect(doc2.edges.e_ci_to_reviewer_agent).toMatchObject({ source: { nodeId: 'n_pull_request' }, target: { nodeId: 'n_reviewer_agent' } })
    })
  })
})

describe('a connector between a shape that goes and the target', () => {
  it('that arrives goes in at the first shape inside, one that leaves comes out of the last, where no hint says a shape', () => {
    const { next, plan } = moved(yard(), ['b', 'x'], 't')
    expect(plan.joined).toEqual([{ edge: 'bt', at: 'first', name: 'First' }, { edge: 'tx', at: 'last', name: 'Last' }])
    expect(inside(next, 't').edges.bt).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'first', side: 'auto' } })
    expect(inside(next, 't').edges.tx).toMatchObject({ source: { nodeId: 'last', side: 'auto' }, target: { nodeId: 'x' } })
  })

  it('that left the target on "failed" starts at the shape inside that ends failed, as an Unwrap has it', () => {
    const doc = yard()
    const hints = { exitFor: wayOutFor(doc, inside(doc, 't')) }
    const { next, plan } = moved(doc, ['a'], 't', hints)
    expect(plan.joined).toEqual([{ edge: 'ta', at: 'first', name: 'First' }])
    expect(inside(next, 't').edges.ta).toMatchObject({ source: { nodeId: 'first', side: 'auto' }, target: { nodeId: 'a' }, factory: { on: 'failed' } })
    const unwrap = planUnwrap(doc, doc, 't', hints)
    expect(unwrap?.ends.find((one) => one.edge === 'ta')?.to).toBe('first')
  })

  it('ends at the shape its end said, where it said one', () => {
    const doc = yard()
    doc.edges.bt.target.inside = 'last'
    expect(moved(doc, ['b'], 't').plan.joined).toEqual([{ edge: 'bt', at: 'last', name: 'Last' }])
  })

  it('is removed where the diagram inside holds no shape', () => {
    const doc = yard()
    doc.diagrams = { g: { ...inside(doc, 't'), nodes: {}, edges: {} } }
    const { next, plan } = moved(doc, ['b'], 't')
    expect([plan.makes, plan.joined, plan.gone]).toEqual([false, [], ['bt']])
    expect(next.edges.bt).toBeUndefined()
    expect(inside(next, 't').nodes.b.position).toEqual(doc.nodes.b.position)
  })
})

describe('shapes that go together', () => {
  it('carry the place that one says of a later phase as far as the block is carried', () => {
    const doc = yard()
    doc.phases = [
      { id: 'p_now', name: 'Now' },
      { id: 'p_next', name: 'Next' },
    ]
    doc.nodes.a.later = [{ from: 'p_next', position: { x: 0, z: 900 } }]
    const { next, ids } = moved(doc, ['a', 'b'], 't', { grid: 40 })
    expect(ids.move).not.toEqual({ x: 0, z: 0 })
    expect(inside(next, 't').nodes.a.later).toEqual([{ from: 'p_next', position: { x: ids.move.x, z: 900 + ids.move.z } }])
    expect(doc.nodes.a.later).toEqual([{ from: 'p_next', position: { x: 0, z: 900 } }])
  })

  it('take the connector between them, its bend points moved with the block, to a free place on the grid', () => {
    const doc = yard()
    const { next, plan, ids } = moved(doc, ['a', 'b'], 't', { grid: 40 })
    expect(plan.between).toEqual(['ab'])
    expect(plan.crossing).toEqual(['xa'])
    expect(ids.move.x % 40).toBe(0)
    expect(ids.move.z % 40).toBe(0)
    expect(ids.move).not.toEqual({ x: 0, z: 0 })
    const held = inside(next, 't')
    const at = (id: ID) => ({ x: doc.nodes[id].position.x + ids.move.x, z: doc.nodes[id].position.z + ids.move.z })
    expect(held.nodes.a.position).toEqual(at('a'))
    expect(held.nodes.b.position).toEqual(at('b'))
    expect(held.edges.ab.waypoints).toEqual([{ x: 140 + ids.move.x, z: -100 + ids.move.z }])
    for (const came of ['a', 'b']) for (const was of ['first', 'last']) expect(rectsIntersect(footprintBounds(held.nodes[came]), footprintBounds(held.nodes[was]))).toBe(false)
    // The connector to the shape that stays keeps no bend point: the target stands elsewhere than the shape did.
    expect(next.edges.xa.waypoints).toBeUndefined()
    expect(next.edges.xa.target).toMatchObject({ nodeId: 't', inside: 'a' })
    readsBack(next)
  })

  it('give the layer that the diagram gains the outline of the sheet they stood on', () => {
    const doc = yard()
    doc.layers.push({ ...createLayer('Upper', 1, 'up'), sheetShape: 'diamond' })
    doc.nodes.b.layerId = 'up'
    const { next, ids } = moved(doc, ['a', 'b'], 't')
    expect(inside(next, 't').layers[1]).toEqual({ id: ids.layers[0], name: 'Upper', visible: true, locked: false, color: doc.layers[1].color, sheetShape: 'diamond' })
    readsBack(next)
  })

  it('stand on the layer named as their own, and the diagram gains a copy of a layer it has none for, above its own', () => {
    const doc = yard()
    doc.layers.push({ ...createLayer('Upper', 1, 'up'), outlineOnly: true })
    doc.nodes.b.layerId = 'up'
    doc.diagrams!.g.layers[0].visible = false
    const { next, plan, ids } = moved(doc, ['a', 'b'], 't')
    expect(plan.layersAdded).toBe(1)
    const held = inside(next, 't')
    expect(held.layers).toEqual([{ ...doc.diagrams!.g.layers[0], visible: true }, { id: ids.layers[0], name: 'Upper', visible: true, locked: false, color: doc.layers[1].color, outlineOnly: true }])
    expect([held.nodes.a.layerId, held.nodes.b.layerId]).toEqual(['gl', ids.layers[0]])
    expect(held.groundLayerId).toBe('gl')
    readsBack(next)
  })

  it('stand on the ground layer inside, counted, where the diagram is at as many layers as one holds', () => {
    const doc = yard()
    doc.layers.push(createLayer('Upper', 1, 'up'))
    doc.nodes.b.layerId = 'up'
    const g = doc.diagrams!.g
    while (g.layers.length < LIMITS.layers) g.layers.push(createLayer(`Layer ${g.layers.length + 1}`, g.layers.length))
    const { next, plan } = moved(doc, ['a', 'b'], 't')
    expect([plan.layersAdded, plan.crowded]).toEqual([0, 1])
    expect(inside(next, 't').layers).toHaveLength(LIMITS.layers)
    expect(inside(next, 't').nodes.b.layerId).toBe('gl')
  })
})

describe('an id the diagram inside has', () => {
  it('gets a new one, of a shape and of a connector, and the end, the way said and the scenario follow', () => {
    const doc = yard()
    const g = doc.diagrams!.g
    g.nodes = { a: { ...g.nodes.first, id: 'a' }, last: g.nodes.last }
    g.edges = { ab: createEdge({ id: 'ab', source: 'a', target: 'last' }) }
    doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [scenario({ starts: [{ at: { node: 'a' }, when: 0 }], steps: [{ id: 's1', hops: [{ edge: 'ab' }], say: 'On.', at: { node: 'b' } }], changes: [{ target: { edge: 'ab' }, set: { share: 1 } }] })] }
    const { next, ids } = moved(doc, ['a', 'b'], 't')
    const a = ids.shapes.a
    const ab = ids.edges.ab
    expect(Object.keys(ids.shapes)).toEqual(['a'])
    expect(Object.keys(ids.edges)).toEqual(['ab'])
    const held = inside(next, 't')
    expect(Object.keys(held.nodes).sort()).toEqual(['a', a, 'b', 'last'].sort())
    expect(held.nodes[a]).toMatchObject({ id: a, label: 'A' })
    expect(held.nodes.a.label).toBe('First')
    expect(held.edges[ab]).toMatchObject({ id: ab, source: { nodeId: a }, target: { nodeId: 'b' } })
    expect(held.edges.ab).toEqual(g.edges.ab)
    expect(next.edges.xa.target).toMatchObject({ nodeId: 't', inside: a })
    const told = next.factory?.scenarios[0]
    expect(told?.starts[0].at).toEqual({ node: a, diagram: 'g' })
    expect(told?.steps[0]).toMatchObject({ hops: [{ edge: ab, diagram: 'g' }], at: { node: 'b', diagram: 'g' } })
    expect(told?.changes[0].target).toEqual({ edge: ab, diagram: 'g' })
    readsBack(next)
  })
})

describe('one level deep', () => {
  it('an end that said a shape inside a shape that goes forgets it, and says that shape at the target', () => {
    const doc = yard()
    doc.nodes.a.explodesTo = 'h'
    const deep = createNode({ id: 'deep', concept: 'step', label: 'Deep', layerId: 'hl', theme: 'classic' })
    doc.diagrams!.h = { id: 'h', name: 'Inside A', layers: [createLayer('Layer 1', 0, 'hl')], groundLayerId: 'hl', nodes: { deep }, edges: {}, views: [] }
    doc.edges.xa.target.inside = 'deep'
    const { next, plan } = moved(doc, ['a'], 't')
    expect(plan.forgot).toBe(1)
    expect(next.edges.xa.target).toMatchObject({ nodeId: 't', inside: 'a' })
    expect(inside(next, 't').nodes.a.explodesTo).toBe('h')
    expect(lostInsides(doc, next)).toEqual([])
    readsBack(next)
  })

  it('inside an open diagram, an end of the diagram above that said a shape that went says the target', () => {
    const sub = yard()
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', label: 'Door', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'c'
    host.nodes.far = createNode({ id: 'far', concept: 'step', label: 'Far', layerId: host.groundLayerId, x: 400 })
    host.edges.into = createEdge({ id: 'into', source: 'far', target: 'door' })
    host.edges.into.target.inside = 'a'
    host.edges.other = createEdge({ id: 'other', source: 'door', target: 'far' })
    host.edges.other.source.inside = 'x'
    const open: ArchDocument = {
      ...host,
      layers: sub.layers,
      groundLayerId: sub.groundLayerId,
      nodes: sub.nodes,
      edges: sub.edges,
      views: [],
      diagrams: { ...sub.diagrams, c: { id: 'c', name: 'Inside Door', layers: sub.layers, groundLayerId: sub.groundLayerId, nodes: {}, edges: {}, views: [] } },
      openDiagramId: 'c',
      trail: [{ layers: host.layers, groundLayerId: host.groundLayerId, nodes: host.nodes, edges: host.edges, views: host.views, diagramId: null, viaNodeId: 'door' }],
    }
    const { next } = moved(open, ['a'], 't')
    expect(next.trail?.[0].edges.into.target.inside).toBe('t')
    expect(next.trail?.[0].edges.other.source.inside).toBe('x')
    expect(inside(next, 't').nodes.a).toBeDefined()
  })
})

describe('a diagram that several shapes hold', () => {
  it('takes the shape and counts the others', () => {
    const doc = yard()
    doc.nodes.x.explodesTo = 'g'
    const { next, plan } = moved(doc, ['a'], 't')
    expect(plan.shared).toBe(1)
    expect(inside(next, 'x').nodes.a).toBeDefined()
  })
})

describe('what read one way in a run still reads that way (M9)', () => {
  it('stores the role a connector had where only the move of its end makes the rules read it otherwise', () => {
    const doc = ticketToPullRequest('classic')
    const reads = (of: ArchDocument, edge: ID): string => resolveEdgeFactory(of, of.edges[edge]).role
    expect([reads(doc, 'e_agent_to_tools'), doc.edges.e_agent_to_tools.factory?.role]).toEqual(['call', undefined])
    expect(reads(doc, 'e_agent_to_computers')).toBe('uses')
    const { next } = moved(doc, ['n_tools', 'n_computers'], 'n_ci')
    expect([reads(next, 'e_agent_to_tools'), next.edges.e_agent_to_tools.factory?.role]).toEqual(['call', 'call'])
    expect([reads(next, 'e_agent_to_computers'), next.edges.e_agent_to_computers.factory?.role]).toEqual(['uses', 'uses'])
    // Without the stored role the rules read a connector to "CI pipeline" as a hand-off: that is what M9 keeps away.
    const bare = structuredClone(next)
    delete bare.edges.e_agent_to_tools.factory?.role
    expect(reads(bare, 'e_agent_to_tools')).not.toBe('call')
    // A connector whose reading did not change gets no role.
    expect(next.edges.e_new_ticket_to_agent).toEqual(doc.edges.e_new_ticket_to_agent)
  })

  it('stores nothing on a connector that stays whose id a connector inside has too: one id, two connectors', () => {
    const doc = yard()
    const g = doc.diagrams!.g
    g.edges = { tx: { ...createEdge({ id: 'tx', source: 'first', target: 'last' }), factory: { role: 'call' } } }
    const { next } = moved(doc, ['b'], 't')
    expect(next.edges.tx).toEqual(doc.edges.tx)
    expect(inside(next, 't').edges.tx).toEqual(g.edges.tx)
  })
})

describe('the loops of the shapes that go', () => {
  /** The yard with a loop from A to B that passes X, one from B to X and one from X to T. */
  function looped(): ArchDocument {
    const doc = yard()
    putHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: '#ff8fb1', out: ['x'], outLabel: 'pears' })
    putHomeLoop(doc, { id: 'h2', home: 'b', end: 'x', color: '#8fb4ff' })
    putHomeLoop(doc, { id: 'h3', home: 'x', end: 't', color: '#8fd9a8' })
    return doc
  }

  it('go with them where both their shapes go, without a shape on the way that stays; one of which a single shape goes is let go', () => {
    const doc = looped()
    const { next, ids } = moved(doc, ['a', 'b'], 't')
    expect(ids.homeLoops).toEqual({ go: [{ from: 'h1', id: 'h1' }], split: ['h2'], full: [] })
    expect(homeLoopsOf(inside(next, 't'))).toEqual([{ id: 'h1', home: 'a', end: 'b', color: '#ff8fb1', outLabel: 'pears' }])
    expect(homeLoopsOf(next)).toEqual([doc.loops!.h3])
    readsBack(next)
  })

  it('go into a diagram that is made for them, and one to the shape that takes them is let go', () => {
    const doc = looped()
    const { next, ids } = moved(doc, ['a', 'b', 'x'], 't')
    expect([ids.homeLoops.go.map((one) => one.from), ids.homeLoops.split]).toEqual([['h1', 'h2'], ['h3']])
    expect(homeLoopsOf(inside(next, 't')).map((loop) => [loop.id, loop.out])).toEqual([['h1', ['x']], ['h2', undefined]])
    expect(next.loops).toBeUndefined()
    readsBack(next)
  })

  it('go in under a new id where that diagram has a loop of theirs, from and to the shapes as they are called there', () => {
    const doc = looped()
    const g = doc.diagrams!.g
    g.nodes.a = { ...g.nodes.first, id: 'a', label: 'Other', position: { x: 0, z: 600 } }
    putHomeLoop(g, { id: 'h1', home: 'first', end: 'last', color: '#ff8fb1' })
    const { next, ids } = moved(doc, ['a', 'b'], 't')
    const [{ from, id }] = ids.homeLoops.go
    expect([from, id === 'h1']).toEqual(['h1', false])
    expect(homeLoopsOf(inside(next, 't')).map((loop) => [loop.id, loop.home, loop.end])).toEqual([['h1', 'first', 'last'], [id, ids.shapes.a, 'b']])
    readsBack(next)
  })
})

describe('a shape or a connector whose id is a word that every object knows', () => {
  /** The move with ids that are made in one order, so that two moves can be held against each other. */
  const counted = (doc: ArchDocument, ids: readonly ID[], target: ID): ArchDocument => {
    let made = 0
    const ready = readyMoveInto(doc, ids, target, {}, { id: (prefix) => `${prefix}-new-${++made}` })!
    const next = structuredClone(doc)
    applyMoveInto(next, next, null, ready.plan, ready.ids)
    return next
  }
  /** A drawing with one id in the place of another, everywhere. */
  const called = (doc: ArchDocument, was: ID, is: ID): ArchDocument => JSON.parse(JSON.stringify(doc).replaceAll(`"${was}"`, `"${is}"`)) as ArchDocument

  /** A ring of two boxes and a cylinder, each handing work to the next, beside the shape that takes two of them. */
  const ring = (): ArchDocument => {
    const doc = createDocument('Ring')
    for (const [i, id] of ['one', 'two', 'three', 'store'].entries()) doc.nodes[id] = createNode({ id, kind: id === 'three' ? 'cylinder' : 'box', layerId: doc.groundLayerId, x: 300 * i, z: 0 })
    for (const [source, target] of [['one', 'two'], ['two', 'three'], ['three', 'one']]) doc.edges[`${source}-${target}`] = createEdge({ id: `${source}-${target}`, source, target })
    return doc
  }

  it.each(['toString', 'constructor', 'hasOwnProperty'])('goes inside with the role that it had: %s', (word) => {
    const doc = ring()
    expect(inside(counted(doc, ['one', 'two'], 'store'), 'store').nodes.one.factory?.role).toBe('work')
    expect(counted(called(doc, 'one', word), [word, 'two'], 'store')).toEqual(called(counted(doc, ['one', 'two'], 'store'), 'one', word))
    expect(inside(counted(doc, ['two', 'three'], 'store'), 'store').edges['two-three'].factory?.role).toBe('flow')
    expect(counted(called(doc, 'two-three', word), ['two', 'three'], 'store')).toEqual(called(counted(doc, ['two', 'three'], 'store'), 'two-three', word))
  })

  it('keeps its column and its place by hand in its Sankey', () => {
    const doc = withSankeyOf(yard(), [['c', 'b', 4]])
    doc.sankeys!.sk1 = { ...doc.sankeys!.sk1, columns: { c: 2 }, hand: { c: { height: 40 } } }
    const { sankeys } = inside(counted(called(doc, 'c', 'toString'), ['toString', 'b'], 'x'), 'x')
    expect(sankeys?.sk1).toMatchObject({ columns: { toString: 2 }, hand: { toString: { height: 40 } } })
  })
})

describe('the hand-offs that leave the target and would wait in vain (`stalled`)', () => {
  const stalled = (doc: ArchDocument, ids: readonly ID[], target: ID): string[] => (planMoveInto(doc, doc, ids, target)?.stalled ?? []).map((one) => `${one.edge} ${one.on}`)
  /** The yard with T doing its own work: no diagram inside it. */
  function plain(): ArchDocument {
    const doc = yard()
    delete doc.nodes.t.explodesTo
    delete doc.diagrams
    return doc
  }

  it('are those that wait for an outcome, where work goes inside the target from now on', () => {
    expect(stalled(plain(), ['b'], 't')).toEqual(['ta failed'])
  })

  it('are none where the shape that goes can end that way itself', () => {
    const doc = plain()
    doc.nodes.b.factory = { outcomes: { done: 0.5, failed: 0.5 } }
    expect(stalled(doc, ['b'], 't')).toEqual([])
  })

  it('are none where the target has a diagram in which something takes part, and where the shape that goes takes no part in a run', () => {
    expect(stalled(yard(), ['b'], 't')).toEqual([])
    const doc = plain()
    doc.nodes.note = createNode({ id: 'note', kind: 'note', label: 'Remember', layerId: doc.groundLayerId, x: 0, z: 400 })
    expect(stalled(doc, ['note'], 't')).toEqual([])
  })

  it('are those too of a target whose diagram holds nothing that takes part', () => {
    const doc = yard()
    doc.diagrams = { g: { ...doc.diagrams!.g, nodes: {}, edges: {} } }
    expect(stalled(doc, ['b'], 't')).toEqual(['ta failed'])
  })

  it('are none on a target that hands nothing on ("Tools" into "Cloud computers"), and the two of case A', () => {
    const ticket = ticketToPullRequest('classic')
    expect(stalled(ticket, ['n_tools'], 'n_computers')).toEqual([])
    expect(stalled(ticket, ['n_pull_request'], 'n_ci')).toEqual(['e_ci_to_reviewer_agent passed', 'e_ci_to_agent failed'])
  })
})

describe('what is refused, each in one sentence', () => {
  const refusal = (doc: ArchDocument, ids: readonly ID[], target: ID): string | null => {
    const said = moveIntoRefusal(doc, doc, ids, target)
    expect(planMoveInto(doc, doc, ids, target) === null).toBe(said !== null)
    return said
  }

  it('says nothing, and plans nothing, for a zone, the target among the shapes, no such shape, and no shape of the diagram among them', () => {
    const doc = yard()
    doc.nodes.z = createNode({ id: 'z', kind: 'zone', label: 'Zone', layerId: doc.groundLayerId, x: 0, z: 400 })
    for (const [ids, target] of [[['a'], 'z'], [['a', 't'], 't'], [['a'], 'nobody'], [['nobody'], 't'], [[], 't']] as Array<[ID[], ID]>) {
      expect(moveIntoRefusal(doc, doc, ids, target)).toBeNull()
      expect(planMoveInto(doc, doc, ids, target)).toBeNull()
    }
  })

  it('a locked target, a locked layer of the target, a locked shape, a locked layer of a shape, a locked layer inside', () => {
    const name = yard().layers[0].name
    const locked = (change: (doc: ArchDocument) => void): string | null => {
      const doc = yard()
      doc.layers.push(createLayer('Upper', 1, 'up'))
      doc.nodes.b.layerId = 'up'
      change(doc)
      return refusal(doc, ['b'], 't')
    }
    expect(locked((doc) => (doc.nodes.t.locked = true))).toBe('T is locked: unlock it to put shapes inside it.')
    expect(locked((doc) => (doc.layers[0].locked = true))).toBe(`${name} is locked: unlock it to put shapes inside what is on it.`)
    expect(locked((doc) => (doc.nodes.b.locked = true))).toBe('B is locked: unlock it to move it.')
    expect(locked((doc) => (doc.nodes.b = { ...stickyNote('up'), id: 'b', locked: true }))).toBe(`${NOTE_WORDS} is locked: unlock it to move it.`)
    expect(locked((doc) => (doc.layers[1].locked = true))).toBe('Upper is locked: unlock it to move what is on it.')
    expect(locked((doc) => {
      doc.nodes.b.layerId = doc.groundLayerId
      doc.diagrams!.g.layers[0].locked = true
    })).toBe(`The layer ${name} inside T is locked: unlock it to put shapes on it.`)
    expect(locked(() => undefined)).toBeNull()
  })

  it('a target that holds the diagram it stands in, or one above it', () => {
    const sub = yard()
    const open: ArchDocument = { ...sub, diagrams: { ...sub.diagrams, c: { id: 'c', name: 'Inside Door', layers: sub.layers, groundLayerId: sub.groundLayerId, nodes: {}, edges: {}, views: [] } }, openDiagramId: 'c', trail: [{ ...createDocument('Host'), diagramId: null, viaNodeId: 'door' }] }
    open.nodes.x.explodesTo = 'c'
    expect(refusal(open, ['a'], 'x')).toBe('X holds the diagram you are in: its shapes are inside it already.')
    const deeper: ArchDocument = { ...open, openDiagramId: 'd', trail: [...(open.trail ?? []), { layers: sub.layers, groundLayerId: sub.groundLayerId, nodes: {}, edges: {}, views: [], diagramId: 'c', viaNodeId: 'x' }] }
    expect(refusal(deeper, ['a'], 'x')).toBe('X holds a diagram above this one: a shape is not moved out of a diagram this way.')
  })

  it('a shape that holds the target\'s diagram itself, or whose diagrams lead to it', () => {
    const doc = yard()
    doc.nodes.a.explodesTo = 'g'
    expect(refusal(doc, ['b', 'a'], 't')).toBe('A holds that diagram itself: a shape cannot go inside its own diagram.')
    const deep = yard()
    deep.nodes.a.explodesTo = 'h'
    const door = createNode({ id: 'door', concept: 'step', label: 'Door', layerId: 'hl', theme: 'classic' })
    door.explodesTo = 'g'
    deep.diagrams!.h = { id: 'h', name: 'Inside A', layers: [createLayer('Layer 1', 0, 'hl')], groundLayerId: 'hl', nodes: { door }, edges: {}, views: [] }
    expect(refusal(deep, ['a'], 't')).toBe('A holds that diagram itself: a shape cannot go inside its own diagram.')
  })

  it('a drawing that holds as many diagrams as a file may, where one would be made', () => {
    const doc = yard()
    for (let i = 1; i < LIMITS.diagrams; i++) doc.diagrams![`d${i}`] = { ...doc.diagrams!.g, id: `d${i}` }
    expect(refusal(doc, ['a'], 'x')).toBe('This drawing has 1,000 diagrams, the most a file holds: X cannot get one.')
    expect(refusal(doc, ['a'], 't')).toBeNull()
  })
})
