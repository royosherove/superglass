import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { settledInto } from '../geometry/testing/sankeys'
import { createNode, FIRST_LAYER_NAME } from '../model/defaults'
import { contentOf } from '../model/diagrams'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { parseDocument } from '../model/validate'
import { checkDocument, checkReport } from './check'
import { checkSteps } from './checkBound'
import type { Finding } from './check'
import { planCures } from './cures'
import type { ConnectorCure, ConnectorOperation, CurePlan } from './cures'
import { applyOps, createFromOps } from './ops'
import { depot } from './testing/depotDrawings'
import type { DepotAsked } from './testing/depotDrawings'

/**
 * The plan of cures (./cures.ts): what it cures and how, what it never touches, and that the operations it hands
 * out give the drawing it judged. How much it cures of many drawings is ./cures.table.test.ts; its bound is
 * ./cures.bound.test.ts.
 */

type Raw = Record<string, unknown>

const made = (...ops: Raw[]): ArchDocument => createFromOps('Bakery', ops).doc
const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z }, size: { width: 120, depth: 80 }, ...more })
const join = (id: string, from: string, to: string, more: Raw = {}): Raw => ({ op: 'connect', id, from, to, ...more })
const applied = (doc: ArchDocument, plan: CurePlan): ArchDocument => (plan.operations.length === 0 ? doc : applyOps(doc, plan.operations).doc)
const turnsOf = (plan: CurePlan): ConnectorOperation[] => plan.operations.filter((operation) => operation.op === 'updateConnector')
const turned = (plan: CurePlan): ConnectorCure[] => plan.cures.filter((cure) => cure.way !== 'layer')
const kindsOf = (findings: readonly Finding[]): string[] => findings.map((finding) => finding.kind)
const whys = (plan: CurePlan): string[] => plan.left.map(({ finding, why }) => `${finding.kind}: ${why}`)
const keyOf = ({ diagram, kind, shapes, connectors }: Finding): string => JSON.stringify([diagram, kind, shapes, connectors])

/** What a cure never changes of a connector: all but its sides, its bend points and the place of its words. */
const standing = ({ source, target, waypoints: _bends, labelAlong: _along, ...rest }: EdgeItem) => ({ ...rest, from: source.nodeId, to: target.nodeId })

/** Mill, oven and shop in one row, and a connector from the first to the last. */
const row = (...connector: Raw[]): ArchDocument => made(box('mill', 0, 0), box('oven', 220, 0), box('shop', 440, 0), ...connector)

/** A document of which nothing can be written: a plan that writes throws. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(frozen)
  }
  return value
}

describe('what a plan cures', () => {
  it('a straight connector through a shape is bent round it and stays straight', () => {
    const doc = row(join('flour', 'mill', 'shop', { routing: 'straight' }))
    expect(kindsOf(checkDocument(doc))).toEqual(['through'])
    const plan = planCures(doc)
    expect(turned(plan).map(({ connector, way, gone }) => ({ connector, way, gone: kindsOf(gone) }))).toEqual([{ connector: 'flour', way: 'bends', gone: ['through'] }])
    const after = applied(doc, plan)
    expect(checkDocument(after)).toEqual([])
    expect(after.edges.flour.routing).toBe('straight')
    expect(after.edges.flour.waypoints?.length).toBeGreaterThan(0)
    expect(after.nodes).toEqual(doc.nodes)
    expect({ left: plan.left, before: plan.before, ended: plan.ended }).toEqual({ left: [], before: 1, ended: false })
  })

  it('a curved connector is bent too and stays curved', () => {
    // On a layer between, where the app does not lead a line round a shape by itself.
    const doc = made({ op: 'addLayer', name: 'Cellar', where: 'below' }, box('mill', 0, 0), box('oven', 220, 0, { layer: 'Cellar' }), box('shop', 440, 0), join('flour', 'mill', 'shop', { routing: 'curved' }))
    expect(kindsOf(checkDocument(doc))).toEqual(['through'])
    const after = applied(doc, planCures(doc))
    expect(checkDocument(after)).toEqual([])
    expect(after.edges.flour.routing).toBe('curved')
  })

  it('a connector that goes round its own end gets its sides back', () => {
    const doc = made(box('mill', 0, 0), box('shop', 440, 0), join('flour', 'mill', 'shop', { fromSide: 'w', toSide: 'e' }))
    expect(kindsOf(checkDocument(doc))).toEqual(['loop'])
    const plan = planCures(doc)
    expect(plan.operations).toEqual([{ op: 'updateConnector', connector: 'flour', fromSide: 'auto', toSide: 'auto' }])
    expect(checkDocument(applied(doc, plan))).toEqual([])
  })

  it('bend points that make the fault go, and the cure says so', () => {
    const doc = row(join('flour', 'mill', 'shop', { waypoints: [{ x: 220, z: 0 }] }))
    expect(kindsOf(checkDocument(doc))).toContain('through')
    const plan = planCures(doc)
    expect(turned(plan).map(({ bendPointsGone, operation }) => ({ bendPointsGone, waypoints: operation.waypoints }))).toEqual([{ bendPointsGone: true, waypoints: [] }])
    expect(checkDocument(applied(doc, plan))).toEqual([])
  })

  it('a place along a side goes with the side', () => {
    const doc = made({ op: 'addLayer', name: 'Cellar', where: 'below' }, box('mill', 0, 0), box('oven', 220, 0, { layer: 'Cellar' }), box('shop', 440, 0), join('flour', 'mill', 'shop', { fromSide: 'e', fromOffset: 0.25, toSide: 'w', toOffset: 0.25 }))
    expect(kindsOf(checkDocument(doc))).toEqual(['through'])
    const plan = planCures(doc)
    // A side that is free again takes its place with it; of one that is chosen anew it has to be said.
    expect(turnsOf(plan).map(({ fromSide, fromOffset, toSide, toOffset }) => ({ fromSide, fromOffset, toSide, toOffset }))).toEqual([{ fromSide: 'auto', toSide: 'n', toOffset: null }])
    const { flour } = applied(doc, plan).edges
    expect([flour.source.offset, flour.target.offset]).toEqual([undefined, undefined])
  })

  it('a label on a shape moves along its line, and not where a person placed it', () => {
    const drawn = (labelAlong?: number): ArchDocument =>
      // The words of the long connector stand at its middle, where the oven's corner reaches; the line itself is clear of it.
      made(box('mill', 0, 0), box('shop', 800, 0), box('oven', 400, 40), join('flour', 'mill', 'shop', { label: 'flour', ...(labelAlong === undefined ? {} : { labelAlong }) }))
    expect(kindsOf(checkDocument(drawn()))).toEqual(['label'])
    const plan = planCures(drawn())
    expect(plan.operations).toEqual([{ op: 'updateConnector', connector: 'flour', labelAlong: 0.35 }])
    expect(checkDocument(applied(drawn(), plan))).toEqual([])
    const byHand = drawn(0.5)
    expect(kindsOf(checkDocument(byHand))).toEqual(['label'])
    expect(turnsOf(planCures(byHand)).every((operation) => operation.labelAlong === undefined)).toBe(true)
  })

  it('a diagram inside a shape that a file calls "root" is cured, and the main one stays as it is', () => {
    const inner = row(join('flour', 'mill', 'shop', { routing: 'straight' }))
    const outer = made(box('mill', 0, 0), box('oven', 220, 400), box('shop', 440, 0), join('flour', 'mill', 'shop', { routing: 'straight' }))
    outer.nodes.mill.explodesTo = 'root'
    const { layers, groundLayerId, nodes, edges, views } = inner
    const { doc } = parseDocument(JSON.stringify({ ...outer, diagrams: { root: { id: 'root', name: 'Inside', layers, groundLayerId, nodes, edges, views } } }))
    const plan = planCures(doc)
    expect(plan.operations).toHaveLength(1)
    const after = applied(doc, plan)
    expect(after.edges).toEqual(doc.edges)
    expect(checkDocument(after)).toEqual([])
  })

  it('a connector inside a shape is named with its diagram', () => {
    const doc = made(
      box('bakery', 0, 0),
      { op: 'createSubDiagram', shape: 'bakery', name: 'Inside the bakery' },
      ...[box('mill', 0, 0), box('oven', 220, 0), box('shop', 440, 0), join('flour', 'mill', 'shop', { routing: 'straight' })].map((op) => ({ ...op, diagram: 'Inside the bakery' })),
    )
    const [inside] = Object.keys(doc.diagrams ?? {})
    const plan = planCures(doc)
    expect(turnsOf(plan).map(({ diagram, connector }) => ({ diagram, connector }))).toEqual([{ diagram: inside, connector: 'flour' }])
    expect(checkDocument(applied(doc, plan))).toEqual([])
    expect(planCures(doc, { diagram: inside }).operations).toEqual(plan.operations)
    expect(planCures(doc, { diagram: null })).toEqual({ cures: [], operations: [], left: [], before: 0, ended: false })
    // The same drawing with that diagram open: the plan is of the document, not of what is open.
    const open: ArchDocument = { ...doc, ...contentOf(doc.diagrams![inside]), openDiagramId: inside, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'bakery' }] }
    expect(planCures(open).operations).toEqual(plan.operations)
  })
})

describe('the empty layer that a diagram started with', () => {
  /** A bakery whose main diagram and whose inside each keep their first layer, empty: the shapes came to stand on another one. */
  const twoEmpty = (): ArchDocument => {
    const doc = made(
      box('bakery', 0, 0),
      { op: 'createSubDiagram', shape: 'bakery', name: 'Inside' },
      ...[box('mill', 0, 0), box('oven', 220, 0), box('shop', 440, 0), join('flour', 'mill', 'shop', { routing: 'straight' })].map((op) => ({ ...op, diagram: 'g1' })),
    )
    for (const content of [doc, doc.diagrams!.g1]) {
      const [first] = content.layers
      const id = `${first.id}_used`
      content.layers.push({ ...structuredClone(first), id, name: 'Floor' })
      for (const node of Object.values(content.nodes)) node.layerId = id
    }
    return doc
  }
  const firstOf = (doc: ArchDocument, diagram?: ID): ID => (diagram === undefined ? doc : doc.diagrams![diagram]).layers[0].id

  it('is taken out of every diagram before a connector is turned, and the ground is the next one', () => {
    const doc = twoEmpty()
    expect(kindsOf(checkDocument(doc)).sort()).toEqual(['empty-layer', 'empty-layer', 'through'])
    const plan = planCures(frozen(structuredClone(doc)))
    expect(plan.operations.slice(0, 2)).toEqual([
      { op: 'removeLayer', layer: firstOf(doc) },
      { op: 'removeLayer', diagram: 'g1', layer: firstOf(doc, 'g1') },
    ])
    expect(plan.cures.map(({ way, gone }) => [way, kindsOf(gone)])).toEqual([['layer', ['empty-layer']], ['layer', ['empty-layer']], ['bends', ['through']]])
    const after = applied(doc, plan)
    expect(checkDocument(after)).toEqual([])
    expect([after.nodes, after.layers.map(({ name }) => name), after.groundLayerId]).toEqual([doc.nodes, ['Floor'], doc.layers[1].id])
  })

  it('stays where it was not asked for, and goes alone where it alone was', () => {
    const doc = twoEmpty()
    expect(whys(planCures(doc, { diagram: null, kinds: ['through'] }))).toEqual(['empty-layer: not-asked'])
    const plan = planCures(doc, { diagram: 'g1', kinds: ['empty-layer'] })
    expect([plan.operations, whys(plan)]).toEqual([[{ op: 'removeLayer', diagram: 'g1', layer: firstOf(doc, 'g1') }], ['through: not-asked']])
  })

  it.each([
    ['named', { name: 'Yard' }],
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
  ])('stays where somebody made it their own: %s', (_, change) => {
    const doc = twoEmpty()
    Object.assign(doc.layers[0], change)
    expect(planCures(doc, { diagram: null })).toMatchObject({ operations: [], before: 0 })
  })

  it('goes where the bound leaves no room for the connectors', () => {
    const doc = twoEmpty()
    const steps = checkSteps()
    checkReport(doc, {}, steps)
    const plan = planCures(doc, { stepsAtMost: steps.taken * 2.2 })
    expect(plan.ended).toBe(true)
    expect(plan.operations.map(({ op }) => op)).toEqual(['removeLayer', 'removeLayer'])
    expect(whys(plan)).toEqual(['through: bound'])
  })
})

describe('what a plan leaves', () => {
  it('a kind that was not asked for', () => {
    const doc = row(join('flour', 'mill', 'shop', { routing: 'straight' }))
    const plan = planCures(doc, { kinds: ['label', 'loop'] })
    expect({ operations: plan.operations, left: whys(plan) }).toEqual({ operations: [], left: ['through: not-asked'] })
  })

  it('shapes that lie on each other: one of them has to move', () => {
    const plan = planCures(made(box('mill', 0, 0), box('oven', 60, 20)))
    expect({ operations: plan.operations, left: whys(plan), before: plan.before }).toEqual({ operations: [], left: ['overlap: shape'], before: 1 })
  })

  it('what comes from layers that lie over one another', () => {
    const floors = ['Front', 'Middle', 'Back']
    const doc = made(
      ...floors.map((name) => ({ op: 'addLayer', name, where: 'below' })),
      ...floors.flatMap((layer) => [0, 1, 2].map((at) => box(`${layer}${at}`, at * 220, 0, { layer }))),
      join('across', 'Front0', 'Middle2', { routing: 'straight' }),
      join('along', 'Front0', 'Front1'),
      join('beneath', 'Back0', 'Back1'),
    )
    const found = kindsOf(checkDocument(doc))
    expect(found).toEqual(expect.arrayContaining(['stacked', 'through', 'shared']))
    const plan = planCures(doc)
    expect(plan.operations).toEqual([])
    expect(new Set(whys(plan))).toEqual(new Set(['stacked: shape', 'through: layers', 'shared: layers']))
  })

  it.each([
    ['locked', 'an end on a locked layer', [{ op: 'updateLayer', layer: 'l1', locked: true }]],
    ['later', 'a first day in a later phase', [{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Next year' }, { op: 'updateConnector', connector: 'flour', phase: 'Next year' }]],
    ['later', 'an end that comes in with a later phase', [{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Next year' }, { op: 'updateShape', shape: 'shop', phase: 'Next year' }]],
  ])('%s: a connector with %s', (why, _, more) => {
    const doc = applyOps(row(join('flour', 'mill', 'shop', { routing: 'straight' })), more).doc
    const plan = planCures(doc)
    expect({ operations: plan.operations, left: whys(plan), ended: plan.ended }).toEqual({ operations: [], left: [`through: ${why}`], ended: false })
  })

  it('of two connectors on one line the one that is held stays, and the other is turned', () => {
    const doc = made(
      ...['mill', 'oven'].map((id, at) => box(id, at * 300, 0)), ...['shop', 'yard'].map((id, at) => box(id, at * 300, 300)),
      { op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Next year' },
      join('flour', 'mill', 'yard', { waypoints: [{ x: 0, z: 150 }, { x: 300, z: 150 }] }), join('bread', 'oven', 'shop', { waypoints: [{ x: 300, z: 150 }, { x: 0, z: 150 }], phase: 'Next year' }),
    )
    expect(kindsOf(checkDocument(doc))).toEqual(['shared'])
    const plan = planCures(doc)
    expect(plan.left).toEqual([])
    expect(turnsOf(plan).map(({ connector }) => connector)).toEqual(['flour'])
  })

  it('a connector that no way is clear for', () => {
    // A line from the oven to itself has no other pair of sides to take, and its neighbour stands in its way.
    const doc = made(box('oven', 0, 0), box('shop', 124, 0), join('again', 'oven', 'oven', { fromSide: 'n', toSide: 'e' }))
    const plan = planCures(doc)
    expect({ operations: plan.operations, left: whys(plan) }).toEqual({ operations: [], left: ['through: no-way'] })
    expect(plan.left[0].finding).toEqual(checkDocument(doc)[0])
  })

  it('an end on a top face, and the sides of a connector from a shape to itself', () => {
    const doc = row(join('flour', 'mill', 'shop', { routing: 'straight', fromSide: 'up', toSide: 'up' }), join('again', 'oven', 'oven', { fromSide: 'n', toSide: 'e' }))
    const after = applied(doc, planCures(doc))
    expect([after.edges.flour.source.side, after.edges.flour.target.side]).toEqual(['up', 'up'])
    expect(after.edges.again).toEqual(doc.edges.again)
  })
})

describe('the band of a Sankey', () => {
  it('stays whole, also with a shape on it', () => {
    const doc = settledInto(budget())
    const band = Object.values(doc.edges)[0]
    const at = getRoutes(doc).get(band.id)!.pointAt(0.5)
    const on = Object.values(doc.nodes)[0].layerId
    const covered: ArchDocument = { ...doc, nodes: { ...doc.nodes, vase: createNode({ id: 'vase', layerId: on, x: at.x, z: at.z, label: 'Vase' }) } }
    const through = checkDocument(covered).filter(({ kind, connectors }) => kind === 'through' && connectors.includes(band.id))
    expect(through).toHaveLength(1)
    const plan = planCures(covered)
    expect(plan.operations).toEqual([])
    expect(plan.left).toContainEqual({ finding: through[0], why: 'no-way' })
  })
})

describe('what holds of every plan', () => {
  const asked: DepotAsked[] = [{ placed: 'laid' }, { placed: 'laid', routing: 'straight', shapes: 'mixed' }, { placed: 'roomy', routing: 'curved' }, { placed: 'tight' }, { placed: 'tight', shapes: 'boxes' }]
  /** The plan of a drawing, made once for every row that asks it, of a document of which nothing can be written; no row writes in the plan either. */
  const plannedOnce = (doc: ArchDocument): (() => CurePlan) => {
    let plan: CurePlan | undefined
    return () => (plan ??= frozen(planCures(frozen(structuredClone(doc)))))
  }
  const drawings = asked.flatMap((one) => [1, 2, 3].map((seed) => {
    const doc = depot(seed, one)
    return { name: JSON.stringify([seed, one]), doc, planned: plannedOnce(doc) }
  }))

  it.each(drawings)('$name: each operation leaves fewer findings and none that is new, and together they give what the plan says is left', ({ doc, planned }) => {
    const plan = planned()
    let now = doc
    let found = checkDocument(doc)
    expect(plan.before).toBe(found.length)
    for (const { operation, gone } of plan.cures) {
      now = applyOps(now, [operation]).doc
      const next = checkDocument(now)
      const were = found.map(keyOf)
      expect(next.length).toBeLessThan(found.length)
      expect(next.map(keyOf).filter((key) => !were.includes(key))).toEqual([])
      expect(gone).toEqual(found.filter((finding) => !next.map(keyOf).includes(keyOf(finding))))
      found = next
    }
    expect(plan.left.map(({ finding }) => finding)).toEqual(found)
    expect(checkDocument(applied(doc, plan))).toEqual(found)
  })

  it.each(drawings)('$name: no shape, no word and no look changes, and a connector with no finding stays as it was', ({ doc, planned }) => {
    const after = applied(doc, planned())
    const { edges: were, ...rest } = doc
    const { edges: are, ...stands } = after
    expect(stands).toEqual(rest)
    const faulty = new Set<ID>(checkDocument(doc).flatMap((finding) => finding.connectors))
    for (const edge of Object.values(were)) {
      const now = are[edge.id]
      if (!faulty.has(edge.id)) expect(now).toEqual(edge)
      expect(standing(now)).toEqual(standing(edge))
    }
  })

  it.each(drawings)('$name: with an empty first layer under it the connectors are cured as without it', ({ doc, planned }) => {
    const [ground] = doc.layers
    expect(doc.groundLayerId).toBe(ground.id)
    const first = { ...structuredClone(ground), id: 'l_first', name: FIRST_LAYER_NAME }
    const under: ArchDocument = { ...doc, layers: [first, ...doc.layers], groundLayerId: first.id }
    expect(planCures(under).operations).toEqual([{ op: 'removeLayer', layer: first.id }, ...planned().operations])
  })

  it('the same drawing gives the same plan, whatever was planned before it', () => {
    const once = drawings.map(({ planned }) => planned())
    expect(drawings.toReversed().map(({ doc }) => planCures(doc)).toReversed()).toEqual(once)
  })

  it('a second plan of a cured drawing has nothing to add', () => {
    const plans = drawings.map(({ doc, planned }) => ({ doc, plan: planned() })).filter(({ plan }) => !plan.ended)
    expect(plans.length).toBeGreaterThan(10)
    for (const { doc, plan } of plans) {
      expect(planCures(applied(doc, plan)).operations).toEqual([])
    }
  })

  it('an operation holds no word of the drawing, whatever its shapes and connectors say', () => {
    // A quote, a brace, a line break and a lone half of a pair, from their numbers.
    const words = `${String.fromCharCode(34, 125, 44, 10, 0xd83d)}removeShape`
    const doc = createFromOps(words, [box('mill', 0, 0, { label: words }), box('oven', 220, 0, { label: words }), box('shop', 440, 0), join('flour', 'mill', 'shop', { routing: 'straight', label: words })]).doc
    const plan = planCures(doc)
    expect(plan.operations).toHaveLength(1)
    expect(JSON.stringify(plan.operations)).not.toContain('removeShape')
    expect(Object.keys(plan.operations[0]).filter((key) => !['op', 'diagram', 'connector', 'fromSide', 'toSide', 'fromOffset', 'toOffset', 'waypoints', 'labelAlong'].includes(key))).toEqual([])
  })
})
