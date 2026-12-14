import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { footprintBounds, footprintUnion, SHEET_MARGIN, sheetRect } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { layerSheet, stackSheet } from './sheetBox'
import { fitSheetsToOwnShapes } from './sheetFit'

afterEach(() => fitSheetsToOwnShapes(true))

/** Two layers: shapes far apart on the ground, one shape on the upper layer. */
function wideUnderNarrow(): ArchDocument {
  const doc = createDocument('test')
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  for (const input of [
    { id: 'a', layerId: doc.layers[0].id, x: -900, z: 0 },
    { id: 'b', layerId: doc.layers[0].id, x: 900, z: 300 },
    { id: 'c', layerId: upper.id, x: 0, z: 0 },
  ]) {
    const node = createNode(input)
    doc.nodes[node.id] = node
  }
  return doc
}

describe('the box of a layer sheet and the box of the stack', () => {
  it('are reckoned once for a document', () => {
    const doc = wideUnderNarrow()
    expect(layerSheet(doc, 'l_upper')).toBe(layerSheet(doc, 'l_upper'))
    expect(stackSheet(doc)).toBe(stackSheet(doc))
  })

  it('a sheet that an edit did not move is the same object for the next document', () => {
    const doc = wideUnderNarrow()
    const renamed = { ...doc, name: 'another name' }
    expect(layerSheet(renamed, 'l_upper')).toBe(layerSheet(doc, 'l_upper'))
    const moved = { ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, position: { x: -2000, z: 0 } } } }
    expect(layerSheet(moved, doc.layers[0].id)).not.toEqual(layerSheet(doc, doc.layers[0].id))
  })

  it('all sheets the same size: every layer has the one sheet around all the shapes of the drawing, and so has the stack', () => {
    fitSheetsToOwnShapes(false)
    const doc = wideUnderNarrow()
    for (const layer of doc.layers) expect(layerSheet(doc, layer.id)).toEqual(sheetRect(doc))
    expect(stackSheet(doc)).toEqual(sheetRect(doc))
  })
})

/** A shape of a test drawing: where it stands, and what else it is made with. */
type Placed = Omit<Parameters<typeof createNode>[0], 'id' | 'layerId'>

describe('each sheet around the shapes of its own layer', () => {
  /** A drawing of two layers whose shapes are made from `ground` and `upper`. */
  function drawing(ground: Placed[], upper: Placed[]): ArchDocument {
    const doc = createDocument('test')
    doc.layers.push(createLayer('Upper', 1, 'l_upper'))
    ground.forEach((input, index) => (doc.nodes[`g${index}`] = createNode({ ...input, id: `g${index}`, layerId: doc.layers[0].id })))
    upper.forEach((input, index) => (doc.nodes[`u${index}`] = createNode({ ...input, id: `u${index}`, layerId: 'l_upper' })))
    return doc
  }

  /** The footprints of some shapes with the margin on every side, its edges moved outward to the grid of 20. */
  function withMargin(nodes: NodeItem[]): Rect2 {
    const around = footprintUnion(nodes)!
    return {
      minX: Math.floor((around.minX - SHEET_MARGIN) / 20) * 20,
      maxX: Math.ceil((around.maxX + SHEET_MARGIN) / 20) * 20,
      minZ: Math.floor((around.minZ - SHEET_MARGIN) / 20) * 20,
      maxZ: Math.ceil((around.maxZ + SHEET_MARGIN) / 20) * 20,
    }
  }

  it('several shapes: the margin of 120 on every side and the edges on the grid; a wide sheet under a narrow one', () => {
    const doc = wideUnderNarrow()
    expect(layerSheet(doc, doc.layers[0].id)).toEqual({ minX: -1100, maxX: 1100, minZ: -160, maxZ: 460 })
    expect(layerSheet(doc, 'l_upper')).toEqual({ minX: -200, maxX: 200, minZ: -160, maxZ: 160 })
  })

  it('a turned shape counts by its turned footprint', () => {
    const doc = drawing([{ x: 0, z: 0 }], [{ x: 500, z: 0, size: { width: 600, depth: 100 } }])
    doc.nodes.u0.rotation = 30
    const turned = footprintBounds(doc.nodes.u0)
    expect(turned.maxZ - turned.minZ).toBeGreaterThan(300)
    expect(layerSheet(doc, 'l_upper')).toEqual(withMargin([doc.nodes.u0]))
  })

  it('one small shape: its margin about it, and never narrower than the least sheet of 320, centred on the shape', () => {
    const doc = drawing([{ x: 0, z: 0 }], [{ x: 1000, z: 600, size: { width: 40, depth: 40 } }])
    expect(layerSheet(doc, 'l_upper')).toEqual({ minX: 840, maxX: 1160, minZ: 460, maxZ: 740 })
  })

  it('a zone counts as a shape: the sheet lies around it and the shapes in it', () => {
    const doc = drawing([{ x: 0, z: 0 }], [{ kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 500 } }, { x: 100, z: 50 }])
    expect(layerSheet(doc, 'l_upper')).toEqual(withMargin([doc.nodes.u0]))
  })

  it('a layer with no shape has the least sheet, 320 by 192 (on the grid: 200), at the middle of all the shapes of the drawing', () => {
    const doc = drawing([{ x: 1000, z: 0 }, { x: 3000, z: 400 }], [])
    expect(layerSheet(doc, 'l_upper')).toEqual({ minX: 1840, maxX: 2160, minZ: 100, maxZ: 300 })
  })

  it('a drawing with no shape at all: every layer has the one sheet of such a drawing, 640 square about the origin', () => {
    const doc = drawing([], [])
    const square = { minX: -320, maxX: 320, minZ: -320, maxZ: 320 }
    expect([layerSheet(doc, doc.layers[0].id), layerSheet(doc, 'l_upper'), stackSheet(doc)]).toEqual([square, square, square])
  })

  it('reads the drawing and nothing of the view: the shapes of a hidden layer count for its sheet', () => {
    const doc = wideUnderNarrow()
    const was = layerSheet(doc, doc.layers[0].id)
    const hidden = { ...doc, layers: doc.layers.map((layer, index) => (index === 0 ? { ...layer, visible: false } : layer)) }
    expect(layerSheet(hidden, doc.layers[0].id)).toEqual(was)
  })

  it('the stack holds every sheet and is never smaller than the one sheet around all the shapes; of the layers that show it holds their sheets alone', () => {
    const doc = wideUnderNarrow()
    expect(stackSheet(doc)).toEqual(sheetRect(doc))
    expect(stackSheet(doc, [doc.layers[1]])).toEqual(layerSheet(doc, 'l_upper'))
    // A least sheet that reaches past the one sheet around all the shapes: the stack reaches out to it.
    const small = drawing([{ x: 0, z: 0, size: { width: 40, depth: 40 } }], [{ x: 2000, z: 0 }])
    expect(stackSheet(small).minX).toBe(-160)
    expect(sheetRect(small).minX).toBe(-140)
    // A drawing smaller than the least of the one sheet: the stack keeps that least, each sheet its own.
    const tiny = drawing([{ x: 0, z: 0 }], [{ x: 0, z: 0 }])
    expect(stackSheet(tiny)).toEqual(sheetRect(tiny))
    expect(layerSheet(tiny, 'l_upper')).toEqual({ minX: -200, maxX: 200, minZ: -160, maxZ: 160 })
  })

  it('after a shape moves, the sheet of its layer has its new box and every other sheet is the box that it was', () => {
    const doc = wideUnderNarrow()
    const ground = doc.layers[0].id
    const before = { ground: layerSheet(doc, ground), upper: layerSheet(doc, 'l_upper') }
    const moved = { ...doc, nodes: { ...doc.nodes, c: { ...doc.nodes.c, position: { x: 400, z: 0 } } } }
    expect(layerSheet(moved, 'l_upper')).toEqual({ minX: 200, maxX: 600, minZ: -160, maxZ: 160 })
    expect(layerSheet(moved, ground)).toBe(before.ground)
    // Sent to the other layer: the one it left has the least sheet at the middle, the other holds it.
    const sent = { ...doc, nodes: { ...doc.nodes, c: { ...doc.nodes.c, layerId: ground } } }
    expect(layerSheet(sent, 'l_upper')).toEqual({ minX: -160, maxX: 160, minZ: 40, maxZ: 260 })
    expect(layerSheet(sent, ground)).toEqual(before.ground)
  })

  it('a choice that turns under the same document is answered anew, never from what was kept for the other way', () => {
    const doc = wideUnderNarrow()
    const own = layerSheet(doc, 'l_upper')
    fitSheetsToOwnShapes(false)
    expect([layerSheet(doc, 'l_upper'), stackSheet(doc)]).toEqual([sheetRect(doc), sheetRect(doc)])
    fitSheetsToOwnShapes(true)
    expect(layerSheet(doc, 'l_upper')).toEqual(own)
  })
})
