import { beforeEach, describe, expect, it } from 'vitest'
import { flattenToRoot } from '../model/diagrams'
import type { ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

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

describe('wrapping shapes in a new shape', () => {
  it('makes one new shape that holds them as its diagram inside, in one undo step', () => {
    const f = line()
    const steps = s().past.length
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    expect(id).toBeTruthy()
    expect(s().past.length).toBe(steps + 1)
    const doc = s().doc
    const shape = doc.nodes[id]
    // It stands on the layer that holds most of them, where they stood.
    expect(shape).toMatchObject({ label: 'CI pipeline', concept: 'ci-pipeline', layerId: f.checks })
    expect(shape.position.x).toBeGreaterThan(300)
    expect(shape.position.x).toBeLessThan(1200)
    expect(Object.keys(doc.nodes).sort()).toEqual([f.ticket, f.review, id].sort())
    const inner = doc.diagrams?.[shape.explodesTo as ID]
    expect(inner?.name).toBe('Inside CI pipeline')
    expect(Object.keys(inner?.nodes ?? {})).toEqual(f.middle)
    expect(Object.keys(inner?.edges ?? {})).toEqual([f.e2, f.e3, f.e4, f.back])
    // Two layers inside, named as the two outside; every id of them is new.
    expect(inner?.layers.map((layer) => layer.name)).toEqual(['Layer 1', 'Checks'])
    expect(inner?.layers.some((layer) => layer.id === f.layer || layer.id === f.checks)).toBe(false)
    expect(inner?.nodes[f.build].layerId).toBe(inner?.layers[0].id)
    expect(inner?.nodes[f.lint].layerId).toBe(inner?.layers[1].id)
    // The two connectors that crossed end at it, each saying the shape it led to.
    expect(doc.edges[f.e1].target).toEqual({ nodeId: id, side: 'auto', inside: f.build })
    expect(doc.edges[f.e5].source).toEqual({ nodeId: id, side: 'auto', inside: f.integration })
    // The story has every step; a hop inside names the new diagram; a start at a wrapped shape stays at it, inside.
    expect(scenarioOf(f.told)?.steps.map((step) => step.hops[0])).toEqual([
      { edge: f.e1 },
      { edge: f.e2, diagram: inner?.id },
      { edge: f.e3, diagram: inner?.id },
      { edge: f.e4, diagram: inner?.id },
      { edge: f.e5 },
    ])
    expect(scenarioOf(f.told)?.expects[0].at).toEqual({ node: f.unit, diagram: inner?.id })
    expect(scenarioOf(f.rebuild)?.starts).toEqual([{ at: { node: f.build, diagram: inner?.id }, when: 0 }])
  })

  it('is undone to the very document it was, scenarios too, and redone', () => {
    const f = line()
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on the layer the three leave.
    s().addNode({ concept: 'step', label: 'Stays', layerId: f.checks, x: 900, z: 300 })
    const before = s().doc
    const copy = structuredClone(before)
    const id = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline', layerId: f.layer }) as ID
    const after = s().doc
    expect(after.nodes[id].layerId).toBe(f.layer)
    s().undo()
    expect(s().doc).toEqual(copy)
    expect(s().doc.factory).toEqual(copy.factory)
    expect(s().doc.diagrams).toBeUndefined()
    s().redo()
    expect(s().doc).toEqual(after)
    expect(s().doc.nodes[id].explodesTo).toBeTruthy()
  })

  it('answers null and changes nothing for fewer than two shapes, a layer they do not stand on, and a full document', () => {
    const f = line()
    const before = s().doc
    const steps = s().past.length
    expect(s().wrapNodes([f.build], { concept: 'step', label: 'Step' })).toBeNull()
    expect(s().wrapNodes([f.build, f.build, 'nobody', f.e1], { concept: 'step', label: 'Step' })).toBeNull()
    expect(s().wrapNodes([f.ticket, f.review], { concept: 'step', label: 'Step', layerId: f.checks })).toBeNull()
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(steps)
    useDoc.setState({ doc: { ...before, diagrams: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`d${i}`, { id: `d${i}`, name: 'D', layers: before.layers, groundLayerId: before.groundLayerId, nodes: {}, edges: {}, views: [] }])) } })
    const full = s().doc
    expect(s().wrapNodes(f.middle, { concept: 'step', label: 'Step' })).toBeNull()
    expect(s().doc).toBe(full)
  })

  it('is written and read with no repair, also when wrapped inside an open diagram', () => {
    const f = line()
    const outer = s().wrapNodes(f.middle, { concept: 'ci-pipeline', label: 'CI pipeline' }) as ID
    let read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(s().doc)

    // Inside it: Lint and Unit tests wrapped once more.
    const outerDiagram = s().doc.nodes[outer].explodesTo as ID
    s().enterDiagram(outer)
    expect(s().doc.openDiagramId).toBe(outerDiagram)
    const steps = s().past.length
    const deeper = s().wrapNodes([f.lint, f.unit], { kind: 'roundedBox', label: 'Tests' }) as ID
    expect(s().past.length).toBe(steps + 1)
    const deep = s().doc.nodes[deeper].explodesTo as ID
    expect(Object.keys(s().doc.nodes).sort()).toEqual([f.build, f.integration, deeper].sort())
    // The story's hop between the two is two diagrams deep now; the ones beside it name the open diagram still.
    expect(scenarioOf(f.told)?.steps.map((step) => step.hops[0].diagram)).toEqual([undefined, outerDiagram, deep, outerDiagram, undefined])
    const flat = flattenToRoot(s().doc)
    expect(Object.keys(flat.diagrams ?? {}).sort()).toEqual([outerDiagram, deep].sort())
    expect(Object.keys(flat.diagrams?.[deep].nodes ?? {})).toEqual([f.lint, f.unit])
    expect(flat.diagrams?.[outerDiagram].nodes[deeper].explodesTo).toBe(deep)
    read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(flat)

    // The ways the diagram above says into shapes that stayed are as they were.
    expect(s().doc.trail?.[0].edges[f.e1].target.inside).toBe(f.build)
    expect(s().doc.trail?.[0].edges[f.e5].source.inside).toBe(f.integration)

    // And back: the open diagram is as it was before the second wrap.
    s().undo()
    expect(Object.keys(s().doc.nodes)).toEqual(f.middle)
    expect(scenarioOf(f.told)?.steps.map((step) => step.hops[0].diagram)).toEqual([undefined, outerDiagram, outerDiagram, outerDiagram, undefined])
    // One level deep: Build wrapped inside, which the connector from Ticket goes in at. It goes in at the new
    // shape now, where the app chooses; Mod+Z is the exact way back.
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on Build's layer.
    s().addNode({ concept: 'step', label: 'Stays', layerId: s().doc.nodes[f.build].layerId, x: 300, z: 300 })
    const above = s().doc.trail?.[0].edges[f.e1]
    const inFront = s().wrapNodes([f.build, f.lint], { concept: 'step', label: 'Front' }) as ID
    expect(s().doc.trail?.[0].edges[f.e1].target).toEqual({ nodeId: outer, side: 'auto', inside: inFront })
    expect(s().doc.trail?.[0].edges[f.e5].source.inside).toBe(f.integration)
    read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    s().undo()
    expect(s().doc.trail?.[0].edges[f.e1]).toBe(above)
    expect(s().doc.trail?.[0].edges[f.e1].target.inside).toBe(f.build)
    // A shape that holds a diagram can be wrapped, and still opens it.
    s().exitDiagram()
    const again = s().wrapNodes([outer, f.review], { concept: 'step', label: 'Delivery' }) as ID
    const holder = s().doc.diagrams?.[s().doc.nodes[again].explodesTo as ID]
    expect(holder?.nodes[outer].explodesTo).toBe(outerDiagram)
    expect(s().doc.diagrams?.[outerDiagram]).toBeTruthy()
    expect(scenarioOf(f.told)?.steps).toHaveLength(5)
  })
})
