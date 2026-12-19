import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { keepSheetBox, sheetBoxKept } from '../model/layerSheet'
import type { ArchDocument } from '../model/types'
import { WORLD, parseDocument, serializeDocument } from '../model/validate'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, createFromOps, TOO_MUCH_ARRANGING } from './ops'
import type { OpResult } from './ops'

/*
 * `updateLayer` with "moveBy": a layer moved across its plane by an operation. Storage holds A, B and the locked
 * Fixed, with a bend between A and B; Compute holds Above; Spare holds nothing.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Storage', 0, 'low'), createLayer('Compute', 1, 'high'), createLayer('Spare', 2, 'bare')]
  doc.groundLayerId = 'low'
  const shapes = [
    createNode({ id: 'a', layerId: 'low', x: 0, z: 0, label: 'A' }),
    createNode({ id: 'b', layerId: 'low', x: 200, z: 0, label: 'B' }),
    { ...createNode({ id: 'fixed', layerId: 'low', x: 400, z: 0, label: 'Fixed' }), locked: true },
    createNode({ id: 'above', layerId: 'high', x: 0, z: 200, label: 'Above' }),
  ]
  doc.nodes = Object.fromEntries(shapes.map((shape) => [shape.id, shape]))
  doc.edges = { within: { ...createEdge({ id: 'within', source: 'a', target: 'b' }), waypoints: [{ x: 100, z: 60 }] } }
  doc.phases = [
    { id: 'p1', name: 'Today' },
    { id: 'p2', name: 'Pilot' },
  ]
  doc.nodes.a.later = [{ from: 'p2', position: { x: 40, z: 80 } }]
  return doc
}

const move = (doc: ArchDocument, fields: Record<string, unknown>) => applyOps(doc, [{ op: 'updateLayer', layer: 'Storage', ...fields }])

function refusal(doc: ArchDocument, fields: Record<string, unknown>): string {
  try {
    move(doc, fields)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

describe('updateLayer with "moveBy"', () => {
  it('moves the shapes of the layer in every phase, the bend between them and the kept box, and says what moved and what stayed', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[0], { x: 100, z: 0, width: 1200, depth: 800 })
    const { doc: after, results } = move(doc, { moveBy: { x: 60, z: -40 } })
    expect([after.nodes.a.position, after.nodes.b.position, after.nodes.fixed.position, after.nodes.above.position]).toEqual([{ x: 60, z: -40 }, { x: 260, z: -40 }, { x: 400, z: 0 }, { x: 0, z: 200 }])
    expect(after.nodes.a.later).toEqual([{ from: 'p2', position: { x: 100, z: 40 } }])
    expect(after.edges.within.waypoints).toEqual([{ x: 160, z: 20 }])
    expect(sheetBoxKept(after.layers[0])).toEqual({ x: 160, z: -40, width: 1200, depth: 800 })
    expect(results).toEqual<OpResult[]>([{ op: 'updateLayer', id: 'low', movedBy: { x: 60, z: -40 }, moved: 2, stayed: 1, say: 'Moved layer "Storage" (low) by 60,-40 with 2 shapes. 1 locked shape stayed where it was.' }])
    // The drawing that was handed in is as it was.
    expect(doc.nodes.a.position).toEqual({ x: 0, z: 0 })
  })

  it('takes one of the two alone, and writes a file that reads back to the byte', () => {
    const { doc: after, results } = move(drawing(), { moveBy: { z: 20 } })
    expect(results[0]).toMatchObject({ movedBy: { x: 0, z: 20 }, moved: 2 })
    expect(after.nodes.b.position).toEqual({ x: 200, z: 20 })
    const text = serializeDocument(after)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
  })

  it('moves after the other fields of the operation: a layer unlocked and moved by one operation', () => {
    const doc = drawing()
    doc.layers[0].locked = true
    const { doc: after } = move(doc, { locked: false, name: 'Stores', moveBy: { x: 20 } })
    expect([after.layers[0].name, after.layers[0].locked, after.nodes.a.position]).toEqual(['Stores', false, { x: 20, z: 0 }])
  })

  it('moves a layer with no shape by the box of its sheet, which it keeps from then on', () => {
    const doc = drawing()
    const { doc: after, results } = applyOps(doc, [{ op: 'updateLayer', layer: 'Spare', moveBy: { x: 40, z: 60 } }])
    const box = sheetBoxKept(after.layers[2])
    expect(box).toMatchObject({ width: expect.any(Number), depth: expect.any(Number) })
    expect(results[0]).toEqual({ op: 'updateLayer', id: 'bare', movedBy: { x: 40, z: 60 }, moved: 0, say: 'Moved layer "Spare" (bare) by 40,60: it has no shape, so its sheet moved and keeps its place and size now.' })
    const again = applyOps(after, [{ op: 'updateLayer', layer: 'Spare', moveBy: { x: -40, z: -60 } }]).doc
    expect(sheetBoxKept(again.layers[2])).toEqual({ ...box, x: box!.x - 40, z: box!.z - 60 })
    expect(Object.values(again.nodes).map((shape) => shape.position)).toEqual(Object.values(doc.nodes).map((shape) => shape.position))
  })

  it('leaves the layer where it is for a distance under a thousandth, and says so', () => {
    const doc = drawing()
    const { doc: after, results } = move(doc, { moveBy: { x: 0.0004, z: -0.0006 } })
    expect(serializeDocument(after)).toBe(serializeDocument(doc))
    expect(results[0]).toEqual({ op: 'updateLayer', id: 'low', movedBy: { x: 0, z: 0 }, moved: 0, stayed: 1, say: 'Layer "Storage" (low) stays where it is: that distance is less than a thousandth of a unit.' })
  })

  it('moves a layer of a diagram inside a shape', () => {
    const made = createFromOps('Outer', [
      { op: 'addShape', id: 'box', label: 'Box' },
      { op: 'createSubDiagram', shape: 'box' },
      { op: 'addShape', diagram: 'g1', id: 'in', label: 'Inner' },
    ]).doc
    const [inside] = Object.keys(made.diagrams!)
    const layer = made.diagrams![inside].layers[0]
    const before = { ...made.diagrams![inside].nodes.in.position }
    const { doc: after, results } = applyOps(made, [{ op: 'updateLayer', diagram: 'g1', layer: layer.id, moveBy: { x: 40, z: 20 } }])
    expect(after.diagrams![inside].nodes.in.position).toEqual({ x: before.x + 40, z: before.z + 20 })
    expect(after.nodes.box.position).toEqual(made.nodes.box.position)
    expect(results[0]).toMatchObject({ movedBy: { x: 40, z: 20 }, moved: 1 })
  })
})

describe('updateLayer with "moveBy" is refused, with nothing written, in one sentence', () => {
  const at = 'ops[0] (updateLayer): '

  it.each([
    ['a text', { x: 'far' }, '"moveBy.x" must be a number, not "far".'],
    ['a yes', { x: 40, z: true }, '"moveBy.z" must be a number, not true.'],
    ['a step longer than the world is wide', { x: 2 * WORLD + 1 }, `"moveBy.x" must be between ${-2 * WORLD} and ${2 * WORLD}, not ${2 * WORLD + 1}.`],
    ['neither part', {}, '"moveBy" needs "x" or "z": how far the layer goes across its plane, in units of the drawing, like { "x": 40, "z": -20 }.'],
  ])('a distance that is %s', (_what, moveBy, said) => {
    expect(refusal(drawing(), { moveBy })).toBe(at + said)
  })

  it('a distance that is no object, and a part it does not know', () => {
    expect(refusal(drawing(), { moveBy: 40 })).toBe(`${at}"moveBy" must be an object, not 40.`)
    expect(refusal(drawing(), { moveBy: { x: 40, y: 40 } })).toContain('"moveBy.y"')
  })

  it('a place past the end of the world, with the bound and how far the layer can go', () => {
    const doc = drawing()
    doc.nodes.b.position = { x: WORLD - 10, z: 0 }
    const before = serializeDocument(doc)
    expect(refusal(doc, { moveBy: { x: 40, z: -20 } })).toBe(
      `${at}"moveBy" would take layer "Storage" (low) past the end of the world, where no place may be further than 1000000 from the middle: of that distance the layer can go 10 along x and -20 along z.`,
    )
    expect(serializeDocument(doc)).toBe(before)
    // As far as it can go, it goes.
    expect(move(doc, { moveBy: { x: 10, z: -20 } }).doc.nodes.b.position).toEqual({ x: WORLD, z: -20 })
  })

  it('a locked layer, a hidden layer and a layer whose every shape is locked, each with the operation that frees it', () => {
    const [locked, hidden, held] = [drawing(), drawing(), drawing()]
    locked.layers[0].locked = true
    hidden.layers[0].visible = false
    for (const id of ['a', 'b']) held.nodes[id].locked = true
    const moveBy = { x: 40 }
    expect(refusal(locked, { moveBy })).toBe(`${at}layer "Storage" (low) is locked, so "moveBy" cannot move it: unlock it in this operation or before it with { "op": "updateLayer", "layer": "low", "locked": false }.`)
    expect(refusal(hidden, { moveBy })).toBe(`${at}layer "Storage" (low) is hidden, so "moveBy" cannot move it: show it in this operation or before it with { "op": "updateLayer", "layer": "low", "visible": true }.`)
    expect(refusal(held, { moveBy })).toBe(`${at}every shape of layer "Storage" (low) is locked, so "moveBy" has nothing to move: unlock one with { "op": "updateShape", "shape": "<its id>", "locked": false }.`)
  })

  it('a layer that the same operation locks or hides, with what to send instead', () => {
    const moveBy = { x: 40 }
    expect(refusal(drawing(), { locked: true, moveBy })).toBe(`${at}this operation locks layer "Storage" (low), so its "moveBy" cannot move it: send the move without "locked", and lock the layer in an operation after it.`)
    expect(refusal(drawing(), { visible: false, moveBy })).toBe(`${at}this operation hides layer "Storage" (low), so its "moveBy" cannot move it: send the move without "visible", and hide the layer in an operation after it.`)
    // A layer that was locked before is told how to unlock it, whatever this operation says of its lock.
    const locked = drawing()
    locked.layers[0].locked = true
    expect(refusal(locked, { locked: true, moveBy })).toContain('unlock it in this operation or before it')
  })

  it('a layer that is not there', () => {
    expect(refusal(drawing(), { layer: 'Cellar', moveBy: { x: 40 } })).toContain('"layer"')
  })
})

describe('updateLayer with "moveBy" and a Sankey', () => {
  const LINKS = [
    { from: 'Wells', to: 'Plant', value: 9 },
    { from: 'Plant', to: 'Town', value: 8 },
  ]
  const made = (): ArchDocument => createFromOps('Water', [{ op: 'setSankey', id: 'water', at: { x: 0, z: 0 }, links: LINKS }]).doc
  const bars = (doc: ArchDocument) => Object.values(doc.nodes).map((bar) => [bar.label, bar.position])

  it('carries a Sankey whose every bar stands on the layer, and says nothing of its bars', () => {
    const doc = made()
    const { doc: after, results } = applyOps(doc, [{ op: 'updateLayer', layer: doc.layers[0].id, moveBy: { x: 400, z: 200 } }])
    expect(bars(after)).toEqual(bars(doc).map(([label, at]) => [label, { x: (at as { x: number }).x + 400, z: (at as { z: number }).z + 200 }]))
    expect(results[0].say).toBe(`Moved layer "${doc.layers[0].name}" (${doc.layers[0].id}) by 400,200 with 3 shapes.`)
  })

  it('says that the bars of a Sankey with a bar on another layer were laid again, and they stand as its layout says', () => {
    const doc = applyOps(made(), [
      { op: 'addLayer', id: 'upper', name: 'Upper' },
      { op: 'updateShape', shape: 'Town', layer: 'upper' },
    ]).doc
    const { doc: after, results } = applyOps(doc, [{ op: 'updateLayer', layer: doc.layers[0].id, moveBy: { x: 400, z: 200 } }])
    expect(results[0]).toMatchObject({ movedBy: { x: 400, z: 200 }, moved: 0 })
    expect(results[0].say).toBe(`Moved layer "${doc.layers[0].name}" (${doc.layers[0].id}) by 400,200 with none of its shapes. Sankey water has bars that did not move with the layer, so its bars were laid again as its layout says.`)
    expect(bars(after)).toEqual(bars(doc))
  })

  /** So many Sankeys of three bars on the first layer, the last bar of each of the first `split` on a layer above. */
  function sankeys(count: number, split: number): ArchDocument {
    const each = Array.from({ length: count }, (_, at) => at)
    const links = (at: number) => [
      { from: `Wells ${at}`, to: `Plant ${at}`, value: 9 },
      { from: `Plant ${at}`, to: `Town ${at}`, value: 8 },
    ]
    return createFromOps('Water', [
      ...each.map((at) => ({ op: 'setSankey', id: `s${at}`, at: { x: 0, z: at * 2_000 }, links: links(at) })),
      { op: 'addLayer', id: 'upper', name: 'Upper' },
      ...each.slice(0, split).map((at) => ({ op: 'updateShape', shape: `Town ${at}`, layer: 'upper' })),
    ]).doc
  }
  const movedOf = (doc: ArchDocument) => applyOps(doc, [{ op: 'updateLayer', layer: doc.layers[0].id, moveBy: { x: 400, z: 200 } }])
  const places = (doc: ArchDocument) => Object.values(doc.nodes).map((bar) => `${bar.position.x},${bar.position.z}`)

  it('counts in "moved" the shapes that went, not the bars that were laid again', () => {
    const doc = sankeys(4, 2)
    const { doc: after, results } = movedOf(doc)
    const went = places(after).filter((place, at) => place !== places(doc)[at]).length
    expect(went).toBe(6)
    expect(results[0]).toMatchObject({ moved: went })
    expect(results[0].say).toContain('by 400,200 with 6 shapes. Sankey s0, Sankey s1 have bars')
  })

  it('names three of the Sankeys whose bars were laid again and counts the rest, however many they are', () => {
    const ends = 'have bars that did not move with the layer, so their bars were laid again as their layouts say.'
    expect(movedOf(sankeys(5, 5)).results[0].say).toBe(`Moved layer "Layer 1" (${sankeys(1, 0).layers[0].id}) by 400,200 with none of its shapes. Sankey s0, Sankey s1, Sankey s2 and 2 more ${ends}`)
    const twenty = movedOf(sankeys(20, 20)).results[0].say ?? ''
    expect(twenty.endsWith(`Sankey s0, Sankey s1, Sankey s2 and 17 more ${ends}`)).toBe(true)
    expect(twenty.length).toBeLessThan(250)
  })
})

/*
 * A move of a layer tells the budget of arranging of its batch five readings of its diagram: fifty for each shape
 * and each connector, whichever layer it moves. The rows move a layer of one shape beside the crowd, so they
 * count what is told and wait for nothing.
 */
describe('what updateLayer with "moveBy" tells the budget of its batch', () => {
  /** So many shapes on the layer "full", so many connectors between them, and one shape more alone on the layer "side". */
  function crowd(shapes: number, connectors: number): ArchDocument {
    const doc = createDocument('Crowd')
    doc.layers = [createLayer('Full', 0, 'full'), createLayer('Side', 1, 'side')]
    doc.groundLayerId = 'full'
    const first = createNode({ id: 'n0', layerId: 'full', x: 0, z: 0 })
    const all = Array.from({ length: shapes - 1 }, (_, at) => ({ ...structuredClone(first), id: `n${at}`, position: { x: (at % 150) * 200, z: Math.floor(at / 150) * 200 } }))
    doc.nodes = Object.fromEntries([...all, createNode({ id: 'alone', layerId: 'side', x: 0, z: 0 })].map((shape) => [shape.id, shape]))
    const joined = Array.from({ length: connectors }, (_, at) => createEdge({ id: `e${at}`, source: `n${at % (shapes - 3)}`, target: `n${(at % (shapes - 3)) + 1 + Math.floor(at / (shapes - 3))}` }))
    doc.edges = Object.fromEntries(joined.map((line) => [line.id, line]))
    return doc
  }
  /** So many moves of one layer, there and back in turn. */
  const moves = (count: number, layer: string): unknown[] => Array.from({ length: count }, (_, at) => ({ op: 'updateLayer', layer, moveBy: { x: at % 2 === 0 ? 40 : -40 } }))
  const taken = (things: number): number => Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (50 * things))

  it('on the largest drawing that a file holds, 20,000 shapes and 40,000 connectors, 33 moves are carried out and the 34th is refused', () => {
    const doc = crowd(20_000, 40_000)
    expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length, taken(60_000)]).toEqual([20_000, 40_000, 33])
    const { doc: after, results } = applyOps(doc, moves(33, 'side'))
    expect(results).toHaveLength(33)
    expect(after.nodes.alone.position).toEqual({ x: 40, z: 0 })
    expect(() => applyOps(doc, moves(34, 'side'))).toThrow(`ops[33] (updateLayer): ${TOO_MUCH_ARRANGING}`)
  }, 120_000)

  it('a batch that is refused writes nothing', () => {
    const doc = crowd(1_000, 1_000)
    const before = serializeDocument(doc)
    expect(taken(2_000)).toBe(1_000)
    expect(() => applyOps(doc, moves(1_001, 'side'))).toThrow(`ops[1000] (updateLayer): ${TOO_MUCH_ARRANGING}`)
    expect(serializeDocument(doc)).toBe(before)
    expect(serializeDocument(applyOps(doc, moves(1_000, 'side')).doc)).toBe(before)
  }, 120_000)

  it('a move that is refused for its layer tells the budget as well: a locked layer cannot be asked without end', () => {
    const doc = crowd(1_000, 1_000)
    doc.layers[1].locked = true
    const asked = (count: number) => () => applyOps(doc, [...moves(count, 'full'), ...moves(1, 'side')])
    expect(asked(999)).toThrow('is locked, so "moveBy" cannot move it')
    expect(asked(1_000)).toThrow(`ops[1000] (updateLayer): ${TOO_MUCH_ARRANGING}`)
  }, 120_000)

  it('10,000 moves of a layer of 90 shapes with 89 connectors are carried out', () => {
    const doc = crowd(91, 89)
    const { doc: after, results } = applyOps(doc, moves(10_000, 'full'))
    expect(results).toHaveLength(10_000)
    expect(results[9_999]).toMatchObject({ moved: 90, movedBy: { x: -40, z: 0 } })
    expect(serializeDocument(after)).toBe(serializeDocument(doc))
  }, 120_000)
})
