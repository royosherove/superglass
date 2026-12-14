import { describe, expect, it, vi } from 'vitest'
import type { Box } from '../kit/placement'
import { around, AT_POINTER, AT_SHAPE, cardPlace, givenWay, hangingAt, openSpot, standsStill, steadyPlace } from './place'
import type { CardSpot, Nearness, Seen } from './place'

/** A stage that does not begin at the window's corner, as the app's does not (the rail, the top bar). */
const STAGE: Box = { left: 100, top: 50, width: 1000, height: 600 }
const CARD = { width: 300, height: 60 }
const SHAPE: Box = { left: 400, top: 200, width: 120, height: 80 }
const beside = (left: number, top: number): CardSpot => ({ at: { left, top, width: 0, height: 0 }, tries: AT_POINTER })
const at = (room: Box): CardSpot => ({ at: room, tries: AT_SHAPE })

describe('where the card stands beside the pointer', () => {
  it('12 px right of the pointer and below it', () => {
    expect(cardPlace([beside(400, 300)], CARD, STAGE, [])).toEqual({ left: 412, top: 312 })
  })

  it('turns to the left where the stage ends on the right', () => {
    expect(cardPlace([beside(1000, 300)], CARD, STAGE, [])).toEqual({ left: 688, top: 312 })
  })

  it('turns up where the stage ends below', () => {
    expect(cardPlace([beside(400, 620)], CARD, STAGE, [])).toEqual({ left: 412, top: 548 })
  })

  it('turns both ways in the stage’s lower right corner', () => {
    expect(cardPlace([beside(1000, 620)], CARD, STAGE, [])).toEqual({ left: 688, top: 548 })
  })

  it('keeps off the readable name of the shape it explains', () => {
    const name: Box = { left: 420, top: 315, width: 80, height: 13 }

    // Below the pointer the card would lie on the name on either side: it stands above the pointer.
    expect(cardPlace([beside(450, 300)], CARD, STAGE, [[name]])).toEqual({ left: 462, top: 228 })
  })

  it('where no place is free of everything, what matters least gives way first', () => {
    const name: Box = { left: 420, top: 315, width: 80, height: 13 }
    const otherWords: Box = { left: 480, top: 240, width: 200, height: 13 }
    const moreWords: Box = { left: 200, top: 240, width: 200, height: 13 }

    // Above the pointer the card lies on other words of the stage on either side; below, on the name it explains.
    expect(cardPlace([beside(450, 300)], CARD, STAGE, [[otherWords, moreWords], [name]])).toEqual({ left: 462, top: 228 })
    // Free of both where it can be.
    expect(cardPlace([beside(450, 300)], CARD, STAGE, [[otherWords], [name]])).toEqual({ left: 138, top: 228 })
  })

  it('stands at the shape where every place beside the pointer lies on what the shape shows of its own', () => {
    // A small shape at the top of the stage, its readable name under it: above the pointer the card leaves the
    // stage, below it lies on the name on either side.
    const room: Box = { left: 400, top: 60, width: 100, height: 50 }
    const name: Box = { left: 400, top: 95, width: 100, height: 13 }

    expect(cardPlace([beside(450, 80)], CARD, STAGE, [[name]])).toEqual({ left: 462, top: 92, freeUpTo: 10 })
    expect(cardPlace([beside(450, 80), at(room)], CARD, STAGE, [[name]])).toEqual({ left: 300, top: 118 })
  })

  it('stays beside the pointer on a neighbour’s words rather than leave for the shape', () => {
    const room: Box = { left: 400, top: 250, width: 100, height: 80 }
    const name: Box = { left: 420, top: 315, width: 80, height: 13 }
    const otherWords: Box = { left: 480, top: 240, width: 200, height: 13 }
    const moreWords: Box = { left: 200, top: 240, width: 200, height: 13 }

    expect(cardPlace([beside(450, 300), at(room)], CARD, STAGE, [[otherWords, moreWords], [name]])).toEqual({ left: 462, top: 228 })
  })

  it('lies on the name it explains only where no other place is whole on the stage', () => {
    const everywhere: Box = { left: 100, top: 50, width: 1000, height: 600 }

    expect(cardPlace([beside(400, 300), at(SHAPE)], CARD, STAGE, [[everywhere]])).toEqual({ left: 412, top: 312, freeUpTo: 0 })
  })

  it('is whole on a stage that has no free place for it', () => {
    const small: Box = { left: 0, top: 0, width: 320, height: 100 }

    expect(cardPlace([beside(160, 50)], CARD, small, [])).toEqual({ left: 12, top: 32, freeUpTo: 0 })
  })
})

describe('a card that has no free place says how high it would stand free', () => {
  /** A card as tall as twenty lines of a person’s words make it. */
  const TALL = { width: 300, height: 300 }
  /** The toolbar of the selection across the top of the stage, and the playback bar across its foot. */
  const toolbar: Box = { left: 100, top: 50, width: 1000, height: 100 }
  const bar: Box = { left: 100, top: 470, width: 1000, height: 180 }

  it('nothing where its place is free: a card that has room is as high as its words make it', () => {
    expect(cardPlace([at(SHAPE)], CARD, STAGE, [[toolbar, bar]])).toEqual({ left: 310, top: 288 })
  })

  it('what the stage has under the shape, down to the nearest bar: it stands where it stood, and would be free there that high', () => {
    // Under the shape the card lies on the bar, beside it on the toolbar, and above it there is no room for it.
    expect(cardPlace([at(SHAPE)], TALL, STAGE, [[toolbar, bar]])).toEqual({ left: 310, top: 288, freeUpTo: 182 })
    expect(cardPlace([at(SHAPE)], { width: 300, height: 182 }, STAGE, [[toolbar, bar]])).toEqual({ left: 310, top: 288 })
  })

  it('what the stage has above the shape, where that is more', () => {
    const low: Box = { ...SHAPE, top: 400 }
    const high: Box = { ...toolbar, height: 80 }
    const foot: Box = { ...bar, top: 560, height: 90 }

    expect(cardPlace([at(low)], TALL, STAGE, [[high, foot]])).toEqual({ left: 310, top: 92, freeUpTo: 262 })
    expect(cardPlace([at(low)], { width: 300, height: 262 }, STAGE, [[high, foot]])).toEqual({ left: 310, top: 130 })
  })

  it('counts what is never lain on alone, and in the card’s own column: a bar beside the column takes nothing from it', () => {
    // Beside the pointer of a connector’s card: left of it a card of the stage reaches down to the stage’s foot; right of it nothing does.
    const left: Box = { left: 100, top: 400, width: 500, height: 250 }
    const words: Box = { left: 620, top: 500, width: 200, height: 20 }

    expect(cardPlace([beside(600, 300)], { width: 300, height: 340 }, STAGE, [[words], [left]])).toMatchObject({ freeUpTo: 330 })
    expect(cardPlace([beside(600, 300)], { width: 300, height: 330 }, STAGE, [[words], [left]])).toEqual({ left: 612, top: 312 })
  })
})

describe('where the card stands at a shape that was walked to by keys', () => {
  it('under the shape’s box, centred on it', () => {
    expect(cardPlace([at(SHAPE)], CARD, STAGE, [])).toEqual({ left: 310, top: 288 })
  })

  it('under it from its left edge, where the shape stands at the left edge of the stage', () => {
    const atTheEdge: Box = { ...SHAPE, left: 120 }

    expect(cardPlace([at(atTheEdge)], CARD, STAGE, [])).toEqual({ left: 120, top: 288 })
  })

  it('under it up to its right edge, where the shape stands at the right edge of the stage', () => {
    const atTheEdge: Box = { ...SHAPE, left: 960 }

    expect(cardPlace([at(atTheEdge)], CARD, STAGE, [])).toEqual({ left: 780, top: 288 })
  })

  it('above it where there is no room under it', () => {
    const low: Box = { ...SHAPE, top: 560 }

    expect(cardPlace([at(low)], CARD, STAGE, [])).toEqual({ left: 310, top: 492 })
  })

  it('above it where a bar of the stage stands under it', () => {
    const bar: Box = { left: 300, top: 290, width: 400, height: 40 }

    expect(cardPlace([at(SHAPE)], CARD, STAGE, [[bar]])).toEqual({ left: 310, top: 132 })
  })

  it('beside it where the shape’s own toolbar stands above and a bar under it', () => {
    const toolbar: Box = { left: 330, top: 150, width: 260, height: 36 }
    const bar: Box = { left: 300, top: 290, width: 400, height: 40 }

    expect(cardPlace([at(SHAPE)], CARD, STAGE, [[toolbar, bar]])).toEqual({ left: 528, top: 210 })
  })

  it('under the line of numbers that hangs under the shape, and clear of its connection dots', () => {
    // New ticket in Build at 1280 x 720, as the scene drew it: the south dot under the shape, the line under the dot.
    const shape: Box = { left: 415, top: 374, width: 52, height: 48 }
    const dots: Box[] = [
      { left: 434.75, top: 353.75, width: 12.5, height: 12.5 },
      { left: 474.75, top: 391.75, width: 12.5, height: 12.5 },
      { left: 434.75, top: 449.75, width: 12.5, height: 12.5 },
      { left: 394.75, top: 391.75, width: 12.5, height: 12.5 },
    ]
    const line: Box = { left: 409, top: 463, width: 65, height: 18 }
    const elsewhere: Box = { left: 739, top: 322, width: 74, height: 18 }
    const body = around(shape, dots)
    const hung = hangingAt(body, [elsewhere, line], 6)

    expect(hung).toEqual([line])
    expect(cardPlace([at(around(body, hung))], CARD, STAGE, [])).toEqual({ left: 291, top: 489 })
  })
})

describe('how high a card that found no free place may be from then on', () => {
  it('what the stage has free there', () => {
    expect(givenWay(null, 340, 150.6, 124)).toBe(150)
  })

  it('never under its least: the head, two lines of words and the row stay whole', () => {
    expect(givenWay(null, 340, 40, 124)).toBe(124)
  })

  it('never more than it is high, and never raised again: a card that grows back breathes', () => {
    expect(givenWay(null, 100, 150, 60)).toBe(100)
    expect(givenWay(150, 150, 220, 124)).toBe(150)
    expect(givenWay(150, 150, 130, 124)).toBe(130)
  })
})

describe('where the card that is open stands, as the point the kit hangs it 6 px under', () => {
  const GAP = 6
  const OPEN = { width: 324, height: 300 }

  it('under its shape, from the shape’s left edge, before its size is known and where it is whole there', () => {
    expect(openSpot(SHAPE, STAGE, GAP, null)).toEqual({ x: 400, y: 280 })
    expect(openSpot(SHAPE, STAGE, GAP, OPEN)).toEqual({ x: 400, y: 280 })
  })

  it('under it and further left, where the stage ends on the right: whole on the stage, 8 px from its edge', () => {
    const atTheEdge: Box = { ...SHAPE, left: 900 }

    expect(openSpot(atTheEdge, STAGE, GAP, OPEN)).toEqual({ x: 768, y: 280 })
  })

  it('beside it, to its right, where it has no room under it: no lower than it is whole, and never on the shape', () => {
    const low: Box = { ...SHAPE, top: 400 }

    expect(openSpot(low, STAGE, GAP, OPEN)).toEqual({ x: 526, y: 336 })
    // A shape nearer the top than the card is high: the card begins at the shape's top.
    expect(openSpot(SHAPE, STAGE, GAP, { width: 324, height: 420 })).toEqual({ x: 526, y: 200 })
  })

  it('beside it, to its left, where the stage ends on the right', () => {
    const lowAtTheEdge: Box = { left: 900, top: 400, width: 120, height: 80 }

    expect(openSpot(lowAtTheEdge, STAGE, GAP, OPEN)).toEqual({ x: 570, y: 336 })
  })

  it('at a connector’s text, a box of no size: under it, or beside it where there is no room under', () => {
    const text: Box = { left: 500, top: 600, width: 0, height: 0 }

    expect(openSpot({ ...text, top: 300 }, STAGE, GAP, OPEN)).toEqual({ x: 500, y: 300 })
    expect(openSpot(text, STAGE, GAP, OPEN)).toEqual({ x: 506, y: 336 })
  })
})

describe('what hangs at a shape', () => {
  const room: Box = { left: 400, top: 200, width: 120, height: 80 }

  it('a text nearer than the reach, on any side, and none further off', () => {
    const under: Box = { left: 420, top: 285, width: 80, height: 18 }
    const beside: Box = { left: 524, top: 230, width: 60, height: 18 }
    const far: Box = { left: 420, top: 287, width: 80, height: 18 }

    expect(hangingAt(room, [under, beside], 6)).toEqual([under, beside])
    expect(hangingAt(room, [far], 6)).toEqual([])
  })

  it('a line that hangs under a line that hangs there', () => {
    const first: Box = { left: 420, top: 285, width: 80, height: 18 }
    const second: Box = { left: 420, top: 305, width: 80, height: 18 }
    const third: Box = { left: 420, top: 340, width: 80, height: 18 }

    expect(hangingAt(room, [second, third, first], 6)).toEqual([first, second])
  })

  it('not a line beside a line that hangs there: a row of neighbours’ lines is not one shape’s', () => {
    const wide: Box = { left: 460, top: 285, width: 100, height: 18 }
    const beside: Box = { left: 563, top: 285, width: 60, height: 18 }

    expect(hangingAt(room, [wide, beside], 6)).toEqual([wide])
  })

  it('the box around a shape and what hangs at it', () => {
    expect(around(room, [{ left: 380, top: 285, width: 80, height: 18 }])).toEqual({ left: 380, top: 200, width: 140, height: 103 })
    expect(around(room, [])).toEqual(room)
  })
})

describe('the place one card keeps for as long as it shows', () => {
  /** As the app has them: a line hangs 6 px from its shape, its row ends 29 px under the shape, the toolbar stands 28 px off. */
  const NEAR: Nearness = { line: 6, row: 29, bar: 29 }
  const seen = (more: Partial<Seen>): Seen => ({ stage: STAGE, shape: null, shapeKeptFree: null, nameUnder: null, dots: [], names: [], lines: [], texts: [], bars: [], model: [], ...more })
  const pointer = (left: number, top: number): Box => ({ left, top, width: 0, height: 0 })
  /** New ticket in Build at 1280 x 720, as the scene drew it: the south dot under the shape, the line under the dot. */
  const TICKET: Box = { left: 415, top: 374, width: 52, height: 48 }
  const DOTS: Box[] = [
    { left: 434.75, top: 353.75, width: 12.5, height: 12.5 },
    { left: 474.75, top: 391.75, width: 12.5, height: 12.5 },
    { left: 434.75, top: 449.75, width: 12.5, height: 12.5 },
    { left: 394.75, top: 391.75, width: 12.5, height: 12.5 },
  ]
  const LINE: Box = { left: 409, top: 463, width: 65, height: 18 }

  it('a walk’s card stands under the row of the shape’s line, whether a line hangs there or not', () => {
    const withLine = steadyPlace(NEAR)(null, CARD, seen({ shape: TICKET, dots: DOTS, lines: [LINE], texts: [LINE] }))
    const without = steadyPlace(NEAR)(null, CARD, seen({ shape: TICKET, dots: DOTS }))

    expect(withLine).toEqual({ left: 291, top: 499 })
    expect(without).toEqual(withLine)
  })

  it('a walk’s card stays where it stands while the shape’s lines come, go and change width', () => {
    const placeOf = steadyPlace(NEAR)
    const lower: Box = { left: 380, top: 483, width: 120, height: 23 }
    const first = placeOf(null, CARD, seen({ shape: TICKET, dots: DOTS }))

    expect(placeOf(null, CARD, seen({ shape: TICKET, dots: DOTS, lines: [LINE, lower], texts: [LINE, lower] }))).toEqual(first)
    expect(placeOf(null, CARD, seen({ shape: TICKET, dots: DOTS, lines: [LINE], texts: [LINE] }))).toEqual(first)
    // A card that came now would stand under both lines.
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: TICKET, dots: DOTS, lines: [LINE, lower] }))).toEqual({ left: 291, top: 514 })
  })

  it('the pointer’s card stays where it stands while names and lines come and go around it', () => {
    const placeOf = steadyPlace(NEAR)
    const name: Box = { left: 420, top: 315, width: 80, height: 13 }
    const first = placeOf(pointer(450, 300), CARD, seen({ shape: SHAPE }))

    expect(first).toEqual({ left: 462, top: 312 })
    expect(placeOf(pointer(450, 300), CARD, seen({ shape: SHAPE, names: [name], texts: [name] }))).toEqual(first)
    // A card that came now would stand above the pointer, off that name.
    expect(steadyPlace(NEAR)(pointer(450, 300), CARD, seen({ shape: SHAPE, names: [name], texts: [name] }))).toEqual({ left: 462, top: 228 })
  })

  it('tries its four places beside the pointer in the order that is handed in, and in the fixed order where none is', () => {
    const at = pointer(450, 300)
    const asked: Box[][] = []
    const leftAboveFirst = (rests: Box, places: readonly Box[]) => {
      asked.push([rests, ...places])
      return [3, 2, 1, 0]
    }

    expect(steadyPlace(NEAR)(at, CARD, seen({}))).toEqual({ left: 462, top: 312 })
    expect(steadyPlace(NEAR)(at, CARD, seen({}), leftAboveFirst)).toEqual({ left: 138, top: 228 })
    // The four places are handed as they would stand: right below, left below, right above, left above.
    expect(asked).toEqual([[at, { left: 462, top: 312, ...CARD }, { left: 138, top: 312, ...CARD }, { left: 462, top: 228, ...CARD }, { left: 138, top: 228, ...CARD }]])
  })

  it('stands as far from the pointer as is handed in, each way in each of its four places, and 12 px where nothing is', () => {
    const at = pointer(450, 300)
    const asked: Box[][] = []
    const leftAboveFirst = (_rests: Box, places: readonly Box[]) => {
      asked.push([...places])
      return [3, 2, 1, 0]
    }

    expect(steadyPlace(NEAR)(at, CARD, seen({}), undefined, 29)).toEqual({ left: 479, top: 329 })
    expect(steadyPlace(NEAR)(at, CARD, seen({}), leftAboveFirst, 29)).toEqual({ left: 121, top: 211 })
    // The order is asked about the places as far off as the card will stand.
    expect(asked).toEqual([[{ left: 479, top: 329, ...CARD }, { left: 121, top: 329, ...CARD }, { left: 479, top: 211, ...CARD }, { left: 121, top: 211, ...CARD }]])
    expect(steadyPlace(NEAR)(at, CARD, seen({}), undefined, undefined)).toEqual({ left: 462, top: 312 })
  })

  it('a handed order gives way to what the card never lies on, and rules where no place is free of it', () => {
    const at = pointer(450, 300)
    const leftAboveFirst = () => [3, 2, 1, 0]
    const overLeft: Box = { left: 100, top: 200, width: 340, height: 95 }
    const everywhere: Box = { left: 100, top: 50, width: 1000, height: 600 }

    expect(steadyPlace(NEAR)(at, CARD, seen({ bars: [overLeft] }), leftAboveFirst)).toEqual({ left: 462, top: 228 })
    expect(steadyPlace(NEAR)(at, CARD, seen({ bars: [everywhere] }), leftAboveFirst)).toMatchObject({ left: 138, top: 228 })
  })

  it('follows the shape when the camera moves it, and chooses again when the card has another size', () => {
    const placeOf = steadyPlace(NEAR)
    const moved: Box = { ...SHAPE, left: SHAPE.left + 40, top: SHAPE.top + 10 }

    expect(placeOf(null, CARD, seen({ shape: SHAPE }))).toEqual({ left: 310, top: 317 })
    expect(placeOf(null, CARD, seen({ shape: moved }))).toEqual({ left: 350, top: 327 })
    expect(placeOf(null, { width: 200, height: 60 }, seen({ shape: moved }))).toEqual({ left: 400, top: 327 })
  })

  it('the pointer’s card stands still while the camera moves its shape under a pointer at rest', () => {
    const moved: Box = { ...SHAPE, left: SHAPE.left + 40, top: SHAPE.top + 10 }
    const beside = steadyPlace(NEAR)
    const first = beside(pointer(450, 240), CARD, seen({ shape: SHAPE }))

    expect(first).toEqual({ left: 462, top: 252 })
    expect(beside(pointer(450, 240), CARD, seen({ shape: moved }))).toEqual(first)

    // The card that found no place beside the pointer and stands at its shape stays as well.
    const low: Box = { left: 130, top: 480, width: 90, height: 60 }
    const name: Box = { left: 120, top: 500, width: 200, height: 60 }
    const atShape = steadyPlace(NEAR)
    const stood = atShape(pointer(150, 530), CARD, seen({ shape: low, names: [name], texts: [name] }))

    expect(stood).toEqual({ left: 130, top: 577 })
    expect(atShape(pointer(150, 530), CARD, seen({ shape: { ...low, left: low.left + 20 }, names: [name], texts: [name] }))).toEqual(stood)
  })

  it('has not moved for a shape that the camera’s arithmetic puts a fraction of a pixel elsewhere', () => {
    const placeOf = steadyPlace(NEAR)
    const first = placeOf(null, CARD, seen({ shape: SHAPE }))
    // A line that reaches under the row: a card that came now would stand under it.
    const line: Box = { left: 420, top: 284, width: 80, height: 40 }

    expect(placeOf(null, CARD, seen({ shape: { ...SHAPE, left: SHAPE.left + 0.4 }, lines: [line] }))).toEqual(first)
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, lines: [line] }))).toEqual({ left: 310, top: 332 })
  })

  it('under the card of a wait that stands on its shape, where that card had no room over it: neither card lies on the other', () => {
    // A small shape at the top of the stage: the scene stands the card of its wait under the pin, on the shape and past its foot.
    const shape: Box = { left: 638, top: 70, width: 30, height: 30 }
    const waits: Box = { left: 534, top: 84, width: 236, height: 90 }

    expect(steadyPlace(NEAR)(null, { width: 320, height: 60 }, seen({ shape, bars: [waits] }))).toEqual({ left: 493, top: 182 })
  })

  it('the pointer’s card at the shape keeps off a bar of the stage, as a walk’s card does', () => {
    // Low and left on a shape at the stage’s left edge: beside the pointer the card lies on the shape’s readable
    // name or leaves the stage, so it stands at the shape; under the shape the legend floats on the stage.
    const shape: Box = { left: 130, top: 480, width: 90, height: 60 }
    const name: Box = { left: 120, top: 500, width: 200, height: 60 }
    const legend: Box = { left: 110, top: 590, width: 110, height: 34 }

    expect(steadyPlace(NEAR)(pointer(150, 530), CARD, seen({ shape, names: [name], texts: [name] }))).toEqual({ left: 130, top: 577 })
    expect(steadyPlace(NEAR)(pointer(150, 530), CARD, seen({ shape, names: [name], texts: [name], bars: [legend] }))).toEqual({ left: 130, top: 412 })
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape, names: [name], bars: [legend] }))).toEqual({ left: 130, top: 412 })
  })

  it('hands on how high a card with no free place would stand free, for as long as it stands there', () => {
    const toolbar: Box = { left: 100, top: 50, width: 1000, height: 100 }
    const bar: Box = { left: 100, top: 470, width: 1000, height: 180 }
    const placeOf = steadyPlace(NEAR)
    const tall = { width: 300, height: 300 }

    // Under the row of the shape's line, 317 px down: 153 px to the bar.
    expect(placeOf(null, tall, seen({ shape: SHAPE, bars: [toolbar, bar] }))).toEqual({ left: 310, top: 317, freeUpTo: 153 })
    expect(placeOf(null, tall, seen({ shape: SHAPE, bars: [toolbar, bar] }))).toEqual({ left: 310, top: 317, freeUpTo: 153 })
    // The card has given way: it is chosen again at its new size, and is free.
    expect(placeOf(null, { width: 300, height: 153 }, seen({ shape: SHAPE, bars: [toolbar, bar] }))).toEqual({ left: 310, top: 317 })
  })

  it('under the toolbar of the selection, where that stands under a shape at the top of the stage', () => {
    const shape: Box = { left: 300, top: 70, width: 120, height: 60 }
    const toolbar: Box = { left: 150, top: 158, width: 600, height: 38 }

    expect(steadyPlace(NEAR)(null, CARD, seen({ shape, bars: [toolbar] }))).toEqual({ left: 210, top: 204 })
  })

  it('above the toolbar of the selection, where a shape has no room under it', () => {
    const shape: Box = { left: 300, top: 500, width: 120, height: 60 }
    const toolbar: Box = { left: 200, top: 434, width: 500, height: 38 }

    expect(steadyPlace(NEAR)(null, CARD, seen({ shape, bars: [toolbar] }))).toEqual({ left: 210, top: 366 })
  })

  it('a bar beside the shape, or further off than the toolbar stands, is kept off and is no part of the shape’s room', () => {
    const beside: Box = { left: 110, top: 150, width: 280, height: 300 }
    const far: Box = { left: 300, top: 320, width: 400, height: 40 }

    // Under the shape the card would lie on either: it stands above the shape, not under the far end of a bar.
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, bars: [beside] }))).toEqual({ left: 400, top: 317 })
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, bars: [far] }))).toEqual({ left: 310, top: 132 })
  })

  it('keeps off the sign that says the layer in hand, which it is handed among the bars', () => {
    // A shape near the top of the flat stage: a bar under it, the sign above it and to its right.
    const under: Box = { left: 300, top: 320, width: 400, height: 40 }
    const sign: Box = { left: 560, top: 100, width: 300, height: 49 }

    // Above the shape, at its middle, the card would lie on the left end of the sign: it stands up to the shape's right edge.
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, bars: [under] }))).toEqual({ left: 310, top: 132 })
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, bars: [under, sign] }))).toEqual({ left: 220, top: 132 })
    // The pointer's card as well, where every place beside the pointer lies on the shape's readable name.
    const name: Box = { left: 440, top: 220, width: 40, height: 40 }
    expect(steadyPlace(NEAR)(pointer(460, 240), CARD, seen({ shape: SHAPE, names: [name], texts: [name], bars: [under, sign] }))).toEqual({ left: 220, top: 132 })
  })

  it('leaves a bar that has come to stand where it stands', () => {
    const placeOf = steadyPlace(NEAR)
    const bar: Box = { left: 300, top: 320, width: 400, height: 40 }

    expect(placeOf(null, CARD, seen({ shape: SHAPE }))).toEqual({ left: 310, top: 317 })
    expect(placeOf(null, CARD, seen({ shape: SHAPE, bars: [bar] }))).toEqual({ left: 310, top: 132 })
  })

  it('stays on a bar it could not keep off when it chose, whatever comes and goes', () => {
    const placeOf = steadyPlace(NEAR)
    // A bar over the shape and one under it, neither on it: every place at the shape lies on one of them.
    const bars: Box[] = [
      { ...STAGE, height: 140 },
      { ...STAGE, top: 310, height: 340 },
    ]
    const first = placeOf(null, CARD, seen({ shape: SHAPE, bars }))

    expect(first).toEqual({ left: 310, top: 317, freeUpTo: 0 })
    // A line that reaches under the row: asked anew, the card would go under it, and back when the line goes.
    expect(placeOf(null, CARD, seen({ shape: SHAPE, bars, lines: [{ left: 420, top: 284, width: 80, height: 60 }] }))).toEqual(first)
  })

  it('in front of a room the pointer’s card never lies on its shape: where every place beside the pointer would, it stands at the shape', () => {
    // A shape as large as a room sees it, the pointer at rest in its middle: 12 px from the pointer every corner of a card is on the shape.
    const large: Box = { left: 400, top: 200, width: 90, height: 60 }
    const inTheMiddle = pointer(445, 230)

    expect(steadyPlace(NEAR)(inTheMiddle, CARD, seen({ shape: large }))).toEqual({ left: 457, top: 242 })
    expect(steadyPlace(NEAR)(inTheMiddle, CARD, seen({ shape: large, shapeKeptFree: large }))).toEqual({ left: 295, top: 297 })
    // A pointer at the shape's edge has a place beside it that is clear of the shape: the card stays beside the pointer.
    expect(steadyPlace(NEAR)(pointer(485, 255), CARD, seen({ shape: large, shapeKeptFree: large }))).toEqual({ left: 497, top: 267 })
  })

  it('a walk’s card has no place for a shape the camera does not see', () => {
    expect(steadyPlace(NEAR)(null, CARD, seen({}))).toBeNull()
  })

  it('handed no place to ask first, as a card beside its shape hands none, answers what it always answered: for the pointer’s card, the card that keys brought and a connector’s card', () => {
    expect(steadyPlace(NEAR)(pointer(450, 300), CARD, seen({ shape: SHAPE }))).toEqual({ left: 462, top: 312 })
    expect(steadyPlace(NEAR)(null, CARD, seen({ shape: TICKET, dots: DOTS }))).toEqual({ left: 291, top: 499 })
    expect(steadyPlace(NEAR)(pointer(450, 300), CARD, seen({}), undefined, 29)).toEqual({ left: 479, top: 329 })
  })

  it('stands where the place it is handed to ask first says, and where that has none, where it always stood', () => {
    const inCorner = steadyPlace(NEAR, () => ({ left: 108, top: 58 }))
    const noCorner = steadyPlace(NEAR, () => null)

    expect(inCorner(pointer(450, 300), CARD, seen({ shape: SHAPE }))).toEqual({ left: 108, top: 58 })
    expect(noCorner(pointer(450, 300), CARD, seen({ shape: SHAPE }))).toEqual({ left: 462, top: 312 })
  })

  it('asks the place it is handed only when a place is chosen: as the card comes, and again when the card has another size', () => {
    const first = vi.fn(() => ({ left: 108, top: 58 }))
    const placeOf = steadyPlace(NEAR, first)
    placeOf(pointer(450, 300), CARD, seen({ shape: SHAPE }))
    placeOf(pointer(450, 300), CARD, seen({ shape: SHAPE }))
    expect(first).toHaveBeenCalledTimes(1)

    placeOf(pointer(450, 300), { ...CARD, height: 90 }, seen({ shape: SHAPE }))
    expect(first).toHaveBeenCalledTimes(2)
  })

  describe('beside a shape whose small 3D model stands', () => {
    const meetsAny = (corner: { left: number; top: number } | null, size: { width: number; height: number }, boxes: readonly Box[]): boolean =>
      corner !== null && boxes.some((box) => corner.left < box.left + box.width && box.left < corner.left + size.width && corner.top < box.top + box.height && box.top < corner.top + size.height)
    /** A card as high as one with a map of neighbours, and a shape low on the stage: under the pointer and under the shape the stage ends. */
    const TALL = { width: 300, height: 320 }
    const LOW: Box = { left: 400, top: 400, width: 120, height: 80 }
    /** What a model keeps: its box as it stands, its box grown, the way from its shape to it. */
    const ABOVE_LOW: Box[] = [
      { left: 430, top: 310, width: 60, height: 60 },
      { left: 400, top: 250, width: 120, height: 120 },
      { left: 400, top: 370, width: 120, height: 30 },
    ]
    const WIDE_ABOVE_LOW: Box[] = [
      { left: 410, top: 290, width: 100, height: 80 },
      { left: 360, top: 180, width: 200, height: 190 },
      { left: 360, top: 370, width: 200, height: 30 },
    ]
    const BELOW: Box[] = [
      { left: 410, top: 310, width: 100, height: 80 },
      { left: 360, top: 310, width: 200, height: 160 },
      { left: 360, top: 280, width: 200, height: 30 },
    ]
    const AT_TOP: Box = { left: 400, top: 60, width: 120, height: 80 }
    const RIGHT_OF_TOP: Box[] = [
      { left: 550, top: 60, width: 100, height: 80 },
      { left: 550, top: 58, width: 200, height: 160 },
      { left: 520, top: 58, width: 30, height: 160 },
    ]
    const LEFT_OF_TOP: Box[] = [
      { left: 270, top: 60, width: 100, height: 80 },
      { left: 170, top: 58, width: 200, height: 160 },
      { left: 370, top: 58, width: 30, height: 160 },
    ]

    it.each<[string, Box, Box, { width: number; height: number }, Box[], { left: number; top: number }, { left: number; top: number }]>([
      ['above a shape low on the stage: the card stands right of the shape', pointer(460, 440), LOW, TALL, ABOVE_LOW, { left: 472, top: 108 }, { left: 528, top: 295 }],
      ['right of a shape at the top of the stage: the card stands left of the pointer', pointer(460, 100), AT_TOP, CARD, RIGHT_OF_TOP, { left: 472, top: 112 }, { left: 148, top: 112 }],
      ['left of a shape at the top of the stage: the card stands right of the pointer, as it would with no model', pointer(460, 100), AT_TOP, CARD, LEFT_OF_TOP, { left: 472, top: 112 }, { left: 472, top: 112 }],
      ['below its shape: the card stands above the pointer', pointer(460, 240), SHAPE, CARD, BELOW, { left: 472, top: 252 }, { left: 472, top: 168 }],
    ])('the pointer’s card takes the first of its places that is clear of the model, of the model grown and of the way from the shape to it; the model %s', (_where, hand, shape, size, model, without, clear) => {
      expect(steadyPlace(NEAR)(hand, size, seen({ shape }))).toEqual(without)
      const stands = steadyPlace(NEAR)(hand, size, seen({ shape, model }))
      expect(stands).toEqual(clear)
      expect(meetsAny(stands, size, model)).toBe(false)
    })

    it('where no place is whole on the stage and clear of the model the card has no place: it lies on the model in no way, and has its place again when the model has gone', () => {
      const placeOf = steadyPlace(NEAR)
      expect(placeOf(pointer(460, 440), TALL, seen({ shape: LOW, model: WIDE_ABOVE_LOW }))).toBeNull()
      expect(placeOf(pointer(460, 440), TALL, seen({ shape: LOW }))).toEqual({ left: 472, top: 108 })
    })

    it('a card that stood before the model came takes a clear place once as the model stands; the model that stands on, and its going, move no card', () => {
      const placeOf = steadyPlace(NEAR)
      expect(placeOf(pointer(460, 240), CARD, seen({ shape: SHAPE }))).toEqual({ left: 472, top: 252 })
      expect(placeOf(pointer(460, 240), CARD, seen({ shape: SHAPE, model: BELOW }))).toEqual({ left: 472, top: 168 })
      expect(placeOf(pointer(460, 240), CARD, seen({ shape: SHAPE, model: BELOW.map((box) => ({ ...box })) }))).toEqual({ left: 472, top: 168 })
      expect(placeOf(pointer(460, 240), CARD, seen({ shape: SHAPE }))).toEqual({ left: 472, top: 168 })
    })

    it('a card that stood before the model came goes where no place is clear of the model', () => {
      const placeOf = steadyPlace(NEAR)
      expect(placeOf(pointer(460, 440), TALL, seen({ shape: LOW }))).toEqual({ left: 472, top: 108 })
      expect(placeOf(pointer(460, 440), TALL, seen({ shape: LOW, model: WIDE_ABOVE_LOW }))).toBeNull()
    })

    it('a card at its shape, where the card of a wait speaks for the shape, keeps off the model as well', () => {
      expect(steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE }))).toEqual({ left: 310, top: 317 })
      const stands = steadyPlace(NEAR)(null, CARD, seen({ shape: SHAPE, model: BELOW }))
      expect(stands).toEqual({ left: 310, top: 132 })
      expect(meetsAny(stands, CARD, BELOW)).toBe(false)
    })
  })
})

describe('whether a box of the screen stands where it stood', () => {
  const box: Box = { left: 100, top: 80, width: 120, height: 60 }

  it('does while it has moved by less than half a pixel, and no longer once an edge has gone further', () => {
    expect(standsStill(box, { ...box, left: 100.4, height: 59.6 })).toBe(true)
    expect(standsStill(box, { ...box, left: 100.5 })).toBe(false)
    expect(standsStill(box, { ...box, width: 121 })).toBe(false)
  })

  it('a thing the camera does not see stands still only while it stays unseen', () => {
    expect(standsStill(null, null)).toBe(true)
    expect(standsStill(box, null)).toBe(false)
    expect(standsStill(null, box)).toBe(false)
  })
})
