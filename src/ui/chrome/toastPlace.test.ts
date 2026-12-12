import { describe, expect, it } from 'vitest'
import { CLEAR, downIntoBand, liftClearOf, liftClearWhereFree, WINDOW_EDGE } from './toastPlace'
import type { WindowBox } from './toastPlace'

/** One message of one line where the sheet puts it in a window of 1280 x 720: the bottom centre of the stage. */
const USUAL: WindowBox = { left: 370, top: 560, right: 666, bottom: 592 }
const HEIGHT = USUAL.bottom - USUAL.top
/** Where a lift leaves the messages. */
const lifted = (taken: readonly WindowBox[], usual = USUAL): WindowBox => {
  const lift = liftClearOf(usual, taken)
  return { ...usual, top: usual.top - lift, bottom: usual.bottom - lift }
}

describe('liftClearOf', () => {
  it('leaves the messages where the sheet puts them when nothing is taken', () => {
    expect(liftClearOf(USUAL, [])).toBe(0)
  })

  it('leaves them under the foot of a dialog that ends above them', () => {
    expect(liftClearOf(USUAL, [{ left: 420, top: 240, right: 860, bottom: USUAL.top - CLEAR }])).toBe(0)
  })

  it('lifts them above the top edge of a dialog they would lie on', () => {
    const dialog = { left: 256, top: 180, right: 1024, bottom: 600 }
    expect(lifted([dialog]).bottom).toBe(dialog.top - CLEAR)
  })

  it('counts a dialog that is nearer than the gap as lain on', () => {
    const dialog = { left: 256, top: 300, right: 1024, bottom: USUAL.top - CLEAR + 1 }
    expect(lifted([dialog]).bottom).toBe(dialog.top - CLEAR)
  })

  it('takes them to the top edge of the window when a dialog leaves no room above itself', () => {
    const tall = { left: 100, top: 24, right: 1180, bottom: 696 }
    expect(lifted([tall])).toMatchObject({ top: WINDOW_EDGE, bottom: WINDOW_EDGE + HEIGHT })
  })

  it('leaves them beside a dialog that does not reach across them', () => {
    expect(liftClearOf(USUAL, [{ left: 700, top: 100, right: 1100, bottom: 700 }])).toBe(0)
  })

  it("stands them above the caption's room, a band across the foot of the stage", () => {
    const room = { left: 52, top: 362, right: 984, bottom: 696 }
    expect(lifted([room]).bottom).toBe(room.top - CLEAR)
  })

  it('goes above a dialog that the place above the room would lie on', () => {
    const room = { left: 52, top: 540, right: 984, bottom: 696 }
    const question = { left: 420, top: 300, right: 860, bottom: 510 }
    expect(lifted([room, question]).bottom).toBe(question.top - CLEAR)
  })

  it('keeps several messages whole above what they clear: the lift does not depend on how many there are', () => {
    const four: WindowBox = { ...USUAL, top: USUAL.bottom - (4 * HEIGHT + 3 * CLEAR) }
    const dialog = { left: 256, top: 260, right: 1024, bottom: 600 }
    expect(lifted([dialog], four)).toMatchObject({ top: dialog.top - CLEAR - (four.bottom - four.top), bottom: dialog.top - CLEAR })
  })

  it('never moves messages down that stand at the top of a bare stage, clear of a dialog below them', () => {
    const atTop: WindowBox = { left: 492, top: 16, right: 788, bottom: 48 }
    expect(liftClearOf(atTop, [{ left: 420, top: 240, right: 860, bottom: 480 }])).toBe(0)
  })
})

/** While presenting at 1280 x 720: one message where the sheet puts it at the top of the bare stage, and the presenting bar, from the right. */
const AT_TOP: WindowBox = { left: 558, top: 16, right: 723, bottom: 48 }
const BAR: WindowBox = { left: 682, top: 12, right: 1268, bottom: 48 }
const WINDOW_HEIGHT = 720

describe('liftClearOf, for messages the sheet stands at the top of the stage', () => {
  it('takes them down under a bar at the top that they would lie on', () => {
    expect(liftClearOf(AT_TOP, [BAR], WINDOW_HEIGHT)).toBe(AT_TOP.top - (BAR.bottom + CLEAR))
  })

  it('takes them under what stands under the bar too, where they would lie on that from there', () => {
    const sign: WindowBox = { left: 700, top: 76, right: 1268, bottom: 200 }
    expect(liftClearOf(AT_TOP, [BAR, sign], WINDOW_HEIGHT)).toBe(AT_TOP.top - (sign.bottom + CLEAR))
  })

  it('leaves them where a bar at the top ends beside them, as in a window of 1920 px', () => {
    expect(liftClearOf({ ...AT_TOP, left: 878, right: 1043 }, [{ ...BAR, left: 1322, right: 1908 }], 1080)).toBe(0)
  })

  it('takes them to the top edge of the window, as ever, where a dialog leaves no room under itself', () => {
    const tall: WindowBox = { left: 256, top: 24, right: 1024, bottom: 696 }
    expect(AT_TOP.top - liftClearOf(AT_TOP, [BAR, tall], WINDOW_HEIGHT)).toBe(WINDOW_EDGE)
  })
})

describe('liftClearWhereFree: the shape the marker stands on gives way where no place is clear of it', () => {
  /** After a going at 1280 x 720, flat: the marker's pin, the shape under it and its name. */
  const pin: WindowBox = { left: 444, top: 502, right: 476, bottom: 544 }
  const body: WindowBox = { left: 420, top: 548, right: 500, bottom: 580 }
  const name: WindowBox = { left: 424, top: 556, right: 496, bottom: 572 }
  const top = (lift: number): number => USUAL.top - lift

  it('stands the messages above the shape and above the pin over it', () => {
    expect(top(liftClearWhereFree(USUAL, [pin, name], [body]))).toBe(pin.top - CLEAR - HEIGHT)
  })

  it('is the lift of what is taken alone where the shape is not under the messages', () => {
    const aside: WindowBox = { ...body, left: 100, right: 180 }
    expect(liftClearWhereFree(USUAL, [], [aside])).toBe(0)
  })

  it('keeps off the name first where the shape is as tall as the window: the messages lie on its body, above its name', () => {
    const whole: WindowBox = { left: 200, top: 0, right: 900, bottom: 720 }
    const itsName: WindowBox = { left: 400, top: 540, right: 700, bottom: 600 }
    expect(top(liftClearWhereFree(USUAL, [itsName], [whole]))).toBe(itsName.top - CLEAR - HEIGHT)
  })
})

describe('downIntoBand', () => {
  /** The strip a view keeps free under its drawing, as wide as the stage: it ends where the bars along the stage's foot begin. */
  const BAND: WindowBox = { left: 52, top: 574, right: 984, bottom: 646 }
  const FOOT_BARS: WindowBox = { left: 445, top: BAND.bottom, right: 972, bottom: 684 }
  /** The legend's chip: in the band, at the stage's left edge, beside the messages. */
  const BESIDE: WindowBox = { left: 64, top: 604, right: 218, bottom: 638 }
  const moved = (usual: WindowBox, down: number): WindowBox => ({ ...usual, top: usual.top + down, bottom: usual.bottom + down })

  it('stands the messages in the band under the drawing, their foot the gap over the bars, where the band holds them whole and nothing floats in it across them', () => {
    expect(moved(USUAL, downIntoBand(USUAL, BAND, [FOOT_BARS, BESIDE]))).toMatchObject({ top: BAND.bottom - CLEAR - HEIGHT, bottom: BAND.bottom - CLEAR })
  })

  it('leaves them where the sheet puts them where a bar floats in the band across them', () => {
    const cameraRow = { left: 600, top: 600, right: 972, bottom: 638 }
    expect(downIntoBand(USUAL, BAND, [FOOT_BARS, cameraRow])).toBe(0)
  })

  it('leaves them where the sheet puts them where they are taller than the band', () => {
    const fits = { ...USUAL, top: USUAL.bottom - (BAND.bottom - BAND.top - CLEAR) }
    expect(moved(fits, downIntoBand(fits, BAND, [])).top).toBe(BAND.top)
    expect(downIntoBand({ ...fits, top: fits.top - 1 }, BAND, [])).toBe(0)
  })

  it('leaves them where the sheet puts them where the fit keeps no band', () => {
    expect(downIntoBand(USUAL, null, [FOOT_BARS])).toBe(0)
  })

  it('lifts them over the bar of a selection from the band as from the usual place', () => {
    const bar = { left: 400, top: 600, right: 700, bottom: 638 }
    const inBand = moved(USUAL, downIntoBand(USUAL, BAND, [FOOT_BARS]))
    expect(inBand.bottom - liftClearWhereFree(inBand, [bar], [])).toBe(bar.top - CLEAR)
  })
})
