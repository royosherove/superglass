import { describe, expect, it } from 'vitest'
import { placeOn, UNDER } from './foot'
import type { Box } from './foot'

/** A stage of 932 by 620 px whose left edge is 52 px into the window: 1,280 by 720 with the side panel open. */
const STAGE: Box = { left: 52, top: 80, right: 984, bottom: 700 }
/** The view bars at the stage's right: 258 px wide, one row of 38 px, 12 px above the foot. */
const VIEW_BARS: Box = { left: 714, top: 650, right: 972, bottom: 688 }
const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom })

describe('where the sign of an agent at work stands', () => {
  it('stands 8 px above the higher of the view bars and the card that steps work, and 12 px up where neither is there', () => {
    expect(placeOn(STAGE, [], null)).toEqual({ foot: 12, right: 12, narrow: false, room: true })
    expect(placeOn(STAGE, [VIEW_BARS], null).foot).toBe(58)
    const twoRows = box(714, 612, 972, 688)
    expect(placeOn(STAGE, [twoRows], null).foot).toBe(96)
    const card = box(328, 560, 888, 642)
    expect(placeOn(STAGE, [VIEW_BARS, card], null).foot).toBe(148)
  })

  it('stands above what stays of the phases’ window while it is put away, where that stands in the corner under the sign', () => {
    expect(UNDER.split(', ')).toContain('.ph-away')
    const chip = box(736, 604, 972, 642)
    expect(placeOn(STAGE, [VIEW_BARS, chip], null).foot).toBe(104)
    // In the corner at the left it crosses no column of the sign.
    expect(placeOn(STAGE, [box(60, 650, 296, 688)], null).foot).toBe(12)
  })

  it('counts a card only where it crosses the 270 px at the stage’s right, and nothing that has no size', () => {
    const cardAtTheLeft = box(64, 560, 714, 642)
    expect(placeOn(STAGE, [VIEW_BARS, cardAtTheLeft], null).foot).toBe(58)
    expect(placeOn(STAGE, [VIEW_BARS, box(64, 560, 715, 642)], null).foot).toBe(148)
    expect(placeOn(STAGE, [box(800, 600, 800, 600)], null).foot).toBe(12)
  })

  it('is the dot and the clock alone on a stage under 600 px wide', () => {
    expect([placeOn(box(52, 80, 651, 700), [], null).narrow, placeOn(box(52, 80, 652, 700), [], null).narrow]).toEqual([true, false])
  })

  it('stands 12 px left of a side panel that floats over the stage, above what crosses its column there', () => {
    const stage = box(52, 80, 900, 700)
    const panel = box(604, 80, 900, 700)
    expect(placeOn(stage, [box(630, 650, 888, 688)], panel)).toEqual({ foot: 12, right: 308, narrow: false, room: true })
    expect(placeOn(stage, [box(200, 650, 500, 688)], panel).foot).toBe(58)
  })

  it('has no room where a floating side panel leaves under 88 px of the stage', () => {
    expect(placeOn(box(52, 0, 390, 844), [], box(94, 0, 390, 844)).room).toBe(false)
    expect(placeOn(box(52, 0, 440, 844), [], box(140, 0, 440, 844)).room).toBe(true)
  })

  it('takes a side panel beside the stage, or one that is not shown, for none', () => {
    expect(placeOn(STAGE, [VIEW_BARS], box(984, 80, 1280, 700))).toEqual({ foot: 58, right: 12, narrow: false, room: true })
    expect(placeOn(STAGE, [VIEW_BARS], box(0, 0, 0, 0)).right).toBe(12)
  })
})
