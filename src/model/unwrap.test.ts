import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC } from './factory'
import { footprintBounds, footprintUnion, rectsIntersect } from './geometry'
import type { Rect2 } from './geometry'
import type { ArchDocument, DiagramContent, ID, NodeItem, Scenario, ScenarioStep, SubDiagram } from './types'
import { applyUnwrap, planUnwrap, unwrapRefusal, wayOutFor } from './unwrap'
import type { UnwrapHints, UnwrapPlan } from './unwrap'
import { parseDocument, serializeDocument } from './validate'
import { applyWrap, planWrap, wrapShape } from './wrap'

const MIDDLE = ['build', 'lint', 'unit', 'integration']

const step = (id: ID, edge: ID, say: string): ScenarioStep => ({ id, hops: [{ edge }], say })
const scenario = (id: ID, name: string, more: Partial<Scenario>): Scenario => ({
  id,
  name,
  about: '',
  load: 'one',
  starts: [],
  steps: [],
  changes: [],
  expects: [],
  clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
  ...more,
})

/**
 * "Ticket, Build, Lint, Unit tests, Integration tests, Review" (the wrap's own drawing): a line of five
 * connectors, a way back for failed work, Lint and Unit tests on a layer of their own, sides and places said at
 * the two ends that will cross, a bend point outside the box, and three scenarios.
 */
function line(): ArchDocument {
  const doc = createDocument('Line')
  const layer = doc.groundLayerId
  const checks = createLayer('Checks', 1, 'checks')
  doc.layers.push(checks)
  const shape = (id: ID, concept: string, label: string, x: number, on: ID = layer): void => {
    doc.nodes[id] = createNode({ id, concept, label, layerId: on, x, z: 0, theme: 'classic' })
  }
  shape('ticket', 'trigger', 'Ticket', 0)
  shape('build', 'step', 'Build', 300)
  shape('lint', 'step', 'Lint', 600, checks.id)
  shape('unit', 'step', 'Unit tests', 900, checks.id)
  shape('integration', 'step', 'Integration tests', 1200)
  shape('review', 'reviewer', 'Review', 1500)
  const link = (id: ID, source: ID, target: ID, label = ''): void => {
    doc.edges[id] = createEdge({ id, source, target, label })
  }
  link('e1', 'ticket', 'build', 'opened')
  link('e2', 'build', 'lint')
  link('e3', 'lint', 'unit')
  link('e4', 'unit', 'integration')
  link('e5', 'integration', 'review', 'green')
  link('back', 'integration', 'build', 'red')
  doc.edges.back.factory = { on: 'failed' }
  doc.edges.back.waypoints = [{ x: 750, z: 150 }]
  doc.edges.e1.target = { nodeId: 'build', side: 'w', offset: -0.5 }
  doc.edges.e1.waypoints = [{ x: 100, z: -200 }]
  doc.edges.e1.factory = { carries: 'task' }
  doc.edges.e5.source = { nodeId: 'integration', side: 'e', offset: 0.25 }
  doc.nodes.integration.factory = { outcomes: { done: 0.8, failed: 0.2 } }
  doc.factory = {
    ...DEFAULT_FACTORY_DOC,
    scenarios: [
      scenario('told', 'A ticket goes through', {
        starts: [{ at: { node: 'ticket' }, when: 0 }],
        steps: [step('s1', 'e1', 'A ticket comes in.'), step('s2', 'e2', 'It builds.'), step('s3', 'e3', 'Lint passes.'), step('s4', 'e4', 'The unit tests pass.'), step('s5', 'e5', 'It goes to review.')],
        changes: [{ target: { node: 'lint' }, set: { takes: 30 } }, { target: { edge: 'e3' }, set: { share: 1 } }, { target: { edge: 'e5' }, set: { share: 1 } }],
        expects: [{ measure: 'line', at: { node: 'unit' }, is: 'under', value: 3 }],
        whatIfs: [{ id: 'w1', name: 'Faster lint', changes: [{ target: { node: 'lint' }, set: { takes: 5 } }] }],
      }),
      scenario('fromBuild', 'A rebuild', { starts: [{ at: { node: 'build' }, when: 60, count: 2, label: 'Rebuild' }] }),
      scenario('inside', 'Begins at Build', { steps: [{ ...step('i1', 'e2', 'Lint begins.'), at: { node: 'lint' }, shows: [{ node: 'lint' }, { node: 'review' }] }, step('i2', 'e3', 'On.')] }),
    ],
  }
  return doc
}

/** The document after the wrap of `ids` of its main diagram in a shape "w" that opens "g1". */
function wrapped(doc: ArchDocument, ids: readonly ID[] = MIDDLE, concept = 'step'): ArchDocument {
  const plan = planWrap(doc, ids, wrapShape(doc, { concept, label: 'Step' }, 'w'))
  if (!plan) throw new Error('no plan')
  const next: ArchDocument = structuredClone(doc)
  applyWrap(next, next, null, plan, { diagram: 'g1', layers: plan.layers.map((_, i) => `gl${i + 1}`) })
  return next
}

/** The document after the Unwrap of a shape of its main diagram, with the plan. Throws when there is no plan. */
function unwrapped(doc: ArchDocument, shape: ID = 'w', hints: UnwrapHints = {}): { next: ArchDocument; plan: UnwrapPlan } {
  const plan = planUnwrap(doc, doc, shape, hints)
  if (!plan) throw new Error(`no plan: ${unwrapRefusal(doc, doc, shape)}`)
  const next: ArchDocument = structuredClone(doc)
  applyUnwrap(next, next, null, plan)
  return { next, plan }
}

/** A diagram drawn inside the shape "w" of a small drawing: Source, W, After in a row 240 apart, three shapes inside 300 apart on "Checks". */
function drawn(): ArchDocument {
  const doc = createDocument('Drawn')
  const layer = doc.groundLayerId
  const put = (id: ID, label: string, x: number, z = 0): void => {
    doc.nodes[id] = createNode({ id, concept: 'step', label, layerId: layer, x, z, theme: 'classic' })
  }
  put('source', 'Source', -240)
  put('w', 'CI', 0)
  put('after', 'After', 240)
  doc.edges.arrives = createEdge({ id: 'arrives', source: 'source', target: 'w' })
  doc.edges.arrives.source = { nodeId: 'source', side: 'e' }
  doc.edges.arrives.target = { nodeId: 'w', side: 'w', offset: 0.5 }
  doc.edges.leaves = createEdge({ id: 'leaves', source: 'w', target: 'after' })
  doc.edges.leaves.waypoints = [{ x: 120, z: -100 }]
  doc.edges.failed = createEdge({ id: 'failed', source: 'w', target: 'source' })
  const checks = { ...createLayer('Checks', 2, 'gl'), solid: 0.5 }
  const inside = (id: ID, label: string, x: number): NodeItem => createNode({ id, concept: 'step', label, layerId: 'gl', x, z: 0, theme: 'classic' })
  const inner: SubDiagram = {
    id: 'g',
    name: 'Inside CI',
    layers: [checks],
    groundLayerId: 'gl',
    nodes: { first: inside('first', 'Event', -300), mid: inside('mid', 'Build', 0), last: inside('last', 'Verdict', 300) },
    edges: { a: createEdge({ id: 'a', source: 'first', target: 'mid' }), b: { ...createEdge({ id: 'b', source: 'mid', target: 'last' }), waypoints: [{ x: 150, z: 60 }] } },
    views: [],
  }
  doc.nodes.w.explodesTo = 'g'
  doc.diagrams = { g: inner }
  return doc
}

const overlaps = (doc: Pick<DiagramContent, 'nodes'>, came: readonly ID[]): string[] => {
  const mine = new Set(came)
  const staying = Object.values(doc.nodes).filter((node) => !mine.has(node.id) && node.kind !== 'zone')
  return came.flatMap((id) => staying.filter((other) => rectsIntersect(footprintBounds(doc.nodes[id]), footprintBounds(other))).map((other) => `${id} on ${other.id}`))
}

describe('Unwrap gives the document back (U10)', () => {
  it('after a wrap that was not changed since: every shape, connector, layer and scenario as it was, last in the record', () => {
    const doc = line()
    const { next, plan } = unwrapped(wrapped(doc))
    expect(next).toEqual(doc)
    expect(next.diagrams).toBeUndefined()
    // Each on the layer of the diagram that has its layer's name, at the place it had; nothing was moved.
    expect(plan).toMatchObject({ shape: 'w', diagram: 'g1', moved: false, move: { x: 0, z: 0 }, layersAdded: [], layersShown: [], crowded: 0, unsaid: { arriving: 0, leaving: 0 } })
    expect(plan.shapes).toEqual([
      { from: 'build', id: 'build', layerId: doc.groundLayerId },
      { from: 'lint', id: 'lint', layerId: 'checks' },
      { from: 'unit', id: 'unit', layerId: 'checks' },
      { from: 'integration', id: 'integration', layerId: doc.groundLayerId },
    ])
    // The ends at the new shape said their shape, and end at it with the side and the place they had there.
    expect(plan.ends).toEqual([
      { edge: 'e1', end: 'target', to: 'build', said: true },
      { edge: 'e5', end: 'source', to: 'integration', said: true },
    ])
    expect(next.edges.e1.target).toEqual({ nodeId: 'build', side: 'w', offset: -0.5 })
    expect(next.edges.e5.source).toEqual({ nodeId: 'integration', side: 'e', offset: 0.25 })
    // What came back stands last in the record: `toEqual` does not see it, a file's text and a kept run's basis do.
    expect(Object.keys(next.nodes)).toEqual(['ticket', 'review', 'build', 'lint', 'unit', 'integration'])
    expect(Object.keys(next.edges)).toEqual(['e1', 'e5', 'e2', 'e3', 'e4', 'back'])
    expect(Object.keys(doc.nodes)).toEqual(['ticket', 'build', 'lint', 'unit', 'integration', 'review'])
  })

  it('plans without changing anything, and a planned Unwrap is written and read with no repair', () => {
    const before = wrapped(line())
    const copy = structuredClone(before)
    expect(planUnwrap(before, before, 'w')).not.toBeNull()
    expect(before).toEqual(copy)
    const { next } = unwrapped(before)
    const read = parseDocument(serializeDocument(next))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(next)
  })

  it('does not give back a bend point that lay inside the box round the shapes, nor a side the wrap gave to the app to choose', () => {
    const doc = line()
    // Inside the box, then outside it; and an end that leaves Integration tests to the north, which does not face Review.
    doc.edges.e1.waypoints = [{ x: 100, z: -200 }, { x: 250, z: 10 }]
    doc.edges.e5.source = { nodeId: 'integration', side: 'n', offset: 0.25 }
    const { next } = unwrapped(wrapped(doc))
    expect(next.edges.e1.waypoints).toEqual([{ x: 100, z: -200 }])
    expect(next.edges.e5.source).toEqual({ nodeId: 'integration', side: 'auto' })
    // Everything else is as it was.
    const but = structuredClone(doc)
    but.edges.e1.waypoints = [{ x: 100, z: -200 }]
    but.edges.e5.source = { nodeId: 'integration', side: 'auto' }
    expect(next).toEqual(but)
  })

  it('keeps stored what the wrap stored so that a connector reads as it read', () => {
    const doc = createDocument('Cascade')
    const put = (id: ID, concept: string, x: number): void => {
      doc.nodes[id] = createNode({ id, concept, label: id, layerId: doc.groundLayerId, x, z: 0, theme: 'classic' })
    }
    put('ticket', 'new-ticket', 0)
    put('agent', 'ephemeral-agent', 300)
    put('gateway', 'llm-gateway', 600)
    put('model', 'bedrock', 900)
    put('pr', 'pull-request', 1200)
    for (const [id, source, target] of [['a', 'ticket', 'agent'], ['b', 'agent', 'gateway'], ['c', 'gateway', 'model'], ['d', 'model', 'pr']]) doc.edges[id] = createEdge({ id, source, target })
    const plan = planWrap(doc, ['model', 'pr'], wrapShape(doc, { concept: 'bedrock', label: 'Model' }, 'w'))!
    expect(plan.roles.edges).toEqual({ b: 'flow', c: 'flow' })
    const { next } = unwrapped(wrapped(doc, ['model', 'pr'], 'bedrock'))
    expect(next.edges.b.factory).toEqual({ role: 'flow' })
    expect(next.edges.c.factory).toEqual({ role: 'flow' })
    const but = structuredClone(doc)
    but.edges.b.factory = { role: 'flow' }
    but.edges.c.factory = { role: 'flow' }
    expect(next).toEqual(but)
  })
})

describe('the scenarios follow an Unwrap (U6)', () => {
  it('names this diagram where they named the diagram inside, a start at the shape is a start at the way in, and what else named the shape goes with it', () => {
    const before = wrapped(line())
    const told = before.factory!.scenarios[0]
    told.starts.push({ at: { node: 'w' }, when: 5 })
    told.changes.push({ target: { node: 'w' }, set: { takes: 9 } })
    told.expects.push({ measure: 'line', at: { node: 'w' }, is: 'under', value: 2 })
    told.steps[0].shows = [{ node: 'w' }, { node: 'ticket' }]
    const { next, plan } = unwrapped(before, 'w', { entry: 'lint' })
    const [now, fromBuild, inside] = next.factory!.scenarios
    expect(plan.entry).toBe('lint')
    expect(now.starts).toEqual([{ at: { node: 'ticket' }, when: 0 }, { at: { node: 'lint' }, when: 5 }])
    expect(now.steps.map((one) => one.hops[0])).toEqual([{ edge: 'e1' }, { edge: 'e2' }, { edge: 'e3' }, { edge: 'e4' }, { edge: 'e5' }])
    expect(now.steps[0].shows).toEqual([{ node: 'ticket' }])
    expect(now.changes.map((change) => change.target)).toEqual([{ node: 'lint' }, { edge: 'e3' }, { edge: 'e5' }])
    expect(now.expects.map((check) => check.at)).toEqual([{ node: 'unit' }])
    expect(now.whatIfs?.[0].changes[0].target).toEqual({ node: 'lint' })
    expect(fromBuild.starts).toEqual([{ at: { node: 'build' }, when: 60, count: 2, label: 'Rebuild' }])
    expect(inside.steps[0]).toMatchObject({ hops: [{ edge: 'e2' }], at: { node: 'lint' }, shows: [{ node: 'lint' }, { node: 'review' }] })
  })

  it('names the diagram the shape stood in when that is a diagram inside a shape, and leaves other diagrams alone', () => {
    const inner = line()
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'gx'
    host.diagrams = { gx: { id: 'gx', name: 'Inside Step', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, views: [] } }
    host.factory = {
      ...DEFAULT_FACTORY_DOC,
      scenarios: [
        scenario('s', 'Inside', { starts: [{ at: { node: 'build', diagram: 'gx' }, when: 0 }], steps: [{ id: 'a', hops: [{ edge: 'e2', diagram: 'gx' }, { edge: 'e5', diagram: 'gx' }], say: '' }] }),
        scenario('o', 'Elsewhere', { starts: [{ at: { node: 'build', diagram: 'gy' }, when: 0 }] }),
      ],
    }
    const copy = structuredClone(host)
    const plan = planWrap(host.diagrams.gx, MIDDLE, wrapShape(host, { concept: 'step', label: 'Step' }, 'w'))!
    applyWrap(host, host.diagrams.gx, 'gx', plan, { diagram: 'g1', layers: ['gl1', 'gl2'] })
    expect(host.factory.scenarios[0].steps[0].hops).toEqual([{ edge: 'e2', diagram: 'g1' }, { edge: 'e5', diagram: 'gx' }])
    const back = planUnwrap(host, host.diagrams.gx, 'w')!
    applyUnwrap(host, host.diagrams.gx, 'gx', back)
    expect(host).toEqual(copy)
    expect(Object.keys(host.diagrams)).toEqual(['gx'])
  })
})

describe('the connectors of the shape (U5)', () => {
  it('ends one that says nothing at the way in when it arrives and starts it at the way out when it leaves, on no side, and counts them', () => {
    const doc = drawn()
    const { next, plan } = unwrapped(doc, 'w', { entry: 'mid', exit: 'last' })
    expect(plan.unsaid).toEqual({ arriving: 1, leaving: 2 })
    expect([plan.entry, plan.exit]).toEqual(['mid', 'last'])
    expect(plan.ends).toEqual([
      { edge: 'arrives', end: 'target', to: 'mid', said: false },
      { edge: 'leaves', end: 'source', to: 'last', said: false },
      { edge: 'failed', end: 'source', to: 'last', said: false },
    ])
    expect(next.edges.arrives).toEqual({ ...doc.edges.arrives, target: { nodeId: 'mid', side: 'auto' } })
    expect(next.edges.leaves).toEqual({ ...doc.edges.leaves, source: { nodeId: 'last', side: 'auto' } })
    expect(next.edges.failed.source).toEqual({ nodeId: 'last', side: 'auto' })
    // A way out of its own for one connector (the command hands one in for a connector that waits for an
    // outcome): it starts there, the other at the way out; one that names no shape inside is the way out.
    const own = unwrapped(doc, 'w', { entry: 'mid', exit: 'last', exitFor: (edge) => (edge.id === 'failed' ? 'mid' : undefined) })
    expect(own.plan.ends.map((one) => one.to)).toEqual(['mid', 'last', 'mid'])
    expect([own.next.edges.leaves.source, own.next.edges.failed.source]).toEqual([{ nodeId: 'last', side: 'auto' }, { nodeId: 'mid', side: 'auto' }])
    expect([own.plan.exit, own.plan.unsaid]).toEqual(['last', { arriving: 1, leaving: 2 }])
    expect(unwrapped(doc, 'w', { exit: 'last', exitFor: () => 'nobody' }).plan.ends.map((one) => one.to)).toEqual(['first', 'last', 'last'])
    // With none handed in, or one that names no shape inside: the first and the last shape of the diagram inside.
    expect([unwrapped(doc).plan.entry, unwrapped(doc).plan.exit]).toEqual(['first', 'last'])
    expect([unwrapped(doc, 'w', { entry: 'source', exit: 'nobody' }).plan.entry, unwrapped(doc, 'w', { entry: 'source', exit: 'nobody' }).plan.exit]).toEqual(['first', 'last'])
  })

  it('finds the way out of a connector that waits for an outcome: the last shape, as it is handed them, that can end so and from which no hand-off inside takes that outcome on', () => {
    const doc = drawn()
    const inner = doc.diagrams!.g
    doc.edges.failed.factory = { role: 'flow', on: 'failed' }
    inner.nodes.first.factory = { outcomes: { done: 0.9, failed: 0.1 } }
    inner.nodes.mid.factory = { outcomes: { done: 0.8, failed: 0.2 } }
    // Both can end as failed, and the hand-offs inside take on what is not bad: in the order the diagram holds them, Build is the last.
    expect(wayOutFor(doc, inner)(doc.edges.failed)).toBe('mid')
    // The order is the caller's (the command and the operation hand the shapes in as a drawing is read).
    expect(wayOutFor(doc, inner, [inner.nodes.mid, inner.nodes.first])(doc.edges.failed)).toBe('first')
    // One that waits for no outcome has no way out of its own, nor has one for an outcome nothing inside ends with.
    expect(wayOutFor(doc, inner)(doc.edges.leaves)).toBeUndefined()
    expect(wayOutFor(doc, inner)({ ...doc.edges.failed, factory: { role: 'flow', on: 'rejected' } })).toBeUndefined()
    // Nothing is found by the identity of a document: an operation hands in copies of the two diagrams' lists.
    const copy = <T extends DiagramContent>(content: T): T => ({ ...content, nodes: { ...content.nodes }, edges: { ...content.edges } })
    expect(wayOutFor(copy(doc), copy(inner))(doc.edges.failed)).toBe('mid')
    // A hand-off inside that takes failed work on from Build: failed work does not end there, so it ends at Event.
    inner.edges.b = { ...inner.edges.b, factory: { role: 'flow', on: 'failed' } }
    expect(wayOutFor(copy(doc), copy(inner))(doc.edges.failed)).toBe('first')
    // Handed in as the hint, the connector starts there and the other at the way out.
    const { next } = unwrapped(doc, 'w', { entry: 'first', exit: 'last', exitFor: wayOutFor(doc, inner) })
    expect([next.edges.leaves.source, next.edges.failed.source]).toEqual([{ nodeId: 'last', side: 'auto' }, { nodeId: 'first', side: 'auto' }])
  })

  it('ends one that says a shape at that shape with the side and place it has, and one that says a shape that is not inside as if it said nothing', () => {
    const doc = drawn()
    doc.edges.arrives.target.inside = 'last'
    doc.edges.leaves.source.inside = 'nobody'
    const { next, plan } = unwrapped(doc)
    expect(next.edges.arrives.target).toEqual({ nodeId: 'last', side: 'w', offset: 0.5 })
    expect(next.edges.leaves.source).toEqual({ nodeId: 'last', side: 'auto' })
    expect(plan.unsaid).toEqual({ arriving: 0, leaving: 2 })
  })

  it('one level deep: a way that the diagram above said into the shape names the way in, or the way out', () => {
    const inner = drawn()
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'gx'
    host.nodes.far = createNode({ id: 'far', concept: 'step', layerId: host.groundLayerId, x: 400 })
    host.edges.into = createEdge({ id: 'into', source: 'far', target: 'door' })
    host.edges.into.target.inside = 'w'
    host.edges.outof = createEdge({ id: 'outof', source: 'door', target: 'far' })
    host.edges.outof.source.inside = 'w'
    host.edges.other = createEdge({ id: 'other', source: 'far', target: 'door' })
    host.edges.other.target.inside = 'after'
    host.diagrams = { gx: { id: 'gx', name: 'Inside Step', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, views: [] }, g: inner.diagrams!.g }
    const plan = planUnwrap(host, host.diagrams.gx, 'w', { entry: 'mid' })!
    applyUnwrap(host, host.diagrams.gx, 'gx', plan)
    expect(host.edges.into.target.inside).toBe('mid')
    expect(host.edges.outof.source.inside).toBe('last')
    expect(host.edges.other.target.inside).toBe('after')
    const read = parseDocument(serializeDocument(host))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(host)
  })
})

describe('layers (U2)', () => {
  it('gives the layer that it adds the outline that its sheet had inside', () => {
    const doc = drawn()
    doc.diagrams!.g.layers[0] = { ...doc.diagrams!.g.layers[0], sheetShape: 'hexagon' }
    const { plan } = unwrapped(doc, 'w', { id: (prefix) => `${prefix}-new` })
    expect(plan.layersAdded.map(({ layer }) => layer)).toEqual([{ id: 'l-new', name: 'Checks', visible: true, locked: false, color: doc.diagrams!.g.layers[0].color, solid: 0.5, sheetShape: 'hexagon' }])
  })

  it('adds a layer the diagram does not have right above the layer the shape stands on, with its name, colour and solidness, shown and unlocked', () => {
    const doc = drawn()
    const top = createLayer('Top', 3, 'top')
    doc.layers.push(top)
    doc.diagrams!.g.layers[0] = { ...doc.diagrams!.g.layers[0], visible: false, locked: true }
    const { next, plan } = unwrapped(doc, 'w', { id: (prefix) => `${prefix}-new` })
    expect(plan.layersAdded).toEqual([{ layer: { id: 'l-new', name: 'Checks', visible: true, locked: false, color: doc.diagrams!.g.layers[0].color, solid: 0.5 }, at: 1 }])
    expect(next.layers.map((layer) => layer.id)).toEqual([doc.groundLayerId, 'l-new', 'top'])
    expect(['first', 'mid', 'last'].map((id) => next.nodes[id].layerId)).toEqual(['l-new', 'l-new', 'l-new'])
    expect(doc.layers).toHaveLength(2)
  })

  it('adds several in the order of the diagram inside, and none for a layer that holds no shape', () => {
    const doc = drawn()
    const inner = doc.diagrams!.g
    inner.layers = [createLayer('Empty', 0, 'g0'), inner.layers[0], createLayer('Upper', 4, 'g2')]
    inner.nodes.last.layerId = 'g2'
    let made = 0
    const { next } = unwrapped(doc, 'w', { id: (prefix) => `${prefix}${++made}` })
    expect(next.layers.map((layer) => layer.name)).toEqual(['Layer 1', 'Checks', 'Upper'])
    expect(['first', 'mid', 'last'].map((id) => next.layers.find((layer) => layer.id === next.nodes[id].layerId)?.name)).toEqual(['Checks', 'Checks', 'Upper'])
  })

  it('goes to the layer of the same name: of several the one of the same colour, else the lowest; a hidden one that takes shapes is shown', () => {
    const doc = drawn()
    const colour = doc.diagrams!.g.layers[0].color
    const low = { ...createLayer('Checks', 0, 'low'), color: '#111111', visible: false }
    const high = { ...createLayer('Checks', 1, 'high'), color: '#222222' }
    doc.layers.push(low, high)
    const lowest = unwrapped(doc)
    expect(lowest.plan.layersAdded).toEqual([])
    expect(lowest.next.nodes.first.layerId).toBe('low')
    // Hidden, and it takes shapes: shown in the same step. The other is as it was.
    expect(lowest.plan.layersShown).toEqual(['low'])
    expect(lowest.next.layers.map((layer) => [layer.id, layer.visible])).toEqual([[doc.groundLayerId, true], ['low', true], ['high', true]])
    high.color = colour
    expect(unwrapped(doc).next.nodes.first.layerId).toBe('high')
    expect(unwrapped(doc).plan.layersShown).toEqual([])
  })

  it('puts the shapes on the layer the shape stands on where one layer more would be more than a diagram holds, and counts them', () => {
    const doc = drawn()
    for (let i = doc.layers.length; i < 200; i++) doc.layers.push(createLayer(`Layer ${i + 1}`, i, `l${i}`))
    const { next, plan } = unwrapped(doc)
    expect(plan.crowded).toBe(3)
    expect(plan.layersAdded).toEqual([])
    expect(next.layers).toHaveLength(200)
    expect(next.nodes.first.layerId).toBe(doc.groundLayerId)
  })
})

describe('where the shapes stand (U3)', () => {
  it('carries the place that a shape inside says of a later phase as far as the block is carried', () => {
    const doc = drawn()
    doc.phases = [
      { id: 'p_now', name: 'Now' },
      { id: 'p_next', name: 'Next' },
    ]
    doc.diagrams!.g.nodes.mid.later = [{ from: 'p_next', position: { x: 300, z: 900 } }]
    const { next, plan } = unwrapped(doc)
    expect(plan.moved).toBe(true)
    expect(next.nodes.mid.later).toEqual([{ from: 'p_next', position: { x: 300 + plan.move.x, z: 900 + plan.move.z } }])
    expect(doc.diagrams!.g.nodes.mid.later).toEqual([{ from: 'p_next', position: { x: 300, z: 900 } }])
  })

  it('moves a diagram drawn inside as one block to the free place nearest to where the shape stood, its connectors and their bend points with it', () => {
    const doc = drawn()
    const { next, plan } = unwrapped(doc)
    // Three shapes 300 apart would land on Source and After, 240 from the shape: they move.
    expect(plan.moved).toBe(true)
    expect(overlaps(next, ['first', 'mid', 'last'])).toEqual([])
    // As one block: every shape and every bend point of the connectors inside by the same way.
    for (const id of ['first', 'mid', 'last']) {
      expect(next.nodes[id].position).toEqual({ x: doc.diagrams!.g.nodes[id].position.x + plan.move.x, z: doc.diagrams!.g.nodes[id].position.z + plan.move.z })
    }
    expect(next.edges.b.waypoints).toEqual([{ x: 150 + plan.move.x, z: 60 + plan.move.z }])
    // The bend point of the shape's own connector stays where it was.
    expect(next.edges.leaves.waypoints).toEqual([{ x: 120, z: -100 }])
    // The box round them, one step wider all round, touches nothing that stays; one step nearer it would.
    const box = footprintUnion(['first', 'mid', 'last'].map((id) => next.nodes[id])) as Rect2
    const wide = (by: number, shift = 0): Rect2 => ({ minX: box.minX - by, maxX: box.maxX + by, minZ: box.minZ - by + shift, maxZ: box.maxZ + by + shift })
    const staying = ['source', 'after'].map((id) => footprintBounds(next.nodes[id]))
    expect(staying.some((rect) => rectsIntersect(wide(20), rect))).toBe(false)
    // Of two places as near, north and south of the row, the one further south is taken.
    expect(plan.move.x).toBe(0)
    expect(plan.move.z).toBeGreaterThan(0)
    expect(staying.some((rect) => rectsIntersect(wide(20, -20), rect))).toBe(true)
  })

  it('keeps the places where the shape stands within the box round them and none of them touches a shape that stays', () => {
    const doc = drawn()
    // The same three, drawn where nothing stands: south of the row, round the shape's own x.
    for (const node of Object.values(doc.diagrams!.g.nodes)) node.position = { x: node.position.x, z: 400 }
    doc.nodes.w.position = { x: 0, z: 400 }
    const { next, plan } = unwrapped(doc)
    expect(plan.moved).toBe(false)
    expect(next.nodes.first.position).toEqual({ x: -300, z: 400 })
    // The shape moved away from them since: they come out where it stands.
    doc.nodes.w.position = { x: 0, z: 2000 }
    const away = unwrapped(doc)
    expect(away.plan.moved).toBe(true)
    expect(away.next.nodes.mid.position).toEqual({ x: 0, z: 2000 })
    // A zone is no obstacle. A shape on another layer is one for shapes that come onto a new layer (they were
    // never drawn here, and the flat view draws all layers in one plane).
    const zoned = drawn()
    zoned.nodes.source.kind = 'zone'
    zoned.nodes.after.kind = 'zone'
    expect(unwrapped(zoned).plan.moved).toBe(false)
    const upper = createLayer('Upper', 1, 'upper')
    zoned.layers.push(upper)
    zoned.nodes.blocker = createNode({ id: 'blocker', concept: 'step', layerId: 'upper', x: 300, z: 0, theme: 'classic' })
    expect(unwrapped(zoned).plan.moved).toBe(true)
    // Shapes that come back onto a layer the diagram has may stand under a shape of another layer, as they did
    // before a wrap: only a shape of their own layer is in their way.
    zoned.layers.push(createLayer('Checks', 2, 'checks'))
    expect(unwrapped(zoned).plan.moved).toBe(false)
    zoned.nodes.blocker.layerId = 'checks'
    expect(unwrapped(zoned).plan.moved).toBe(true)
  })

  it('searches by the grid step where the diagram snaps, and shapes that stood on the grid stay on it', () => {
    const doc = drawn()
    doc.nodes.w.position = { x: 10, z: 0 }
    const { plan } = unwrapped(doc, 'w', { grid: 40 })
    expect(plan.move.x % 40).toBe(0)
    expect(plan.move.z % 40).toBe(0)
    expect(overlaps(unwrapped(doc, 'w', { grid: 40 }).next, ['first', 'mid', 'last'])).toEqual([])
  })
})

describe('ids (U4)', () => {
  it('gives a shape or a connector of the diagram inside whose id the diagram has a new one, and its connectors, the ways said and the scenarios follow', () => {
    const doc = drawn()
    const inner = doc.diagrams!.g
    // "source" and "arrives" are taken by the diagram; so is the shape's own id.
    inner.nodes = { source: { ...inner.nodes.first, id: 'source' }, mid: inner.nodes.mid, w: { ...inner.nodes.last, id: 'w' } }
    inner.edges = { arrives: { ...inner.edges.a, id: 'arrives', source: { nodeId: 'source', side: 'auto' } }, b: { ...inner.edges.b, target: { nodeId: 'w', side: 'auto' } } }
    doc.edges.arrives.target.inside = 'source'
    doc.edges.leaves.source.inside = 'w'
    doc.factory = {
      ...DEFAULT_FACTORY_DOC,
      scenarios: [scenario('s', 'Through', { starts: [{ at: { node: 'source', diagram: 'g' }, when: 0 }], steps: [{ id: 'one', hops: [{ edge: 'arrives' }, { edge: 'arrives', diagram: 'g' }], say: '', at: { node: 'w', diagram: 'g' } }] })],
    }
    let made = 0
    const { next, plan } = unwrapped(doc, 'w', { id: (prefix) => `${prefix}${++made}` })
    // The first id made is the new layer's ("Checks"), then the two shapes', then the connector's.
    expect(plan.layersAdded.map((added) => added.layer.id)).toEqual(['l1'])
    expect(plan.shapes.map((one) => [one.from, one.id])).toEqual([['source', 'n2'], ['mid', 'mid'], ['w', 'n3']])
    expect(plan.edges).toEqual([{ from: 'arrives', id: 'e4' }, { from: 'b', id: 'b' }])
    expect(Object.keys(next.nodes).sort()).toEqual(['after', 'mid', 'n2', 'n3', 'source'])
    expect(next.nodes.n2).toMatchObject({ id: 'n2', label: 'Event' })
    expect(next.edges.e4).toMatchObject({ id: 'e4', source: { nodeId: 'n2' }, target: { nodeId: 'mid' } })
    expect(next.edges.b.target.nodeId).toBe('n3')
    // The shape's own connectors, which said the shapes by the ids they had inside.
    expect(next.edges.arrives.target).toEqual({ nodeId: 'n2', side: 'w', offset: 0.5 })
    expect(next.edges.leaves.source).toEqual({ nodeId: 'n3', side: 'auto' })
    expect(next.factory!.scenarios[0].starts).toEqual([{ at: { node: 'n2' }, when: 0 }])
    expect(next.factory!.scenarios[0].steps[0]).toMatchObject({ hops: [{ edge: 'arrives' }, { edge: 'e4' }], at: { node: 'n3' } })
    const read = parseDocument(serializeDocument(next))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(next)
  })
})

describe('refused, with one sentence, and nothing is planned (U8)', () => {
  const refused = (doc: ArchDocument, content: DiagramContent, shape: ID): string | null => {
    const copy = structuredClone(doc)
    const sentence = unwrapRefusal(doc, content, shape)
    expect(planUnwrap(doc, content, shape)).toBeNull()
    expect(doc).toEqual(copy)
    return sentence
  }

  it('a diagram that several shapes open', () => {
    const doc = drawn()
    doc.nodes.after.explodesTo = 'g'
    expect(refused(doc, doc, 'w')).toBe('1 other shape opens “Inside CI” too, so it cannot come out of this one.')
    doc.nodes.source.explodesTo = 'g'
    expect(refused(doc, doc, 'w')).toBe('2 other shapes open “Inside CI” too, so it cannot come out of this one.')
  })

  it('a locked shape, its locked layer, and a locked layer that would take shapes', () => {
    const doc = drawn()
    doc.nodes.w.locked = true
    expect(refused(doc, doc, 'w')).toBe('CI is locked: unlock it to unwrap it.')
    doc.nodes.w.locked = false
    doc.layers[0].locked = true
    expect(refused(doc, doc, 'w')).toBe('Layer 1 is locked: unlock it to unwrap onto it.')
    doc.layers[0].locked = false
    doc.layers.push({ ...createLayer('Checks', 1, 'checks'), locked: true })
    expect(refused(doc, doc, 'w')).toBe('Checks is locked: unlock it to unwrap onto it.')
    doc.layers[1].locked = false
    expect(unwrapRefusal(doc, doc, 'w')).toBeNull()
    expect(planUnwrap(doc, doc, 'w')).not.toBeNull()
  })

  it('a shape that opens the diagram it stands in, or one above it', () => {
    const inner = drawn()
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'gx'
    host.diagrams = { gx: { id: 'gx', name: 'Inside Step', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, views: [] }, g: inner.diagrams!.g }
    // A shape of "gx" that opens "gx" itself.
    host.diagrams.gx.nodes.after.explodesTo = 'gx'
    expect(refused(host, host.diagrams.gx, 'after')).toBe('After opens the diagram it stands in.')
    // A shape of "g", two levels down, that opens "gx", which holds it.
    host.diagrams.g.nodes.mid.explodesTo = 'gx'
    expect(refused(host, host.diagrams.g, 'mid')).toBe('Build opens the diagram it stands in.')
  })

  it('says nothing where there is nothing to unwrap: no such shape, no diagram inside, a diagram with no shape', () => {
    const doc = drawn()
    expect(refused(doc, doc, 'nobody')).toBeNull()
    expect(refused(doc, doc, 'source')).toBeNull()
    doc.diagrams!.g.nodes = {}
    expect(refused(doc, doc, 'w')).toBeNull()
  })
})
