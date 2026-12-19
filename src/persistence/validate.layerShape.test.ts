import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetBox, keepSheetShape, sheetShapeOf } from '../model/layerSheet'
import { sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'

/** The outline that a layer keeps of its sheet, as a file says it and gives it back. */

/** Two layers, one shape on the upper one, whose sheet has that outline; the square where none is said. */
function drawing(shape?: string): ArchDocument {
  const doc = createDocument('test')
  doc.layers.push(createLayer('Middle', 1, 'mid'))
  doc.nodes.c = createNode({ id: 'c', layerId: 'mid', x: 0, z: 0 })
  keepSheetShape(doc.layers[1], shape)
  return doc
}

/** The file of the drawing as a parsed value, with the upper layer changed. */
function fileWith(change: (layer: Record<string, unknown>) => void): unknown {
  const raw = JSON.parse(serializeDocument(drawing('circle'))) as { layers: Record<string, unknown>[] }
  change(raw.layers[1])
  return raw
}

describe('a layer whose sheet has an outline, in a file', () => {
  it.each(['rounded', 'circle', 'diamond', 'hexagon'])('%s comes back to the byte', (shape) => {
    const text = serializeDocument(drawing(shape))
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.doc.layers[1].sheetShape).toBe(shape)
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('the word is the last key of its layer, after the box of the sheet', () => {
    const doc = drawing('diamond')
    keepSheetBox(doc.layers[1], { x: 0, z: 0, width: 800, depth: 600 })
    const written = JSON.parse(serializeDocument(doc)) as { layers: object[] }
    expect(Object.keys(written.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ', 'sheetShape'])
  })

  it('a square sheet writes no word, and a file that says the square is read as one that says none', () => {
    const written = JSON.parse(serializeDocument(drawing())) as { layers: object[] }
    expect(Object.keys(written.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color'])
    const read = parseDocument(fileWith((layer) => (layer.sheetShape = 'square')))
    expect(read.warnings).toEqual([])
    expect('sheetShape' in read.doc.layers[1]).toBe(false)
  })

  it('a word that this build does not know is kept, written back to the byte and drawn square', () => {
    const text = serializeDocument(drawing('star'))
    expect(text).toContain('"sheetShape": "star"')
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.doc.layers[1].sheetShape).toBe('star')
    expect(sheetShapeOf(read.doc.layers[1])).toBe('square')
    expect(serializeDocument(read.doc)).toBe(text)
    expect(sheetPlaces(read.doc, true).layers.get('mid')).toEqual(sheetPlaces(drawing(), true).layers.get('mid'))
  })

  it.each([
    ['a number', 7],
    ['a list', ['circle']],
    ['words with a space', 'very round'],
    ['a word of a hundred letters', 'a'.repeat(100)],
  ])('%s where the word should be is left out with one sentence, and the sheet is square', (_what, value) => {
    const read = parseDocument(fileWith((layer) => (layer.sheetShape = value)))
    expect('sheetShape' in read.doc.layers[1]).toBe(false)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('"sheetShape"')
    expect(read.warnings[0]).toContain('mid')
  })

  it('is read in a diagram inside a shape as in the main one', () => {
    const doc = drawing()
    doc.nodes.c.explodesTo = 'g1'
    doc.diagrams = { g1: { id: 'g1', name: 'Inside', layers: [{ ...createLayer('Deep', 0, 'deep'), sheetShape: 'hexagon' }], groundLayerId: 'deep', views: [], nodes: {}, edges: {} } }
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.doc.diagrams?.g1.layers[0].sheetShape).toBe('hexagon')
    expect(serializeDocument(read.doc)).toBe(text)
  })
})

describe('a copy of the app from before the outline, with a file that says one', () => {
  it('would keep the word: its name is a plain name of letters and digits, and its value a short text', () => {
    expect('sheetShape').toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/)
    expect(LIMITS.keptProperties).toBeGreaterThanOrEqual(5)
  })

  it('gives the file back to the byte under a name that this build does not know', () => {
    const text = serializeDocument(drawing('circle')).replaceAll('"sheetShape"', '"plateShape"')
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual(['plateShape'])
    expect(serializeDocument(read.doc)).toBe(text)
  })
})
