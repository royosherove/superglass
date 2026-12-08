import { describe, expect, it } from 'vitest'
import type { Box } from '../kit/placement'
import { boxesOverlap } from '../kit/placement'
import { BESIDE, placeOffers, standsFree } from './place'
import type { Room, Stand } from './place'

const STAGE: Box = { left: 50, top: 80, width: 930, height: 610 }
const COLUMN = { width: 110, height: 200 }
const ROW = { width: 500, height: 30 }
const BLOCK = { width: 224, height: 98 }
const SIZES = { column: COLUMN, row: ROW, block: BLOCK }

/** A shape 80 px square whose own things reach 20 px to each side and over it, and 60 px under it. */
function roomAt(left: number, top: number, taken: Box[] = [], stage: Box = STAGE): Room {
  const shape: Box = { left, top, width: 80, height: 80 }
  return { stage, shape, reach: { right: left + 100, left: left - 20, top: top - 20, bottom: top + 140 }, taken: [shape, ...taken] }
}

describe('where the offers stand', () => {
  it('is a column at the right, level with the shape\'s top, where that is free', () => {
    expect(placeOffers(roomAt(400, 300), SIZES)).toEqual({ form: 'column', left: 500 + BESIDE, top: 300 })
  })

  it('stands on whole pixels, wherever the shape is drawn', () => {
    expect(placeOffers(roomAt(400.4, 300.6), SIZES)).toEqual({ form: 'column', left: 508, top: 301 })
  })

  it('begins under what stands at the shape\'s upper right: the highest free place', () => {
    const handle: Box = { left: 500, top: 250, width: 180, height: 70 }
    expect(placeOffers(roomAt(400, 300, [handle]), SIZES)).toEqual({ form: 'column', left: 508, top: 320 })
  })

  it('is a column at the left where the right is taken or outside the stage', () => {
    const neighbour: Box = { left: 520, top: 280, width: 90, height: 300 }
    expect(placeOffers(roomAt(400, 300, [neighbour]), SIZES)).toEqual({ form: 'column', left: 380 - BESIDE - COLUMN.width, top: 300 })
    expect(placeOffers(roomAt(880, 300), SIZES)).toEqual({ form: 'column', left: 860 - BESIDE - COLUMN.width, top: 300 })
  })

  it('is a row under everything that stands under the shape where both sides are taken', () => {
    const right: Box = { left: 520, top: 200, width: 90, height: 240 }
    const left: Box = { left: 280, top: 200, width: 90, height: 240 }
    expect(placeOffers(roomAt(400, 300, [right, left]), SIZES)).toEqual({ form: 'row', left: 190, top: 440 + BESIDE })
  })

  it('is a row beside the shape\'s middle where something stands under the shape at one side', () => {
    const under: Box = { left: 150, top: 430, width: 250, height: 100 }
    // Clear of what stands there by the air kept beside everything, on the grid of whole steps.
    expect(placeOffers(roomAt(400, 300, [{ left: 520, top: 200, width: 90, height: 240 }, { left: 280, top: 200, width: 90, height: 240 }, under]), SIZES)).toEqual({ form: 'row', left: 408, top: 448 })
  })

  it('is a block of two abreast under the shape where a shape at its right and one under it leave no column and no row', () => {
    // The checker's case, 3D at 1280 x 720: a neighbour at the right with its name, the new item at the lower left, the stage's bars at its foot.
    const stage: Box = { left: 52, top: 80, width: 932, height: 614 }
    const shape: Box = { left: 470, top: 353, width: 93, height: 65 }
    const taken: Box[] = [shape, { left: 571, top: 393, width: 109, height: 70 }, { left: 612, top: 466, width: 28, height: 16 }, { left: 316, top: 437, width: 131, height: 108 }, { left: 640, top: 644, width: 68, height: 38 }, { left: 445, top: 644, width: 146, height: 38 }]
    const room: Room = { stage, shape, reach: { right: 585, left: 380, top: 345, bottom: 476 }, taken }
    expect(placeOffers(room, { column: { width: 111, height: 166 }, row: { width: 590, height: 30 }, block: { width: 226, height: 98 } })).toEqual({ form: 'block', left: 456, top: 484 })
  })

  it('is the nearest free place, here a column over the shape, where shapes stand at both its sides and under it', () => {
    const right: Box = { left: 520, top: 200, width: 90, height: 290 }
    const left: Box = { left: 280, top: 200, width: 90, height: 440 }
    const under: Box = { left: 300, top: 445, width: 200, height: 200 }
    expect(placeOffers(roomAt(400, 300, [right, left, under]), { column: { width: 110, height: 98 }, row: ROW, block: BLOCK })).toEqual({ form: 'column', left: 382, top: 174 })
  })

  it('never stands from under the shape\'s middle: a row or a block that is free only further aside is not taken', () => {
    const wall: Box = { left: 0, top: 430, width: 480, height: 200 }
    const other: Box = { left: 500, top: 430, width: 600, height: 200 }
    const stand = placeOffers(roomAt(400, 300, [{ left: 520, top: 200, width: 90, height: 240 }, { left: 280, top: 200, width: 90, height: 240 }, wall, other]), SIZES)
    // Over its neighbours, the nearest free place: nothing under the shape is taken from its side.
    expect(stand).toEqual({ form: 'row', left: 186, top: 170 })
  })

  it('is a column further up, its foot at the stage\'s foot, for a shape low on the stage', () => {
    expect(placeOffers(roomAt(400, 600), SIZES)).toEqual({ form: 'column', left: 508, top: 490 })
    // In the stage's lower right corner: at the left.
    expect(placeOffers(roomAt(880, 600), SIZES)).toEqual({ form: 'column', left: 860 - BESIDE - COLUMN.width, top: 490 })
  })

  it('is a row over everything that stands over the shape where a low shape has no room for a column at either side', () => {
    const right: Box = { left: 520, top: 590, width: 90, height: 100 }
    const left: Box = { left: 280, top: 590, width: 90, height: 100 }
    const overRight: Box = { left: 560, top: 350, width: 100, height: 100 }
    const overLeft: Box = { left: 220, top: 350, width: 100, height: 100 }
    expect(placeOffers(roomAt(400, 600, [right, left, overRight, overLeft]), SIZES)).toEqual({ form: 'row', left: 190, top: 580 - BESIDE - ROW.height })
  })

  it('is the nearest free place of the stage where nothing beside, under or over the shape is free', () => {
    const round: Box = { left: 200, top: 400, width: 480, height: 290 }
    const room = roomAt(400, 600, [round])
    const stand = placeOffers(room, SIZES)!
    expect(stand).toEqual({ form: 'row', left: 186, top: 366 })
    expect(standsFree(stand, room, SIZES)).toBe(true)
  })

  it('is nowhere on a full stage: no offer lies on what is taken or outside the stage', () => {
    const everything: Box = { left: 0, top: 0, width: 2000, height: 2000 }
    expect(placeOffers(roomAt(400, 300, [everything]), SIZES)).toBeNull()
  })
})

describe('a shape at every ninth of the stage', () => {
  const boxOf = (stand: Stand): Box => ({ left: stand.left, top: stand.top, ...SIZES[stand.form] })
  const NINTHS = [1 / 6, 1 / 2, 5 / 6]

  for (const stage of [STAGE, { left: 50, top: 80, width: 1570, height: 970 }]) {
    for (const across of NINTHS) {
      for (const down of NINTHS) {
        const left = Math.round(stage.left + stage.width * across - 40)
        const top = Math.round(stage.top + stage.height * down - 40)
        // Crowded: a neighbour with its name at each side of the shape, one under it and the stage's bar at its foot.
        const crowd: Box[] = [
          { left: left + 130, top: top - 10, width: 100, height: 150 },
          { left: left - 150, top: top - 10, width: 100, height: 150 },
          { left: left - 10, top: top + 150, width: 100, height: 150 },
          { left: stage.left + stage.width / 2 - 75, top: stage.top + stage.height - 46, width: 150, height: 38 },
        ]
        for (const [how, taken] of [['alone', []], ['among others', crowd]] as const) {
          it(`${stage.width} x ${stage.height}, ${how}, at ${left},${top}: the offers stand whole in the stage, on nothing that is taken`, () => {
            const room = roomAt(left, top, [...taken], stage)
            const stand = placeOffers(room, SIZES)
            expect(stand).not.toBeNull()
            const box = boxOf(stand!)
            expect([box.left >= stage.left, box.top >= stage.top, box.left + box.width <= stage.left + stage.width, box.top + box.height <= stage.top + stage.height]).toEqual([true, true, true, true])
            expect(room.taken.filter((one) => boxesOverlap(box, one))).toEqual([])
            // Never on the shape or its own things.
            expect(boxesOverlap(box, { left: room.reach.left, top: room.reach.top, width: room.reach.right - room.reach.left, height: room.reach.bottom - room.reach.top })).toBe(false)
          })
        }
      }
    }
  }
})

describe('a place the offers stand at', () => {
  const room = roomAt(400, 300)
  const stand: Stand = { form: 'row', left: 190, top: 448 }

  it('stays free while it lies in the stage and on nothing that is taken', () => {
    expect(standsFree(stand, room, SIZES)).toBe(true)
  })

  it('is free no longer once something is drawn on it, or beside a row within the air it keeps', () => {
    expect(standsFree(stand, roomAt(400, 300, [{ left: 300, top: 460, width: 40, height: 10 }]), SIZES)).toBe(false)
    expect(standsFree(stand, roomAt(400, 300, [{ left: 692, top: 440, width: 40, height: 40 }]), SIZES)).toBe(false)
    expect(standsFree({ ...stand, top: 680 }, room, SIZES)).toBe(false)
  })
})
