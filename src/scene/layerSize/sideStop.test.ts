import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { footprintUnion } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { keepSheetBox } from '../../model/layerSheet'
import { keptSheetMargin, sheetPlaces } from '../../model/sheetPlace'
import type { ArchDocument } from '../../model/types'
import { EXTENT, WORLD } from '../../model/validate'
import { SIDES } from './sides'
import type { Side } from './sides'
import { boxToWrite, holdSide, holdSideOf, sheetAtShapes, sideDragged } from './sideStop'

/** A drawing with two shapes on its ground layer and an upper layer with none. */
function drawing(gridSize = 20): ArchDocument {
  const doc = createDocument('test')
  doc.settings.gridSize = gridSize
  doc.layers[0].id = doc.groundLayerId = 'l_ground'
  doc.layers.push(createLayer('Upper', 1, 'l_upper'))
  doc.nodes.a = createNode({ id: 'a', layerId: 'l_ground', x: -300, z: -100 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'l_ground', x: 500, z: 260 })
  return doc
}

/** The sheet of a layer as the model draws it, each sheet to its own shapes. */
function drawn(doc: ArchDocument, layerId: string): Rect2 {
  return sheetPlaces(doc, true).layers.get(layerId)!
}

/** The hold of a side of a layer of that drawing, as a press finds it. */
function held(doc: ArchDocument, layerId: string, side: Side) {
  return holdSide(drawn(doc, layerId), side, sheetAtShapes(doc, layerId), doc.settings.gridSize)!
}

const FAR_IN = -900_000
const FAR_OUT = 900_000

describe('the stop of a side', () => {
  it.each(SIDES)('is the footprints of the layer plus the margin, on the grid (%s)', (side) => {
    const doc = drawing()
    const shapes = footprintUnion([doc.nodes.a, doc.nodes.b])!
    const margin = keptSheetMargin(doc.settings.gridSize)
    const low = side.startsWith('min')
    const least = low ? Math.floor((shapes[side] - margin) / 20) * 20 : Math.ceil((shapes[side] + margin) / 20) * 20
    const hold = held(doc, 'l_ground', side)
    expect(hold.stop).toBe(least)
    // Pulled far past the stop, the side stands at it: the box that is written is drawn as written.
    const { rect, past } = sideDragged(hold, low ? -FAR_IN : FAR_IN, 20)
    expect(rect[side]).toBe(least)
    expect(past).toBeGreaterThan(0)
    keepSheetBox(doc.layers[0], boxToWrite(rect)!)
    expect(drawn(doc, 'l_ground')).toEqual(rect)
  })

  it('takes a sheet that is worked out nearer to its shapes than a kept one may be out to where a kept one is drawn', () => {
    const doc = drawing(500)
    const hold = held(doc, 'l_ground', 'maxX')
    expect(hold.from).toEqual(sheetAtShapes(doc, 'l_ground'))
    expect([hold.pressed, hold.stop]).toEqual([1000, 1500])
    // A pull of a step outward lands the side on the nearest line that a kept sheet may stand on; a pull inward carries it nowhere.
    expect(sideDragged(hold, 600, 500)).toEqual({ rect: hold.from, moved: true, past: 0 })
    expect(sideDragged(hold, 1100, 500).rect.maxX).toBe(2000)
    expect(sideDragged(hold, 200, 500).moved).toBe(false)
    expect(sideDragged(hold, -600, 500)).toEqual({ rect: hold.from, moved: false, past: 1100 })
  })

  it('leaves the other three sides where they stood', () => {
    const doc = drawing()
    const before = drawn(doc, 'l_ground')
    const { rect } = sideDragged(held(doc, 'l_ground', 'maxX'), 100, 20)
    expect(rect).toEqual({ ...before, maxX: before.maxX + 100 })
  })

  it('moves the side in steps of the grid and says nothing past the stop while it is clear of it', () => {
    const hold = held(drawing(), 'l_ground', 'maxZ')
    expect(sideDragged(hold, 9, 20).rect.maxZ).toBe(hold.from.maxZ)
    expect(sideDragged(hold, 31, 20)).toEqual({ rect: { ...hold.from, maxZ: hold.from.maxZ + 40 }, moved: true, past: 0 })
    expect(sideDragged(hold, 9, 20).moved).toBe(false)
  })

  it('keeps a least size for a layer with no shape', () => {
    const doc = drawing()
    expect(sheetAtShapes(doc, 'l_upper')).toBeNull()
    keepSheetBox(doc.layers[1], { x: 0, z: 0, width: 1000, depth: 1000 })
    const before = drawn(doc, 'l_upper')
    const narrow = sideDragged(held(doc, 'l_upper', 'maxX'), FAR_IN, 20).rect
    expect(narrow.maxX - narrow.minX).toBe(320)
    const shallow = sideDragged(held(doc, 'l_upper', 'minZ'), FAR_OUT, 20).rect
    expect(shallow.maxZ - shallow.minZ).toBe(200)
    expect(shallow.maxZ).toBe(before.maxZ)
  })

  it('never pushes a side out by a pull inward: a sheet that is smaller than the least stays as small', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[1], { x: 0, z: 0, width: 40, depth: 40 })
    const hold = held(doc, 'l_upper', 'maxX')
    expect(sideDragged(hold, FAR_IN, 20)).toMatchObject({ rect: hold.from, moved: false })
  })
})

describe('the numbers that a drag of a side writes', () => {
  /** Whole, finite and inside the bounds that a file holds for the four. */
  function sayable(rect: Rect2): void {
    const box = boxToWrite(rect)!
    for (const value of Object.values(box)) expect(Number.isInteger(value)).toBe(true)
    expect(box.width).toBeGreaterThanOrEqual(1)
    expect(box.width).toBeLessThanOrEqual(EXTENT)
    expect(box.depth).toBeGreaterThanOrEqual(1)
    expect(box.depth).toBeLessThanOrEqual(EXTENT)
    expect(Math.abs(box.x)).toBeLessThanOrEqual(WORLD)
    expect(Math.abs(box.z)).toBeLessThanOrEqual(WORLD)
  }

  it.each(SIDES)('are whole and inside the bounds after a pull of 900,000 units outward (%s)', (side) => {
    const doc = drawing()
    const { rect } = sideDragged(held(doc, 'l_ground', side), side.startsWith('min') ? -FAR_OUT : FAR_OUT, 20)
    sayable(rect)
    const along = side.endsWith('X') ? rect.maxX - rect.minX : rect.maxZ - rect.minZ
    expect(along).toBe(EXTENT)
  })

  it.each([500, 12.5, 7, 1])('are whole on a grid of %s, at the stop and away from it', (grid) => {
    const doc = drawing(grid)
    for (const side of SIDES) {
      const hold = held(doc, 'l_ground', side)
      const out = side.startsWith('min') ? -1 : 1
      for (const travel of [FAR_IN * out, -grid * out, grid * out, 3 * grid * out, 0.4]) {
        const { rect } = sideDragged(hold, travel, grid)
        sayable(rect)
        // No shape is left outside: the sheet that is drawn from the written box is the written box.
        keepSheetBox(doc.layers[0], boxToWrite(rect)!)
        expect(drawn(doc, 'l_ground')).toEqual(rect)
        keepSheetBox(doc.layers[0], null)
      }
    }
  })

  it('at a grid of 500 one shape holds its sheet at 2,000 by 2,000: a side stops a step of the grid from the shape', () => {
    const doc = drawing(500)
    delete doc.nodes.b
    doc.nodes.a = createNode({ id: 'a', layerId: 'l_ground', x: 0, z: 0 })
    keepSheetBox(doc.layers[0], { x: 0, z: 0, width: 1000, depth: 800 })
    const hold = held(doc, 'l_ground', 'maxX')
    expect(hold.from).toEqual({ minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 })
    expect(sideDragged(hold, FAR_IN, 500).rect).toEqual(hold.from)
  })

  it('makes a sheet whole that a file said in halves, each side outward', () => {
    const doc = drawing()
    keepSheetBox(doc.layers[1], { x: 0.25, z: 0, width: 800.5, depth: 601 })
    const hold = held(doc, 'l_upper', 'maxX')
    expect(hold.from).toEqual({ minX: -400, maxX: 402, minZ: -301, maxZ: 301 })
    sayable(sideDragged(hold, 60, 20).rect)
  })

  it('writes no box for a sheet that a file cannot say', () => {
    expect(boxToWrite({ minX: 0, maxX: EXTENT + 2, minZ: 0, maxZ: 100 })).toBeNull()
    expect(boxToWrite({ minX: WORLD, maxX: WORLD + 4, minZ: 0, maxZ: 100 })).toBeNull()
    expect(boxToWrite({ minX: 0, maxX: 101, minZ: 0, maxZ: 100 })).toBeNull()
    expect(boxToWrite({ minX: 0, maxX: Number.NaN, minZ: 0, maxZ: 100 })).toBeNull()
    expect(boxToWrite({ minX: 0, maxX: Number.POSITIVE_INFINITY, minZ: 0, maxZ: 100 })).toBeNull()
    expect(boxToWrite({ minX: 0, maxX: 100, minZ: 0, maxZ: 0 })).toBeNull()
  })

  it('holds no side of a sheet whose shapes lie further apart than a file can say', () => {
    const doc = drawing()
    doc.nodes.b = createNode({ id: 'b', layerId: 'l_ground', x: 400_000, z: 260 })
    expect(holdSide(drawn(doc, 'l_ground'), 'maxX', sheetAtShapes(doc, 'l_ground'), 20)).toBeNull()
    // Across the other way the same sheet cannot be said either: no side of it is held.
    expect(holdSide(drawn(doc, 'l_ground'), 'maxZ', sheetAtShapes(doc, 'l_ground'), 20)).toBeNull()
  })
})

describe('the stop of a side of a sheet with an outline of its own', () => {
  /** The drawing with a round ground sheet. */
  function round(): ArchDocument {
    const doc = drawing()
    doc.layers[0].sheetShape = 'circle'
    return doc
  }

  /** The sheet of the ground layer as the model draws it once the layer keeps that box. */
  function keeping(doc: ArchDocument, rect: Rect2): Rect2 {
    const kept = structuredClone(doc)
    keepSheetBox(kept.layers[0], { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2, width: rect.maxX - rect.minX, depth: rect.maxZ - rect.minZ })
    return drawn(kept, 'l_ground')
  }

  it.each(SIDES)('is the nearest that the side comes while the outline in the box still holds the shapes (%s)', (side) => {
    const doc = round()
    const hold = holdSideOf(doc, 'l_ground', drawn(doc, 'l_ground'), side)!
    const out = side === 'maxX' || side === 'maxZ' ? 1 : -1
    // At the stop the sheet that is written is the sheet that is drawn; one unit nearer the model draws a larger one.
    const atStop = { ...hold.from, [side]: hold.stop }
    expect(keeping(doc, atStop)).toEqual(atStop)
    const nearer = { ...hold.from, [side]: hold.stop - out }
    expect(keeping(doc, nearer)).not.toEqual(nearer)
    expect(out * (hold.from[side] - hold.stop)).toBeGreaterThanOrEqual(0)
  })

  it('lets a pull far inward bring the side to that stop and no nearer', () => {
    const doc = round()
    const hold = holdSideOf(doc, 'l_ground', drawn(doc, 'l_ground'), 'maxX')!
    const { rect } = sideDragged(hold, FAR_IN, 20)
    expect(rect.maxX - hold.stop).toBeGreaterThanOrEqual(0)
    expect(rect.maxX - hold.stop).toBeLessThanOrEqual(1)
    expect(keeping(doc, rect)).toEqual(rect)
  })

  it('comes nearer to the shapes on a sheet that a hand made deeper than on the least sheet around them', () => {
    const doc = round()
    const least = drawn(doc, 'l_ground')
    const deeper = keeping(doc, { ...least, minZ: least.minZ - 2000, maxZ: least.maxZ + 2000 })
    const kept = structuredClone(doc)
    keepSheetBox(kept.layers[0], { x: (deeper.minX + deeper.maxX) / 2, z: (deeper.minZ + deeper.maxZ) / 2, width: deeper.maxX - deeper.minX, depth: deeper.maxZ - deeper.minZ })
    expect(holdSideOf(kept, 'l_ground', deeper, 'maxX')!.stop).toBeLessThan(holdSideOf(doc, 'l_ground', least, 'maxX')!.stop)
  })

  it.each(SIDES)('is the stop of the box for a square sheet, as it was (%s)', (side) => {
    const doc = drawing()
    expect(holdSideOf(doc, 'l_ground', drawn(doc, 'l_ground'), side)).toEqual(held(doc, 'l_ground', side))
  })
})
