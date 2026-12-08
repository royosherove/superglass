import { describe, expect, it } from 'vitest'
import type { Box } from '../kit/placement'
import { CLEAR_OF_NEXT, placeOrder } from './placeOrder'
import type { Around, Point } from './placeOrder'

/** The pointer, and a card of 300 x 100 at its four places in their fixed order: right below, left below, right above, left above; 12 px off. */
const POINTER = { x: 500, y: 400 }
const PLACES: Box[] = [
  { left: 512, top: 412, width: 300, height: 100 },
  { left: 188, top: 412, width: 300, height: 100 },
  { left: 512, top: 288, width: 300, height: 100 },
  { left: 188, top: 288, width: 300, height: 100 },
]
const NOTHING: Around = { ends: [] }

describe('the order of a connector’s card’s four places', () => {
  it('is the fixed order where nothing stands round the pointer and the hand came from nowhere', () => {
    expect(placeOrder(PLACES, POINTER, null, NOTHING)).toEqual([0, 1, 2, 3])
  })

  it('among equals takes the side the hand came from, so that what lies ahead stays free', () => {
    expect(placeOrder(PLACES, POINTER, { x: 460, y: 370 }, NOTHING)).toEqual([3, 1, 2, 0])
    expect(placeOrder(PLACES, POINTER, { x: 460, y: 400 }, NOTHING)).toEqual([1, 3, 0, 2])
  })

  it('counts an end shape before the side the hand came from', () => {
    // The hand came from left above, where the one end shape lies: left above comes last all the same.
    const around = { ends: [{ left: 200, top: 300, width: 200, height: 60 }] }
    expect(placeOrder(PLACES, POINTER, { x: 460, y: 370 }, around)).toEqual([1, 2, 0, 3])
  })

  it('where no place is free of the two end shapes, takes the place that lies on fewer of them', () => {
    const ends = [{ left: 100, top: 300, width: 800, height: 200 }, { left: 520, top: 420, width: 300, height: 60 }]
    // Every place lies on the first end. Right below lies on the second too: it comes last, first though it is in the fixed order.
    expect(placeOrder(PLACES, POINTER, null, { ends })).toEqual([1, 2, 3, 0])
  })
})

/** How far from the pointer a line or a shape is something a hand could press next, as a person would measure it on the page. */
const A_HAND_REACHES = 40
type Size = Pick<Box, 'width' | 'height'>
/** A card of `size` at its four places round `pointer`, `from` it each way, in their fixed order: as the place rule hands them to the order (src/ui/whatIs/place.ts). */
const fourPlaces = (pointer: Point, { width, height }: Size, from: number): Box[] => [
  { left: pointer.x + from, top: pointer.y + from, width, height },
  { left: pointer.x - from - width, top: pointer.y + from, width, height },
  { left: pointer.x + from, top: pointer.y - from - height, width, height },
  { left: pointer.x - from - width, top: pointer.y - from - height, width, height },
]
/** How far the point of `box` that is nearest to `from` is from it. */
function nearestOf(box: Box, from: Point): number {
  const within = (low: number, high: number, at: number): number => Math.min(high, Math.max(low, at))
  return Math.hypot(within(box.left, box.left + box.width, from.x) - from.x, within(box.top, box.top + box.height, from.y) - from.y)
}
/**
 * Every size a card could have. Measured on the page, a connector's card is 324 px wide and 84 to 133 px high
 * while building, and wider for an audience (432 px at 1280 x 720): the smallest and the largest of those, and,
 * generated, every size from one pixel to a whole window of 1920 x 1080 in steps of 97 and 61 px.
 */
const MEASURED: Size[] = [
  { width: 324, height: 84 },
  { width: 324, height: 133 },
  { width: 432, height: 84 },
  { width: 432, height: 432 },
]
/** From one pixel on in steps of `step`, and `most` itself. */
const upTo = (step: number, most: number): number[] => [...Array.from({ length: Math.floor(most / step) + 1 }, (_, i) => 1 + i * step), most]
const GENERATED: Size[] = upTo(97, 1920).flatMap((width) => upTo(61, 1080).map((height) => ({ width, height })))
const POINTERS: Point[] = [POINTER, { x: 53.5, y: 81.25 }, { x: 1911, y: 1071 }]

describe('how far a connector’s card stands from the pointer', () => {
  it('leaves no point of any of its four places within the reach of a hand, whatever the card’s size: the order has nothing a hand could press next to count', () => {
    const places = POINTERS.flatMap((pointer) => [...MEASURED, ...GENERATED].flatMap((size) => fourPlaces(pointer, size, CLEAR_OF_NEXT).map((place) => ({ pointer, place }))))

    expect(places.length).toBeGreaterThan(4000)
    expect(places.filter(({ pointer, place }) => nearestOf(place, pointer) <= A_HAND_REACHES)).toEqual([])
  })

  it('is the least such distance: one pixel nearer, a corner of each place is within reach', () => {
    const nearer = fourPlaces(POINTER, MEASURED[0], CLEAR_OF_NEXT - 1)

    expect(nearer.map((place) => nearestOf(place, POINTER) <= A_HAND_REACHES)).toEqual([true, true, true, true])
  })
})
