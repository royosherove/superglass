import { describe, expect, it } from 'vitest'
import { platePlace } from './platePlace'
import type { Box, StageTop } from './platePlace'

/** Where the plate "Repaint this drawing" stands: on nothing of the app's own that a person reads or presses. */

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom })
const NOTHING: StageTop = { crumbs: null, card: null, corner: null, side: null }
/** The stage of a window 1500 px wide in AI factory, and what stands at its top there. */
const STAGE = box(52, 80, 1204, 900)
const CARD = box(64, 92, 424, 540)
const CORNER = box(852, 92, 1192, 134)
const CRUMBS = box(64, 92, 300, 126)
/** Simulate's card, which reaches down to the legend in a window 700 px high. */
const TALL_CARD = box(64, 92, 404, 540)

describe('where the plate that offers a repaint stands', () => {
  it('stands in the top left corner of the stage where nothing keeps it (Build, Basic)', () => {
    expect(platePlace(STAGE, NOTHING)).toEqual({ top: 92, left: 64, maxWidth: 560 })
  })

  it('stands right of the open view\'s card, however tall that card is', () => {
    expect(platePlace(STAGE, { ...NOTHING, card: CARD })).toEqual({ top: 92, left: 436, maxWidth: 560 })
  })

  it('stands under the breadcrumb of a diagram inside a shape, beside the card that stands under it too', () => {
    expect(platePlace(STAGE, { ...NOTHING, crumbs: CRUMBS })).toEqual({ top: 138, left: 64, maxWidth: 560 })
    expect(platePlace(STAGE, { ...NOTHING, crumbs: CRUMBS, card: box(64, 138, 424, 500) })).toEqual({ top: 138, left: 436, maxWidth: 560 })
  })

  it('ends before core\'s corner where both have room in one row', () => {
    expect(platePlace(STAGE, { ...NOTHING, corner: CORNER })?.maxWidth).toBe(560)
    expect(platePlace(STAGE, { ...NOTHING, card: CARD, corner: CORNER })).toEqual({ top: 92, left: 436, maxWidth: 404 })
    // A window of 1100 px in Build: the corner begins 388 px right of the plate.
    expect(platePlace(box(52, 80, 804, 700), { ...NOTHING, corner: box(452, 92, 792, 134) })).toEqual({ top: 92, left: 64, maxWidth: 376 })
  })

  it('steps under core\'s corner where the row has no room for both', () => {
    // A window of 1100 px with a view's card: 4 px between the card and the corner.
    expect(platePlace(box(52, 80, 804, 700), { ...NOTHING, card: CARD, corner: box(452, 92, 792, 134) })).toEqual({ top: 146, left: 436, maxWidth: 356 })
    expect(platePlace(box(52, 80, 508, 700), { ...NOTHING, corner: box(156, 92, 496, 134) })).toEqual({ top: 146, left: 64, maxWidth: 432 })
  })

  it('stays beside the view\'s card on a short stage, as narrow as the room there (a window of 901 px, the panel beside the stage)', () => {
    const stage = box(52, 80, 605, 674)
    const docked = box(605, 80, 901, 674)
    expect(platePlace(stage, { ...NOTHING, card: TALL_CARD, side: docked })).toEqual({ top: 92, left: 416, maxWidth: 177 })
    // And under core's corner there, still beside the card.
    expect(platePlace(stage, { ...NOTHING, card: TALL_CARD, side: docked, corner: box(253, 92, 593, 134) })).toEqual({ top: 146, left: 416, maxWidth: 177 })
  })

  it('ends before a side panel that floats over the stage (a window of 900 px or less)', () => {
    const stage = box(52, 80, 900, 674)
    const floating = box(604, 80, 900, 674)
    expect(platePlace(stage, { ...NOTHING, card: TALL_CARD, side: floating })).toEqual({ top: 92, left: 416, maxWidth: 176 })
    // Observe's card is 20 px wider: the plate's wider button still has room.
    expect(platePlace(stage, { ...NOTHING, card: box(64, 92, 424, 168), side: floating })).toEqual({ top: 92, left: 436, maxWidth: 156 })
    expect(platePlace(stage, { ...NOTHING, side: floating })).toEqual({ top: 92, left: 64, maxWidth: 528 })
  })

  it('is not drawn where the top of the stage has no room for it: never under a card, where the legend is', () => {
    // A window of 700 px: with the view's panel over the stage the card has nothing beside it.
    const stage = box(52, 80, 700, 674)
    expect(platePlace(stage, { ...NOTHING, card: TALL_CARD, side: box(404, 80, 700, 674) })).toBeNull()
    // With the panel put away it is back, beside the card.
    expect(platePlace(stage, { ...NOTHING, card: TALL_CARD })).toEqual({ top: 92, left: 416, maxWidth: 272 })
  })
})
