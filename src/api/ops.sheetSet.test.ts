import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { sheetBoxRect, sheetPlaces } from '../model/sheetPlace'
import { keepSheetBox, keepSheetShape, SHEET_SHAPES, sheetBoxKept } from '../model/layerSheet'
import type { SheetBox } from '../model/layerSheet'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { describeDocument } from './outline'

/*
 * `updateLayer` with "sheet" and "sheetShape": the size and the outline of a layer's sheet set by an operation.
 * Storage holds A and B; Compute holds Above; Spare holds nothing.
 */
function drawing(at: { a: number; b: number } = { a: 0, b: 200 }, gridSize = 20): ArchDocument {
  const doc = createDocument('Test')
  doc.settings.gridSize = gridSize
  doc.layers = [createLayer('Storage', 0, 'low'), createLayer('Compute', 1, 'high'), createLayer('Spare', 2, 'bare')]
  doc.groundLayerId = 'low'
  const shapes = [
    createNode({ id: 'a', layerId: 'low', x: at.a, z: 0, label: 'A' }),
    createNode({ id: 'b', layerId: 'low', x: at.b, z: 0, label: 'B' }),
    createNode({ id: 'above', layerId: 'high', x: 0, z: 200, label: 'Above' }),
  ]
  doc.nodes = Object.fromEntries(shapes.map((shape) => [shape.id, shape]))
  return doc
}

const set = (doc: ArchDocument, fields: Record<string, unknown>, layer = 'Storage') => applyOps(doc, [{ op: 'updateLayer', layer, ...fields }])

function refusal(doc: ArchDocument, fields: Record<string, unknown>, layer = 'Storage'): string {
  try {
    set(doc, fields, layer)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** The sheet of a layer as the model draws it, by its four sides. */
const drawn = (doc: ArchDocument, layer: string) => sheetPlaces(doc, true).layers.get(layer)

/** The box that a refusal says: the object after "is". */
function boxSaid(message: string): SheetBox {
  const [, written] = /is (\{[^}]*\})\.$/.exec(message) ?? []
  return JSON.parse(written ?? 'null') as SheetBox
}

const ROOMY: SheetBox = { x: 100, z: 0, width: 1200, depth: 800 }
const TIGHT: SheetBox = { x: 100, z: 0, width: 100, depth: 100 }

const of = (...units: number[]): string => String.fromCharCode(...units)

describe('updateLayer with "sheet"', () => {
  it('makes the layer keep that box, which the 3D view then draws, and writes a file that reads back to the byte', () => {
    const doc = drawing()
    const { doc: after, results } = set(doc, { sheet: ROOMY })
    expect(sheetBoxKept(after.layers[0])).toEqual(ROOMY)
    expect(drawn(after, 'low')).toEqual(sheetBoxRect(ROOMY))
    expect(results).toEqual([{ op: 'updateLayer', id: 'low' }])
    const text = serializeDocument(after)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
    // The drawing that was handed in is as it was.
    expect(sheetBoxKept(doc.layers[0])).toBeNull()
  })

  it('takes the box off with null: the sheet has the size that is worked out from the shapes again', () => {
    const doc = drawing()
    const before = serializeDocument(doc)
    const kept = set(doc, { sheet: ROOMY }).doc
    expect(serializeDocument(set(kept, { sheet: null }).doc)).toBe(before)
    // A layer that keeps none is as it was.
    expect(serializeDocument(set(doc, { sheet: null }).doc)).toBe(before)
  })

  it('refuses a box that leaves a shape out, writes nothing, and says a box that holds the shapes', () => {
    const doc = drawing()
    const before = serializeDocument(doc)
    expect(refusal(doc, { sheet: TIGHT })).toBe(
      'ops[0] (updateLayer): "sheet" would leave a shape of layer "Storage" (low) outside its sheet, or nearer to its rim than 20: a box that holds them all and is taken when it is sent is { "x": 100, "z": 0, "width": 400, "depth": 120 }.',
    )
    expect(serializeDocument(doc)).toBe(before)
  })

  it('refuses a box whose side comes nearer to a shape than the margin of a kept sheet, and takes the box at the margin', () => {
    const named = boxSaid(refusal(drawing(), { sheet: TIGHT }))
    expect(refusal(drawing(), { sheet: { ...named, width: named.width - 2 } })).toContain('a box that holds them all and is taken when it is sent is')
    expect(sheetBoxKept(set(drawing(), { sheet: named }).doc.layers[0])).toEqual(named)
  })

  const GRIDS = [1, 13.37, 20, 200]
  const PLACES = [
    { a: 0, b: 200 },
    { a: -33.3, b: 471.25 },
    { a: 0.1, b: 0.2 },
  ]
  const CASES = SHEET_SHAPES.flatMap((shape) => GRIDS.flatMap((grid) => PLACES.map((at) => ({ shape, grid, at }))))

  it.each(CASES)('the box that a refusal says is taken when it is sent, and is the sheet that is drawn: $shape, a grid of $grid, shapes at $at.a and $at.b', ({ shape, grid, at }) => {
    const doc = drawing(at, grid)
    const named = boxSaid(refusal(doc, { sheet: { x: 0, z: 0, width: 1, depth: 1 }, sheetShape: shape }))
    const after = set(doc, { sheet: named, sheetShape: shape }).doc
    expect(sheetBoxKept(after.layers[0])).toEqual(named)
    expect(drawn(after, 'low')).toEqual(sheetBoxRect(named))
  })

  it('reckons the box in the outline that the layer has after the operation, and names that outline', () => {
    const doc = drawing()
    const square = boxSaid(refusal(doc, { sheet: TIGHT }))
    // The box that is said for a square sheet is too small for a diamond.
    const said = refusal(doc, { sheet: square, sheetShape: 'diamond' })
    expect(said).toContain('a box that holds them all in a diamond sheet and is taken when it is sent is')
    const diamond = boxSaid(said)
    expect(diamond.width).toBeGreaterThan(square.width)
    // And for a layer that is a diamond already.
    const turned = set(doc, { sheetShape: 'diamond' }).doc
    expect(refusal(turned, { sheet: square })).toBe(said)
    // Sent with the square, the same box is taken.
    expect(sheetBoxKept(set(turned, { sheet: square, sheetShape: 'square' }).doc.layers[0])).toEqual(square)
  })

  it('takes any box that a file can say for a layer with no shape', () => {
    const box = { x: -1_000_000, z: 1_000_000, width: 1, depth: 100_000 }
    const after = set(drawing(), { sheet: box, sheetShape: 'circle' }, 'Spare').doc
    expect(sheetBoxKept(after.layers[2])).toEqual(box)
  })

  it('needs the four numbers together, each within what a file can say', () => {
    const doc = drawing()
    expect(refusal(doc, { sheet: { x: 0, z: 0, width: 400 } })).toBe(
      'ops[0] (updateLayer): "sheet" needs "x", "z", "width" and "depth" together, the middle of the sheet and its size, like { "x": 0, "z": 0, "width": 400, "depth": 300 }; null gives the sheet the size that is worked out from its shapes.',
    )
    expect(refusal(doc, { sheet: {} })).toContain('"sheet" needs "x", "z", "width" and "depth" together')
    expect(refusal(doc, { sheet: { ...ROOMY, width: 0 } })).toBe('ops[0] (updateLayer): "sheet.width" must be between 1 and 100000, not 0.')
    expect(refusal(doc, { sheet: { ...ROOMY, depth: 100_001 } })).toBe('ops[0] (updateLayer): "sheet.depth" must be between 1 and 100000, not 100001.')
    expect(refusal(doc, { sheet: { ...ROOMY, x: 1_000_001 } })).toBe('ops[0] (updateLayer): "sheet.x" must be between -1000000 and 1000000, not 1000001.')
    expect(refusal(doc, { sheet: { ...ROOMY, z: '0' } })).toBe('ops[0] (updateLayer): "sheet.z" must be a number, not "0".')
    expect(refusal(doc, { sheet: { ...ROOMY, height: 4 } })).toContain('unknown field "sheet.height".')
    expect(refusal(doc, { sheet: 400 })).toBe('ops[0] (updateLayer): "sheet" must be an object, not 400.')
  })

  it('leaves the size of a locked layer as it is, and says how to unlock it; one operation can unlock and size', () => {
    const doc = drawing()
    doc.layers[0].locked = true
    const says = 'ops[0] (updateLayer): layer "Storage" (low) is locked, so "sheet" cannot size its sheet: unlock it in this operation or before it with { "op": "updateLayer", "layer": "low", "locked": false }.'
    expect(refusal(doc, { sheet: ROOMY })).toBe(says)
    expect(refusal(doc, { sheet: null })).toBe(says)
    expect(refusal(drawing(), { sheet: ROOMY, locked: true })).toBe(says)
    const after = set(doc, { sheet: ROOMY, locked: false }).doc
    expect([after.layers[0].locked, sheetBoxKept(after.layers[0])]).toEqual([false, ROOMY])
  })

  it('says so where the shapes lie further apart than a sheet can be kept', () => {
    const doc = drawing({ a: -60_000, b: 60_000 })
    expect(refusal(doc, { sheet: ROOMY })).toBe(
      'ops[0] (updateLayer): "sheet" would leave a shape of layer "Storage" (low) outside its sheet, or nearer to its rim than 20: its shapes lie further apart, or further out, than a sheet can be kept (a side of 100000 at the most, its middle within 1000000), so bring them closer together or leave the size to be worked out.',
    )
  })

  it('is done before "moveBy" of the same operation, which then carries the box with the shapes', () => {
    const after = set(drawing(), { sheet: ROOMY, moveBy: { x: 40 } }).doc
    expect(sheetBoxKept(after.layers[0])).toEqual({ ...ROOMY, x: 140 })
  })

  describe('counts towards the arranging that one batch may do as a move of the layer does', () => {
    /** So many shapes on one layer and so many connectors between them, and a layer with one shape beside. */
    function crowd(shapes: number, connectors: number): ArchDocument {
      const doc = createDocument('Crowd')
      doc.layers = [createLayer('Main', 0, 'main'), createLayer('Side', 1, 'side')]
      doc.groundLayerId = 'main'
      const all = Array.from({ length: shapes - 1 }, (_, at) => createNode({ id: `n${at}`, layerId: 'main', x: (at % 100) * 200, z: Math.floor(at / 100) * 200 }))
      doc.nodes = Object.fromEntries([...all, createNode({ id: 'alone', layerId: 'side', x: 0, z: 0 })].map((shape) => [shape.id, shape]))
      const joined = Array.from({ length: connectors }, (_, at) => createEdge({ id: `e${at}`, source: `n${at % (shapes - 2)}`, target: `n${(at % (shapes - 2)) + 1}` }))
      doc.edges = Object.fromEntries(joined.map((line) => [line.id, line]))
      return doc
    }
    const sizes = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ op: 'updateLayer', layer: 'side', sheet: { ...ROOMY, x: 0, width: 1200 + 2 * (at % 2) } }))
    const moves = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ op: 'updateLayer', layer: 'side', moveBy: { x: at % 2 === 0 ? 20 : -20 } }))
    /** The most boxes, or moves, that one batch takes on a drawing of so many shapes and connectors: each counts fifty for every one of them. */
    const taken = (things: number): number => Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (50 * things))

    it('a batch past it is refused whole, at the operation where a batch of moves is, and writes nothing; null counts nothing', () => {
      const doc = crowd(1_000, 1_000)
      const before = serializeDocument(doc)
      const most = taken(2_000)
      const refused = `ops[${most}] (updateLayer): ${TOO_MUCH_ARRANGING}`
      expect(() => applyOps(doc, sizes(most + 1))).toThrow(refused)
      expect(() => applyOps(doc, moves(most + 1))).toThrow(refused)
      expect(serializeDocument(doc)).toBe(before)
      expect(applyOps(doc, sizes(most)).results).toHaveLength(most)
      const off = Array.from({ length: most + 1 }, () => ({ op: 'updateLayer', layer: 'side', sheet: null }))
      expect(applyOps(doc, off).results).toHaveLength(most + 1)
    }, 120_000)
  })
})

describe('updateLayer with "sheetShape"', () => {
  it.each(SHEET_SHAPES)('makes the layer keep the outline %s, and the square is a layer that keeps no word', (shape) => {
    const after = set(drawing(), { sheetShape: shape }).doc
    expect(after.layers[0].sheetShape).toBe(shape === 'square' ? undefined : shape)
    expect('sheetShape' in after.layers[0]).toBe(shape !== 'square')
    const text = serializeDocument(after)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
  })

  it('takes a word that this build does not draw off the layer with the square', () => {
    const doc = drawing()
    keepSheetShape(doc.layers[0], 'star')
    expect('sheetShape' in set(doc, { sheetShape: 'square' }).doc.layers[0]).toBe(false)
    // An operation that says nothing of the outline leaves the word.
    expect(set(doc, { name: 'Stores' }).doc.layers[0].sheetShape).toBe('star')
  })

  it('takes the word off the layer with null, as "sheet": null takes the box off: the layer draws the square', () => {
    const doc = drawing()
    const before = serializeDocument(doc)
    const circle = set(doc, { sheetShape: 'circle' }).doc
    expect(serializeDocument(set(circle, { sheetShape: null }).doc)).toBe(before)
    // A layer that keeps no word is as it was.
    expect(serializeDocument(set(doc, { sheetShape: null }).doc)).toBe(before)
    // A word that this build does not draw goes too.
    keepSheetShape(doc.layers[0], 'star')
    expect('sheetShape' in set(doc, { sheetShape: null }).doc.layers[0]).toBe(false)
  })

  it('reckons a box that comes with null in the square', () => {
    const doc = drawing()
    const square = boxSaid(refusal(doc, { sheet: TIGHT }))
    const circle = set(doc, { sheetShape: 'circle' }).doc
    expect(refusal(circle, { sheet: square })).toContain('in a circle sheet')
    const after = set(circle, { sheet: square, sheetShape: null }).doc
    expect(['sheetShape' in after.layers[0], sheetBoxKept(after.layers[0])]).toEqual([false, square])
  })

  const FIVE = 'must be one of "square", "rounded", "circle", "diamond", "hexagon", not'

  it.each(['Circle', 'CIRCLE', 'Square', ' circle', 'star', 'javascript:alert', '', '__proto__', 'constructor'])('refuses the word %j with one sentence that names the five, and writes nothing', (word) => {
    const doc = drawing()
    const before = serializeDocument(doc)
    expect(refusal(doc, { sheetShape: word })).toContain(`ops[0] (updateLayer): "sheetShape" ${FIVE} ${JSON.stringify(word)}.`)
    expect(serializeDocument(doc)).toBe(before)
  })

  it.each([[4], [true], [['circle']], [{ shape: 'circle' }]])('refuses what is no word: %j', (value) => {
    expect(refusal(drawing(), { sheetShape: value })).toContain(`"sheetShape" ${FIVE}`)
  })

  it('says a hostile word on one line, with no mark that a terminal obeys, and a long one cut short', () => {
    const hostile = `${of(0x1b)}[31m${of(0x0a)}${of(0x202e)}${of(0x3c)}img${of(0x3e)}`
    const said = refusal(drawing(), { sheetShape: hostile })
    expect(said).toContain(`"sheetShape" ${FIVE}`)
    for (const unit of [0x1b, 0x0a, 0x202e]) expect(said).not.toContain(of(unit))
    const long = refusal(drawing(), { sheetShape: 'a'.repeat(100_000) })
    expect(long.length).toBeLessThan(400)
  })

  it('is said, with the box, by the outline of the drawing and by the list of what changed', () => {
    const doc = drawing()
    const after = set(doc, { sheetShape: 'diamond', sheet: ROOMY }, 'Spare').doc
    expect(describeDocument(after)).toContain('Layer "Spare" (bare) top, diamond sheet of 1200 x 800 around 100,0, empty')
    expect(describeChanges(doc, after)).toEqual(['changed the outline of the sheet of layer bare "Spare" to diamond', 'set the sheet of layer bare "Spare" to 1200 x 800 around 100,0'])
  })

  it('is taken by a locked and by a hidden layer, as the command of a person is', () => {
    const doc = drawing()
    doc.layers[0].locked = true
    doc.layers[1].visible = false
    expect(set(doc, { sheetShape: 'circle' }).doc.layers[0].sheetShape).toBe('circle')
    expect(set(doc, { sheetShape: 'hexagon' }, 'Compute').doc.layers[1].sheetShape).toBe('hexagon')
  })

  it('alone leaves the box that the layer keeps, which the 3D view draws larger where the outline needs it', () => {
    const doc = drawing()
    const square = boxSaid(refusal(doc, { sheet: TIGHT }))
    keepSheetBox(doc.layers[0], square)
    const after = set(doc, { sheetShape: 'diamond' }).doc
    expect(sheetBoxKept(after.layers[0])).toEqual(square)
    expect(drawn(after, 'low')).not.toEqual(sheetBoxRect(square))
  })
})
