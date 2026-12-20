import { describe, expect, it } from 'vitest'
import { seeded } from '../geometry/testing/sankeysByHand'
import { keepSheetShape, SHEET_SHAPES, sheetBoxKept, sheetShapeOf } from '../model/layerSheet'
import type { SheetBox, SheetShape } from '../model/layerSheet'
import { standsBeside } from '../model/storey'
import { stackOf } from '../model/testing/storeyStack'
import type { ArchDocument, ID, Layer } from '../model/types'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { applyOps } from './ops'

/*
 * `updateLayer` with "index" beside "sheetShape" or "sheet": a layer that is moved in the list and whose sheet
 * is changed by the same operation. In the drawing `south` stands beside `north`; `yard` is under them and
 * `roof` above.
 */
const wings = (): ArchDocument => stackOf(['yard', 'north', 'south+', 'roof'])

const BOX: SheetBox = { x: 400, z: 0, width: 800, depth: 800 }
const TOP = 3

/** The drawing after one `updateLayer`, as the file says it when it is read again. */
function written(doc: ArchDocument, layer: ID, fields: Record<string, unknown>): ArchDocument {
  const { doc: after } = applyOps(doc, [{ op: 'updateLayer', layer, ...fields }])
  const read = readAgain(after)
  expect(read).toMatchObject(READ_AS_WRITTEN)
  return read.doc
}

const layerOf = (doc: ArchDocument, id: ID): Layer => doc.layers.find((layer) => layer.id === id) as Layer
const topOf = (doc: ArchDocument): ID => doc.layers[doc.layers.length - 1].id

describe.each([
  ['a layer that stands beside another', 'south'],
  ['a layer with a storey of its own', 'north'],
])('updateLayer that moves %s and changes its sheet in one operation', (_which, id) => {
  it('writes the outline of the sheet', () => {
    const after = written(wings(), id, { index: TOP, sheetShape: 'circle' })
    expect(topOf(after)).toBe(id)
    expect(sheetShapeOf(layerOf(after, id))).toBe('circle')
  })

  it('writes the box of the sheet', () => {
    const after = written(wings(), id, { index: TOP, sheet: BOX })
    expect(topOf(after)).toBe(id)
    expect(sheetBoxKept(layerOf(after, id))).toEqual(BOX)
  })

  it('takes the outline of the sheet off', () => {
    const doc = wings()
    keepSheetShape(layerOf(doc, id), 'circle')
    const after = written(doc, id, { index: TOP, sheetShape: null })
    expect(topOf(after)).toBe(id)
    expect(layerOf(after, id).sheetShape).toBeUndefined()
  })
})

/** What a file says of the sheet of a layer. */
interface SheetSaid {
  shape: SheetShape
  box: SheetBox | null
}

const sheetSaid = (layer: Layer): SheetSaid => ({ shape: sheetShapeOf(layer), box: sheetBoxKept(layer) })
const sheetsSaid = (doc: ArchDocument): Record<ID, SheetSaid> => Object.fromEntries(doc.layers.map((layer) => [layer.id, sheetSaid(layer)]))

const DRAWINGS = 180
const OPERATIONS_EACH = 4
const BOXES: readonly SheetBox[] = [BOX, { x: -200, z: 120, width: 400, depth: 600 }, { x: 0, z: 0, width: 1200, depth: 300 }]

describe('updateLayer over drawings with storeys of several layers, made from a seed', () => {
  it(`leaves in the file what each of ${DRAWINGS * OPERATIONS_EACH} operations asked of a sheet, and no other sheet changed`, () => {
    const next = seeded(47)
    const below = (count: number): number => Math.floor(next() * count)
    const oneOf = <T>(list: readonly T[]): T => list[below(list.length)]
    let movedWithSheet = 0
    for (let drawing = 0; drawing < DRAWINGS; drawing++) {
      const names = Array.from({ length: 2 + below(5) }, (_, at) => `l${at}${at > 0 && next() < 0.6 ? '+' : ''}`)
      let doc = stackOf(names)
      const expected = sheetsSaid(doc)
      for (let step = 0; step < OPERATIONS_EACH; step++) {
        const at = below(doc.layers.length)
        const { id } = doc.layers[at]
        const fields: Record<string, unknown> = {}
        if (next() < 0.8) fields.index = below(doc.layers.length)
        if (next() < 0.6) {
          const shape = next() < 0.25 ? null : oneOf(SHEET_SHAPES)
          fields.sheetShape = shape
          expected[id].shape = shape ?? SHEET_SHAPES[0]
        }
        if (next() < 0.4) {
          const box = next() < 0.25 ? null : oneOf(BOXES)
          fields.sheet = box
          expected[id].box = box
        }
        if (Object.keys(fields).length === 0) fields.visible = true
        if (standsBeside(doc.layers, at) && fields.index !== undefined && fields.index !== at && Object.keys(fields).length > 1) movedWithSheet++
        doc = written(doc, id, fields)
        expect(sheetsSaid(doc), `drawing ${drawing}, step ${step}: ${JSON.stringify({ layer: id, ...fields })}`).toEqual(expected)
        expect('beside' in doc.layers[0]).toBe(false)
      }
    }
    // The walk is about a layer of a storey that is moved and whose sheet changes at once: it holds many of them.
    expect(movedWithSheet).toBeGreaterThan(60)
  })
})
