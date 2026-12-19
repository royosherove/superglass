import { describe, expect, it } from 'vitest'
import { pointInOutline } from '../geometry/outline'
import { createDocument, createLayer, createNode } from './defaults'
import { footprintCorners } from './geometry'
import type { Rect2 } from './geometry'
import { keepSheetBox, keepSheetShape, SHEET_SHAPES } from './layerSheet'
import type { SheetShape } from './layerSheet'
import { keptSheetMargin, sheetBoxRect, sheetOutline, sheetPlaces } from './sheetPlace'
import type { ArchDocument, NodeItem } from './types'

/** The outlines that are not the square. */
const OUTLINES = SHEET_SHAPES.filter((shape) => shape !== 'square')

/** One layer `mid` over the ground, with these shapes on it. */
function drawing(shapes: readonly { x: number; z: number; rotation?: number; width?: number; depth?: number }[]): ArchDocument {
  const doc = createDocument('test')
  doc.layers[0].id = doc.groundLayerId = 'low'
  doc.layers.push(createLayer('Middle', 1, 'mid'))
  shapes.forEach(({ x, z, rotation = 0, width, depth }, i) => {
    const node = createNode({ id: `n${i}`, layerId: 'mid', x, z })
    node.rotation = rotation
    if (width && depth) node.size = { ...node.size, width, depth }
    doc.nodes[node.id] = node
  })
  return doc
}

/** The sheet of `mid` in that outline, under the fitting of each sheet to its own shapes. */
function sheetOf(doc: ArchDocument, shape: string | undefined, own = true): Rect2 {
  keepSheetShape(doc.layers[1], shape)
  const rect = sheetPlaces(doc, own).layers.get('mid')
  if (!rect) throw new Error('the layer has no sheet')
  return rect
}

/** True where every corner of every footprint lies inside the outline of that sheet. */
function holdsAll(shape: SheetShape, rect: Rect2, nodes: readonly NodeItem[]): boolean {
  const outline = sheetOutline(shape, rect)
  if (!outline) throw new Error('the square has no outline of its own')
  return nodes.every((node) => footprintCorners(node).every((corner) => pointInOutline(outline, corner)))
}

/** Shapes at the four corners and the middle of a wide field, two of them turned. */
const SPREAD = [
  { x: -700, z: -260 },
  { x: 700, z: -260, rotation: 30 },
  { x: -700, z: 260 },
  { x: 700, z: 260, rotation: 75, width: 220, depth: 90 },
  { x: 0, z: 0 },
]

/** Shapes laid as a cross: one in the middle and one far out on each arm. */
const CROSS = [
  { x: 0, z: 0 },
  { x: -600, z: 0 },
  { x: 600, z: 0 },
  { x: 0, z: -600 },
  { x: 0, z: 600 },
]

describe('the outline of a sheet', () => {
  it('the square has none of its own: its outline is its box', () => {
    expect(sheetOutline('square', { minX: 0, maxX: 800, minZ: 0, maxZ: 600 })).toBeNull()
  })

  it.each(OUTLINES)('%s lies in its box and touches each of its four sides', (shape) => {
    const rect = { minX: -300, maxX: 500, minZ: 100, maxZ: 700 }
    const outline = sheetOutline(shape, rect) ?? []
    expect(outline.length).toBeGreaterThanOrEqual(4)
    const xs = outline.map((p) => p.x)
    const zs = outline.map((p) => p.z)
    expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([rect.minX, rect.maxX, rect.minZ, rect.maxZ])
  })

  it('a rounded sheet keeps most of each side straight and leaves its corners out', () => {
    const rect = { minX: -400, maxX: 400, minZ: -300, maxZ: 300 }
    const outline = sheetOutline('rounded', rect) ?? []
    expect(pointInOutline(outline, { x: 395, z: 0 })).toBe(true)
    expect(pointInOutline(outline, { x: 0, z: -295 })).toBe(true)
    expect(pointInOutline(outline, { x: 395, z: 295 })).toBe(false)
    expect(pointInOutline(outline, { x: -395, z: -295 })).toBe(false)
  })
})

describe('the sheet of a layer that has an outline', () => {
  it.each(OUTLINES)('%s holds every corner of every footprint, a turned shape too, with a step of the grid to spare', (shape) => {
    for (const own of [true, false]) {
      const doc = drawing(SPREAD)
      const rect = sheetOf(doc, shape, own)
      const margin = keptSheetMargin(doc.settings.gridSize)
      expect(holdsAll(shape, rect, Object.values(doc.nodes))).toBe(true)
      // Each shape a step of the grid larger about its own middle is inside too.
      const larger = Object.values(doc.nodes).map((node) => ({ ...node, size: { ...node.size, width: node.size.width + margin, depth: node.size.depth + margin } }))
      expect(holdsAll(shape, rect, larger)).toBe(true)
    }
  })

  it('a rounded sheet needs no more room than the square around shapes that keep the usual margin', () => {
    const doc = drawing(SPREAD)
    expect(sheetOf(doc, 'rounded')).toEqual(sheetOf(doc, undefined))
  })

  it.each(['circle', 'diamond', 'hexagon'] as const)('%s grows from the box of the square about its middle, by whole steps of the grid', (shape) => {
    const doc = drawing(SPREAD)
    const square = sheetOf(doc, undefined)
    const rect = sheetOf(doc, shape)
    const grid = doc.settings.gridSize
    expect((rect.minX + rect.maxX) / 2).toBe((square.minX + square.maxX) / 2)
    expect((rect.minZ + rect.maxZ) / 2).toBe((square.minZ + square.maxZ) / 2)
    expect(rect.maxX - rect.minX).toBeGreaterThan(square.maxX - square.minX)
    expect(((rect.maxX - square.maxX) / grid) % 1).toBe(0)
    expect(((rect.maxZ - square.maxZ) / grid) % 1).toBe(0)
  })

  it('shapes laid as a cross fit a circle of their own box: the sheet is no larger than the square one', () => {
    const doc = drawing(CROSS)
    const square = sheetOf(doc, undefined)
    expect(sheetOf(doc, 'circle')).toEqual(square)
    expect(holdsAll('circle', square, Object.values(doc.nodes))).toBe(true)
    // The same cross does not fit a rounded corner less: the corners of a cross are empty.
    expect(sheetOf(doc, 'rounded')).toEqual(square)
  })

  it('a layer with no shape on it has the box of the square in every outline', () => {
    const doc = drawing([])
    doc.nodes.low = createNode({ id: 'low', layerId: doc.groundLayerId, x: 300, z: 0 })
    const square = sheetOf(doc, undefined)
    for (const shape of OUTLINES) expect(sheetOf(doc, shape)).toEqual(square)
  })

  it('a layer with no word, the word of the square or a word this build does not know has the sheet of today, under both ways of fitting', () => {
    for (const own of [true, false]) {
      const today = sheetPlaces(drawing(SPREAD), own)
      for (const word of [undefined, 'square', 'star']) {
        const doc = drawing(SPREAD)
        if (word !== undefined) doc.layers[1].sheetShape = word
        expect(sheetPlaces(doc, own)).toEqual(today)
      }
    }
  })

  it('a size kept by hand stands where its outline holds the shapes, and grows about its own middle where it does not', () => {
    const roomy = { x: 40, z: -20, width: 2400, depth: 1600 }
    const doc = drawing(CROSS)
    keepSheetBox(doc.layers[1], roomy)
    expect(sheetOf(doc, 'circle')).toEqual(sheetBoxRect(roomy))

    const tight = drawing(SPREAD)
    const kept = { x: 0, z: 0, width: 1800, depth: 900 }
    keepSheetBox(tight.layers[1], kept)
    const square = sheetOf(tight, undefined)
    expect(square).toEqual(sheetBoxRect(kept))
    const diamond = sheetOf(tight, 'diamond')
    expect(holdsAll('diamond', diamond, Object.values(tight.nodes))).toBe(true)
    expect([(diamond.minX + diamond.maxX) / 2, (diamond.minZ + diamond.maxZ) / 2]).toEqual([kept.x, kept.z])
    expect(diamond.maxX - diamond.minX).toBeGreaterThan(kept.width)
    // The kept numbers are not written anew: the box goes back once the shapes fit.
    expect(tight.layers[1]).toMatchObject({ sheetX: 0, sheetZ: 0, sheetWidth: 1800, sheetDepth: 900 })
  })
})
