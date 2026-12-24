import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { arcShare, namePlaces, titleBeginsAt, titleCorners } from './nameRules'
import type { NameAsk, Pt } from './nameRules'
import { roomBeforeMark, roomInZone } from './titleMark'

/*
 * The readable title of a zone with round corners: in its own corner it begins past the arc at the row where
 * it stands, in its north-east corner it ends before the arc there, and the line under it and the break before
 * a mark have the room between the two arcs. A zone that draws no round corner is asked as before.
 */

/** A zone seen 300 x 200 px with its north-west corner at (100, 50), and its title of 80 x 16 px. */
const SEEN: Box = { x: 100, y: 50, width: 300, height: 200 }
const FLAT: Pt[] = [
  { x: 100, y: 50 },
  { x: 400, y: 50 },
  { x: 400, y: 250 },
  { x: 100, y: 250 },
]
/** The same zone turned in 3D: its north edge runs down the screen to the east. */
const TURNED: Pt[] = [
  { x: 100, y: 50 },
  { x: 400, y: 110 },
  { x: 340, y: 260 },
  { x: 40, y: 200 },
]
const title = (more: Partial<NameAsk> = {}): NameAsk => ({ id: 'zone', width: 80, height: 16, lies: 'corner', shape: SEEN, corners: FLAT, ...more })
const boxAt = (ask: NameAsk, place: string): Box | undefined => namePlaces(ask).find((one) => one.place === place)?.box

describe('the share of its north edge that the arc of a zone takes at the row of a readable title', () => {
  it('is nothing for a zone that draws no round corner, and for a corner that ends above the row', () => {
    expect(arcShare(undefined, 600, 0.5)).toBe(0)
    expect(arcShare(0, 600, 0.5)).toBe(0)
    // The row begins 3 px under the edge: 6 units at half a pixel a unit.
    expect(arcShare(6, 600, 0.5)).toBe(0)
    // The corner that a zone has by itself: its readable title begins where that of a zone with no radius begins.
    expect(arcShare(14, 600, 0.5)).toBe(0)
    expect(arcShare(15, 600, 0.5)).toBeGreaterThan(0)
  })

  it('is what the arc takes at the depth of the row over the width of the zone: 151.4 of 600 for a radius of 200 at half a pixel a unit', () => {
    expect(arcShare(200, 600, 0.5) * 600).toBeCloseTo(200 - Math.sqrt(6 * 394), 9)
    expect(arcShare(200, 600, 0.5) * 600).toBeCloseTo(151.4, 1)
    // Seen larger, the row lies nearer the edge in units of the zone, where the arc lies further in.
    expect(arcShare(200, 600, 2)).toBeGreaterThan(arcShare(200, 600, 0.5))
  })

  it.each<[string, number | undefined, number, number]>([
    ['a zone of no width', 200, 0, 0.5],
    ['a width that is no number', 200, Number.NaN, 0.5],
    ['a stage of no size', 200, 600, 0],
    ['a size of the stage that is no number', 200, 600, Number.NaN],
    ['a radius of the least number', 5e-324, 600, 0.5],
    ['a radius wider than the zone', 50_000, 1, 0.01],
  ])('is a share from nothing to a half for %s', (_what, radius, wide, pixelsPerUnit) => {
    const share = arcShare(radius, wide, pixelsPerUnit)
    expect(share).toBeGreaterThanOrEqual(0)
    expect(share).toBeLessThanOrEqual(0.5)
  })
})

describe('where the readable title of a zone with round corners stands', () => {
  it('stands where it stood for a zone that takes no share of its edge', () => {
    expect(namePlaces(title({ arc: 0 }))).toEqual(namePlaces(title()))
    expect(namePlaces(title({ arc: 0, picture: 22 }))).toEqual(namePlaces(title({ picture: 22 })))
    expect(titleCorners(FLAT)).toEqual([FLAT[0], FLAT[1]])
    expect(roomInZone(FLAT, 22, 0)).toBe(roomInZone(FLAT, 22))
  })

  it('begins a quarter of the edge further east in its own corner, and ends as much before the north-east corner', () => {
    const [plain, round] = [title(), title({ arc: 0.25 })]
    expect(boxAt(round, 'corner')).toEqual({ ...boxAt(plain, 'corner')!, x: boxAt(plain, 'corner')!.x + 75 })
    expect(boxAt(round, 'north-east')).toEqual({ ...boxAt(plain, 'north-east')!, x: boxAt(plain, 'north-east')!.x - 75 })
  })

  it('stays where it stood above the zone and in its south-west corner', () => {
    const [plain, round] = [title(), title({ arc: 0.25 })]
    expect(boxAt(round, 'above')).toEqual(boxAt(plain, 'above'))
    expect(boxAt(round, 'south-west')).toEqual(boxAt(plain, 'south-west'))
  })

  it('moves along the north edge as it is seen in 3D: east and down the screen with it', () => {
    const [plain, round] = [title({ corners: TURNED }), title({ corners: TURNED, arc: 0.25 })]
    expect(titleCorners(TURNED, 0.25)).toEqual([
      { x: 175, y: 65 },
      { x: 325, y: 95 },
    ])
    expect(boxAt(round, 'corner')).toEqual({ ...boxAt(plain, 'corner')!, x: boxAt(plain, 'corner')!.x + 75, y: boxAt(plain, 'corner')!.y + 15 })
    expect(boxAt(round, 'north-east')).toEqual({ ...boxAt(plain, 'north-east')!, x: boxAt(plain, 'north-east')!.x - 75, y: boxAt(plain, 'north-east')!.y - 15 })
  })

  it('begins at the later of the end of a picture before it and the arc: the arc is counted once', () => {
    const round: Pt = { x: 175, y: 50 }
    expect(titleBeginsAt(FLAT[0], 0, round) - titleBeginsAt(FLAT[0])).toBe(75)
    expect(titleBeginsAt(FLAT[0], 40, round)).toBe(titleBeginsAt(FLAT[0], 0, round))
    expect(titleBeginsAt(FLAT[0], 120, round)).toBe(titleBeginsAt(FLAT[0], 120))
  })

  it('leaves the line under the title the room between the two arcs, and the title the room from the arc to a mark', () => {
    expect(roomInZone(FLAT, 0, 0.25)).toBe(roomInZone(FLAT) - 150)
    const mark = { box: { x: 370, y: 53, width: 20, height: 20 }, drawn: { width: 280, height: 16 } }
    const [plain, round] = [title({ width: 280, mark }), title({ width: 280, mark, arc: 0.25 })]
    expect(roomBeforeMark(round)).toBe(roomBeforeMark(plain) - 75)
  })
})
