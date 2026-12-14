import { describe, expect, it } from 'vitest'
import type { Box } from '../kit/placement'
import { cornerOfOneCard, cornerPlace, PLAINLY_NEARER } from './corner'
import type { CornerAsk, StageCorner } from './corner'
import type { Seen } from './place'

/** A stage that does not begin at the window's corner, as the app's does not (the rail, the top bar). */
const STAGE: Box = { left: 100, top: 50, width: 1000, height: 600 }
const CARD = { width: 300, height: 60 }

/** Where a card of that size stands in each corner of that stage, 8 px from the two edges. */
const IN: Record<StageCorner, { left: number; top: number }> = {
  topRight: { left: 792, top: 58 },
  topLeft: { left: 108, top: 58 },
  bottomRight: { left: 792, top: 582 },
  bottomLeft: { left: 108, top: 582 },
}

/** A shape of 120 by 80 whose middle is at that point of the window. */
const shapeAt = (x: number, y: number): Box => ({ left: x - 60, top: y - 40, width: 120, height: 80 })

const asked = (ask: Partial<CornerAsk> & { item: Box }): CornerAsk => ({ stage: STAGE, size: CARD, clearOf: [], stands: [], inCorner: null, ...ask })

const stoodIn = (corner: StageCorner, top = IN[corner].top) => ({ corner, left: IN[corner].left, top })

describe('the corner of the stage in which a card stands', () => {
  it.each<[string, Partial<CornerAsk> & { item: Box }, ReturnType<typeof cornerPlace>]>([
    ['a shape in the top left quarter: the top left corner', { item: shapeAt(300, 200) }, stoodIn('topLeft')],
    ['a shape in the top right quarter: the top right corner', { item: shapeAt(900, 200) }, stoodIn('topRight')],
    ['a shape in the bottom left quarter: the bottom left corner', { item: shapeAt(300, 500) }, stoodIn('bottomLeft')],
    ['a shape in the bottom right quarter: the bottom right corner', { item: shapeAt(900, 500) }, stoodIn('bottomRight')],
    ['a shape on the middle line across is as near to the top as to the foot: the top', { item: shapeAt(300, 350) }, stoodIn('topLeft')],
    ['a shape on the middle line down is as near to the right as to the left: the right', { item: shapeAt(600, 200) }, stoodIn('topRight')],
    ['a shape in the middle of the stage is as near to all four: the top right corner', { item: shapeAt(600, 350) }, stoodIn('topRight')],
    ['a connector, where the pointer rested on it: the corner nearest to that point', { item: { left: 900, top: 500, width: 0, height: 0 } }, stoodIn('bottomRight')],
    [
      'the nearest corner is taken by a panel that leaves the card no room in that half of the stage: the next nearest',
      { item: shapeAt(300, 200), stands: [{ left: 100, top: 50, width: 400, height: 300 }] },
      stoodIn('bottomLeft'),
    ],
    [
      'a bar stands along the top edge: the card stands under it, 8 px from it',
      { item: shapeAt(300, 250), stands: [{ left: 100, top: 50, width: 1000, height: 40 }] },
      stoodIn('topLeft', 98),
    ],
    [
      'a bar stands along the foot: the card stands over it, 8 px from it',
      { item: shapeAt(900, 450), stands: [{ left: 700, top: 610, width: 400, height: 40 }] },
      stoodIn('bottomRight', 542),
    ],
    [
      'one thing under another in the corner: the card stands under both',
      { item: shapeAt(900, 300), stands: [{ left: 1000, top: 50, width: 100, height: 100 }, { left: 900, top: 150, width: 200, height: 30 }] },
      stoodIn('topRight', 188),
    ],
    ['the shape itself lies in its corner: never on the shape, the next nearest corner', { item: shapeAt(170, 100) }, stoodIn('bottomLeft')],
    [
      'the small 3D model stands in the nearest corner: the card stands against nothing of it, the next nearest',
      { item: shapeAt(300, 200), clearOf: [{ left: 110, top: 60, width: 90, height: 90 }] },
      stoodIn('bottomLeft'),
    ],
    ['no corner has room: a card as wide as the stage', { item: shapeAt(300, 200), size: { width: 990, height: 60 } }, null],
    ['no corner has room: something stands in all four', { item: shapeAt(600, 350), stands: [{ left: 100, top: 50, width: 1000, height: 600 }] }, null],
    ['a higher card at the foot grows away from its corner', { item: shapeAt(700, 500), size: { width: 300, height: 160 } }, stoodIn('bottomRight', 482)],
    [
      'a card that stands keeps its corner while its shape is only a little nearer to another',
      { item: shapeAt(300, 350 + PLAINLY_NEARER / 2), inCorner: 'topLeft' },
      stoodIn('topLeft'),
    ],
    ['a card that stands leaves its corner once its shape is plainly nearer to another', { item: shapeAt(300, 500), inCorner: 'topLeft' }, stoodIn('bottomLeft')],
    [
      'a card that stands in the next nearest corner stays there while the nearest has no room',
      { item: shapeAt(170, 100), inCorner: 'bottomLeft' },
      stoodIn('bottomLeft'),
    ],
  ])('%s', (_, ask, stands) => {
    expect(cornerPlace(asked(ask))).toEqual(stands)
  })

  it('a shape that trembles on a middle line moves no card', () => {
    const corners = [349, 351, 348, 352, 350].map((y) => cornerPlace(asked({ item: shapeAt(300, y), inCorner: 'bottomLeft' }))?.corner)

    expect(corners).toEqual(['bottomLeft', 'bottomLeft', 'bottomLeft', 'bottomLeft', 'bottomLeft'])
  })
})

describe('the corner one card keeps for as long as it shows', () => {
  const SHAPE = shapeAt(300, 200)
  const seen = (more: Partial<Seen> = {}): Seen => ({ stage: STAGE, shape: SHAPE, shapeKeptFree: null, nameUnder: null, dots: [], names: [], lines: [], texts: [], bars: [], model: [], ...more })
  const pointer: Box = { left: 310, top: 210, width: 0, height: 0 }

  it('stands in the corner nearest to its shape, wherever on the shape the pointer rested', () => {
    expect(cornerOfOneCard()(pointer, CARD, seen())).toEqual(IN.topLeft)
    expect(cornerOfOneCard()({ ...pointer, left: 359, top: 239 }, CARD, seen())).toEqual(IN.topLeft)
  })

  it('a card that keys brought stands by its shape alone, and has no corner for a shape the camera does not see', () => {
    expect(cornerOfOneCard()(null, CARD, seen())).toEqual(IN.topLeft)
    expect(cornerOfOneCard()(null, CARD, seen({ shape: null }))).toBeNull()
  })

  it('a connector’s card stands in the corner nearest to where the pointer rested, against the shapes it joins', () => {
    const end: Box = { left: 108, top: 58, width: 120, height: 80 }

    expect(cornerOfOneCard()(pointer, CARD, seen({ shape: null, bars: [end] }))).toEqual({ left: 108, top: 146 })
  })

  it('never lies on the shape’s connection dots, nor on what the small 3D model keeps', () => {
    const dot: Box = { left: 230, top: 110, width: 12, height: 12 }
    const model: Box = { left: 120, top: 70, width: 60, height: 60 }

    expect(cornerOfOneCard()(pointer, CARD, seen({ dots: [dot] }))).toEqual(IN.bottomLeft)
    expect(cornerOfOneCard()(pointer, CARD, seen({ model: [model] }))).toEqual(IN.bottomLeft)
  })

  it('keeps its corner when it is asked again, though its shape has come a little nearer to another', () => {
    const corner = cornerOfOneCard()
    corner(null, CARD, seen())

    expect(corner(null, CARD, seen({ shape: shapeAt(300, 360) }))).toEqual(IN.topLeft)
    expect(corner(null, CARD, seen({ shape: shapeAt(300, 520) }))).toEqual(IN.bottomLeft)
  })
})
