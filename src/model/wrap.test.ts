import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC } from './factory'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import { scaledFontSize, SHAPE_TEXT_SIZE } from './textSize'
import type { ArchDocument, ID, NodeItem, Scenario, ScenarioStep } from './types'
import { parseDocument, serializeDocument } from './validate'
import { applyWrap, eachRefOfScenario, liesBehind, planWrap, readyWrap, sideToward, waysInto, wrapShape } from './wrap'
import type { WrapIds } from './wrap'

const MIDDLE = ['build', 'lint', 'unit', 'integration']
const IDS: WrapIds = { diagram: 'g1', layers: ['gl1', 'gl2'] }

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
 * "Ticket, Build, Lint, Unit tests, Integration tests, Review": a line of five connectors, a way back for
 * failed work from Integration tests to Build, and a story through it.
 */
function line(): ArchDocument {
  const doc = createDocument('Line')
  const layer = doc.groundLayerId
  const shape = (id: ID, concept: string, label: string, x: number): void => {
    doc.nodes[id] = createNode({ id, concept, label, layerId: layer, x, z: 0, theme: 'classic' })
  }
  shape('ticket', 'trigger', 'Ticket', 0)
  shape('build', 'step', 'Build', 300)
  shape('lint', 'step', 'Lint', 600)
  shape('unit', 'step', 'Unit tests', 900)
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

const ci = (doc: ArchDocument): NodeItem => wrapShape(doc, { concept: 'ci-pipeline', label: 'CI pipeline' }, 'w')

/** The document after the wrap of `ids`, with what the plan said. */
function wrapped(doc: ArchDocument, ids: readonly ID[], as: { layerId?: ID; grid?: number } = {}, shape: NodeItem = ci(doc)) {
  const plan = planWrap(doc, ids, shape, as)
  if (!plan) throw new Error('no plan')
  const next: ArchDocument = structuredClone(doc)
  applyWrap(next, next, null, plan, IDS)
  return { plan, next }
}

describe('planning a wrap', () => {
  it('the new shape comes at the usual size of its kind in the share that the drawing says for the text on its shapes', () => {
    const doc = line()
    const usual = ci(doc).style.fontSize
    doc.settings.shapeFontSize = 20
    expect([ci(doc).style.fontSize, wrapShape(doc, { kind: 'roundedBox', label: 'Steps' }).style.fontSize]).toEqual([scaledFontSize(usual, SHAPE_TEXT_SIZE, 20), 20])
  })

  it('says what goes inside, what crosses and where the new shape stands, and changes nothing', () => {
    const doc = line()
    const before = structuredClone(doc)
    const plan = planWrap(doc, [...MIDDLE].reverse(), ci(doc), { grid: 20 })
    expect(plan).toMatchObject({
      inside: MIDDLE,
      between: ['e2', 'e3', 'e4', 'back'],
      crossing: ['e1', 'e5'],
      layers: [{ id: doc.groundLayerId, count: 4 }],
      layerId: doc.groundLayerId,
    })
    // The middle of the four footprints, on the grid.
    expect(plan?.at).toEqual({ x: 760, z: 0 })
    expect(plan?.shape).toMatchObject({ id: 'w', concept: 'ci-pipeline', label: 'CI pipeline', layerId: doc.groundLayerId, position: { x: 760, z: 0 } })
    expect(doc).toEqual(before)
  })

  it('is null with fewer than two different shapes of the diagram, and for a layer none of them stands on', () => {
    const doc = line()
    const other = createLayer('Other', 1)
    doc.layers.push(other)
    expect(planWrap(doc, ['build'], ci(doc))).toBeNull()
    expect(planWrap(doc, ['build', 'build'], ci(doc))).toBeNull()
    expect(planWrap(doc, ['build', 'nobody', 'e2'], ci(doc))).toBeNull()
    expect(planWrap(doc, [], ci(doc))).toBeNull()
    expect(planWrap(doc, MIDDLE, ci(doc), { layerId: other.id })).toBeNull()
    expect(planWrap(doc, MIDDLE, ci(doc), { layerId: 'nowhere' })).toBeNull()
    expect(planWrap(doc, ['build', 'lint'], ci(doc))).not.toBeNull()
    // The new shape's id is taken in this diagram: nothing is planned over the shape that has it.
    expect(planWrap(doc, ['build', 'lint'], wrapShape(doc, { concept: 'step', label: 'Step' }, 'review'))).toBeNull()
    expect(planWrap(doc, ['build', 'lint'], wrapShape(doc, { concept: 'step', label: 'Step' }, 'lint'))).toBeNull()
  })

  it('stands on the layer that holds most of the shapes, on the upper of two that hold as many, or on the one asked for', () => {
    const doc = line()
    const upper = createLayer('Checks', 1)
    doc.layers.push(upper)
    doc.nodes.lint.layerId = upper.id
    doc.nodes.unit.layerId = upper.id
    expect(planWrap(doc, MIDDLE, ci(doc))?.layerId).toBe(upper.id)
    expect(planWrap(doc, MIDDLE, ci(doc))?.layers).toEqual([{ id: doc.groundLayerId, count: 2 }, { id: upper.id, count: 2 }])
    expect(planWrap(doc, ['build', 'integration', 'lint'], ci(doc))?.layerId).toBe(doc.groundLayerId)
    expect(planWrap(doc, MIDDLE, ci(doc), { layerId: doc.groundLayerId })?.layerId).toBe(doc.groundLayerId)
  })

  it('stands where one of the shapes stood when a shape that stays stands at the middle', () => {
    const doc = line()
    // Build and Unit tests, with Lint between them, which stays.
    const plan = planWrap(doc, ['build', 'unit'], ci(doc))
    expect(plan?.at).toEqual({ x: 300, z: 0 })
    // A zone at the middle is no obstacle: shapes stand in zones.
    doc.nodes.lint = createNode({ id: 'lint', kind: 'zone', layerId: doc.groundLayerId, x: 600, z: 0 })
    expect(planWrap(doc, ['build', 'unit'], ci(doc))?.at).toEqual({ x: 600, z: 0 })
    // And a shape on another layer is none either.
    const doc2 = line()
    const upper = createLayer('Checks', 1)
    doc2.layers.push(upper)
    doc2.nodes.lint.layerId = upper.id
    expect(planWrap(doc2, ['build', 'unit'], ci(doc2))?.at).toEqual({ x: 600, z: 0 })
  })
})

describe('carrying a wrap out', () => {
  it('puts the shapes and the connectors between them in a new diagram under their ids, and ends the others at the new shape', () => {
    const doc = line()
    const { next } = wrapped(doc, MIDDLE)
    const inner = next.diagrams?.g1
    expect(inner).toMatchObject({ id: 'g1', name: 'Inside CI pipeline', groundLayerId: 'gl1', views: [] })
    expect(inner?.layers).toEqual([{ ...doc.layers[0], id: 'gl1', visible: true, locked: false }])
    expect(Object.keys(inner?.nodes ?? {})).toEqual(MIDDLE)
    // All a shape is goes with it but its layer, which is the copy of its own.
    for (const id of MIDDLE) expect(inner?.nodes[id]).toEqual({ ...doc.nodes[id], layerId: 'gl1' })
    expect(inner?.edges).toEqual({ e2: doc.edges.e2, e3: doc.edges.e3, e4: doc.edges.e4, back: doc.edges.back })

    expect(Object.keys(next.nodes)).toEqual(['ticket', 'review', 'w'])
    expect(next.nodes.w).toMatchObject({ label: 'CI pipeline', concept: 'ci-pipeline', explodesTo: 'g1', layerId: doc.groundLayerId, position: { x: 750, z: 0 } })
    expect(next.nodes.ticket).toEqual(doc.nodes.ticket)
    expect(Object.keys(next.edges)).toEqual(['e1', 'e5'])
    // Each still says the shape it led to: the way in on the end the arrow points at, the way out on the other.
    expect(next.edges.e1).toEqual({ ...doc.edges.e1, target: { nodeId: 'w', side: 'auto', inside: 'build' } })
    expect(next.edges.e5).toEqual({ ...doc.edges.e5, source: { nodeId: 'w', side: 'auto', inside: 'integration' } })
    // The diagram keeps its layers and its saved views.
    expect(next.layers).toEqual(doc.layers)
    expect(next.views).toEqual(doc.views)
  })

  it('keeps the outline of a sheet on its copy inside, and not the box that the layer keeps of it', () => {
    const doc = line()
    const upper = { ...createLayer('Tools', 1), sheetShape: 'circle', sheetX: 40, sheetZ: 0, sheetWidth: 800, sheetDepth: 600 }
    doc.layers = [doc.layers[0], upper]
    doc.nodes.lint.layerId = upper.id
    const { next } = wrapped(doc, MIDDLE, { layerId: upper.id })
    expect(next.diagrams?.g1.layers).toEqual([
      { id: 'gl1', name: doc.layers[0].name, color: doc.layers[0].color, visible: true, locked: false },
      { id: 'gl2', name: 'Tools', color: upper.color, visible: true, locked: false, sheetShape: 'circle' },
    ])
    expect('sheetShape' in (next.diagrams?.g1.layers[0] ?? {})).toBe(false)
  })

  it('gives the diagram inside a layer of its own for each layer the shapes stood on, named and coloured as those', () => {
    const doc = line()
    doc.layers[0].name = 'Agents'
    doc.layers[0].locked = true
    const below = createLayer('Records', 2)
    // Hidden, and made solid: its copy inside is shown, and as solid.
    const upper = { ...createLayer('Tools', 1), visible: false, solid: 0.6 }
    const top = createLayer('People', 3)
    doc.layers = [below, doc.layers[0], upper, top]
    doc.nodes.lint.layerId = upper.id
    doc.nodes.review.layerId = top.id
    const { next, plan } = wrapped(doc, MIDDLE, { layerId: upper.id })
    expect(plan.layers).toEqual([{ id: doc.groundLayerId, count: 3 }, { id: upper.id, count: 1 }])
    expect(next.diagrams?.g1.layers).toEqual([
      { id: 'gl1', name: 'Agents', color: doc.layers[1].color, visible: true, locked: false },
      { id: 'gl2', name: 'Tools', color: upper.color, visible: true, locked: false, solid: 0.6 },
    ])
    expect('solid' in (next.diagrams?.g1.layers[0] ?? {})).toBe(false)
    // The copy of the ground layer is the ground layer inside; each shape stands on the copy of its own.
    expect(next.diagrams?.g1.groundLayerId).toBe('gl1')
    expect(MIDDLE.map((id) => next.diagrams?.g1.nodes[id].layerId)).toEqual(['gl1', 'gl2', 'gl1', 'gl1'])
    expect(next.nodes.w.layerId).toBe(upper.id)
    expect(next.layers).toEqual(doc.layers)

    // Without the ground layer among them, the lowest is the ground inside.
    doc.nodes.build.layerId = top.id
    const high = wrapped(doc, ['build', 'lint'])
    expect(high.next.diagrams?.g1.layers.map((layer) => layer.name)).toEqual(['Tools', 'People'])
    expect(high.next.diagrams?.g1.groundLayerId).toBe('gl1')
    expect(high.next.nodes.w.layerId).toBe(top.id)
  })

  it('leaves the box that a layer keeps of its sheet with the layer outside: its copy inside keeps none', () => {
    const doc = line()
    const box = { x: 0, z: 0, width: 4000, depth: 3000 }
    keepSheetBox(doc.layers[0], box)
    const { next } = wrapped(doc, MIDDLE)
    expect(next.diagrams?.g1.layers.map((layer) => sheetBoxKept(layer))).toEqual([null])
    expect(sheetBoxKept(next.layers[0])).toEqual(box)
  })

  it('keeps a crossing connector’s bend points as far as the box round the shapes, its label, look and run properties', () => {
    const doc = line()
    // From Ticket: one bend outside the box, one inside it, one beyond it again.
    doc.edges.e1.waypoints = [{ x: 100, z: -200 }, { x: 320, z: 10 }, { x: 2000, z: 0 }]
    doc.edges.e1.factory = { carries: 'task' }
    doc.edges.e1.source = { nodeId: 'ticket', side: 'e', offset: 0.5 }
    doc.edges.e1.target = { nodeId: 'build', side: 'w', offset: -0.5 }
    // To Review: counted from Review, the end that stays.
    doc.edges.e5.waypoints = [{ x: 1210, z: 0 }, { x: 1400, z: 300 }, { x: 1450, z: 300 }]
    doc.edges.back.waypoints = [{ x: 700, z: 150 }]
    const { next } = wrapped(doc, MIDDLE)
    // The end keeps the side and the place it had at Build: the west side faces the bend point that is kept.
    expect(next.edges.e1).toEqual({ ...doc.edges.e1, target: { nodeId: 'w', side: 'w', offset: -0.5, inside: 'build' }, waypoints: [{ x: 100, z: -200 }] })
    expect(next.edges.e5).toEqual({ ...doc.edges.e5, source: { nodeId: 'w', side: 'auto', inside: 'integration' }, waypoints: [{ x: 1400, z: 300 }, { x: 1450, z: 300 }] })
    expect(next.diagrams?.g1.edges.back).toEqual(doc.edges.back)

    // Every bend inside the box: none is left, and the list goes.
    doc.edges.e1.waypoints = [{ x: 320, z: 10 }]
    expect('waypoints' in wrapped(doc, MIDDLE).next.edges.e1).toBe(false)
  })

  it('keeps the side and the place of an end only where that side faces where the connector goes next from the new shape', () => {
    const doc = line()
    const at = (end: 'source' | 'target', id: ID): unknown => wrapped(doc, MIDDLE).next.edges[id][end]
    // To Review, which stands east of the new shape: the east side faces it, at its place; so does the top.
    doc.edges.e5.source = { nodeId: 'integration', side: 'e', offset: 0.25 }
    expect(at('source', 'e5')).toEqual({ nodeId: 'w', side: 'e', offset: 0.25, inside: 'integration' })
    doc.edges.e5.source = { nodeId: 'integration', side: 'up' }
    expect(at('source', 'e5')).toEqual({ nodeId: 'w', side: 'up', inside: 'integration' })
    // The west, north and south sides do not: the connector would leave the new shape there and double back.
    for (const side of ['w', 'n', 's'] as const) {
      doc.edges.e5.source = { nodeId: 'integration', side, offset: 0.25 }
      expect(at('source', 'e5'), side).toEqual({ nodeId: 'w', side: 'auto', inside: 'integration' })
    }
    // A bend point that is kept decides before the shape at the other end: with one south of the new shape the
    // south side is kept, which did not face Review.
    doc.edges.e5.source = { nodeId: 'integration', side: 's' }
    doc.edges.e5.waypoints = [{ x: 760, z: 300 }, { x: 1500, z: 300 }]
    expect(at('source', 'e5')).toEqual({ nodeId: 'w', side: 's', inside: 'integration' })
    // A side that does not face that bend point gives way to the one that does, at the middle of it: the
    // hand-made route is still the way the connector goes, and it must not leave the new shape away from it.
    doc.edges.e5.source = { nodeId: 'integration', side: 'n', offset: 0.25 }
    expect(at('source', 'e5')).toEqual({ nodeId: 'w', side: 's', inside: 'integration' })
    // But never to a side from which the connector would run back: this bend point lies east of the new
    // shape's middle, and going on west from it the connector would turn back on itself there. The app chooses.
    doc.edges.e5.waypoints = [{ x: 760, z: 300 }, { x: 0, z: 300 }]
    expect(at('source', 'e5')).toEqual({ nodeId: 'w', side: 'auto', inside: 'integration' })
    doc.edges.e5.waypoints = [{ x: 760, z: 300 }, { x: 1500, z: 300 }]
    // The end that arrives is read from its last bend point.
    doc.edges.e1.target = { nodeId: 'build', side: 'n', offset: -1 }
    doc.edges.e1.waypoints = [{ x: 0, z: -300 }, { x: 760, z: -300 }]
    expect(at('target', 'e1')).toEqual({ nodeId: 'w', side: 'n', offset: -1, inside: 'build' })
    // Coming from the west along a line under the new shape, past its middle: the north side does not face
    // the bend point and from the south side the connector would turn back, so the app chooses.
    doc.edges.e1.waypoints = [{ x: 0, z: 300 }, { x: 760, z: 300 }]
    expect(at('target', 'e1')).toEqual({ nodeId: 'w', side: 'auto', inside: 'build' })
    // With its last bend point beyond the new shape's south-west corner it comes in by the west side, and turns
    // its corner at that bend point.
    doc.edges.e1.waypoints = [{ x: 0, z: 300 }, { x: 600, z: 300 }]
    expect(at('target', 'e1')).toEqual({ nodeId: 'w', side: 'w', inside: 'build' })
  })

  it('takes a bend point next to the new shape that lies behind for the side the end keeps, while another says where the connector goes on', () => {
    const doc = line()
    // Review's answer comes back to Build from above: up from Review, west along z = -300 past the other three
    // to a bend point straight above Build, and down into its north side.
    const above = { x: doc.nodes.build.position.x, z: -300 }
    doc.edges.answer = createEdge({ id: 'answer', source: 'review', target: 'build' })
    doc.edges.answer.target = { nodeId: 'build', side: 'n', offset: 0.25 }
    doc.edges.answer.waypoints = [{ x: 1500, z: -300 }, above]
    const { next } = wrapped(doc, MIDDLE)
    // The new shape stands east of where Build stood: the bend point above that place is beyond the west end of
    // its north side, and the connector comes to it from the east. Left in, the connector would run out past the
    // new shape to it and straight back; without it the line along z = -300 ends above the new shape.
    expect(next.edges.answer.target).toEqual({ nodeId: 'w', side: 'n', offset: 0.25, inside: 'build' })
    expect(next.edges.answer.waypoints).toEqual([{ x: 1500, z: -300 }])
    // What says so, by numbers.
    const shape = { minX: -60, maxX: 60, minZ: -40, maxZ: 40 }
    expect(liesBehind('n', shape, { x: 200, z: -300 }, { x: 600, z: -300 })).toBe(false)
    expect(liesBehind('n', shape, { x: 200, z: -300 }, { x: -600, z: -300 })).toBe(true)
    expect(liesBehind('n', shape, { x: 30, z: -300 }, { x: -600, z: -300 })).toBe(false)
    expect(liesBehind('n', shape, { x: 200, z: -300 }, { x: 200, z: -900 })).toBe(false)
    expect(liesBehind('e', shape, { x: 300, z: 200 }, { x: 300, z: -200 })).toBe(true)
    expect(liesBehind('e', shape, { x: 300, z: 200 }, { x: 300, z: 500 })).toBe(false)
    expect(liesBehind('auto', shape, { x: 200, z: -300 }, { x: -600, z: -300 })).toBe(false)
    // A single bend point is kept whatever it is: nothing says where the connector goes on from it.
    doc.edges.answer.waypoints = [above]
    expect(wrapped(doc, MIDDLE).next.edges.answer.waypoints).toEqual([above])
    // And one the connector goes on from AWAY from the new shape stays: from Ticket, along z = -300 to above Build.
    doc.edges.e1.target = { nodeId: 'build', side: 'n' }
    doc.edges.e1.waypoints = [{ x: 0, z: -300 }, above]
    expect(wrapped(doc, MIDDLE).next.edges.e1.waypoints).toEqual([{ x: 0, z: -300 }, above])
  })

  it('chooses, for an end whose side does not face its nearest bend point, the side that does and from which the connector does not run back', () => {
    const shape = { minX: -60, maxX: 60, minZ: -40, maxZ: 40 }
    // The side it has, where it faces the bend point; the app's choice, the top and the bottom face every point.
    expect(sideToward('e', shape, { x: 200, z: 0 }, { x: 200, z: 300 })).toBe('e')
    expect(sideToward('auto', shape, { x: -200, z: 0 }, { x: -200, z: 300 })).toBe('auto')
    expect(sideToward('up', shape, { x: -200, z: 0 }, { x: -200, z: 300 })).toBe('up')
    // The owner's case: the bend point lies beyond the south-west corner and the connector goes on east from it.
    // Leaving west it turns a corner there; leaving south it would come to it going west and run straight back.
    expect(sideToward('e', shape, { x: -120, z: 150 }, { x: 240, z: 150 })).toBe('w')
    // Going on along z from there, it leaves south: the corner is at the bend point again.
    expect(sideToward('e', shape, { x: -120, z: 150 }, { x: -120, z: 400 })).toBe('s')
    // Straight below the shape only the south side faces the point, whichever way the connector goes on.
    expect(sideToward('e', shape, { x: 0, z: 150 }, { x: 240, z: 150 })).toBe('s')
    expect(sideToward('n', shape, { x: 20, z: 150 }, { x: 20, z: 400 })).toBe('s')
    // Beyond the corner, with the way on running back toward the shape along z: leaving west the connector would
    // come down to the point and go straight up again, so it leaves south.
    expect(sideToward('e', shape, { x: -120, z: 150 }, { x: -120, z: 60 })).toBe('s')
    // A point within the footprint: no side faces it, and the app chooses.
    expect(sideToward('e', shape, { x: 10, z: 10 }, { x: 300, z: 10 })).toBe('auto')
  })

  it('keeps two connectors that now join the same two shapes, and a shape’s own diagram inside', () => {
    const doc = line()
    doc.edges.also = createEdge({ id: 'also', source: 'ticket', target: 'unit', label: 'also' })
    doc.nodes.lint.explodesTo = 'deep'
    doc.diagrams = { deep: { id: 'deep', name: 'Inside Lint', layers: [createLayer('Layer 1', 0, 'dl')], groundLayerId: 'dl', nodes: {}, edges: {}, views: [] } }
    const { next, plan } = wrapped(doc, MIDDLE)
    expect(plan.crossing).toEqual(['e1', 'e5', 'also'])
    expect(next.edges.e1.target).toEqual({ nodeId: 'w', side: 'auto', inside: 'build' })
    expect(next.edges.also).toMatchObject({ label: 'also', source: { nodeId: 'ticket' }, target: { nodeId: 'w', side: 'auto', inside: 'unit' } })
    expect(next.diagrams?.g1.nodes.lint.explodesTo).toBe('deep')
    expect(Object.keys(next.diagrams ?? {})).toEqual(['deep', 'g1'])
  })

  it('keeps every connector where several of the shapes use one shape that stays, each saying its shape, and what a scenario said of them', () => {
    const doc = line()
    doc.nodes.runner = createNode({ id: 'runner', concept: 'step', label: 'Runner', layerId: doc.groundLayerId, x: 600, z: 400, theme: 'classic' })
    for (const [id, from] of [['u1', 'build'], ['u2', 'unit'], ['u3', 'integration']] as const) {
      doc.edges[id] = createEdge({ id, source: from, target: 'runner' })
      doc.edges[id].factory = { role: 'uses' }
    }
    // One use of another shape, and a hand-off to the runner: neither is touched.
    doc.edges.u4 = createEdge({ id: 'u4', source: 'lint', target: 'review' })
    doc.edges.u4.factory = { role: 'uses' }
    doc.edges.also = createEdge({ id: 'also', source: 'lint', target: 'runner' })
    doc.factory?.scenarios[0].changes.push({ target: { edge: 'u1' }, set: { share: 1 } }, { target: { edge: 'u3' }, set: { share: 1 } })
    // Nothing is folded into one: each use keeps its own way out (the shape inside takes its unit where it is used).
    const plan = planWrap(doc, MIDDLE, ci(doc))
    expect(plan?.merged).toEqual([])
    expect(plan?.crossing).toEqual(['e1', 'e5', 'u1', 'u2', 'u3', 'u4', 'also'])
    const { next } = wrapped(doc, MIDDLE)
    expect(Object.keys(next.edges)).toEqual(['e1', 'e5', 'u1', 'u2', 'u3', 'u4', 'also'])
    expect(next.edges.u1).toEqual({ ...doc.edges.u1, source: { nodeId: 'w', side: 'auto', inside: 'build' } })
    expect(next.edges.u2).toEqual({ ...doc.edges.u2, source: { nodeId: 'w', side: 'auto', inside: 'unit' } })
    expect(next.edges.u3).toEqual({ ...doc.edges.u3, source: { nodeId: 'w', side: 'auto', inside: 'integration' } })
    expect(next.edges.u4.source).toEqual({ nodeId: 'w', side: 'auto', inside: 'lint' })
    expect(next.diagrams?.g1.edges.u2).toBeUndefined()
    // What a scenario said of them is kept, all of it.
    expect(next.factory?.scenarios[0].changes.filter((change) => 'edge' in change.target).map((change) => change.target)).toEqual([{ edge: 'e3', diagram: 'g1' }, { edge: 'e5' }, { edge: 'u1' }, { edge: 'u3' }])
    const read = parseDocument(serializeDocument(next))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(next)
  })

  it('cuts the name of the diagram inside to what a file holds', () => {
    const doc = line()
    const { next } = wrapped(doc, MIDDLE, {}, wrapShape(doc, { kind: 'roundedBox', label: 'x'.repeat(400) }, 'w'))
    expect(next.diagrams?.g1.name).toHaveLength(200)
    expect(next.nodes.w.label).toHaveLength(400)
  })
})

describe('every shape and connector that a scenario names', () => {
  it('is handed on once from each of the seven places, by what it is', () => {
    const story: Scenario = {
      id: 'morning',
      name: 'A morning',
      about: '',
      load: 'one',
      starts: [{ at: { node: 'start' }, when: 0 }],
      steps: [{ id: 'bake', hops: [{ edge: 'hop' }], say: '', at: { node: 'step' }, shows: [{ node: 'shown' }], looks: [{ node: 'look', label: 'Open' }], lights: [{ node: 'lit' }, { edge: 'litLine' }] }],
      changes: [{ target: { node: 'changed' }, set: {} }, { target: { edge: 'changedLine' }, set: {} }, { target: { concept: 'agent' }, set: {} }],
      expects: [{ measure: 'leadTime', at: { node: 'expected' }, is: 'under', value: 60 }],
      clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
      whatIfs: [{ id: 'more', name: 'A second oven', changes: [{ target: { node: 'tried' }, set: {} }, { target: { edge: 'triedLine' }, set: {} }] }],
    }
    const shapes: ID[] = []
    const links: ID[] = []
    eachRefOfScenario(story, { shape: ({ node }) => shapes.push(node), link: ({ edge }) => links.push(edge) })
    expect(shapes.sort()).toEqual(['changed', 'expected', 'lit', 'look', 'shown', 'start', 'step', 'tried'])
    expect(links.sort()).toEqual(['changedLine', 'hop', 'litLine', 'triedLine'])
  })
})

describe('the scenarios follow a wrap', () => {
  it('keeps every step, names the new diagram where a hop, a change or an expectation went inside, and a start stays at its shape', () => {
    const doc = line()
    const { next } = wrapped(doc, MIDDLE)
    const [told, fromBuild, inside] = next.factory?.scenarios ?? []
    expect(told.steps.map((s) => s.hops[0])).toEqual([{ edge: 'e1' }, { edge: 'e2', diagram: 'g1' }, { edge: 'e3', diagram: 'g1' }, { edge: 'e4', diagram: 'g1' }, { edge: 'e5' }])
    expect(told.steps.map((s) => s.say)).toEqual(doc.factory?.scenarios[0].steps.map((s) => s.say))
    expect(told.starts).toEqual([{ at: { node: 'ticket' }, when: 0 }])
    expect(told.changes.map((c) => c.target)).toEqual([{ node: 'lint', diagram: 'g1' }, { edge: 'e3', diagram: 'g1' }, { edge: 'e5' }])
    expect(told.expects[0].at).toEqual({ node: 'unit', diagram: 'g1' })
    expect(told.whatIfs?.[0].changes[0].target).toEqual({ node: 'lint', diagram: 'g1' })
    // A start at a wrapped shape stays at it, inside: work that begins there leaves by the ways out said at the shape it is at.
    expect(fromBuild.starts).toEqual([{ at: { node: 'build', diagram: 'g1' }, when: 60, count: 2, label: 'Rebuild' }])
    // A story with no start that begins inside gets none: it begins where its first step does.
    expect(inside.starts).toEqual([])
    expect(inside.steps[0]).toMatchObject({ hops: [{ edge: 'e2', diagram: 'g1' }], at: { node: 'lint', diagram: 'g1' }, shows: [{ node: 'lint', diagram: 'g1' }, { node: 'review' }] })
  })

  it('leaves alone what a scenario says of another diagram under the same ids', () => {
    const doc = line()
    doc.factory?.scenarios.push(scenario('other', 'Elsewhere', { starts: [{ at: { node: 'build', diagram: 'gx' }, when: 0 }], steps: [{ id: 'o1', hops: [{ edge: 'e2', diagram: 'gx' }], say: '' }] }))
    const { next } = wrapped(doc, MIDDLE)
    expect(next.factory?.scenarios[3]).toEqual(doc.factory?.scenarios[3])
  })

  it('names the diagram the wrap was made in when that is a diagram inside a shape', () => {
    const doc = line()
    // The same line as the diagram "gx" of a document: the references name it.
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'gx'
    host.diagrams = { gx: { id: 'gx', name: 'Inside Step', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: doc.nodes, edges: doc.edges, views: [] } }
    host.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [scenario('s', 'Inside', { starts: [{ at: { node: 'build', diagram: 'gx' }, when: 0 }], steps: [{ id: 'a', hops: [{ edge: 'e2', diagram: 'gx' }, { edge: 'e5', diagram: 'gx' }], say: '' }] })] }
    const plan = planWrap(host.diagrams.gx, MIDDLE, ci(host))
    if (!plan) throw new Error('no plan')
    applyWrap(host, host.diagrams.gx, 'gx', plan, IDS)
    expect(Object.keys(host.diagrams)).toEqual(['gx', 'g1'])
    expect(Object.keys(host.diagrams.gx.nodes)).toEqual(['ticket', 'review', 'w'])
    expect(host.factory.scenarios[0].starts).toEqual([{ at: { node: 'build', diagram: 'g1' }, when: 0 }])
    expect(host.factory.scenarios[0].steps[0].hops).toEqual([{ edge: 'e2', diagram: 'g1' }, { edge: 'e5', diagram: 'gx' }])
    const read = parseDocument(serializeDocument(host))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(host)
  })
})

describe('one level deep: a way that the diagram above said into the shapes', () => {
  /** The line as the diagram "gx" inside the shape "door" of a host, with two connectors of the host that say a shape of it. */
  function hosted(): ArchDocument {
    const doc = line()
    const host = createDocument('Host')
    host.nodes.door = createNode({ id: 'door', concept: 'step', label: 'Step', layerId: host.groundLayerId })
    host.nodes.door.explodesTo = 'gx'
    host.nodes.far = createNode({ id: 'far', concept: 'step', label: 'Far', layerId: host.groundLayerId, x: 400 })
    host.edges.into = createEdge({ id: 'into', source: 'far', target: 'door' })
    host.edges.into.target.inside = 'lint'
    host.edges.outof = createEdge({ id: 'outof', source: 'door', target: 'far' })
    host.edges.outof.source = { nodeId: 'door', side: 'e', offset: 0.5, inside: 'unit' }
    host.edges.other = createEdge({ id: 'other', source: 'far', target: 'door' })
    host.edges.other.target.inside = 'review'
    host.diagrams = { gx: { id: 'gx', name: 'Inside Step', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: doc.nodes, edges: doc.edges, views: [] } }
    return host
  }

  it('names the new shape after a wrap of those shapes, and the ways into the shapes that stay are kept', () => {
    const host = hosted()
    const plan = planWrap(host.diagrams!.gx, MIDDLE, ci(host))
    if (!plan) throw new Error('no plan')
    expect(waysInto(host, host.diagrams!.gx, 'gx', plan.inside).map((way) => [way.edge.id, way.end, way.shape.id])).toEqual([['into', 'target', 'door'], ['outof', 'source', 'door']])
    applyWrap(host, host.diagrams!.gx, 'gx', plan, IDS)
    expect(host.edges.into.target).toEqual({ nodeId: 'door', side: 'auto', inside: 'w' })
    expect(host.edges.outof.source).toEqual({ nodeId: 'door', side: 'e', offset: 0.5, inside: 'w' })
    expect(host.edges.other.target.inside).toBe('review')
    const read = parseDocument(serializeDocument(host))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(host)
  })

  it('finds them in the diagram underneath while the inner diagram is open, and none for the main diagram', () => {
    const closed = hosted()
    // The same document with "gx" open: its content is the stage, the host is the frame underneath.
    const sub = closed.diagrams!.gx
    const open: ArchDocument = {
      ...closed,
      layers: sub.layers,
      groundLayerId: sub.groundLayerId,
      nodes: sub.nodes,
      edges: sub.edges,
      views: [],
      openDiagramId: 'gx',
      trail: [{ layers: closed.layers, groundLayerId: closed.groundLayerId, nodes: closed.nodes, edges: closed.edges, views: closed.views, diagramId: null, viaNodeId: 'door' }],
    }
    const plan = planWrap(open, MIDDLE, ci(open))
    if (!plan) throw new Error('no plan')
    expect(waysInto(open, open, 'gx', plan.inside).map((way) => way.edge.id)).toEqual(['into', 'outof'])
    applyWrap(open, open, 'gx', plan, IDS)
    expect(open.trail?.[0].edges.into.target.inside).toBe('w')
    expect(open.trail?.[0].edges.outof.source.inside).toBe('w')
    expect(open.trail?.[0].edges.other.target.inside).toBe('review')
    // In the main diagram nothing above can say a shape of it.
    const flat = line()
    expect(waysInto(flat, flat, null, MIDDLE)).toEqual([])
  })
})

describe('a wrapped document is an ordinary one', () => {
  it('is written and read with no repair', () => {
    const doc = line()
    const upper = createLayer('Checks', 1)
    doc.layers.push(upper)
    doc.nodes.lint.layerId = upper.id
    doc.edges.e1.waypoints = [{ x: 100, z: -200 }, { x: 320, z: 10 }]
    const { next } = wrapped(doc, MIDDLE)
    const read = parseDocument(serializeDocument(next))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(next)
  })

  it('is made ready for the open diagram of a document: the kind’s usual size, the diagram’s snapping, new ids', () => {
    const doc = line()
    doc.settings.snapToGrid = true
    doc.settings.gridSize = 40
    const ready = readyWrap(doc, MIDDLE, { concept: 'ci-pipeline', label: '  CI checks ' })
    expect(ready?.plan.shape).toMatchObject({ concept: 'ci-pipeline', label: 'CI checks', position: { x: 760, z: 0 } })
    expect(ready?.plan.shape.size).toEqual(createNode({ concept: 'ci-pipeline', layerId: 'l', theme: doc.settings.shapeTheme }).size)
    expect(ready?.ids.diagram).toMatch(/^g_/)
    expect(ready?.ids.layers).toHaveLength(1)
    // An emptied name is the kind's own text; a basic kind keeps its basic shape.
    expect(readyWrap(doc, MIDDLE, { concept: 'ci-pipeline', label: ' ' })?.plan.shape.label).toBe('CI pipeline')
    expect(readyWrap(doc, MIDDLE, { kind: 'diamond', label: 'Gate' })?.plan.shape).toMatchObject({ kind: 'diamond', label: 'Gate' })
    expect(readyWrap(doc, ['build'], { concept: 'step', label: 'Step' })).toBeNull()
    // A document that holds as many diagrams as a file may takes no more.
    const full: ArchDocument = { ...doc, diagrams: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`d${i}`, { id: `d${i}`, name: 'D', layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] }])) }
    expect(readyWrap(full, MIDDLE, { concept: 'step', label: 'Step' })).toBeNull()
  })
})
