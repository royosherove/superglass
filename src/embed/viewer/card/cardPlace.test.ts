import { describe, expect, it } from 'vitest'
import { CARD_WIDTH, cornerFor, FROM_EDGE, LEAST_FRAME, roomForACard, UNDER_THE_BAR } from './cardPlace'

const FRAME = { width: 760, height: 480 }
const CARD = { width: CARD_WIDTH, height: 120 }
/** A shape of 80 by 60 whose upper left corner is here. */
const shapeAt = (left: number, top: number) => ({ left, top, right: left + 80, bottom: top + 60 })

describe('where the card of a shape stands in the frame', () => {
  it('takes the corner nearest to its shape, an upper one under the bar of the reader', () => {
    expect(cornerFor(FRAME, shapeAt(300, 70), CARD)).toEqual({ top: UNDER_THE_BAR, left: FROM_EDGE })
    expect(cornerFor(FRAME, shapeAt(400, 70), CARD)).toEqual({ top: UNDER_THE_BAR, right: FROM_EDGE })
    expect(cornerFor(FRAME, shapeAt(300, 380), CARD)).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
    expect(cornerFor(FRAME, shapeAt(400, 380), CARD)).toEqual({ bottom: FROM_EDGE, right: FROM_EDGE })
  })

  it('never stands on its shape while a corner is free of it: a shape in a corner sends the card to the next nearest', () => {
    expect(cornerFor(FRAME, shapeAt(40, 80), CARD)).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
    expect(cornerFor(FRAME, shapeAt(640, 400), CARD)).toEqual({ top: UNDER_THE_BAR, right: FROM_EDGE })
  })

  it('takes the corner that covers least of a shape that reaches into all four', () => {
    const wide = { left: 0, top: 0, right: 760, bottom: 400 }
    expect(cornerFor(FRAME, wide, CARD)).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
  })

  it('has room in a frame of the least size and in none that is narrower or lower', () => {
    const { width, height } = LEAST_FRAME
    expect([roomForACard(LEAST_FRAME), roomForACard({ width: width - 1, height }), roomForACard({ width, height: height - 1 }), roomForACard({ width: 320, height: 240 })]).toEqual([true, false, false, false])
  })
})
