import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { footprintBounds, rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { floorSheets, layerTaking } from './layerAcross'
import { moveLayer } from './layerMove'
import { keepSheetBox, keepSheetShape, sheetBoxKept } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from './layerSplit'
import { applyLayerMerge, nodesOnLayer, planLayerMerge } from './layers'
import { keptSheetMargin, rectSheetBox, sheetBoxRect, sheetPlaces } from './sheetPlace'
import { stackOf } from './testing/storeyStack'
import type { ArchDocument, ID, Layer, NodeItem } from './types'
import { parseDocument, serializeDocument, WORLD } from './validate'

/*
 * Where the two sheets of a split lie when the shapes that go stand to one side of the shapes that stay, and the
 * way back from there. The fixture is a quay: crates, each 120 wide and 80 deep, on the layer "quay".
 */

/** Where a crate stands: its middle. */
type Spot = readonly [x: number, z: number]

const SIDES = ['minX', 'maxX', 'minZ', 'maxZ'] as const

/** The layers "shore", "quay" and "mast", one above the other, with a crate on "quay" at each spot: "crate0", "crate1" and so on. */
function quayOf(spots: readonly Spot[], more: Partial<NodeItem> = {}): ArchDocument {
  const doc = stackOf(['shore', 'quay', 'mast'])
  spots.forEach(([x, z], at) => {
    doc.nodes[`crate${at}`] = { ...createNode({ id: `crate${at}`, layerId: 'quay', kind: 'box', x, z, size: { width: 120, depth: 80 } }), ...more }
  })
  return doc
}

const layerOf = (doc: ArchDocument, id: ID): Layer => doc.layers.find((layer) => layer.id === id)!
const copyOf = (doc: ArchDocument): ArchDocument => JSON.parse(JSON.stringify(doc))
const crates = (...numbers: number[]): ID[] => numbers.map((number) => `crate${number}`)

/** Splits a layer of the drawing: those shapes go to a new layer of that id. */
function split(doc: ArchDocument, goes: readonly ID[], id: ID = 'half', layer: ID = 'quay'): void {
  const plan = planLayerSplit(doc, layer, goes)
  if ('refusal' in plan) throw new Error(plan.refusal)
  applyLayerSplit(doc, plan, id)
}

/** Merges those layers into `into` as the store does it for a person: the way back of a split, then the merge. */
function mergedInto(doc: ArchDocument, ids: readonly ID[], into: ID = 'quay'): void {
  const merge = planLayerMerge(doc.layers, ids, into)!
  letGoOfSplitBox(doc, merge.keep, merge.gone)
  applyLayerMerge(doc, merge)
}

/** The sheet that a layer keeps. */
function keptRect(doc: ArchDocument, id: ID): Rect2 {
  const box = sheetBoxKept(layerOf(doc, id))
  if (!box) throw new Error(`${id} keeps no box`)
  return sheetBoxRect(box)
}

/** The sheet that each of those layers has around its own shapes where it keeps no box. */
function aroundOwnShapes(doc: ArchDocument, ids: readonly ID[] = ['quay', 'half']): Map<ID, Rect2> {
  const bare = copyOf(doc)
  for (const id of ids) keepSheetBox(layerOf(bare, id), null)
  return sheetPlaces(bare, true).layers
}

/** The drawing after a split, as its file, where each of the two keeps the sheet around its own shapes, and the layer that kept a box that box. */
function fileWithSheetsAroundOwnShapes(doc: ArchDocument, keptBefore: SheetBox | null = null): string {
  const around = aroundOwnShapes(doc)
  const written = copyOf(doc)
  keepSheetBox(layerOf(written, 'quay'), keptBefore ?? rectSheetBox(around.get('quay')!))
  keepSheetBox(layerOf(written, 'half'), rectSheetBox(around.get('half')!))
  return serializeDocument(written)
}

/** The box around the shapes of a layer. */
function shapesOn(doc: ArchDocument, id: ID): Rect2 {
  return nodesOnLayer(doc, id).reduce<Rect2 | null>((box, node) => rectUnion(box, footprintBounds(node)), null)!
}

/** How far a rectangle lies inside another on its nearest side: nought where a side touches, less where it passes. */
function roomIn(inner: Rect2, outer: Rect2): number {
  return Math.min(inner.minX - outer.minX, outer.maxX - inner.maxX, inner.minZ - outer.minZ, outer.maxZ - inner.maxZ)
}

/** The clear ground between two rectangles along the axis on which they lie further apart: less than nought where they share ground on both. */
function clearBetween(a: Rect2, b: Rect2): number {
  return Math.max(b.minX - a.maxX, a.minX - b.maxX, b.minZ - a.maxZ, a.minZ - b.maxZ)
}

/** Whether both layers of a split have, under both choices of what a sheet fits, the box that each keeps, and each holds its shapes with the margin of a kept box. */
function standAsKept(doc: ArchDocument): boolean {
  const margin = keptSheetMargin(doc.settings.gridSize)
  return ['quay', 'half'].every((id) => {
    const kept = keptRect(doc, id)
    const answered = [true, false].every((own) => SIDES.every((side) => sheetPlaces(doc, own).layers.get(id)![side] === kept[side]))
    return answered && roomIn(shapesOn(doc, id), kept) >= margin
  })
}

/** Four crates in a row, 200 apart: the two furthest east go. */
const ROW: readonly Spot[] = [[0, 0], [200, 0], [400, 0], [600, 0]]

const PARTED: ReadonlyArray<readonly [where: string, spots: readonly Spot[], goes: ID[]]> = [
  ['to the east', ROW, crates(2, 3)],
  ['to the west', [[-340, 0], [-120, 0], [140, 0], [380, 0]], crates(0, 1)],
  ['to the north', [[0, -220], [200, -220], [0, 0], [200, 0]], crates(0, 1)],
  ['off to a corner', [[0, 0], [200, 0], [500, 300]], crates(2)],
]

describe('a split of a layer that kept no box, where the shapes that go stand to one side of the shapes that stay', () => {
  it.each(PARTED)('lays the two sheets side by side with one step of the grid between them: the shapes that go %s', (_, spots, goes) => {
    const doc = quayOf(spots)
    split(doc, goes)
    expect(clearBetween(keptRect(doc, 'quay'), keptRect(doc, 'half'))).toBe(doc.settings.gridSize)
    expect(standAsKept(doc)).toBe(true)
  })

  it.each(PARTED)('moves one side of each sheet, toward its own shapes, and leaves the other three where they lie around those shapes: the shapes that go %s', (_, spots, goes) => {
    const doc = quayOf(spots)
    split(doc, goes)
    const around = aroundOwnShapes(doc)
    for (const id of ['quay', 'half']) {
      const [kept, own] = [keptRect(doc, id), around.get(id)!]
      expect(SIDES.filter((side) => kept[side] !== own[side])).toHaveLength(1)
      expect(roomIn(kept, own)).toBe(0)
    }
  })

  it('draws the two facing sides to the pair of grid lines nearest the middle of the gap, the lower pair of two that are as near', () => {
    const doc = quayOf(ROW)
    split(doc, crates(2, 3))
    expect(keptRect(doc, 'quay')).toEqual({ minX: -180, maxX: 280, minZ: -160, maxZ: 160 })
    expect(keptRect(doc, 'half')).toEqual({ minX: 300, maxX: 780, minZ: -160, maxZ: 160 })
  })

  it.each([0, 1, 2])('leaves a band no wider than two steps of the grid less the gap where the two sets stand %i steps apart', (steps) => {
    const doc = quayOf([[0, 0], [120 + steps * 20, 0]])
    split(doc, crates(1))
    expect(keptRect(doc, 'quay').maxX - keptRect(doc, 'half').minX).toBe((2 - steps) * 20)
    expect(standAsKept(doc)).toBe(true)
  })

  it('a shape that stays, moved east, joins the half at the first place past the sheet of its own layer', () => {
    const doc = quayOf(ROW)
    split(doc, crates(2, 3))
    const sheets = floorSheets(doc, 'quay', new Set(['crate1']), true)
    const taking = (x: number): ID => layerTaking(sheets, 'quay', { x, z: 0 })
    expect([280, 290, 300].map(taking)).toEqual(['quay', 'quay', 'half'])
  })
})

describe('a split leaves each of the two the sheet around its own shapes', () => {
  it('where the shapes that go stand among the shapes that stay', () => {
    const doc = quayOf([[0, 0], [200, 0], [400, 0]])
    split(doc, crates(1))
    expect(serializeDocument(doc)).toBe(fileWithSheetsAroundOwnShapes(doc))
  })

  it('where the layer kept a box: it keeps that box', () => {
    const doc = quayOf(ROW)
    const box = { x: 300, z: 0, width: 1400, depth: 600 }
    keepSheetBox(layerOf(doc, 'quay'), box)
    split(doc, crates(2, 3))
    expect(serializeDocument(doc)).toBe(fileWithSheetsAroundOwnShapes(doc, box))
  })

  it('where the sheet is round', () => {
    const doc = quayOf(ROW)
    keepSheetShape(layerOf(doc, 'quay'), 'circle')
    split(doc, crates(2, 3))
    expect(serializeDocument(doc)).toBe(fileWithSheetsAroundOwnShapes(doc))
  })

  it('where those two sheets share no point', () => {
    const doc = quayOf([[0, 0], [900, 0]])
    split(doc, crates(1))
    expect(serializeDocument(doc)).toBe(fileWithSheetsAroundOwnShapes(doc))
    expect(clearBetween(keptRect(doc, 'quay'), keptRect(doc, 'half'))).toBeGreaterThan(0)
  })
})

describe('a split whose sheets were laid side by side, and the way back with no sheet moved or sized between', () => {
  it.each(PARTED)('merged back into the layer gives the file of before to the byte: the shapes that go %s', (_, spots, goes) => {
    const doc = quayOf(spots)
    const before = serializeDocument(doc)
    split(doc, goes)
    mergedInto(doc, ['quay', 'half'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it.each(PARTED)('merged into the half leaves no box of the split: the shapes that go %s', (_, spots, goes) => {
    const doc = quayOf(spots)
    split(doc, goes)
    mergedInto(doc, ['quay', 'half'], 'half')
    expect(doc.layers.map((layer) => [layer.id, sheetBoxKept(layer)])).toEqual([['shore', null], ['half', null], ['mast', null]])
  })

  it('where the two keep the sheet around the shapes of each instead, as a file may hold them, merged back gives the file of before as well', () => {
    const doc = quayOf(ROW)
    const before = serializeDocument(doc)
    split(doc, crates(2, 3))
    const around = aroundOwnShapes(doc)
    for (const id of ['quay', 'half']) keepSheetBox(layerOf(doc, id), rectSheetBox(around.get(id)!))
    mergedInto(doc, ['quay', 'half'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('a second split of the layer, merged back the newest half first, keeps the box of the first split until its half is back, and then gives the file of before', () => {
    const doc = quayOf(ROW)
    const before = serializeDocument(doc)
    split(doc, crates(2, 3), 'first')
    const once = serializeDocument(doc)
    split(doc, crates(0), 'second')
    mergedInto(doc, ['quay', 'second'])
    expect(serializeDocument(doc)).toBe(once)
    mergedInto(doc, ['quay', 'first'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('a second split of the layer, both halves merged back at once, gives the file of before the first split', () => {
    const doc = quayOf(ROW)
    const before = serializeDocument(doc)
    split(doc, crates(2, 3), 'first')
    split(doc, crates(0), 'second')
    mergedInto(doc, ['quay', 'second', 'first'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('the half split again, and all merged back at once into the layer, gives the file of before the first split', () => {
    const doc = quayOf(ROW)
    const before = serializeDocument(doc)
    split(doc, crates(2, 3), 'first')
    split(doc, crates(3), 'second', 'first')
    mergedInto(doc, ['quay', 'first', 'second'])
    expect(serializeDocument(doc)).toBe(before)
  })

  /** Three crates in a row, 300 apart: the two east ones go to the half "first", and one of those two goes on to "second". */
  const THREE: readonly Spot[] = [[0, 0], [300, 0], [600, 0]]
  const IN_STEPS = [2, 1].flatMap((again) => [['second', 'first'], ['first', 'second']].flatMap((order) => [false, true].map((beside) => [`crate${again} split off the half, "${order[0]}" merged first${beside ? ', a layer that is no half beside' : ''}`, again, order, beside] as const)))

  it.each(IN_STEPS)('the half split again, and the two merged back into the layer one after the other, give the file of before: %s', (_, again, order, beside) => {
    const doc = quayOf(THREE)
    if (beside) {
      doc.layers = stackOf(['shore', 'quay', 'pier+', 'mast']).layers
      doc.nodes.bollard = createNode({ id: 'bollard', layerId: 'pier', kind: 'box', x: 100, z: 500 })
    }
    const before = serializeDocument(doc)
    split(doc, crates(1, 2), 'first')
    split(doc, crates(again), 'second', 'first')
    for (const half of order) mergedInto(doc, ['quay', half])
    expect(serializeDocument(doc)).toBe(before)
  })

  it('an empty second half of the layer, merged back while the first half stands beside, leaves the layer the box of the first split', () => {
    const doc = quayOf(ROW)
    split(doc, crates(2, 3), 'first')
    const once = serializeDocument(doc)
    split(doc, [], 'second')
    mergedInto(doc, ['quay', 'second'])
    expect(serializeDocument(doc)).toBe(once)
    mergedInto(doc, ['quay', 'first'])
    expect(sheetBoxKept(layerOf(doc, 'quay'))).toBeNull()
  })

  it('with another layer of the storey beside that is no half gives the file of before, and that layer merged in instead leaves the box of the split', () => {
    const beside = (): ArchDocument => {
      const doc = quayOf(ROW)
      doc.layers = stackOf(['shore', 'quay', 'pier+', 'mast']).layers
      doc.nodes.bollard = createNode({ id: 'bollard', layerId: 'pier', kind: 'box', x: 100, z: 500 })
      return doc
    }
    const doc = beside()
    const before = serializeDocument(doc)
    split(doc, crates(2, 3))
    const kept = sheetBoxKept(layerOf(doc, 'quay'))
    mergedInto(doc, ['quay', 'half'])
    expect(serializeDocument(doc)).toBe(before)

    const other = beside()
    split(other, crates(2, 3))
    mergedInto(other, ['quay', 'pier'])
    expect(sheetBoxKept(layerOf(other, 'quay'))).toEqual(kept)
  })

  it('keeps the box of a layer whose sheet was moved or sized in between', () => {
    for (const change of [{ x: 90 }, { width: 2200 }]) {
      const doc = quayOf(ROW)
      split(doc, crates(2, 3))
      const kept = { ...sheetBoxKept(layerOf(doc, 'quay'))!, ...change }
      keepSheetBox(layerOf(doc, 'quay'), kept)
      mergedInto(doc, ['quay', 'half'])
      expect(sheetBoxKept(layerOf(doc, 'quay'))).toEqual(kept)
    }
  })
})

describe('one of the two of a split moved whole by whole steps of the grid, and then the half merged back', () => {
  /** Whether the layer keeps a box after the merge, where `moved` was moved by that many steps of the grid first. */
  function keepsBoxAfter(moved: ID, steps: Spot): boolean {
    const doc = quayOf(ROW)
    split(doc, crates(2, 3))
    const grid = doc.settings.gridSize
    moveLayer(doc, moved, { x: steps[0] * grid, z: steps[1] * grid }, true)
    const places = JSON.stringify(Object.values(doc.nodes).map((node) => node.position))
    mergedInto(doc, ['quay', 'half'])
    expect(JSON.stringify(Object.values(doc.nodes).map((node) => node.position))).toBe(places)
    expect(roomIn(shapesOn(doc, 'quay'), sheetPlaces(doc, true).layers.get('quay')!)).toBeGreaterThan(0)
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
    return sheetBoxKept(layerOf(doc, 'quay')) !== null
  }

  it('moves no shape and leaves a sheet that holds them; the layer keeps its box where the move changed what a split would write on it', () => {
    const moves: Spot[] = [[3, -2], [0, 2]]
    expect(moves.map((steps) => keepsBoxAfter('half', steps))).toEqual([true, false])
    expect(moves.map((steps) => keepsBoxAfter('quay', steps))).toEqual([false, false])
  })
})

describe('what such a split writes is what a file keeps', () => {
  /** The drawing with a zone on "quay", east of the crates. */
  function withZone(doc: ArchDocument): ArchDocument {
    doc.nodes.yard = createNode({ id: 'yard', layerId: 'quay', kind: 'zone', x: 700, z: 0 })
    return doc
  }

  /** The drawing on a grid of that step. */
  function onGrid(doc: ArchDocument, gridSize: number): ArchDocument {
    doc.settings.gridSize = gridSize
    return doc
  }

  const drawings: ReadonlyArray<readonly [what: string, doc: () => ArchDocument, goes: ID[]]> = [
    ['shapes off the grid with room for two grid lines', () => quayOf([[3.3, 1.7], [203.3, 1.7], [411.9, -2.2]]), crates(2)],
    ['shapes off the grid with room for no two grid lines', () => quayOf([[3.3, 1.7], [203.3, 1.7], [390, -2.2]]), crates(2)],
    ['shapes off the grid that stand near each other', () => quayOf([[3.3, 1.7], [203.3, 1.7], [360, -2.2]]), crates(2)],
    ['turned shapes', () => quayOf(ROW, { rotation: 33 }), crates(2, 3)],
    ['a zone that goes', () => withZone(quayOf(ROW.slice(0, 3))), ['yard']],
    ['a grid of 1', () => onGrid(quayOf(ROW), 1), crates(2, 3)],
    ['a grid of 200', () => onGrid(quayOf(ROW), 200), crates(2, 3)],
    ['shapes at the bound of the world', () => quayOf(ROW.map(([x, z]): Spot => [x + WORLD - 660, z])), crates(2, 3)],
    ['shapes at the other bound of the world', () => quayOf(ROW.map(([x, z]): Spot => [x - WORLD + 60, z])), crates(0, 1)],
  ]

  it.each(drawings)('%s: the file is read back with no sentence and to the byte, and a merge back gives the file of before', (_, made, goes) => {
    const doc = made()
    const before = serializeDocument(doc)
    split(doc, goes)
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
    mergedInto(doc, ['quay', 'half'])
    expect(serializeDocument(doc)).toBe(before)
  })

  it.each(drawings.slice(0, 6))('%s: each of the two has the box that it keeps under both choices of what a sheet fits, and holds its shapes with the margin', (_, made, goes) => {
    const doc = made()
    split(doc, goes)
    expect(standAsKept(doc)).toBe(true)
  })

  it('shapes off the grid with room for no two grid lines: the two sheets share no point', () => {
    const doc = quayOf([[3.3, 1.7], [203.3, 1.7], [390, -2.2]])
    split(doc, crates(2))
    expect(clearBetween(keptRect(doc, 'quay'), keptRect(doc, 'half'))).toBeGreaterThan(0)
  })
})

describe('500 made drawings, each with the shapes past a line of its layer split off and the half merged back', () => {
  /** Whole numbers from 0 up to a bound, the same row of them for the same seed. */
  function numbersOf(seed: number): (below: number) => number {
    let state = seed >>> 0
    return (below) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return Math.floor((state / 2 ** 32) * below)
    }
  }

  /** Three to eight crates at spots drawn by the seed, one drawing in four off the grid; some quays keep a box, some have a round sheet. */
  function wharf(pick: (below: number) => number): ArchDocument {
    const apart = pick(4) === 0 ? 7.3 : 20
    const doc = quayOf(Array.from({ length: 3 + pick(6) }, (): Spot => [(pick(60) - 30) * apart, (pick(30) - 15) * apart]))
    if (pick(8) === 0) keepSheetBox(layerOf(doc, 'quay'), { x: 0, z: 0, width: 2400 + pick(40) * 20, depth: 1600 })
    if (pick(8) === 0) keepSheetShape(layerOf(doc, 'quay'), 'circle')
    return doc
  }

  /** The crates that go: those east of a line, or south of one, or each by the toss of a coin. */
  function going(doc: ArchDocument, pick: (below: number) => number): ID[] {
    const all = Object.values(doc.nodes)
    const way = pick(5)
    if (way === 0) return all.filter(() => pick(2) === 0).map((node) => node.id)
    const axis = way < 3 ? 'x' : 'z'
    const line = all[pick(all.length)].position[axis]
    return all.filter((node) => node.position[axis] > line).map((node) => node.id)
  }

  it('lays the sheets of some side by side, leaves a band or the sheets around the shapes in the others, and gives the file of before in every one', () => {
    const counts = { split: 0, back: 0, sideBySide: 0, band: 0, apartAlready: 0, among: 0, keptBox: 0, round: 0 }
    for (let seed = 1; seed <= 500; seed += 1) {
      const pick = numbersOf(seed)
      const doc = wharf(pick)
      const before = serializeDocument(doc)
      const plan = planLayerSplit(doc, 'quay', going(doc, pick))
      if ('refusal' in plan || plan.goes.length === 0) continue
      const quay = layerOf(doc, 'quay')
      const [keptBox, round] = [sheetBoxKept(quay) !== null, quay.sheetShape === 'circle']
      applyLayerSplit(doc, plan, 'half')
      counts.split += 1
      const around = aroundOwnShapes(doc)
      const grid = doc.settings.gridSize
      const clear = clearBetween(keptRect(doc, 'quay'), keptRect(doc, 'half'))
      const gap = clearBetween(shapesOn(doc, 'quay'), shapesOn(doc, 'half'))
      if (keptBox) counts.keptBox += 1
      else if (round) counts.round += 1
      else if (gap < 0) counts.among += 1
      else if (clearBetween(around.get('quay')!, around.get('half')!) > 0) counts.apartAlready += 1
      else {
        expect(standAsKept(doc)).toBe(true)
        if (clear > 0) counts.sideBySide += 1
        else {
          counts.band += 1
          // A band only where the gap has no room for two margins and a step, and no wider than two steps less the gap (a fine line each side for a side off the grid).
          expect(gap).toBeLessThan(3 * grid)
          expect(-clear).toBeLessThan(2 * grid - gap + 0.01)
        }
      }
      expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
      mergedInto(doc, ['quay', 'half'])
      if (serializeDocument(doc) === before) counts.back += 1
    }
    expect(counts.back).toBe(counts.split)
    expect(counts).toEqual({ split: 417, back: 417, sideBySide: 79, band: 51, apartAlready: 33, among: 151, keptBox: 54, round: 49 })
  })
})
