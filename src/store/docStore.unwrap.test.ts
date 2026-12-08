import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { applyUnwrap, planUnwrap } from '../model/unwrap'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

/** The Unwrap as the command runs it: one recipe over `applyUnwrap` on the open diagram. False when there is no plan. */
function unwrap(shape: ID, hints: { entry?: ID; exit?: ID } = {}): boolean {
  const doc = s().doc
  const plan = planUnwrap(doc, doc, shape, hints)
  if (!plan) return false
  s().apply((d) => applyUnwrap(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan))
  return true
}

/**
 * "Ticket, Build, Lint, Unit tests, Integration tests, Review" in the open diagram: a line, a way back for
 * failed work, a story through it and a scenario that starts at Build.
 */
function line() {
  const layer = s().doc.layers[0].id
  const checks = s().addLayer({ relativeTo: layer, where: 'above', name: 'Checks' })
  const add = (concept: string, label: string, x: number, layerId = layer): ID => s().addNode({ concept, label, layerId, x, z: 0 })
  const ticket = add('trigger', 'Ticket', 0)
  const build = add('step', 'Build', 300)
  const lint = add('step', 'Lint', 600, checks)
  const unit = add('step', 'Unit tests', 900, checks)
  const integration = add('step', 'Integration tests', 1200, checks)
  const review = add('reviewer', 'Review', 1500)
  const link = (source: ID, target: ID): ID => s().addEdge({ source, target }) as ID
  const e1 = link(ticket, build)
  const e2 = link(build, lint)
  const e3 = link(lint, unit)
  const e4 = link(unit, integration)
  const e5 = link(integration, review)
  const back = link(integration, build)
  s().updateEdge(back, { factory: { on: 'failed' } })
  const told = s().addScenario({
    name: 'A ticket goes through',
    starts: [{ at: { node: ticket }, when: 0 }],
    steps: [e1, e2, e3, e4, e5].map((edge, i) => ({ id: `s${i}`, hops: [{ edge }], say: `Step ${i + 1}.` })),
    expects: [{ measure: 'line', at: { node: unit }, is: 'under', value: 3 }],
  })
  const rebuild = s().addScenario({ name: 'A rebuild', starts: [{ at: { node: build }, when: 0 }] })
  return { layer, checks, ticket, build, lint, unit, integration, review, e1, e2, e3, e4, e5, back, told, rebuild, middle: [build, lint, unit, integration] }
}

const scenarioOf = (id: ID) => s().doc.factory?.scenarios.find((scenario) => scenario.id === id)

beforeEach(() => {
  s().newDocument('Test')
})

describe('unwrapping a shape', () => {
  it('puts its diagram back onto the open diagram in one undo step: the document before the wrap, scenarios too', () => {
    const f = line()
    const before = structuredClone(s().doc)
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    const inner = s().doc.nodes[id].explodesTo as ID
    const steps = s().past.length
    expect(unwrap(id)).toBe(true)
    expect(s().past.length).toBe(steps + 1)
    const doc = s().doc
    expect(doc.nodes[id]).toBeUndefined()
    expect(doc.diagrams?.[inner]).toBeUndefined()
    expect(doc).toEqual(before)
    // The store's own cleaning after the recipe took nothing out of the scenarios: every reference was re-pointed first.
    expect(scenarioOf(f.told)?.steps.map((step) => step.hops[0])).toEqual([{ edge: f.e1 }, { edge: f.e2 }, { edge: f.e3 }, { edge: f.e4 }, { edge: f.e5 }])
    expect(scenarioOf(f.told)?.expects[0].at).toEqual({ node: f.unit })
    expect(scenarioOf(f.rebuild)?.starts).toEqual([{ at: { node: f.build }, when: 0 }])
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(doc)
  })

  it('is undone to the very document it was, and redone; a second undo is the document before the wrap', () => {
    const f = line()
    const start = s().doc
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    const wrapped = s().doc
    unwrap(id)
    const after = s().doc
    s().undo()
    expect(s().doc).toBe(wrapped)
    s().redo()
    expect(s().doc).toBe(after)
    s().undo()
    s().undo()
    expect(s().doc).toBe(start)
  })

  it('a start at the shape itself becomes a start at the way in, and what else named the shape goes with it', () => {
    const f = line()
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    const at = s().addScenario({ name: 'At the shape', starts: [{ at: { node: id }, when: 0 }], expects: [{ measure: 'line', at: { node: id }, is: 'under', value: 3 }] })
    unwrap(id, { entry: f.lint })
    expect(scenarioOf(at)?.starts).toEqual([{ at: { node: f.lint }, when: 0 }])
    expect(scenarioOf(at)?.expects).toEqual([])
  })

  it('inside an open diagram: what came out stands in it, and a way the diagram above said into the shape names the way in', () => {
    const f = line()
    const outer = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    const outerDiagram = s().doc.nodes[outer].explodesTo as ID
    s().enterDiagram(outer)
    const inFront = s().wrapNodes([f.build, f.lint], { concept: 'step', label: 'Front' }) as ID
    // The connector from Ticket went in at Build: after the wrap inside, at the new shape (one level deep).
    expect(s().doc.trail?.[0].edges[f.e1].target.inside).toBe(inFront)
    const steps = s().past.length
    expect(unwrap(inFront)).toBe(true)
    expect(s().past.length).toBe(steps + 1)
    expect(Object.keys(s().doc.nodes).sort()).toEqual([...f.middle].sort())
    // It names the way in now: the first shape that came out.
    expect(s().doc.trail?.[0].edges[f.e1].target).toEqual({ nodeId: outer, side: 'auto', inside: f.build })
    expect(scenarioOf(f.told)?.steps.map((step) => step.hops[0].diagram)).toEqual([undefined, outerDiagram, outerDiagram, outerDiagram, undefined])
    const read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    s().exitDiagram()
    expect(Object.keys(s().doc.diagrams ?? {})).toEqual([outerDiagram])
  })

  it('changes nothing where there is no plan: a shape with no diagram inside, a locked shape, a diagram that two shapes open', () => {
    const f = line()
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    const steps = s().past.length
    expect(unwrap(f.ticket)).toBe(false)
    s().updateNode(id, { locked: true })
    expect(unwrap(id)).toBe(false)
    s().updateNode(id, { locked: false })
    s().linkSubDiagram([f.review], s().doc.nodes[id].explodesTo as ID)
    expect(unwrap(id)).toBe(false)
    expect(s().past.length).toBe(steps + 3)
    expect(s().doc.nodes[id].explodesTo).toBeTruthy()
  })
})

describe('the store lets go of a shape inside that an end said', () => {
  /** Ticket, Build, Lint, Unit tests, Integration tests, Review with the four in the middle wrapped: the new shape, its diagram and the two connectors at it. */
  function wrappedLine() {
    const f = line()
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    return { ...f, id, inner: s().doc.nodes[id].explodesTo as ID }
  }

  it('S1: an end that is given another shape lets go, unless the same patch says one; a slide along its own shape keeps it', () => {
    const f = wrappedLine()
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'auto', inside: f.build })
    // Along its own shape: another side, a place on it. Kept.
    s().updateEdge(f.e1, { target: { side: 'w', offset: 0.5 } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'w', offset: 0.5, inside: f.build })
    s().updateEdge(f.e1, { target: { nodeId: f.id, side: 'n' } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'n', offset: 0.5, inside: f.build })
    // Dropped on another shape: gone, in that step, and back with its undo.
    s().updateEdge(f.e1, { target: { nodeId: f.review, side: 'auto' } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.review, side: 'auto' })
    s().undo()
    expect(s().doc.edges[f.e1].target.inside).toBe(f.build)
    // The patch gives one with the shape: taken as given.
    s().updateEdges([f.e5], { source: { nodeId: f.id, inside: f.lint } })
    expect(s().doc.edges[f.e5].source.inside).toBe(f.lint)
    s().updateEdge(f.e1, { target: { nodeId: f.review } })
    s().updateEdge(f.e1, { target: { nodeId: f.id, inside: f.unit } })
    expect(s().doc.edges[f.e1].target).toMatchObject({ nodeId: f.id, inside: f.unit })
  })

  it('S1: the place on the shape inside stays through a slide of the end, and goes when the end is given another shape or says another shape inside', () => {
    const f = wrappedLine()
    const place = { side: 'n', offset: -0.4 } as const
    s().updateEdge(f.e1, { target: { inside: f.build, insideAt: place } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'auto', inside: f.build, insideAt: place })
    // Along its own shape in the diagram above: kept.
    s().updateEdge(f.e1, { target: { nodeId: f.id, side: 'w', offset: 0.5 } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'w', offset: 0.5, inside: f.build, insideAt: place })
    // Another shape inside, with no place said for it: the app chooses again.
    s().updateEdge(f.e1, { target: { inside: f.unit } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'w', offset: 0.5, inside: f.unit })
    s().undo()
    expect(s().doc.edges[f.e1].target.insideAt).toEqual(place)
    // Nothing said, or another shape above: no key of the place is left.
    s().updateEdge(f.e1, { target: { inside: undefined } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'w', offset: 0.5 })
    s().undo()
    s().updateEdge(f.e1, { target: { nodeId: f.review, side: 'auto' } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.review, side: 'auto' })
  })

  it('S2: a shape inside patched to nothing leaves no key behind, and the document is written and read with no repair', () => {
    const f = wrappedLine()
    s().updateEdge(f.e1, { target: { inside: undefined } })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.id, side: 'auto' })
    expect('inside' in s().doc.edges[f.e1].target).toBe(false)
    const read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
  })

  it('S3: a shape inside is deleted while its diagram is open: the connector above lets go in the same undo step, and undo gives both back', () => {
    const f = wrappedLine()
    s().enterDiagram(f.id)
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on Build's layer.
    s().addNode({ concept: 'step', label: 'Stays', layerId: s().doc.nodes[f.build].layerId, x: 300, z: 300 })
    const before = s().doc
    const steps = s().past.length
    s().removeItems([f.build], [])
    expect(s().past.length).toBe(steps + 1)
    expect(s().doc.trail?.[0].edges[f.e1].target).toEqual({ nodeId: f.id, side: 'auto' })
    expect(s().doc.trail?.[0].edges[f.e5].source.inside).toBe(f.integration)
    s().undo()
    expect(s().doc).toBe(before)
    expect(s().doc.trail?.[0].edges[f.e1].target.inside).toBe(f.build)
    // Its layer deleted: the shapes on it go, and so does what said them.
    const layer = s().doc.nodes[f.integration].layerId
    s().removeLayer(layer)
    expect(s().doc.nodes[f.integration]).toBeUndefined()
    expect(s().doc.trail?.[0].edges[f.e5].source).toEqual({ nodeId: f.id, side: 'auto' })
    s().exitDiagram()
    expect(s().doc.edges[f.e5].source).toEqual({ nodeId: f.id, side: 'auto' })
    const read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
  })

  it('S3: "Remove the diagram inside" and a shape pointed at another diagram: no end of that shape says anything, in one undo step', () => {
    const f = wrappedLine()
    const wrapped = s().doc
    s().linkSubDiagram([f.id], null)
    expect([s().doc.edges[f.e1].target, s().doc.edges[f.e5].source]).toEqual([{ nodeId: f.id, side: 'auto' }, { nodeId: f.id, side: 'auto' }])
    s().undo()
    expect(s().doc).toBe(wrapped)
    // Pointed at another diagram, which has no shape of those names.
    const other = s().createSubDiagram(f.review) as ID
    s().linkSubDiagram([f.id], other)
    expect([s().doc.edges[f.e1].target, s().doc.edges[f.e5].source]).toEqual([{ nodeId: f.id, side: 'auto' }, { nodeId: f.id, side: 'auto' }])
  })

  it('a reversed connector keeps what its ends say: the way in is the way out', () => {
    const f = wrappedLine()
    const edge = s().doc.edges[f.e1]
    s().updateEdge(f.e1, { source: { ...edge.target }, target: { ...edge.source, inside: undefined } })
    expect(s().doc.edges[f.e1].source).toEqual({ nodeId: f.id, side: 'auto', inside: f.build })
    expect(s().doc.edges[f.e1].target).toEqual({ nodeId: f.ticket, side: 'auto' })
  })
})
