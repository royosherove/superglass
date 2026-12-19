import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from './defaults'
import { footprintBounds, footprintUnion, LEAST_SHEET, SHEET_MARGIN, sheetAround, sheetRect } from './geometry'
import { keepSheetBox } from './layerSheet'
import { keptSheetMargin, rectSheetBox, sheetBoxRect, sheetPlaces } from './sheetPlace'
import type { ArchDocument } from './types'

/** Three layers: two shapes far apart on the ground, one shape on the middle layer, nothing on the top one. */
function threeLayers(): ArchDocument {
  const doc = createDocument('test')
  doc.layers[0].id = doc.groundLayerId = 'low'
  doc.layers.push(createLayer('Middle', 1, 'mid'), createLayer('Top', 2, 'top'))
  for (const input of [
    { id: 'a', layerId: 'low', x: -900, z: 0 },
    { id: 'b', layerId: 'low', x: 900, z: 300 },
    { id: 'c', layerId: 'mid', x: 0, z: 0 },
  ]) {
    doc.nodes[input.id] = createNode(input)
  }
  return doc
}

describe('where the sheets of a drawing lie', () => {
  it('no layer keeps a box: each sheet is the one that is worked out from the shapes, under both ways of fitting', () => {
    const doc = threeLayers()
    const grid = doc.settings.gridSize
    const all = footprintUnion(Object.values(doc.nodes))
    expect(all).not.toBeNull()
    const middle = all ? { x: (all.minX + all.maxX) / 2, z: (all.minZ + all.maxZ) / 2 } : { x: 0, z: 0 }
    const own = sheetPlaces(doc, true)
    expect(own.whole).toEqual(sheetRect(doc))
    expect(Object.fromEntries(own.layers)).toEqual({
      low: sheetAround(footprintUnion([doc.nodes.a, doc.nodes.b]), grid, SHEET_MARGIN, LEAST_SHEET / 2),
      mid: sheetAround(footprintBounds(doc.nodes.c), grid, SHEET_MARGIN, LEAST_SHEET / 2),
      top: sheetAround({ minX: middle.x, maxX: middle.x, minZ: middle.z, maxZ: middle.z }, grid, 0, LEAST_SHEET / 2),
    })
    const one = sheetPlaces(doc, false)
    expect(one.whole).toEqual(sheetRect(doc))
    expect(Object.fromEntries(one.layers)).toEqual({ low: sheetRect(doc), mid: sheetRect(doc), top: sheetRect(doc) })
  })

  it('a drawing with no shape: every layer has the one sheet of such a drawing', () => {
    const doc = threeLayers()
    doc.nodes = {}
    for (const own of [true, false]) expect([...sheetPlaces(doc, own).layers.values()]).toEqual([sheetRect(doc), sheetRect(doc), sheetRect(doc)])
  })

  it.each([true, false])('a kept box wider than the shapes of its layer is the sheet as it is written (each sheet to its own shapes: %s)', (own) => {
    const doc = threeLayers()
    keepSheetBox(doc.layers[1], { x: 3.5, z: -10, width: 1001, depth: 700 })
    const sheets = sheetPlaces(doc, own).layers
    expect(sheets.get('mid')).toEqual({ minX: -497, maxX: 504, minZ: -360, maxZ: 340 })
    // The layers that keep none are as they were.
    const plain = threeLayers()
    expect(sheets.get('low')).toEqual(sheetPlaces(plain, own).layers.get('low'))
    expect(sheets.get('top')).toEqual(sheetPlaces(plain, own).layers.get('top'))
  })

  it('a layer with no shape that keeps a box has that box', () => {
    const doc = threeLayers()
    keepSheetBox(doc.layers[2], { x: 2000, z: 2000, width: 50, depth: 30 })
    expect(sheetPlaces(doc, true).layers.get('top')).toEqual({ minX: 1975, maxX: 2025, minZ: 1985, maxZ: 2015 })
  })

  it('a side grows to the next line of the grid where a shape with the margin passes it, the other sides stay, and it goes back', () => {
    const doc = threeLayers()
    const kept = { x: 3.5, z: -10, width: 1001, depth: 700 }
    keepSheetBox(doc.layers[1], kept)
    const grid = doc.settings.gridSize
    const margin = keptSheetMargin(grid)
    expect(margin).toBe(grid)
    // The shape goes out past the right side.
    doc.nodes.c.position = { x: 600, z: 0 }
    const right = footprintBounds(doc.nodes.c).maxX
    expect(right).toBeGreaterThan(504)
    expect(sheetPlaces(doc, true).layers.get('mid')).toEqual({ minX: -497, maxX: Math.ceil((right + margin) / grid) * grid, minZ: -360, maxZ: 340 })
    // And past the near side, on the left.
    doc.nodes.c.position = { x: -600, z: -400 }
    const { minX, minZ } = footprintBounds(doc.nodes.c)
    expect(sheetPlaces(doc, true).layers.get('mid')).toEqual({
      minX: Math.floor((minX - margin) / grid) * grid,
      maxX: 504,
      minZ: Math.floor((minZ - margin) / grid) * grid,
      maxZ: 340,
    })
    // Back inside: the box as it is kept.
    doc.nodes.c.position = { x: 0, z: 0 }
    expect(sheetPlaces(doc, true).layers.get('mid')).toEqual(sheetBoxRect(kept))
  })

  it('the margin is one step of the grid: a shape that far inside a side leaves it, a shape nearer moves it one step', () => {
    const doc = threeLayers()
    doc.settings.gridSize = 40
    const half = doc.nodes.c.size.width / 2
    // The right side of the box stands one step of the grid from the right side of the shape.
    keepSheetBox(doc.layers[1], { x: 0, z: 0, width: 2 * (half + 40), depth: 2000 })
    expect(sheetPlaces(doc, true).layers.get('mid')?.maxX).toBe(half + 40)
    doc.nodes.c.position = { x: 1, z: 0 }
    expect(sheetPlaces(doc, true).layers.get('mid')?.maxX).toBe(Math.ceil((half + 41) / 40) * 40)
    expect(sheetPlaces(doc, true).layers.get('mid')?.minX).toBe(-(half + 40))
  })

  it('a kept box far from every shape of its layer grows as far as the shapes and no further', () => {
    const doc = threeLayers()
    keepSheetBox(doc.layers[1], { x: 1_000_000, z: -1_000_000, width: 100_000, depth: 100_000 })
    const shape = footprintBounds(doc.nodes.c)
    const grid = doc.settings.gridSize
    expect(sheetPlaces(doc, true).layers.get('mid')).toEqual({
      minX: Math.floor((shape.minX - grid) / grid) * grid,
      maxX: 1_050_000,
      minZ: -1_050_000,
      maxZ: Math.ceil((shape.maxZ + grid) / grid) * grid,
    })
  })

  it('a box said by its middle and its size is the rectangle it covers, and back', () => {
    const box = { x: 3.5, z: -10, width: 1001, depth: 700 }
    expect(sheetBoxRect(box)).toEqual({ minX: -497, maxX: 504, minZ: -360, maxZ: 340 })
    expect(rectSheetBox(sheetBoxRect(box))).toEqual(box)
  })
})
