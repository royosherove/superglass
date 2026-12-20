import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetBox, keepSheetShape } from '../model/layerSheet'
import type { SheetBox } from '../model/layerSheet'
import { rectSheetBox, sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { sheetBoxWritten, sheetKeptChanges, sheetKeptSaid } from './sheetSaid'

/*
 * What a layer keeps of the size and the outline of its sheet, as the outline of a drawing and the list of its
 * changes say it: the size as the sheet is drawn. Storage holds A; Compute holds nothing.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  // One drawing in every row: the list of changes is of two versions of the same one.
  doc.id = 'd_sheets'
  doc.layers = [createLayer('Storage', 0, 'low'), createLayer('Compute', 1, 'high')]
  doc.groundLayerId = 'low'
  doc.nodes = { a: createNode({ id: 'a', layerId: 'low', x: 0, z: 0, label: 'A' }) }
  return doc
}

const BOX = { x: 20, z: -40, width: 400, depth: 300 }

/** The drawing with the sheet of Storage kept so. */
function kept(shape?: string, box?: SheetBox, layer = 0): ArchDocument {
  const doc = drawing()
  keepSheetShape(doc.layers[layer], shape)
  if (box) keepSheetBox(doc.layers[layer], box)
  return doc
}

/** The line of a layer in the outline: Storage unless another is named. */
const line = (doc: ArchDocument, layer = 'low'): string => describeDocument(doc).split('\n').find((text) => text.includes(`(${layer})`)) ?? ''

/** A box that leaves A out: the 3D view draws the sheet of Storage larger. */
const TIGHT = { x: 0, z: 0, width: 40, depth: 40 }

/** A box with more digits than a line says. */
const LONG = { x: 0.30000000000000004, z: 1e-7, width: 1, depth: 99999.99999999999 }

/** The sheet of Storage as the model draws it, as a line says it. */
function drawnSaid(doc: ArchDocument): string {
  const sheet = rectSheetBox(sheetPlaces(doc, true).layers.get('low') ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 })
  return `${sheet.width} x ${sheet.depth} around ${sheet.x},${sheet.z}`
}

/** A word that this build does not draw, as a file may keep it. */
const UNKNOWN = 'javascript:alert'

describe('the sheet that a layer keeps, in the outline of a drawing', () => {
  it('says nothing of a layer that keeps neither a box nor a word: its line is as it was', () => {
    expect(sheetKeptSaid(drawing().layers[0], drawing())).toBeNull()
    expect(line(drawing())).toBe('Layer "Storage" (low) ground, 1 shape')
  })

  it('says the outline, the box, or both, after how solid the sheet is', () => {
    expect(line(kept('circle'))).toBe('Layer "Storage" (low) ground, circle sheet, 1 shape')
    expect(line(kept(undefined, BOX))).toBe('Layer "Storage" (low) ground, sheet of 400 x 300 around 20,-40, 1 shape')
    expect(line(kept('hexagon', BOX))).toBe('Layer "Storage" (low) ground, hexagon sheet of 400 x 300 around 20,-40, 1 shape')
    const solid = applyOps(kept('rounded'), [{ op: 'updateLayer', layer: 'low', solid: 1 }]).doc
    expect(line(solid)).toBe('Layer "Storage" (low) ground solid, rounded sheet, 1 shape')
  })

  it('says the sheet as the 3D view draws it, where that is larger than the box that the layer keeps', () => {
    const doc = kept(undefined, TIGHT)
    expect(rectSheetBox(sheetPlaces(doc, true).layers.get('low') ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }).width).toBeGreaterThan(TIGHT.width)
    expect(line(doc)).toBe(`Layer "Storage" (low) ground, sheet of ${drawnSaid(doc)}, 1 shape`)
    // An outline that needs more room than the box: larger again.
    const round = kept('circle', TIGHT)
    expect(drawnSaid(round)).not.toBe(drawnSaid(doc))
    expect(line(round)).toBe(`Layer "Storage" (low) ground, circle sheet of ${drawnSaid(round)}, 1 shape`)
  })

  it('says the numbers of a sheet in three decimals at the most', () => {
    expect(line(kept(undefined, LONG, 1), 'high')).toBe('Layer "Compute" (high) top, sheet of 1 x 100000 around 0.3,0, empty')
  })

  it('never says a word that this build does not draw by its letters', () => {
    expect(line(kept(UNKNOWN))).toBe('Layer "Storage" (low) ground, sheet with an outline this version does not draw, 1 shape')
    expect(line(kept('Circle', BOX))).toBe('Layer "Storage" (low) ground, sheet of 400 x 300 around 20,-40 with an outline this version does not draw, 1 shape')
    for (const word of [UNKNOWN, 'Circle', 'constructor', '__proto__']) expect(describeDocument(kept(word))).not.toContain(word)
  })
})

describe('the sheet that a layer keeps, in the list of what changed', () => {
  const changes = (before: ArchDocument, after: ArchDocument): string[] => describeChanges(before, after)

  it('says that the outline changed, to a word of the five or back to the square', () => {
    expect(changes(drawing(), kept('circle'))).toEqual(['changed the outline of the sheet of layer low "Storage" to circle'])
    expect(changes(kept('circle'), kept('diamond'))).toEqual(['changed the outline of the sheet of layer low "Storage" to diamond'])
    expect(changes(kept('circle'), drawing())).toEqual(['changed the outline of the sheet of layer low "Storage" to square'])
    expect(changes(kept('circle'), kept('circle'))).toEqual([])
  })

  it('says that a word which this build does not draw came, went or changed, never by its letters', () => {
    const came = changes(drawing(), kept(UNKNOWN))
    expect(came).toEqual(['changed the outline of the sheet of layer low "Storage" to one this version does not draw'])
    expect(changes(kept(UNKNOWN), drawing())).toEqual(['changed the outline of the sheet of layer low "Storage" to square'])
    expect(changes(kept(UNKNOWN), kept('star'))).toEqual(came)
    expect(changes(kept(UNKNOWN), kept(UNKNOWN))).toEqual([])
  })

  it('says that the box was set, changed or taken off', () => {
    expect(changes(drawing(), kept(undefined, BOX))).toEqual(['set the sheet of layer low "Storage" to 400 x 300 around 20,-40'])
    expect(changes(kept(undefined, BOX), kept(undefined, { ...BOX, depth: 320 }))).toEqual(['set the sheet of layer low "Storage" to 400 x 320 around 20,-40'])
    expect(changes(kept(undefined, BOX), drawing())).toEqual(['let the sheet of layer low "Storage" fit its shapes again'])
    expect(changes(kept(undefined, BOX), kept(undefined, BOX))).toEqual([])
  })

  it('says the box as the 3D view draws the sheet, in three decimals at the most', () => {
    const tight = kept(undefined, TIGHT)
    expect(changes(drawing(), tight)).toEqual([`set the sheet of layer low "Storage" to ${drawnSaid(tight)}`])
    expect(changes(drawing(), kept(undefined, LONG, 1))).toEqual(['set the sheet of layer high "Compute" to 1 x 100000 around 0.3,0'])
  })

  it('says both of a whole drawing that was put with a sheet turned and sized', () => {
    expect(changes(drawing(), kept('hexagon', BOX))).toEqual(['changed the outline of the sheet of layer low "Storage" to hexagon', 'set the sheet of layer low "Storage" to 400 x 300 around 20,-40'])
  })

  it('says each alone by the name that it is handed', () => {
    expect(sheetKeptChanges(drawing().layers[0], kept('rounded').layers[0], 'X', drawing())).toEqual(['changed the outline of the sheet of layer X to rounded'])
  })
})

describe('a box as an operation takes it', () => {
  it('is written as the field "sheet" reads it', () => {
    expect(JSON.parse(sheetBoxWritten(BOX))).toEqual(BOX)
    expect(sheetBoxWritten(BOX)).toBe('{ "x": 20, "z": -40, "width": 400, "depth": 300 }')
  })

  it('keeps every digit: the box of a refusal is sent back as it is written', () => {
    expect(JSON.parse(sheetBoxWritten(LONG))).toEqual(LONG)
  })
})
