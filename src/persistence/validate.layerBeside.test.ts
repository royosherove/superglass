import { describe, expect, it } from 'vitest'
import { subDiagramsOf } from '../model/diagrams'
import { layerHeights } from '../model/layerRoom'
import { storeys } from '../model/testing/drawing'
import { stackOf } from '../model/testing/storeyStack'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/** A layer that stands beside the layer before it, on one storey: as a file says it and gives it back. */

/** A lower layer, two wings on one storey over it and a layer over them, with a box on each wing. */
function drawing(): ArchDocument {
  return stackOf(['low', 'west', 'east+', 'top'], [
    ['west', 28],
    ['east', 28],
  ])
}

/** The file of that drawing as a parsed value, with the layer at that place changed. */
function fileWith(at: number, change: (layer: Record<string, unknown>) => void): unknown {
  const raw = JSON.parse(serializeDocument(drawing())) as { layers: Record<string, unknown>[] }
  change(raw.layers[at])
  return raw
}

describe('a layer that stands beside the one before it, in a file', () => {
  it('comes back to the byte, and the two stand at one height', () => {
    const text = serializeDocument(drawing())
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.doc.layers.map((layer) => layer.beside)).toEqual([undefined, undefined, true, undefined])
    expect(serializeDocument(read.doc)).toBe(text)
    const heights = layerHeights(read.doc, 240)
    expect(read.doc.layers.map((layer) => heights.get(layer.id))).toEqual([0, 240, 240, 480])
  })

  it('the mark is the last key of its layer, and a layer without it writes none', () => {
    const written = JSON.parse(serializeDocument(drawing())) as { layers: object[] }
    expect(Object.keys(written.layers[2])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'beside'])
    expect(Object.keys(written.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color'])
  })

  it('a file that says no is read as one that says nothing', () => {
    const read = parseDocument(fileWith(1, (layer) => (layer.beside = false)))
    expect(read.warnings).toEqual([])
    expect('beside' in read.doc.layers[1]).toBe(false)
  })

  it.each([
    ['a number', 7],
    ['a word', 'west'],
    ['a list', [true]],
  ])('%s where yes or no should be is left out with one sentence, and the layer has a storey of its own', (_what, value) => {
    const read = parseDocument(fileWith(2, (layer) => (layer.beside = value)))
    expect('beside' in read.doc.layers[2]).toBe(false)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('"beside"')
    const heights = layerHeights(read.doc, 240)
    expect(read.doc.layers.map((layer) => heights.get(layer.id))).toEqual([0, 240, 480, 720])
  })

  it('on the lowest layer it is left out with one sentence: no layer is under it', () => {
    const read = parseDocument(fileWith(0, (layer) => (layer.beside = true)))
    expect('beside' in read.doc.layers[0]).toBe(false)
    expect(read.warnings).toEqual(['Layer "low": "beside" is for a layer that has a layer under it; ignored.'])
    expect(read.doc.layers[2].beside).toBe(true)
  })

  it('is read in the diagram inside a shape as in the drawing', () => {
    const doc = storeys()
    const inner = subDiagramsOf(doc).g_in
    inner.layers[0].beside = true
    inner.layers[2].beside = true
    const read = parseDocument(serializeDocument(doc))
    const layers = subDiagramsOf(read.doc).g_in.layers
    expect(layers.map((layer) => layer.beside)).toEqual([undefined, undefined, true])
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('"beside" is for a layer that has a layer under it')
  })
})
