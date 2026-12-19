import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { moveLayer } from '../model/layerMove'
import { keepSheetBox } from '../model/layerSheet'
import type { ArchDocument, Vec2 } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/** What a move of a layer writes is what a file gives back: no sentence at the next opening, the same bytes. */

/** Two shapes with a bend between them on a layer that keeps a box, and a layer above with nothing on it. */
function drawing(): ArchDocument {
  const doc = createDocument('test')
  const ground = doc.groundLayerId
  doc.nodes.a = createNode({ id: 'a', layerId: ground, x: -300.5, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: ground, x: 200, z: 120.25 })
  doc.edges.ab = { ...createEdge({ id: 'ab', source: 'a', target: 'b' }), waypoints: [{ x: 420, z: -260 }] }
  keepSheetBox(doc.layers[0], { x: 0, z: 0, width: 1200, depth: 800 })
  doc.layers.push(createLayer('Above', 1, 'bare'))
  return doc
}

const FAR = 5_000_000

describe('a layer moved by any distance, in a file', () => {
  it.each<[string, Vec2]>([
    ['a few steps', { x: 40, z: -60 }],
    ['past the bound to the right', { x: FAR, z: 0 }],
    ['past the bound to the left', { x: -FAR, z: 0 }],
    ['past the bound to the front', { x: 0, z: FAR }],
    ['past the bound to the back', { x: 0, z: -FAR }],
    ['past a corner', { x: -FAR, z: FAR }],
    ['a distance that is no number', { x: Number.NaN, z: 40 }],
    ['a distance without end', { x: 40, z: Number.POSITIVE_INFINITY }],
    ['nought', { x: 0, z: 0 }],
  ])('%s: the layer with shapes and the layer with none open again as they were written', (_what, by) => {
    for (const own of [true, false]) {
      for (const layerId of ['bare', createDocument('test').groundLayerId]) {
        const doc = drawing()
        moveLayer(doc, layerId, by, own)
        const text = serializeDocument(doc)
        const read = parseDocument(text)
        expect([read.warnings, read.repairs]).toEqual([[], 0])
        expect(serializeDocument(read.doc)).toBe(text)
      }
    }
  })

  it.each<[string, Vec2]>([
    ['no number', { x: Number.NaN, z: Number.NaN }],
    ['without end', { x: Number.NEGATIVE_INFINITY, z: 0 }],
    ['nought', { x: 0, z: 0 }],
  ])('a move by a distance that is %s leaves the file as it was', (_what, by) => {
    for (const layerId of ['bare', createDocument('test').groundLayerId]) {
      const doc = drawing()
      const text = serializeDocument(doc)
      moveLayer(doc, layerId, by, true)
      expect(serializeDocument(doc)).toBe(text)
    }
  })
})
