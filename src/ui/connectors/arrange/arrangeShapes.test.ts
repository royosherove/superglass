import { describe, expect, it } from 'vitest'
import { checkContent } from '../../../api/check'
import { straddles } from '../../../api/checkShared'
import { connectorsThrough, givenUp, isHandMade, planTidy, tidied } from '../../../api/connectorTidy'
import { layoutDiagram } from '../../../api/layout'
import { atTheEdge, deepOnOneSpot, nested, zoneOfTwoLarge } from '../../../api/testing/pastAFile'
import { readFactory, simulate } from '../../../factory/engine'
import { factoryDoc, scenario, story } from '../../../factory/engine/testkit'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import { lineThroughTheRoom } from '../../../api/testing/yard'
import { factoryOf, zoneOfNode } from '../../../model/factory'
import { footprintBounds } from '../../../model/geometry'
import type { ArchDocument, ID } from '../../../model/types'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { tiny } from '../../../samples/testing'
import { planArrangement } from './arrangeShapes'
import type { ArrangePlan, ArrangeRequest } from './arrangeShapes'

/** What a person can reach and move in a document with nothing dimmed and no "show only": the layers' own flags. */
function request(doc: ArchDocument, direction: 'right' | 'down', selection: readonly ID[] | null = null): ArrangeRequest {
  const open = new Set(doc.layers.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id))
  const shown = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  return {
    direction,
    selection,
    movable: new Set(Object.values(doc.nodes).filter((node) => open.has(node.layerId) && !node.locked).map((node) => node.id)),
    reach: new Set(Object.values(doc.edges).filter((edge) => shown.has(doc.nodes[edge.source.nodeId].layerId) && shown.has(doc.nodes[edge.target.nodeId].layerId)).map((edge) => edge.id)),
  }
}

function applied(doc: ArchDocument, plan: ArrangePlan): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, ...plan.nodes }, edges: { ...doc.edges, ...plan.edges } }
}

const overlaps = (doc: ArchDocument): string[] =>
  checkContent(doc, doc, null)
    .filter((finding) => finding.kind === 'overlap' || finding.kind === 'stacked')
    .map((finding) => finding.message)

const EXAMPLES: Array<[string, () => ArchDocument]> = [
  ['tiny', tiny],
  ['ticket-to-pull-request', ticketToPullRequest],
  ['agent-platform-2027', agentPlatform],
]

describe.each(EXAMPLES)('everything arranged on %s', (_id, build) => {
  it.each(['right', 'down'] as const)('%s: nothing overlaps, every shape stands on the grid, and a second press moves nothing', (direction) => {
    const doc = build()
    const before = structuredClone(doc)
    const plan = planArrangement(doc, request(doc, direction))
    expect(doc, 'the document is read, never written').toEqual(before)
    expect(plan.refusal).toBeUndefined()
    const after = applied(doc, plan)
    expect(overlaps(after)).toEqual([])
    const grid = doc.settings.gridSize
    for (const node of Object.values(plan.nodes)) {
      if (node.kind === 'zone') continue
      expect(Math.abs(node.position.x % grid), node.id).toBe(0)
      expect(Math.abs(node.position.z % grid), node.id).toBe(0)
    }
    // Only where a shape stands (and how large a zone is) is written: a shape's layer, look and role stay.
    for (const node of Object.values(plan.nodes)) {
      const was = doc.nodes[node.id]
      expect({ ...node, position: null, size: null, rotation: null }).toEqual({ ...was, position: null, size: null, rotation: null })
      if (node.kind !== 'zone') expect([node.size, node.rotation]).toEqual([was.size, was.rotation])
    }
    // A connector with a moved shape at an end has no bend point and no place along a side left.
    for (const edge of Object.values(after.edges)) {
      if (!plan.nodes[edge.source.nodeId] && !plan.nodes[edge.target.nodeId]) {
        expect(edge).toBe(doc.edges[edge.id])
        continue
      }
      expect(edge.waypoints).toBeUndefined()
      for (const end of [edge.source, edge.target]) expect(end.offset).toBeUndefined()
      // The place of a label along a line of a person's goes with that line.
      const { labelAlong, ...was } = doc.edges[edge.id]
      expect({ ...edge, source: null, target: null, waypoints: null }).toEqual({ ...was, ...(!isHandMade(doc.edges[edge.id]) && labelAlong !== undefined && { labelAlong }), source: null, target: null, waypoints: null })
    }
    const again = planArrangement(after, request(after, direction))
    expect(Object.keys(again.nodes)).toEqual([])
    expect(Object.keys(again.edges)).toEqual([])
  })
})

it('left to right the columns follow the connectors, top to bottom the rows do', () => {
  const doc = tiny()
  doc.nodes.n_c.position = { x: -200, z: 300 }
  const right = applied(doc, planArrangement(doc, request(doc, 'right')))
  expect(right.nodes.n_b.position.x).toBeGreaterThan(right.nodes.n_a.position.x)
  expect(right.nodes.n_c.position.x).toBeGreaterThan(right.nodes.n_b.position.x)
  const down = applied(doc, planArrangement(doc, request(doc, 'down')))
  expect(down.nodes.n_b.position.z).toBeGreaterThan(down.nodes.n_a.position.z)
  expect(down.nodes.n_c.position.z).toBeGreaterThan(down.nodes.n_b.position.z)
})

/** a, b, c, d in a tangle on one layer; a shape on a layer of its own. */
function tangle(): ArchDocument {
  const doc = createDocument('Tangle')
  const layer = doc.layers[0].id
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const [id, x, z] of [['a', 400, 300], ['b', 0, 0], ['c', 400, -200], ['d', -300, 200]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
  doc.nodes.up = createNode({ id: 'up', layerId: 'upper', x: 0, z: -600, label: 'up' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 200, z: 100 }] })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  doc.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd', sourceSide: 's', sourceOffset: 0.4 })
  doc.edges.upa = createEdge({ id: 'upa', source: 'up', target: 'a', waypoints: [{ x: 300, z: -400 }] })
  return doc
}

describe('what stays where it is', () => {
  it('a locked shape and the shapes of a locked or hidden layer stay, are counted, and no connector out of reach is written', () => {
    const doc = tangle()
    doc.nodes.far = createNode({ id: 'far', layerId: doc.layers[0].id, x: 4000, z: 4000, label: 'far' })
    doc.nodes.far.locked = true
    doc.layers[1].visible = false
    const plan = planArrangement(doc, request(doc, 'right'))
    expect(plan.refusal).toBeUndefined()
    expect(Object.keys(plan.nodes).length).toBeGreaterThan(0)
    expect(plan.nodes.far).toBeUndefined()
    expect(plan.nodes.up).toBeUndefined()
    expect(plan.stayed).toBe(2)
    // The connector from the hidden layer cannot be reached: its bend point is the person's still.
    expect(plan.edges.upa).toBeUndefined()
    expect(plan.handMade).toBe(1)
    expect(plan.layers).toBe(1)
    expect(plan.edges.ab.waypoints).toBeUndefined()
    expect(plan.edges.cd.source).toEqual({ nodeId: 'c', side: plan.edges.cd.source.side })

    const locked = tangle()
    locked.layers[0].locked = true
    const none = planArrangement(locked, request(locked, 'right'))
    for (const id of ['a', 'b', 'c', 'd']) expect(none.nodes[id]).toBeUndefined()
  })

  it('a shape off the stage stays: whoever asks says what can move', () => {
    const doc = tangle()
    const asked = request(doc, 'down')
    const movable = new Set(asked.movable)
    movable.delete('d')
    const plan = planArrangement(doc, { ...asked, movable })
    expect(plan.nodes.d).toBeUndefined()
    expect(plan.stayed).toBe(1)
    if (!plan.refusal) expect(overlaps(applied(doc, plan))).toEqual([])
  })

  it('refuses where a shape that stays stands in the way of everything, and changes nothing', () => {
    const doc = tangle()
    const free = planArrangement(doc, request(doc, 'right'))
    // A locked shape exactly where the arrangement puts b.
    const wall = createNode({ id: 'wall', layerId: doc.layers[0].id, x: free.nodes.b.position.x, z: free.nodes.b.position.z, label: 'wall' })
    wall.locked = true
    doc.nodes.wall = wall
    const plan = planArrangement(doc, request(doc, 'right'))
    expect(plan.refusal).toEqual({ kind: 'in-the-way', shapes: 1, ids: ['wall'] })
    expect([plan.nodes, plan.edges]).toEqual([{}, {}])
    expect(plan.stayed).toBe(1)
  })
})

/** Which zone every shape of a document stands in, the zones too. */
const zonesOf = (doc: ArchDocument): Record<ID, ID | null> => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, zoneOfNode(doc, node)?.id ?? null]))

describe('one layer arranged, the others staying where they are', () => {
  /**
   * Three layers with connectors between them: a tangle of four on the middle one; two shapes on the top one
   * and two on the lowest, each pair with a connector; and connectors from the top to the middle, from the
   * middle to the lowest, and from the top to the lowest past the middle.
   */
  function threeLayers(): ArchDocument {
    const doc = createDocument('Three layers')
    const low = doc.layers[0].id
    doc.layers.push(createLayer('Services', 1, 'mid'), createLayer('People', 2, 'top'))
    for (const [id, x, z] of [['a', 400, 300], ['b', 0, 0], ['c', 400, -200], ['d', -300, 200]] as const) doc.nodes[id] = createNode({ id, layerId: 'mid', x, z, label: id })
    for (const [id, x, z] of [['p', -200, -700], ['q', 300, -700]] as const) doc.nodes[id] = createNode({ id, layerId: 'top', x, z, label: id })
    for (const [id, x, z] of [['x', -100, 800], ['y', 500, 800]] as const) doc.nodes[id] = createNode({ id, layerId: low, x, z, label: id })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 200, z: 100 }] })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
    doc.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd' })
    doc.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', waypoints: [{ x: 0, z: -900 }] })
    doc.edges.xy = createEdge({ id: 'xy', source: 'x', target: 'y' })
    doc.edges.pa = createEdge({ id: 'pa', source: 'p', target: 'a', waypoints: [{ x: 300, z: -400 }] })
    doc.edges.cx = createEdge({ id: 'cx', source: 'c', target: 'x', sourceSide: 's', sourceOffset: 0.4 })
    doc.edges.px = createEdge({ id: 'px', source: 'p', target: 'x', waypoints: [{ x: -600, z: 0 }] })
    return doc
  }
  const MIDDLE = ['a', 'b', 'c', 'd']
  const OTHERS = ['p', 'q', 'x', 'y']
  const places = (doc: ArchDocument, ids: readonly ID[]): Record<ID, unknown> => Object.fromEntries(ids.map((id) => [id, doc.nodes[id].position]))

  it.each(['right', 'down'] as const)('%s: the shapes of the layer stand where the layout puts them when it is asked for that layer alone', (direction) => {
    const doc = threeLayers()
    const before = structuredClone(doc)
    const plan = planArrangement(doc, { ...request(doc, direction), layer: 'mid' })
    expect(doc, 'the document is read, never written').toEqual(before)
    expect(plan.refusal).toBeUndefined()
    const asked = structuredClone(doc)
    const { moved } = layoutDiagram(asked, { layerIds: ['mid'], grid: doc.settings.gridSize, direction })
    expect(moved.length).toBeGreaterThan(0)
    expect(Object.keys(plan.nodes).sort()).toEqual([...moved].sort())
    expect(places(applied(doc, plan), MIDDLE)).toEqual(places(asked, MIDDLE))
    expect([plan.layers, plan.stayed, plan.held]).toEqual([1, 0, 0])
    expect(overlaps(applied(doc, plan))).toEqual([])
    // A second press moves nothing.
    const after = applied(doc, plan)
    const again = planArrangement(after, { ...request(after, direction), layer: 'mid' })
    expect([Object.keys(again.nodes), Object.keys(again.edges)]).toEqual([[], []])
  })

  it('differs from everything arranged: there the other layers move too', () => {
    const doc = threeLayers()
    const all = planArrangement(doc, request(doc, 'right'))
    expect(OTHERS.filter((id) => all.nodes[id]).length).toBeGreaterThan(0)
    expect(all.layers).toBe(3)
  })

  it.each(['right', 'down'] as const)('%s: every shape of the other layers stays, a hidden and a locked layer among them, and none is counted as stayed', (direction) => {
    const doc = threeLayers()
    doc.layers[0].locked = true
    doc.layers[2].visible = false
    const plan = planArrangement(doc, { ...request(doc, direction), layer: 'mid' })
    expect(plan.refusal).toBeUndefined()
    expect(Object.keys(plan.nodes).length).toBeGreaterThan(0)
    expect(OTHERS.filter((id) => plan.nodes[id])).toEqual([])
    expect(places(applied(doc, plan), OTHERS)).toEqual(places(doc, OTHERS))
    expect([plan.layers, plan.stayed, plan.held]).toEqual([1, 0, 0])
  })

  it('a locked shape of the layer and one that is off the stage stay and are counted', () => {
    const doc = threeLayers()
    doc.nodes.far = createNode({ id: 'far', layerId: 'mid', x: 4000, z: 4000, label: 'far' })
    doc.nodes.far.locked = true
    const asked = { ...request(doc, 'right'), layer: 'mid' }
    const locked = planArrangement(doc, asked)
    expect(locked.refusal).toBeUndefined()
    expect(locked.nodes.far).toBeUndefined()
    expect(locked.stayed).toBe(1)
    // "Show only" has taken d off the stage: whoever asks says what can move.
    const offStage = planArrangement(doc, { ...asked, movable: new Set([...asked.movable].filter((id) => id !== 'd')) })
    expect([offStage.nodes.d, offStage.nodes.far]).toEqual([undefined, undefined])
    expect(offStage.stayed).toBe(2)
    expect(Object.keys(offStage.nodes).length).toBeGreaterThan(0)
  })

  it('a zone of the layer is carried with all that is in it; a zone of another layer is neither moved nor fitted', () => {
    for (const direction of ['right', 'down'] as const) {
      const doc = threeLayers()
      doc.nodes.zone = createNode({ id: 'zone', layerId: 'mid', kind: 'zone', x: 400, z: 50, label: 'Zone', size: { width: 500, depth: 900 } })
      // Far larger than the two shapes in it: a layout that fitted it would make it smaller.
      doc.nodes.wide = createNode({ id: 'wide', layerId: doc.layers[0].id, kind: 'zone', x: 200, z: 800, label: 'Wide', size: { width: 1400, depth: 700 } })
      expect(zonesOf(doc)).toMatchObject({ a: 'zone', c: 'zone', b: null, d: null, x: 'wide', y: 'wide' })
      const plan = planArrangement(doc, { ...request(doc, direction), layer: 'mid' })
      expect(plan.refusal, direction).toBeUndefined()
      expect(['zone', 'a', 'c'].filter((id) => plan.nodes[id]).length, direction).toBeGreaterThan(0)
      expect(zonesOf(applied(doc, plan)), direction).toEqual(zonesOf(doc))
      expect([plan.nodes.wide, plan.nodes.x, plan.nodes.y], direction).toEqual([undefined, undefined, undefined])
      expect([plan.stayed, plan.held], direction).toEqual([0, 0])
    }
  })

  it('a zone of another layer that holds a locked shape is not counted: its shapes were not asked for', () => {
    const doc = threeLayers()
    doc.nodes.wide = createNode({ id: 'wide', layerId: doc.layers[0].id, kind: 'zone', x: 200, z: 800, label: 'Wide', size: { width: 1400, depth: 700 } })
    doc.nodes.x.locked = true
    const plan = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    expect(plan.refusal).toBeUndefined()
    expect([plan.stayed, plan.held]).toEqual([0, 0])
    // Everything arranged counts them: the locked shape, and the zone and the other shape that it holds there.
    const all = planArrangement(doc, request(doc, 'right'))
    expect([all.stayed, all.held]).toEqual([1, 2])
  })

  it('a connector that leaves the layer is routed anew, and a connector between two other layers is left as it is', () => {
    const doc = threeLayers()
    const plan = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    expect(plan.nodes.a).toBeDefined()
    expect(plan.nodes.c).toBeDefined()
    // From the top layer to a moved shape: the bend point described the old arrangement.
    expect(plan.edges.pa.waypoints).toBeUndefined()
    expect(plan.edges.cx.source.offset).toBeUndefined()
    expect(plan.edges.ab.waypoints).toBeUndefined()
    expect(plan.handMade).toBe(2)
    const after = applied(doc, plan)
    for (const id of ['pq', 'xy', 'px']) expect(after.edges[id], id).toBe(doc.edges[id])
  })

  it('refuses where a shape of the layer that stays stands in the way, and changes nothing', () => {
    const doc = threeLayers()
    const free = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    const wall = createNode({ id: 'wall', layerId: 'mid', x: free.nodes.b.position.x, z: free.nodes.b.position.z, label: 'wall' })
    wall.locked = true
    doc.nodes.wall = wall
    const plan = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    expect(plan.refusal).toEqual({ kind: 'in-the-way', shapes: 1, ids: ['wall'] })
    expect([plan.nodes, plan.edges]).toEqual([{}, {}])
    expect(plan.stayed).toBe(1)
  })

  it('a layer with one shape: it is lined up with what it connects to', () => {
    const doc = threeLayers()
    for (const id of ['b', 'c', 'd']) delete doc.nodes[id]
    for (const id of ['ab', 'bc', 'cd', 'cx']) delete doc.edges[id]
    doc.nodes.a.position = { x: 900, z: 300 }
    const plan = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    expect(plan.refusal).toBeUndefined()
    expect(Object.keys(plan.nodes)).toEqual(['a'])
    expect(overlaps(applied(doc, plan))).toEqual([])
  })

  it('a layer that holds no shape that can move plans nothing', () => {
    const doc = threeLayers()
    doc.layers[1].locked = true
    const plan = planArrangement(doc, { ...request(doc, 'right'), layer: 'mid' })
    expect([plan.nodes, plan.edges, plan.refusal]).toEqual([{}, {}, undefined])
    expect(plan.stayed).toBe(4)
  })
})

describe('everything arranged beside a shape that stays: a zone is carried with all that is in it, or not at all', () => {
  /** A zone round a and a smaller zone, which is round b; c and d stand in no zone, far to the right. */
  function nested(): ArchDocument {
    const doc = createDocument('A zone in a zone')
    const layer = doc.layers[0].id
    doc.nodes.outer = createNode({ id: 'outer', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Outer', size: { width: 900, depth: 500 } })
    doc.nodes.inner = createNode({ id: 'inner', layerId: layer, kind: 'zone', x: 200, z: 0, label: 'Inner', size: { width: 300, depth: 300 } })
    doc.nodes.a = createNode({ id: 'a', layerId: layer, x: -250, z: 100, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId: layer, x: 200, z: -40, label: 'b' })
    doc.nodes.c = createNode({ id: 'c', layerId: layer, x: 2000, z: 300, label: 'c' })
    doc.nodes.d = createNode({ id: 'd', layerId: layer, x: 2400, z: -200, label: 'd' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', waypoints: [{ x: 1200, z: 400 }] })
    doc.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd' })
    return doc
  }
  const WHOLE = ['outer', 'inner', 'a', 'b']

  it('with nothing locked the zone goes with the zone in it and both shapes', () => {
    const doc = nested()
    expect(zonesOf(doc)).toEqual({ outer: null, inner: 'outer', a: 'outer', b: 'inner', c: null, d: null })
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction))
      expect(plan.refusal, direction).toBeUndefined()
      expect([plan.stayed, plan.held], direction).toEqual([0, 0])
      expect(WHOLE.filter((id) => plan.nodes[id]).length, direction).toBeGreaterThan(0)
      expect(zonesOf(applied(doc, plan)), direction).toEqual(zonesOf(doc))
    }
  })

  it.each(['a', 'b', 'inner', 'outer'])('with %s locked the whole zone stays, all that is in it too, and is counted; the rest is arranged', (locked) => {
    for (const direction of ['right', 'down'] as const) {
      const doc = nested()
      doc.nodes[locked].locked = true
      const plan = planArrangement(doc, request(doc, direction))
      expect(plan.refusal, direction).toBeUndefined()
      // One cannot move; the three others could, and stay to keep the zone whole.
      expect([plan.stayed, plan.held], direction).toEqual([1, 3])
      expect(Object.keys(plan.nodes).sort(), direction).toEqual(['c', 'd'])
      expect(zonesOf(applied(doc, plan)), direction).toEqual(zonesOf(doc))
      // The connector from b to c has a moved shape at an end: its bend point went with the old arrangement.
      expect(plan.edges.bc.waypoints, direction).toBeUndefined()
      expect(plan.edges.ab, direction).toBeUndefined()
    }
  })

  it('a locked zone is counted in what stayed like any other shape, also with nothing in it', () => {
    const doc = nested()
    doc.nodes.empty = createNode({ id: 'empty', layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 2000, label: 'Empty', size: { width: 300, depth: 300 } })
    doc.nodes.empty.locked = true
    const plan = planArrangement(doc, request(doc, 'right'))
    expect(plan.nodes.empty).toBeUndefined()
    expect([plan.stayed, plan.held]).toEqual([1, 0])
  })

  it('refuses where a shape that is held by its zone stands in the way, and names what holds it', () => {
    const doc = nested()
    doc.nodes.outer.locked = true
    // a stands just inside the zone's upper edge; c and d stand level, far apart.
    doc.nodes.a.position = { x: -250, z: -225 }
    doc.nodes.c.position = { x: 1700, z: -500 }
    doc.nodes.d.position = { x: 2900, z: -500 }
    // Where the arrangement puts c with the zone locked: the zone is moved, shapes and all, so that a stands
    // half a shape below that place and the zone's edge lies between the two.
    const free = planArrangement(doc, request(doc, 'right'))
    const dx = free.nodes.c.position.x - doc.nodes.a.position.x
    const dz = free.nodes.c.position.z + 50 - doc.nodes.a.position.z
    for (const id of WHOLE) doc.nodes[id].position = { x: doc.nodes[id].position.x + dx, z: doc.nodes[id].position.z + dz }
    // No shape would change its zone: c and d stand outside it today, and arranged too.
    expect(zonesOf(doc)).toEqual({ outer: null, inner: 'outer', a: 'outer', b: 'inner', c: null, d: null })
    for (const id of ['c', 'd']) expect(zoneOfNode(doc, { ...doc.nodes[id], position: free.nodes[id].position }), id).toBeNull()
    const plan = planArrangement(doc, request(doc, 'right'))
    // c would lie on a, which is not locked itself: the locked zone is what a person has to unlock.
    expect(plan.refusal).toEqual({ kind: 'in-the-way', shapes: 1, ids: ['outer'] })
    expect([plan.nodes, plan.edges]).toEqual([{}, {}])
  })

  it('refuses where a moved shape would be set down in a zone that stays, though it lies on no shape', () => {
    const doc = createDocument('An empty zone that stays')
    const layer = doc.layers[0].id
    for (const [id, x, z] of [['a', -300, 200], ['b', 300, -200]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    const free = planArrangement(doc, request(doc, 'right'))
    expect(free.refusal).toBeUndefined()
    // A locked zone exactly where the arrangement puts b, with nothing in it.
    doc.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: free.nodes.b.position.x, z: free.nodes.b.position.z, label: 'Zone', size: { width: 400, depth: 400 } })
    doc.nodes.zone.locked = true
    expect(zonesOf(doc)).toEqual({ a: null, b: null, zone: null })
    const plan = planArrangement(doc, request(doc, 'right'))
    expect(plan.refusal).toEqual({ kind: 'in-the-way', shapes: 1, ids: ['zone'] })
    expect([plan.nodes, plan.edges]).toEqual([{}, {}])
  })

  it('refuses where the arrangement itself would change the zone a shape stands in: two zones of one size, each round the other’s middle', () => {
    const doc = createDocument('A tie')
    const layer = doc.layers[0].id
    doc.nodes.one = createNode({ id: 'one', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'One', size: { width: 600, depth: 400 } })
    doc.nodes.two = createNode({ id: 'two', layerId: layer, kind: 'zone', x: 100, z: 0, label: 'Two', size: { width: 600, depth: 400 } })
    for (const [id, x, z] of [['a', -200, 0], ['b', 300, 0], ['c', 900, 300]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
    // Neither zone stands in the other today; arranged, the one would be fitted round the other.
    expect(zonesOf(doc)).toEqual({ one: null, two: null, a: 'one', b: 'one', c: null })
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction))
      expect(plan.refusal, direction).toEqual({ kind: 'no-room', shapes: 3, apart: true })
      expect([plan.nodes, plan.edges], direction).toEqual([{}, {}])
      // With every shape in the one zone it is said as "no room": a larger zone ends the tie.
      const within = structuredClone(doc)
      delete within.nodes.c
      delete within.edges.bc
      within.nodes.b.position = { x: 100, z: 120 }
      expect(zonesOf(within)).toEqual({ one: null, two: null, a: 'one', b: 'one' })
      expect(planArrangement(within, request(within, direction)).refusal, direction).toEqual({ kind: 'no-room', shapes: 2, apart: false })
      within.nodes.two.size = { ...within.nodes.two.size, width: 700 }
      expect(zonesOf(within)).toEqual({ one: 'two', two: null, a: 'one', b: 'one' })
      const larger = planArrangement(within, request(within, direction))
      expect(larger.refusal, direction).toBeUndefined()
      expect(zonesOf(applied(within, larger)), direction).toEqual(zonesOf(within))
    }
  })

  it('the reference with a shape of a zone, a zone, or a shape of a zone in a zone locked: no shape stands in another zone afterwards', () => {
    const base = agentPlatform()
    const named = (label: string): ID => Object.values(base.nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)!.id
    /** The zone that stands in no other, round a shape; the shape itself where it stands in none. */
    const outermost = (doc: ArchDocument, id: ID): ID => {
      let at = doc.nodes[id]
      for (let zone = zoneOfNode(doc, at); zone; zone = zoneOfNode(doc, at)) at = zone
      return at.id
    }
    const outcomes: string[] = []
    for (const label of ['Lead agent', 'Month-end close', 'Client files']) {
      const doc = structuredClone(base)
      const locked = named(label)
      doc.nodes[locked].locked = true
      const whole = Object.keys(doc.nodes).filter((id) => outermost(doc, id) === outermost(doc, locked))
      expect(whole.length, label).toBeGreaterThan(2)
      for (const direction of ['right', 'down'] as const) {
        const plan = planArrangement(doc, request(doc, direction))
        expect([plan.stayed, plan.held], `${label} ${direction}`).toEqual([1, whole.length - 1])
        expect(whole.filter((id) => plan.nodes[id]), `${label} ${direction}`).toEqual([])
        expect(zonesOf(applied(doc, plan)), `${label} ${direction}`).toEqual(zonesOf(doc))
        if (plan.refusal) expect([plan.refusal, plan.nodes, plan.edges], `${label} ${direction}`).toEqual([{ kind: 'in-the-way', shapes: 1, ids: [locked] }, {}, {}])
        else expect(Object.keys(plan.nodes).length, `${label} ${direction}`).toBe(Object.keys(doc.nodes).length - whole.length)
        outcomes.push(plan.refusal ? 'refused' : 'arranged')
      }
    }
    // Both happen on the reference: the rest arranged round a zone that stays, and a zone that stays in the way.
    expect(new Set(outcomes)).toEqual(new Set(['arranged', 'refused']))
  })
})

describe('a selection arranged among themselves', () => {
  it('moves only the selected shapes, keeps each in its zone, and leaves the other connectors as they were', () => {
    const doc = agentPlatform()
    const byLayer = new Map<ID, ID[]>()
    for (const node of Object.values(doc.nodes)) if (node.kind !== 'zone') byLayer.set(node.layerId, [...(byLayer.get(node.layerId) ?? []), node.id])
    const three = [...byLayer.values()].sort((a, b) => b.length - a.length)[0].slice(0, 3)
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction, three))
      expect(plan.refusal).toBeUndefined()
      expect(Object.keys(plan.nodes).sort()).toEqual([...three].sort())
      const after = applied(doc, plan)
      for (const id of three) expect(zoneOfNode(after, after.nodes[id])?.id ?? null, id).toBe(zoneOfNode(doc, doc.nodes[id])?.id ?? null)
      for (const edge of Object.values(after.edges)) {
        if (!plan.nodes[edge.source.nodeId] && !plan.nodes[edge.target.nodeId]) expect(edge).toBe(doc.edges[edge.id])
      }
      // Nothing that moved lies on a shape that stayed.
      const stacked = overlaps(after).filter((message) => Object.keys(plan.nodes).some((id) => message.includes(`(${id})`)))
      const had = overlaps(doc)
      expect(stacked.filter((message) => !had.includes(message))).toEqual([])
    }
  })

  it('a selection of two in the tangle: the other two stay, zones are never moved, one shape alone is not arranged', () => {
    const doc = tangle()
    const plan = planArrangement(doc, request(doc, 'down', ['a', 'b']))
    expect(plan.refusal).toBeUndefined()
    expect(Object.keys(plan.nodes).sort()).toEqual(['a', 'b'])
    // a hands work to b: b stands under a.
    expect(plan.nodes.b.position.z).toBeGreaterThan(plan.nodes.a.position.z)
    expect(plan.nodes.b.position.x).toBe(plan.nodes.a.position.x)
    expect(plan.edges.ab.waypoints).toBeUndefined()
    // c to d joins two shapes that stayed: its side and its place are the person's still.
    expect(plan.edges.cd).toBeUndefined()
    expect(planArrangement(doc, request(doc, 'down', ['a'])).nodes).toEqual({})
  })

  it('refuses where the arranged block has no room in its zone, and changes nothing', () => {
    const doc = createDocument('Zone')
    const layer = doc.layers[0].id
    doc.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 520, depth: 140 } })
    doc.nodes.a = createNode({ id: 'a', layerId: layer, x: -120, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId: layer, x: 120, z: 0, label: 'b' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 0, z: -40 }] })
    expect(zoneOfNode(doc, doc.nodes.a)?.id).toBe('zone')
    // Top to bottom b would stand under a, and the zone is too shallow for the two.
    const plan = planArrangement(doc, request(doc, 'down', ['a', 'b']))
    expect(plan.refusal).toEqual({ kind: 'no-room', shapes: 2, apart: false, enough: { width: 520, depth: 400 } })
    expect([plan.nodes, plan.edges]).toEqual([{}, {}])
    // Left to right they are arranged already.
    const right = planArrangement(doc, request(doc, 'right', ['a', 'b']))
    expect(right.refusal).toBeUndefined()
    for (const node of Object.values(right.nodes)) expect(zoneOfNode(doc, node)?.id).toBe('zone')
    expect(right.nodes.zone).toBeUndefined()
  })
})

describe('a zone too small for its shapes arranged', () => {
  it('the reference: five shapes of the workflow zone have no room top to bottom, and stand left to right as they are', () => {
    const doc = agentPlatform()
    const five = ['n_fetch', 'n_wait', 'n_classify', 'n_reconcile', 'n_explain']
    for (const id of five) expect(zoneOfNode(doc, doc.nodes[id])?.id, id).toBe('n_close')
    // A column of five is deeper than the zone, and a step to the right does not make the zone deeper.
    const down = planArrangement(doc, request(doc, 'down', five))
    expect(down.refusal).toEqual({ kind: 'no-room', shapes: 5, apart: false, enough: { width: 1960, depth: 1000 } })
    expect([down.nodes, down.edges]).toEqual([{}, {}])
    const right = planArrangement(doc, request(doc, 'right', five))
    expect([right.refusal, right.nodes, right.edges]).toEqual([undefined, {}, {}])
  })
})

describe('shapes of different zones', () => {
  /** One shape in a zone, and one so far from the middle of the zone in no zone. */
  function twoSides(far: number): ArchDocument {
    const doc = createDocument('Two sides of a zone')
    const layer = doc.layers[0].id
    doc.nodes.zone = createNode({ id: 'zone', layerId: layer, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 1000, depth: 200 } })
    doc.nodes.a = createNode({ id: 'a', layerId: layer, x: -400, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId: layer, x: far, z: 0, label: 'b' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    return doc
  }

  it('are arranged in one block where each keeps to its side of the edge, whole', () => {
    const doc = twoSides(640)
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction, ['a', 'b']))
      expect(plan.refusal, direction).toBeUndefined()
      const [a, b] = ['a', 'b'].map((id) => plan.nodes[id] ?? doc.nodes[id])
      expect([zoneOfNode(doc, a)?.id ?? null, zoneOfNode(doc, b)?.id ?? null], direction).toEqual(['zone', null])
      for (const node of [a, b]) expect(straddles(footprintBounds(node), footprintBounds(doc.nodes.zone)), `${direction} ${node.id}`).toBe(false)
    }
  })

  it('are not arranged where no place keeps each on its side, and the refusal says that the zones are why', () => {
    const doc = twoSides(4_000)
    expect([zoneOfNode(doc, doc.nodes.a)?.id ?? null, zoneOfNode(doc, doc.nodes.b)?.id ?? null]).toEqual(['zone', null])
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction, ['a', 'b']))
      expect(plan.refusal, direction).toEqual({ kind: 'no-room', shapes: 2, apart: true })
      expect([plan.nodes, plan.edges]).toEqual([{}, {}])
    }
  })
})

describe('connectors that run through a shape since the press', () => {
  /** What the app's check finds: the measure of this count. */
  const found = (doc: ArchDocument): ID[] =>
    checkContent(doc, doc, null)
      .filter((finding) => finding.kind === 'through')
      .flatMap((finding) => finding.connectors)
      .sort()

  /** The line from p to q runs between flour and dough today and through both once they stand side by side. r to t runs through s already. */
  function lineInTheWay(): ArchDocument {
    const doc = lineThroughTheRoom()
    for (const [id, x] of [['r', -700], ['s', 0], ['t', 700]] as const) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z: 900, label: id })
    doc.edges.rt = createEdge({ id: 'rt', source: 'r', target: 't', waypoints: [{ x: 0, z: 900 }] })
    return doc
  }

  it('counts a connector between shapes that stayed whose line a moved shape now stands on, and leaves it its route', () => {
    const doc = lineInTheWay()
    expect(found(doc)).toEqual(['rt'])
    const plan = planArrangement(doc, request(doc, 'right', ['flour', 'dough']))
    expect(plan.refusal).toBeUndefined()
    expect([plan.nodes.flour.position, plan.nodes.dough.position]).toEqual([{ x: -140, z: 0 }, { x: 140, z: 0 }])
    const after = applied(doc, plan)
    // p to q is of neither: it keeps its bend points, and the two now stand on them.
    expect(after.edges.pq).toBe(doc.edges.pq)
    expect(found(after)).toEqual(['pq', 'rt'])
    // The count is of what the press did: r to t ran through s before it.
    expect(plan.through).toBe(1)
    expect(plan.throughOffStage).toBe(0)
  })

  it('says which of them a person cannot reach: a connector that is not on the stage is counted, and counted as such', () => {
    const doc = lineInTheWay()
    const asked = request(doc, 'right', ['flour', 'dough'])
    // p to q is off the stage, as it is while "Show only" shows the two alone.
    const plan = planArrangement(doc, { ...asked, reach: new Set([...asked.reach].filter((id) => id !== 'pq')) })
    expect([plan.through, plan.throughOffStage]).toEqual([1, 1])
    expect(plan.edges.pq).toBeUndefined()
  })

  it('the reference, five shapes of "Models and tools": the count is what the app’s check then finds', () => {
    const doc = agentPlatform()
    const five = ['Post to conversation', 'Ask a person', 'LLM gateway', 'AWS Bedrock', 'Tool gateway'].map((label) => Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)!.id)
    const had = found(doc)
    let through = 0
    for (const direction of ['right', 'down'] as const) {
      const plan = planArrangement(doc, request(doc, direction, five))
      expect(Object.keys(plan.nodes).sort(), direction).toEqual([...five].sort())
      // Hand-made connectors of other shapes, on whose lines the five were set down.
      const fresh = found(applied(doc, plan)).filter((id) => !had.includes(id))
      expect(plan.through, direction).toBe(fresh.length)
      through += fresh.length
    }
    // One of the two ways may leave none: between its bend points the router leads a line round a shape that
    // was set down on it.
    expect(through).toBeGreaterThan(0)
  })

  it('is counted as the app’s check counts it', () => {
    let through = 0
    for (const build of [tiny, ticketToPullRequest, agentPlatform]) {
      const doc = build()
      // With every connector given up and no side chosen anew, many run through a shape.
      const loose: ArchDocument = { ...doc, edges: Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, givenUp(edge)])) }
      for (const one of [doc, loose]) {
        expect([...connectorsThrough(one)].sort()).toEqual(found(one))
        through += found(one).length
      }
    }
    expect(through).toBeGreaterThan(0)
  })
})

describe('a run plays as before', () => {
  /** What each scenario of a document ends with, and the story of its first piece of work. */
  const runs = (doc: ArchDocument): string[] =>
    factoryOf(doc).scenarios.slice(0, 3).map((scenario) => {
      const run = simulate(readFactory(doc), scenario)
      return `${scenario.name}: ${JSON.stringify(run.totals)} ${story(run)}`
    })

  it('after a tidy, after everything is arranged, and after a selection is arranged', () => {
    const doc = ticketToPullRequest()
    const before = runs(doc)
    expect(before.length).toBeGreaterThan(0)
    expect(runs(tidied(doc, planTidy(doc, Object.keys(doc.edges), false)))).toEqual(before)
    expect(runs(tidied(doc, planTidy(doc, Object.keys(doc.edges), true)))).toEqual(before)
    for (const direction of ['right', 'down'] as const) {
      const all = planArrangement(doc, request(doc, direction))
      expect(Object.keys(all.nodes).length).toBeGreaterThan(0)
      const after = applied(doc, all)
      // A zone is carried with what is in it: every shape stands in the zone it stood in.
      for (const node of Object.values(doc.nodes)) expect(zoneOfNode(after, after.nodes[node.id])?.id ?? null, node.id).toBe(zoneOfNode(doc, node)?.id ?? null)
      expect(runs(after)).toEqual(before)
    }
    const some = Object.values(doc.nodes)
      .filter((node) => node.kind !== 'zone')
      .slice(0, 4)
      .map((node) => node.id)
    const part = planArrangement(doc, request(doc, 'right', some))
    if (!part.refusal) expect(runs(applied(doc, part))).toEqual(before)
  })

  it.each(EXAMPLES)('after one layer of %s is arranged: no shape lands on one that stays and none changes its zone', (_id, build) => {
    const doc = build()
    const before = runs(doc)
    let arranged = 0
    for (const layer of doc.layers) {
      for (const direction of ['right', 'down'] as const) {
        const plan = planArrangement(doc, { ...request(doc, direction), layer: layer.id })
        if (plan.refusal || Object.keys(plan.nodes).length === 0) continue
        arranged++
        const after = applied(doc, plan)
        for (const node of Object.values(plan.nodes)) expect(node.layerId, node.id).toBe(layer.id)
        expect(overlaps(after), `${layer.name} ${direction}`).toEqual(overlaps(doc))
        expect(zonesOf(after), `${layer.name} ${direction}`).toEqual(zonesOf(doc))
        expect(runs(after), `${layer.name} ${direction}`).toEqual(before)
      }
    }
    expect(arranged).toBeGreaterThan(0)
  })

  /**
   * A budget on a zone, as the engine's own test of it has it (R15): "Acme tenant" may spend $5, the agent in it
   * costs $3 a visit, and work comes every minute. Which shapes the budget watches, and stops, is read from
   * where they stand: a run tells when an arrangement has carried a shape over the zone's edge.
   */
  function budgetOnZone(): ArchDocument {
    return factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system', every: 60, x: -500, z: 100 },
        // A zone with room to spare: an arrangement could set a shape down in the empty half of it.
        { id: 'zone', kind: 'zone', x: 0, z: 0, width: 600, depth: 600, label: 'Acme tenant' },
        { id: 'cap', role: 'none', budget: 5, x: 0, z: -220 },
        { id: 'a', takes: 10, cost: 3, x: 0, z: -120 },
        { id: 'b', takes: 10, cost: 3, x: 500, z: 100 },
        { id: 'late', x: 1200, z: 0 },
      ],
      [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'a', to: 'late', on: 'overBudget' },
      ],
    )
  }

  it('on a fixture with a budget on a zone: everything arranged carries the zone with what is in it, and a selection never changes the zone a shape stands in', () => {
    const doc = budgetOnZone()
    const played = (one: ArchDocument) => simulate(readFactory(one), scenario({ load: 'stream', clock: { lasts: 200 } }))
    const zones = (one: ArchDocument) => Object.fromEntries(Object.values(one.nodes).map((node) => [node.id, zoneOfNode(one, node)?.id ?? null]))
    const before = played(doc)
    expect(zones(doc)).toEqual({ src: null, zone: null, cap: 'zone', a: 'zone', b: null, late: null })
    // The fixture bites: the zone runs out of money, and a shape set down in it is watched and stopped with the rest.
    expect(before.marks.map((mark) => mark.say)).toContain('Acme tenant has spent its whole budget of $5: no more work starts there.')
    const strayed = structuredClone(doc)
    strayed.nodes.b.position = { x: 0, z: 100 }
    expect(zones(strayed).b).toBe('zone')
    expect(played(strayed)).not.toEqual(before)

    for (const direction of ['right', 'down'] as const) {
      const all = planArrangement(doc, request(doc, direction))
      expect(all.refusal, direction).toBeUndefined()
      expect(Object.keys(all.nodes).length, direction).toBeGreaterThan(0)
      const arranged = applied(doc, all)
      expect(zones(arranged), direction).toEqual(zones(doc))
      expect(played(arranged), direction).toEqual(before)

      // Two shapes from either side of the zone. Among themselves they would stand around their middle, in
      // the empty half of it (so they do, where the zone is not drawn): the block is set down clear of the zone.
      const open = structuredClone(doc)
      delete open.nodes.zone
      const unheld = planArrangement(open, request(open, direction, ['src', 'b']))
      expect(Object.values(unheld.nodes).some((node) => zoneOfNode(doc, node)?.id === 'zone'), direction).toBe(true)
      const part = planArrangement(doc, request(doc, direction, ['src', 'b']))
      expect(part.refusal, direction).toBeUndefined()
      expect(Object.keys(part.nodes).sort(), direction).toEqual(['b', 'src'])
      const some = applied(doc, part)
      expect(zones(some), direction).toEqual(zones(doc))
      expect(played(some), direction).toEqual(before)

      // The two shapes of the zone, the one with the budget among them: they stay in it, or nothing is arranged.
      const inside = planArrangement(doc, request(doc, direction, ['cap', 'a']))
      if (inside.refusal) expect([inside.nodes, inside.edges], direction).toEqual([{}, {}])
      const kept = applied(doc, inside)
      expect(zones(kept), direction).toEqual(zones(doc))
      expect(played(kept), direction).toEqual(before)
    }
  })

  it('on that fixture with one shape locked, or the zone: everything arranged leaves every shape in its zone, and the run plays as before', () => {
    const played = (one: ArchDocument) => simulate(readFactory(one), scenario({ load: 'stream', clock: { lasts: 200 } }))
    const outcomes: string[] = []
    for (const locked of ['cap', 'a', 'zone', 'b', 'src', 'late']) {
      for (const direction of ['right', 'down'] as const) {
        const doc = budgetOnZone()
        doc.nodes[locked].locked = true
        const before = played(doc)
        const plan = planArrangement(doc, request(doc, direction))
        const after = applied(doc, plan)
        // Arranged or refused: the zone of every shape is what it was, and so is the run, to the last figure.
        expect(zonesOf(after), `${locked} ${direction}`).toEqual(zonesOf(doc))
        expect(played(after), `${locked} ${direction}`).toEqual(before)
        expect(plan.nodes[locked], `${locked} ${direction}`).toBeUndefined()
        if (plan.refusal) expect([plan.nodes, plan.edges], `${locked} ${direction}`).toEqual([{}, {}])
        const moved = Object.keys(plan.nodes).sort().join(' ')
        outcomes.push(`${locked} ${direction}: ${plan.refusal?.kind === 'in-the-way' ? `in the way: ${plan.refusal.ids.join(' ')}` : moved}; stayed ${plan.stayed}, held ${plan.held}`)
      }
    }
    expect(outcomes).toEqual([
      // The shape with the budget, the agent beside it, or the zone itself: the zone stays with both shapes in it.
      'cap right: in the way: cap; stayed 1, held 2',
      'cap down: b late src; stayed 1, held 2',
      'a right: in the way: a; stayed 1, held 2',
      'a down: b late src; stayed 1, held 2',
      'zone right: in the way: zone; stayed 1, held 2',
      'zone down: b late src; stayed 1, held 2',
      // A shape that stands in no zone: the zone must not be set down round it.
      'b right: in the way: b; stayed 1, held 0',
      'b down: in the way: b; stayed 1, held 0',
      // A locked shape clear of it all: the zone is carried with what is in it.
      'src right: a b cap late zone; stayed 1, held 0',
      'src down: a b cap late zone; stayed 1, held 0',
      'late right: a b cap src zone; stayed 1, held 0',
      'late down: a b cap src zone; stayed 1, held 0',
    ])
  })
})

describe('a drawing that holds a connector from a shape to itself', () => {
  /** The tiny example with its last shape out of the row, with or without a loop on its first shape. */
  const outOfOrder = (loop: boolean): ArchDocument => {
    const doc = tiny()
    doc.nodes.n_c.position = { x: -480, z: 120 }
    if (loop) doc.edges.loop = createEdge({ id: 'loop', source: 'n_a', target: 'n_a', sourceSide: 'e' })
    return doc
  }
  const places = (plan: ArrangePlan) => Object.values(plan.nodes).map((node) => [node.id, node.position.x, node.position.z])

  it.each(['right', 'down'] as const)('%s: every shape is placed where it is placed without the loop, which takes no part in the order', (direction) => {
    const plain = outOfOrder(false)
    const looped = outOfOrder(true)
    const plan = planArrangement(looped, request(looped, direction))
    expect(plan.refusal).toBeUndefined()
    expect(places(plan)).toHaveLength(3)
    expect(places(plan)).toEqual(places(planArrangement(plain, request(plain, direction))))
    // The loop is still one: both its ends are on its shape.
    expect(applied(looped, plan).edges.loop).toMatchObject({ source: { nodeId: 'n_a' }, target: { nodeId: 'n_a' } })
  })

  it.each(['right', 'down'] as const)('%s: a loop goes with its shape: it keeps the dot it leaves by, and its bend points move as far as the shape does', (direction) => {
    const doc = outOfOrder(true)
    doc.edges.loop.waypoints = [{ x: 200.5, z: -40 }, { x: 200.5, z: -200 }]
    const plan = planArrangement(doc, request(doc, direction))
    const from = doc.nodes.n_a.position
    const to = plan.nodes.n_a.position
    expect([to.x - from.x, to.z - from.z]).not.toEqual([0, 0])
    const loop = applied(doc, plan).edges.loop
    expect([loop.source, loop.target]).toEqual([doc.edges.loop.source, doc.edges.loop.target])
    expect(loop.waypoints).toEqual(doc.edges.loop.waypoints.map((point) => ({ x: point.x + to.x - from.x, z: point.z + to.z - from.z })))
    // Carried, not given up: it is no hand-made route that went with the old arrangement.
    expect(plan.handMade).toBe(0)
  })

  it.each(['right', 'down'] as const)('%s: a selection that holds the shape with the loop finds its room', (direction) => {
    const doc = outOfOrder(true)
    const plan = planArrangement(doc, request(doc, direction, ['n_a', 'n_b', 'n_c']))
    expect(plan.refusal).toBeUndefined()
    expect(places(plan)).toHaveLength(3)
  })
})

describe('an arrangement that a drawing file cannot hold', () => {
  it('is not planned: the refusal counts the shapes outside the drawing and the zones too large, for everything, one layer and a selection', () => {
    const deep = deepOnOneSpot()
    const outside = { kind: 'outside', shapes: 4, zones: 0, large: true }
    for (const asked of [request(deep, 'right'), { ...request(deep, 'right'), layer: deep.layers[0].id }, request(deep, 'right', Object.keys(deep.nodes))]) {
      const plan = planArrangement(deep, asked)
      expect([plan.refusal, plan.nodes, plan.edges]).toEqual([outside, {}, {}])
    }
    const zone = zoneOfTwoLarge()
    expect(planArrangement(zone, request(zone, 'down')).refusal).toEqual({ kind: 'outside', shapes: 0, zones: 1, large: false })
    const edge = atTheEdge()
    expect(planArrangement(edge, request(edge, 'right')).refusal).toEqual({ kind: 'outside', shapes: 2, zones: 0, large: false })
  })

  it('is planned where the furthest shape comes to stand at the edge itself', () => {
    const edge = atTheEdge()
    const plan = planArrangement(edge, request(edge, 'down'))
    expect(plan.refusal).toBeUndefined()
    expect(Object.keys(plan.nodes).length).toBeGreaterThan(0)
  })
})

describe('zones that stand too deep inside one another', () => {
  it('are not arranged: nothing is planned for everything or for the layer, and a selection of the shapes is planned', () => {
    const deep = nested(101)
    for (const asked of [request(deep, 'right'), { ...request(deep, 'down'), layer: deep.layers[0].id }]) {
      const plan = planArrangement(deep, asked)
      expect([plan.refusal, plan.nodes, plan.edges]).toEqual([{ kind: 'too-deep' }, {}, {}])
    }
    // The three are set in a row; the middle one stands where it stood.
    expect(Object.keys(planArrangement(deep, request(deep, 'right', ['s0', 's1', 's2'])).nodes).sort()).toEqual(['s0', 's2'])
    expect(planArrangement(nested(100), request(nested(100), 'right')).refusal).toBeUndefined()
  })
})
