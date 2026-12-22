import { describe, expect, it } from 'vitest'
import { CARD_WIDTH, cornerFor, FROM_EDGE, LEAST_FRAME, roomForACard, UNDER_THE_BAR } from './cardPlace'

const FRAME = { width: 760, height: 480 }
const CARD = { width: CARD_WIDTH, height: 120 }
/** The bar of the reader in the upper middle of that frame, and the plate of a reader who is inside a shape at its upper left. */
const BAR = { left: 241, top: 8, right: 519, bottom: 48 }
const PLATE = { left: 8, top: 8, right: 158, bottom: 48 }
/** A shape of 80 by 60 whose upper left corner is here. */
const shapeAt = (left: number, top: number) => ({ left, top, right: left + 80, bottom: top + 60 })
/** The corner for the card at a shape, with these boxes standing and these neighbours named by its map. */
const corner = (shape: ReturnType<typeof shapeAt>, stands = [BAR], neighbours: ReturnType<typeof shapeAt>[] = []) => cornerFor(FRAME, CARD, { shape, stands, neighbours })

describe('where the card of a shape stands in the frame', () => {
  it('takes the corner nearest to its shape, an upper one under the bar of the reader where the bar is over it', () => {
    expect(corner(shapeAt(300, 70))).toEqual({ top: UNDER_THE_BAR, left: FROM_EDGE })
    expect(corner(shapeAt(400, 70))).toEqual({ top: UNDER_THE_BAR, right: FROM_EDGE })
    expect(corner(shapeAt(300, 380))).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
    expect(corner(shapeAt(400, 380))).toEqual({ bottom: FROM_EDGE, right: FROM_EDGE })
  })

  it('stands at the edge of the frame where nothing stands in its corner: beside a bar that does not reach it, and where there is no bar', () => {
    const wide = { width: 1000, height: 480 }
    expect(cornerFor(wide, CARD, { shape: shapeAt(300, 70), stands: [{ left: 361, top: 8, right: 639, bottom: 48 }], neighbours: [] })).toEqual({ top: FROM_EDGE, left: FROM_EDGE })
    expect(corner(shapeAt(300, 70), [])).toEqual({ top: FROM_EDGE, left: FROM_EDGE })
  })

  it('yields to every box that stands, however many: under the plate at the upper left, and under a list that hangs from the bar', () => {
    expect(corner(shapeAt(300, 70), [PLATE])).toEqual({ top: UNDER_THE_BAR, left: FROM_EDGE })
    // In a narrow frame the plate stands under the bar: the card stands under both.
    const narrow = { width: 500, height: 480 }
    const under = { left: 8, top: 56, right: 158, bottom: 96 }
    expect(cornerFor(narrow, CARD, { shape: shapeAt(300, 110), stands: [{ left: 111, top: 8, right: 389, bottom: 48 }, under], neighbours: [] })).toEqual({ top: 104, left: FROM_EDGE })
    // One more box is one more entry: under a list that hangs 150 px down from the bar.
    const list = { left: 241, top: 52, right: 519, bottom: 200 }
    expect(corner(shapeAt(600, 100), [BAR, list])).toEqual({ top: 208, right: FROM_EDGE })
  })

  it('never stands on its shape while a corner is free of it: a shape in a corner sends the card to the next nearest', () => {
    expect(corner(shapeAt(40, 80))).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
    expect(corner(shapeAt(640, 400))).toEqual({ top: UNDER_THE_BAR, right: FROM_EDGE })
  })

  it('takes the corner that covers least of a shape that reaches into all four', () => {
    const wide = { left: 0, top: 0, right: 760, bottom: 400 }
    expect(corner(wide)).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
  })

  it('would rather cover no neighbour that its map names: of the corners free of its shape it takes one free of them, and then the nearest', () => {
    const shape = shapeAt(300, 150)
    // The nearest corner is the upper left; a neighbour stands there, and one at the lower left too.
    expect(corner(shape)).toEqual({ top: UNDER_THE_BAR, left: FROM_EDGE })
    expect(corner(shape, [BAR], [shapeAt(100, 100)])).toEqual({ top: UNDER_THE_BAR, right: FROM_EDGE })
    expect(corner(shape, [BAR], [shapeAt(100, 100), shapeAt(600, 100)])).toEqual({ bottom: FROM_EDGE, left: FROM_EDGE })
    // Its own shape counts before any neighbour.
    expect(corner(shapeAt(40, 80), [BAR], [shapeAt(100, 400), shapeAt(600, 100), shapeAt(600, 400)])).not.toEqual({ top: UNDER_THE_BAR, left: FROM_EDGE })
  })

  it('has no place where no corner has room for it beside what stands', () => {
    const low = { width: 400, height: 260 }
    const fills = { left: 0, top: 60, right: 400, bottom: 200 }
    expect(cornerFor(low, CARD, { shape: shapeAt(160, 100), stands: [fills], neighbours: [] })).toBeNull()
  })

  it('has room in a frame of the least size and in none that is narrower or lower', () => {
    const { width, height } = LEAST_FRAME
    expect([roomForACard(LEAST_FRAME), roomForACard({ width: width - 1, height }), roomForACard({ width, height: height - 1 }), roomForACard({ width: 320, height: 240 })]).toEqual([true, false, false, false])
  })
})
