import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { layerDistanceRefusal, layerMoveRefusal, layerMoveSet, moveLayer, moveLayerShapes, stayedSays } from './layerMove'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import { shapeAsOf } from './phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixtureMoved } from './phasesFixture'
import { rectSheetBox, sheetPlaces } from './sheetPlace'
import type { ArchDocument, DiagramContent, NodeItem, Vec2 } from './types'
import { EXTENT, WORLD, parseDocument, serializeDocument } from './validate'

/** Two layers: three shapes on the lower one, one of them locked, and one shape on the upper one. */
function twoLayers(): DiagramContent {
  const nodes: NodeItem[] = [
    createNode({ id: 'a', layerId: 'low', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'low', x: 200, z: 0 }),
    createNode({ id: 'fixed', layerId: 'low', x: 400, z: 0 }),
    createNode({ id: 'above', layerId: 'high', x: 0, z: 200 }),
  ]
  nodes[2].locked = true
  const edges = [
    { ...createEdge({ id: 'within', source: 'a', target: 'b' }), waypoints: [{ x: 100, z: 60 }] },
    { ...createEdge({ id: 'across', source: 'a', target: 'above' }), waypoints: [{ x: 0, z: 100 }] },
    { ...createEdge({ id: 'toFixed', source: 'b', target: 'fixed' }), waypoints: [{ x: 300, z: 60 }] },
  ]
  return {
    layers: [createLayer('Storage', 0, 'low'), createLayer('Compute', 1, 'high')],
    groundLayerId: 'low',
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
    views: [],
  }
}

describe('what a move of a layer across its plane takes', () => {
  it('takes the shapes of the layer that are not locked, and counts the locked ones that stay', () => {
    expect(layerMoveSet(twoLayers(), 'low')).toEqual({ goes: ['a', 'b'], stayed: 1 })
    expect(layerMoveSet(twoLayers(), 'high')).toEqual({ goes: ['above'], stayed: 0 })
  })

  it('moves a shape in every phase: the place it has and each later place', () => {
    const content = twoLayers()
    content.nodes.a.later = [{ from: 'p2', position: { x: 40, z: 80 } }, { from: 'p3', label: 'Renamed' }]
    moveLayerShapes(content, ['a', 'b'], { x: 20, z: -40 })
    expect(content.nodes.a.position).toEqual({ x: 20, z: -40 })
    expect(content.nodes.a.later).toEqual([{ from: 'p2', position: { x: 60, z: 40 } }, { from: 'p3', label: 'Renamed' }])
    expect(content.nodes.b.position).toEqual({ x: 220, z: -40 })
  })

  it('moves a shape as a later phase draws it, also where that phase was asked before the move', () => {
    const doc = phasesFixtureMoved()
    const shape = doc.nodes[FIXTURE_MOVED.shape]
    const { x, z } = FIXTURE_MOVED.later[0].position
    expect(shapeAsOf(doc, shape, FIXTURE_PHASES.pilot).position).toEqual({ x, z })
    moveLayerShapes(doc, [shape.id], { x: 30, z: -10 })
    expect(shapeAsOf(doc, shape, FIXTURE_PHASES.pilot).position).toEqual({ x: x + 30, z: z - 10 })
  })

  it('takes a bend between two moved shapes along, and leaves a bend to another layer and to a shape that stays', () => {
    const content = twoLayers()
    moveLayerShapes(content, layerMoveSet(content, 'low').goes, { x: 20, z: 20 })
    expect(content.edges.within.waypoints).toEqual([{ x: 120, z: 80 }])
    expect(content.edges.across.waypoints).toEqual([{ x: 0, z: 100 }])
    expect(content.edges.toFixed.waypoints).toEqual([{ x: 300, z: 60 }])
    expect(content.nodes.fixed.position).toEqual({ x: 400, z: 0 })
    expect(content.nodes.above.position).toEqual({ x: 0, z: 200 })
  })

  it('refuses a locked layer and a hidden layer, each in one sentence, and not a layer with nothing on it', () => {
    const content = twoLayers()
    expect(layerMoveRefusal(content, 'low')).toBeNull()
    content.layers[0].locked = true
    expect(layerMoveRefusal(content, 'low')).toBe('“Storage” is locked: unlock it to move it')
    content.layers[0].locked = false
    content.layers[0].visible = false
    expect(layerMoveRefusal(content, 'low')).toBe('“Storage” is hidden: show it to move it')
    content.layers.push(createLayer('  ', 2, 'bare'))
    expect(layerMoveRefusal(content, 'bare')).toBeNull()
  })

  it('refuses a layer whose every shape is locked, and says so', () => {
    const content = twoLayers()
    content.nodes.above.locked = true
    expect(layerMoveRefusal(content, 'high')).toBe('Every shape of “Compute” is locked: unlock one to move the layer')
  })

  it('says how many locked shapes stayed', () => {
    expect(stayedSays(1)).toBe('1 locked shape stayed where it was')
    expect(stayedSays(3)).toBe('3 locked shapes stayed where they were')
  })
})

describe('a move of a layer and the box it keeps of its sheet', () => {
  /** The two layers as a whole drawing, with a third layer that has no shape. */
  function drawing(): ArchDocument {
    const doc = { ...createDocument('test'), ...twoLayers() }
    doc.layers.push(createLayer('Empty', 2, 'bare'))
    return doc
  }
  const box = { x: 100, z: 0, width: 1200, depth: 800 }

  it('moves the shapes that go and the kept box as far, and leaves the locked shape and the other layers', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[0], box)
    keepSheetBox(doc.layers[1], box)
    moveLayer(doc, 'low', { x: 60, z: -40.0004 }, true)
    expect([doc.nodes.a.position, doc.nodes.b.position, doc.nodes.fixed.position]).toEqual([{ x: 60, z: -40 }, { x: 260, z: -40 }, { x: 400, z: 0 }])
    expect(sheetBoxKept(doc.layers[0])).toEqual({ x: 160, z: -40, width: 1200, depth: 800 })
    expect(sheetBoxKept(doc.layers[1])).toEqual(box)
    expect(doc.nodes.above.position).toEqual({ x: 0, z: 200 })
  })

  it('writes no box on a layer with shapes that keeps none', () => {
    const doc = drawing()
    moveLayer(doc, 'low', { x: 60, z: -40 }, true)
    expect(doc.layers[0]).toEqual(createLayer('Storage', 0, 'low'))
    expect(doc.nodes.a.position).toEqual({ x: 60, z: -40 })
  })

  it('moves a layer with no shape by its box', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[2], box)
    moveLayer(doc, 'bare', { x: -20, z: 20 }, true)
    expect(sheetBoxKept(doc.layers[2])).toEqual({ x: 80, z: 20, width: 1200, depth: 800 })
  })

  it.each([
    ['the shapes of their own layer', true],
    ['the whole drawing', false],
  ])('gives a layer with no shape that keeps no box the box its sheet has where sheets fit %s, and moves that', (_fit, own) => {
    const doc = drawing()
    const had = sheetPlaces(doc, own).layers.get('bare') ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }
    const before = rectSheetBox(had)
    expect(before.width).toBeGreaterThan(0)
    expect(moveLayer(doc, 'bare', { x: 40, z: 60 }, own)).toEqual({ x: 40, z: 60 })
    expect(sheetBoxKept(doc.layers[2])).toEqual({ ...before, x: before.x + 40, z: before.z + 60 })
    // The sheet is the one that was seen, as large, as far on.
    expect(sheetPlaces(doc, own).layers.get('bare')).toEqual({ minX: had.minX + 40, maxX: had.maxX + 40, minZ: had.minZ + 60, maxZ: had.maxZ + 60 })
    // A second step moves the box it now keeps.
    moveLayer(doc, 'bare', { x: 40, z: 0 }, own)
    expect(sheetBoxKept(doc.layers[2])).toEqual({ ...before, x: before.x + 80, z: before.z + 60 })
  })

  it('the two ways a sheet fits give an empty layer boxes of two sizes', () => {
    const doc = drawing()
    const width = (own: boolean) => rectSheetBox(sheetPlaces(doc, own).layers.get('bare') ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }).width
    expect(width(false)).toBeGreaterThan(width(true))
  })

  it.each<[string, Vec2]>([
    ['nought', { x: 0, z: 0 }],
    ['minus nought', { x: -0, z: -0 }],
    ['less than the least a place keeps', { x: 0.0004, z: -0.0004 }],
  ])('writes nothing at a distance of %s: no place, and no box on a layer with no shape', (_what, by) => {
    for (const layerId of ['low', 'bare']) {
      const doc = drawing()
      keepSheetBox(doc.layers[0], box)
      const before = structuredClone(doc)
      expect(moveLayer(doc, layerId, by, true)).toEqual({ x: 0, z: 0 })
      expect(doc).toEqual(before)
    }
  })

  it.each<[string, Vec2]>([
    ['no number along x', { x: Number.NaN, z: 40 }],
    ['no number along z', { x: 40, z: Number.NaN }],
    ['without end along x', { x: Number.POSITIVE_INFINITY, z: 0 }],
    ['without end back along z', { x: 0, z: Number.NEGATIVE_INFINITY }],
  ])('moves nothing by a distance that is %s, and one sentence says why', (_what, by) => {
    for (const layerId of ['low', 'bare']) {
      const doc = drawing()
      keepSheetBox(doc.layers[0], box)
      keepSheetBox(doc.layers[2], box)
      const before = structuredClone(doc)
      expect(moveLayer(doc, layerId, by, true)).toEqual({ x: 0, z: 0 })
      expect(doc).toEqual(before)
    }
    expect(layerDistanceRefusal(by)).toBe('That distance is not a number: the layer stays where it is')
    expect(layerDistanceRefusal({ x: 40, z: -60 })).toBeNull()
  })

  /** The lower layer with a kept box, a later place of a shape, and what a move of it carries furthest out: x from 0 to 500, z from -300 to 60. */
  function reaching(): ArchDocument {
    const doc = drawing()
    keepSheetBox(doc.layers[0], box)
    doc.nodes.a.later = [{ from: 'p2', position: { x: 500, z: -300 } }]
    return doc
  }

  it.each<[string, Vec2, Vec2]>([
    ['to the right', { x: 5_000_000, z: 0 }, { x: WORLD - 500, z: 0 }],
    ['to the left', { x: -5_000_000, z: 0 }, { x: -WORLD, z: 0 }],
    ['to the front', { x: 0, z: 1e300 }, { x: 0, z: WORLD - 60 }],
    ['to the back', { x: 0, z: -1e300 }, { x: 0, z: 300 - WORLD }],
    ['past a corner', { x: 3_000_000, z: -3_000_000 }, { x: WORLD - 500, z: 300 - WORLD }],
  ])('a move past the bound of the world %s ends at the bound: the layer goes whole, as far as all of it can', (_where, by, goes) => {
    const doc = reaching()
    expect(moveLayer(doc, 'low', by, true)).toEqual(goes)
    const { a, b, fixed } = doc.nodes
    expect([a.position, b.position, a.later?.[0].position]).toEqual([goes, { x: 200 + goes.x, z: goes.z }, { x: 500 + goes.x, z: goes.z - 300 }])
    expect(doc.edges.within.waypoints).toEqual([{ x: 100 + goes.x, z: 60 + goes.z }])
    expect(sheetBoxKept(doc.layers[0])).toEqual({ ...box, x: box.x + goes.x, z: box.z + goes.z })
    expect(fixed.position).toEqual({ x: 400, z: 0 })
    const carried = [a.position, b.position, a.later?.[0].position ?? a.position, ...(doc.edges.within.waypoints ?? []), sheetBoxKept(doc.layers[0]) ?? box]
    expect(carried.every((at) => Math.abs(at.x) <= WORLD && Math.abs(at.z) <= WORLD)).toBe(true)
    // At the bound a further move the same way goes nowhere and writes nothing.
    const there = structuredClone(doc)
    expect(moveLayer(doc, 'low', by, true)).toEqual({ x: 0, z: 0 })
    expect(doc).toEqual(there)
  })

  it('a layer with no shape is held by the middle of its box', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[2], box)
    expect(moveLayer(doc, 'bare', { x: -2_000_000, z: 2_000_000 }, false)).toEqual({ x: -WORLD - box.x, z: WORLD - box.z })
    expect(sheetBoxKept(doc.layers[2])).toEqual({ ...box, x: -WORLD, z: WORLD })
  })

  it('does nothing for a layer that is not there', () => {
    const doc = drawing()
    const before = structuredClone(doc)
    moveLayer(doc, 'nowhere', { x: 40, z: 60 }, true)
    expect(doc).toEqual(before)
  })
})

describe('a move of a layer to a thousandth, at the end of the world and with very many places', () => {
  const drawing = (): ArchDocument => ({ ...createDocument('test'), ...twoLayers() })

  it.each([
    [0.0006, 0],
    [-0.0006, 0],
    [0.0015, 0.001],
    [-0.0015, -0.001],
    [1.001, 1.001],
    [-1.001, -1.001],
    [20, 20],
    [-20, -20],
  ])('a distance of %f goes %f: the thousandths it holds, as far to either side', (by, goes) => {
    const doc = drawing()
    expect(moveLayer(doc, 'low', { x: by, z: -by }, true)).toEqual({ x: goes, z: -goes + 0 })
    expect(doc.nodes.a.position).toEqual({ x: goes, z: -goes + 0 })
  })

  it.each([
    ['the far end', 1],
    ['the near end', -1],
  ])('a place said with four decimals stays in the world when its layer is moved to %s, and the file gives it back', (_end, side) => {
    const doc = drawing()
    const furthest = side * 73568.6905
    doc.nodes.a.position = { x: side * 400, z: furthest }
    doc.phases = [{ id: 'p1', name: 'Today' }, { id: 'p2', name: 'Pilot' }]
    doc.nodes.a.later = [{ from: 'p2', position: { x: furthest, z: 0 } }]
    doc.edges.within.waypoints = [{ x: furthest, z: furthest }]
    doc.nodes.b.position = { x: side * 200, z: 0 }
    moveLayer(doc, 'low', { x: side * 5_000_000, z: side * 5_000_000 }, true)
    // The furthest place along each axis stands at the bound or a thousandth before it, as a shape, a later place and a bend.
    const reached = [doc.nodes.a.position.z, doc.nodes.a.later[0].position!.x, doc.edges.within.waypoints[0].x, doc.edges.within.waypoints[0].z].map((place) => place * side)
    expect(Math.max(...reached)).toBeLessThanOrEqual(WORLD)
    expect(Math.min(...reached)).toBeGreaterThan(WORLD - 0.002)
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
  })

  it('gives a layer with no shape, in a drawing wider than a sheet may be, a box that a file gives back', () => {
    const doc = drawing()
    doc.layers.push(createLayer('Empty', 2, 'bare'))
    doc.nodes.b.position = { x: 150_000, z: 0 }
    doc.nodes.above.position = { x: 0, z: 180_000 }
    expect(moveLayer(doc, 'bare', { x: 40, z: 60 }, false)).toEqual({ x: 40, z: 60 })
    expect(sheetBoxKept(doc.layers[2])).toMatchObject({ width: EXTENT, depth: EXTENT })
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
  })

  it('moves a layer that carries 150,000 places, and reads each of them a few times at the most', () => {
    const [shapes, laterEach] = [25_000, 6]
    let reads = 0
    /** A place of a later phase that counts how often its x is read. */
    const counted = (x: number): Vec2 => ({
      get x() {
        reads++
        return x
      },
      z: 0,
    })
    const doc = drawing()
    for (let n = 0; n < shapes; n++) {
      const node = createNode({ id: `many${n}`, layerId: 'high', x: n, z: 0 })
      node.later = Array.from({ length: laterEach }, (_, phase) => ({ from: `p${phase}`, position: counted(n) }))
      doc.nodes[node.id] = node
    }
    expect(moveLayer(doc, 'high', { x: 40, z: 0 }, true)).toEqual({ x: 40, z: 0 })
    expect(doc.nodes.many7.later?.map((entry) => entry.position)).toEqual(Array.from({ length: laterEach }, () => ({ x: 47, z: 0 })))
    expect(reads).toBeLessThanOrEqual(4 * shapes * laterEach)
  })
})
