import { describe, expect, it } from 'vitest'
import { CARD_STAYS } from '../whatIs/staysFor'
import type { CardStay } from '../whatIs/staysFor'
import { CARD_APPEARS } from './cardAppearsChoices'
import type { CardAppears } from './cardAppearsChoices'
import { CARD, CARD_SKETCH, cardPlayMs, cardSketch, cardStill } from './cardSketch'
import type { Spot } from './zoneWallSketch'

/** The sketch of a shape's card that Settings paints behind "Card of a shape": where the card stands and for how long, moment by moment. */

const PLACES = CARD_APPEARS.map(({ value }) => value)
const BY_CLOCK = CARD_STAYS.filter(({ ms }) => ms !== null).map(({ value, ms }) => [value, ms] as [CardStay, number])
const PAIRS = PLACES.flatMap((appears) => CARD_STAYS.map(({ value }) => [appears, value] as [CardAppears, CardStay]))
/** A frame of a browser, in milliseconds. */
const FRAME = 17
/** The sketch at a time of its play, in milliseconds. */
const atMs = (appears: CardAppears, stay: CardStay, ms: number) => cardSketch(appears, stay, ms / cardPlayMs(stay))
/** When the pointer has left the shape: the still moment. */
const leftAt = (stay: CardStay): number => cardStill(stay) * cardPlayMs(stay)
/** The box round each of the two shapes on the picture, the left one first: three faces a shape. */
const shapeBoxes = (appears: CardAppears, stay: CardStay) => {
  const faces = cardSketch(appears, stay, 0).faces.slice(1)
  return [faces.slice(0, 3), faces.slice(3)]
    .map((shape) => shape.flatMap((face) => face.corners))
    .map((corners) => ({ left: Math.min(...corners.map(([x]) => x)), right: Math.max(...corners.map(([x]) => x)), top: Math.min(...corners.map(([, y]) => y)), foot: Math.max(...corners.map(([, y]) => y)) }))
    .sort((a, b) => a.left - b.left)
}
type Box = ReturnType<typeof shapeBoxes>[number]
const cardBox = ([left, top]: Spot): Box => ({ left, top, right: left + CARD.width, foot: top + CARD.height })
const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.foot && b.top < a.foot
const within = ([x, y]: Spot, box: Box): boolean => x > box.left && x < box.right && y > box.top && y < box.foot

describe('the sketch of the card of a shape', () => {
  it.each(PAIRS)('%s, %s: a play ends where it began, and the drawing, the pointer and the card stay within the picture at every moment', (appears, stay) => {
    expect(cardSketch(appears, stay, 1)).toEqual(cardSketch(appears, stay, 0))
    expect(cardSketch(appears, stay, 0).card).toBeNull()
    for (let moment = 0; moment <= 1; moment += 0.01) {
      const { faces, pointer, card } = cardSketch(appears, stay, moment)
      expect(faces.map((face) => face.of)).toEqual(['floor', 'shape', 'shape', 'shape', 'shape', 'shape', 'shape'])
      for (const [x, y] of [...faces.flatMap((face) => face.corners), pointer, ...(card ? [card, [card[0] + CARD.width, card[1] + CARD.height] as Spot] : [])]) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(CARD_SKETCH.width)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(CARD_SKETCH.height)
      }
    }
  })

  it.each(PAIRS)('%s, %s: no card stands before the pointer rests on the shape; it comes a moment after', (appears, stay) => {
    const [shape] = shapeBoxes(appears, stay).slice(1)
    const comes = Array.from({ length: 200 }, (_, k) => k * 10).find((ms) => atMs(appears, stay, ms).card)!
    for (let ms = 0; ms < comes; ms += 10) expect(atMs(appears, stay, ms).card).toBeNull()
    const rested = Array.from({ length: 200 }, (_, k) => k * 10).find((ms) => atMs(appears, stay, ms).pointer.every((part, k) => part === atMs(appears, stay, ms + 10).pointer[k]))!
    expect(within(atMs(appears, stay, rested).pointer, shape)).toBe(true)
    expect(comes - rested).toBeGreaterThanOrEqual(200)
    expect(leftAt(stay)).toBeGreaterThan(comes)
  })

  it('in the corner: the card stands in the corner of the picture nearest to the shape, on neither shape', () => {
    for (const { value: stay } of CARD_STAYS) {
      const [other, shape] = shapeBoxes('corner', stay)
      const card = cardBox(atMs('corner', stay, leftAt(stay)).card!)
      expect([card.right, card.top]).toEqual([CARD_SKETCH.width - CARD.fromEdge, CARD.fromEdge])
      // The shape stands in the right and upper half of the picture: that corner is its nearest.
      expect((shape.left + shape.right) / 2).toBeGreaterThan(CARD_SKETCH.width / 2)
      expect((shape.top + shape.foot) / 2).toBeLessThan(CARD_SKETCH.height / 2)
      expect([meet(card, shape), meet(card, other)]).toEqual([false, false])
    }
  })

  it('beside the shape: the card stands right of and below the tip of the pointer that rests on the shape, on neither shape; the two places are plainly two', () => {
    for (const { value: stay } of CARD_STAYS) {
      const [other, shape] = shapeBoxes('beside', stay)
      const rests = atMs('beside', stay, leftAt(stay) - 400).pointer
      const card = cardBox(atMs('beside', stay, leftAt(stay)).card!)
      expect(within(rests, shape)).toBe(true)
      expect(card.left).toBeGreaterThan(rests[0])
      expect(card.top).toBeGreaterThan(rests[1])
      expect(card.left - rests[0]).toBeLessThan(12)
      expect([meet(card, shape), meet(card, other)]).toEqual([false, false])
      expect(meet(card, cardBox(atMs('corner', stay, leftAt(stay)).card!))).toBe(false)
    }
  })

  it.each(PLACES)('%s: at the still moment the pointer is just off the shape, on the bare floor, and the card stands at its place', (appears) => {
    for (const { value: stay } of CARD_STAYS) {
      const { pointer, card } = cardSketch(appears, stay, cardStill(stay))
      const [other, shape] = shapeBoxes(appears, stay)
      expect([within(pointer, shape), within(pointer, other), within(pointer, cardBox(card!))]).toEqual([false, false, false])
      expect(Math.max(shape.left - pointer[0], pointer[0] - shape.right, shape.top - pointer[1], pointer[1] - shape.foot)).toBeLessThan(6)
      expect(card).toEqual(atMs(appears, stay, leftAt(stay) - 400).card)
    }
  })

  it.each(BY_CLOCK)('%s: the card is there a frame before %i milliseconds have passed since the pointer left the shape, and gone a frame after; then the pointer goes back', (stay, ms) => {
    for (const appears of PLACES) {
      expect(atMs(appears, stay, leftAt(stay) + ms - FRAME).card).toEqual(atMs(appears, stay, leftAt(stay)).card)
      expect(atMs(appears, stay, leftAt(stay) + ms + FRAME).card).toBeNull()
      // While it is counted the pointer rests where it left to.
      expect(atMs(appears, stay, leftAt(stay) + ms - FRAME).pointer).toEqual(atMs(appears, stay, leftAt(stay)).pointer)
      expect(cardPlayMs(stay)).toBeGreaterThan(leftAt(stay) + ms + 500)
    }
  })

  it('the four times by the clock are those that the row offers, and each play is that much longer', () => {
    expect(BY_CLOCK.map(([, ms]) => ms)).toEqual([500, 1000, 2000, 5000])
    expect(BY_CLOCK.map(([stay, ms]) => cardPlayMs(stay) - ms)).toEqual(BY_CLOCK.map(() => cardPlayMs('half') - 500))
  })

  it.each(PLACES)('until I move on, %s: the card stands, as long as the longest time, while the pointer rests on the bare floor, and goes at the moment the pointer is on the other shape, whose card comes in its place', (appears) => {
    const stay: CardStay = 'untilMovedOn'
    const [other, shape] = shapeBoxes(appears, stay)
    const first = atMs(appears, stay, leftAt(stay)).card
    const longest = Math.max(...BY_CLOCK.map(([, ms]) => ms))
    for (let ms = 0; ms <= longest; ms += 100) {
      expect(atMs(appears, stay, leftAt(stay) + ms).card).toEqual(first)
      expect(atMs(appears, stay, leftAt(stay) + ms).pointer).toEqual(atMs(appears, stay, leftAt(stay)).pointer)
    }
    // From then the pointer moves; the first frame at which it rests again it is on the other shape.
    const times = Array.from({ length: 400 }, (_, k) => leftAt(stay) + longest + k * 10)
    const there = times.find((ms) => atMs(appears, stay, ms).pointer.every((part, k) => part === atMs(appears, stay, ms + 10).pointer[k]) && ms > leftAt(stay) + longest + 50)!
    expect(within(atMs(appears, stay, there).pointer, other)).toBe(true)
    expect(atMs(appears, stay, there - FRAME).card).toEqual(first)
    const second = atMs(appears, stay, there).card!
    expect(second).not.toEqual(first)
    expect([meet(cardBox(second), shape), meet(cardBox(second), other)]).toEqual([false, false])
    expect(atMs(appears, stay, cardPlayMs(stay) - FRAME).card).toBeNull()
  })
})
