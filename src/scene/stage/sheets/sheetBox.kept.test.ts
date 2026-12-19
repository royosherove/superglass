import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { footprintBounds, footprintUnion, LEAST_SHEET, rectUnion, SHEET_MARGIN, sheetAround, sheetRect } from '../../../model/geometry'
import { keepSheetBox } from '../../../model/layerSheet'
import type { ArchDocument } from '../../../model/types'
import { layerSheet, stackSheet } from './sheetBox'
import { fitSheetsToOwnShapes } from './sheetFit'

afterEach(() => fitSheetsToOwnShapes(true))

/** Two layers: shapes far apart on the ground, one shape on the upper layer. */
function wideUnderNarrow(): ArchDocument {
  const doc = createDocument('test')
  doc.layers[0].id = doc.groundLayerId = 'l_ground'
  doc.layers.push(createLayer('Upper', 1, 'l_upper'))
  for (const input of [
    { id: 'a', layerId: 'l_ground', x: -900, z: 0 },
    { id: 'b', layerId: 'l_ground', x: 900, z: 300 },
    { id: 'c', layerId: 'l_upper', x: 0, z: 0 },
  ]) {
    doc.nodes[input.id] = createNode(input)
  }
  return doc
}

/** The same drawing with a box kept on its upper layer. */
function withKeptBox(): ArchDocument {
  const doc = wideUnderNarrow()
  keepSheetBox(doc.layers[1], { x: 0, z: 2000, width: 400, depth: 400 })
  return doc
}

describe('the sheets of a drawing whose layers keep no box', () => {
  it.each([true, false])('are the boxes worked out from the shapes, and the same objects after an edit that moved none (each sheet to its own shapes: %s)', (own) => {
    fitSheetsToOwnShapes(own)
    const doc = wideUnderNarrow()
    const grid = doc.settings.gridSize
    const ground = own ? sheetAround(footprintUnion([doc.nodes.a, doc.nodes.b]), grid, SHEET_MARGIN, LEAST_SHEET / 2) : sheetRect(doc)
    const upper = own ? sheetAround(footprintBounds(doc.nodes.c), grid, SHEET_MARGIN, LEAST_SHEET / 2) : sheetRect(doc)
    expect(layerSheet(doc, 'l_ground')).toEqual(ground)
    expect(layerSheet(doc, 'l_upper')).toEqual(upper)
    expect(stackSheet(doc)).toEqual(sheetRect(doc))
    for (const layer of doc.layers) expect(Object.keys(layer)).toEqual(['id', 'name', 'visible', 'locked', 'color'])

    const renamed = { ...doc, name: 'another name' }
    expect(layerSheet(renamed, 'l_ground')).toBe(layerSheet(doc, 'l_ground'))
    expect(layerSheet(renamed, 'l_upper')).toBe(layerSheet(doc, 'l_upper'))
  })
})

describe('the sheet of a layer that keeps a box', () => {
  it.each([true, false])('is that box, grown to its shapes, whatever a sheet is chosen to fit (each sheet to its own shapes: %s)', (own) => {
    fitSheetsToOwnShapes(own)
    const doc = withKeptBox()
    const grid = doc.settings.gridSize
    const shape = footprintBounds(doc.nodes.c)
    const sheet = { minX: -200, maxX: 200, minZ: Math.floor((shape.minZ - grid) / grid) * grid, maxZ: 2200 }
    expect(layerSheet(doc, 'l_upper')).toEqual(sheet)
    // The layer beside it keeps none and is as it was; the stack holds both.
    expect(layerSheet(doc, 'l_ground')).toEqual(layerSheet(wideUnderNarrow(), 'l_ground'))
    expect(stackSheet(doc)).toEqual(rectUnion(sheetRect(doc), sheet))
  })

  it('stays the same object after an edit that did not move it', () => {
    const doc = withKeptBox()
    expect(layerSheet({ ...doc, name: 'another name' }, 'l_upper')).toBe(layerSheet(doc, 'l_upper'))
  })
})
