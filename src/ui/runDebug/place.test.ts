import { describe, expect, it } from 'vitest'
import { EDGE_REACH, stageInsets } from '../../scene/stage/freePart'
import type { Box } from '../kit/placement'
import { CARD_GAP, CARD_NARROWEST, CARD_ONE_ROW, CARD_TWO_ROWS, CARD_WIDEST, CARD_WIDEST_FOLDED, CARD_WIDEST_ROW, cardPlace, cardWidth, cornerWidth } from './place'
import type { CardRoom } from './place'

/** The stage of a window of 1280 x 720 with the side panel open, as the page measures it: 932 x 614, the playback bar at its left. */
const STAGE = { width: 932, height: 614 }
const room = (over: Partial<CardRoom> = {}): CardRoom => ({ stageWidth: STAGE.width, bar: { left: 12, top: 564, width: 642, height: 38 }, height: 116, legend: true, viewCard: null, caption: null, form: 'whole', bars: [], ...over })
/** Simulate's card, as that stage has it. */
const SIMULATES_CARD = { left: 12, top: 12, width: 340, height: 398 }
/** The widest caption a step can have on that stage, and on the stage of 1920 x 1080 (1572 x 974), as the page measures them. */
const WIDEST = 571
const WIDEST_LARGE_STAGE = 835
/** The nearest to a side of the stage that a fit does not read as standing beside that side. */
const OFF_THE_SIDE = EDGE_REACH + 1
/** What a fit reads for the card: its box from its top down to the stage's foot (./runDebugCard.css). */
const readByFit = (at: Box, stageHeight: number) => ({ x: at.left, y: at.top, width: at.width, height: stageHeight - at.top })
/** What a fit reads for the card on one row: the card's own box (./runDebugCard.css). */
const ownBox = (at: Box) => ({ x: at.left, y: at.top, width: at.width, height: at.height })
/** Observe's stage in a window of 1280 x 720, over the list of all work, with Observe's card and the playback bar as the page measures them. */
const OBSERVES_STAGE = { width: 932, height: 414 }
const OBSERVES_CARD = { left: 12, top: 12, width: 360, height: 100 }
const OBSERVES_BAR = { left: 12, top: 364, width: 642, height: 38 }

describe('how wide the card that steps a piece of work is along the foot', () => {
  it('is 560 px wherever the stage leaves that beside the legend’s column, and never wider', () => {
    expect(cardWidth(932)).toBe(CARD_WIDEST)
    expect(cardWidth(1280)).toBe(CARD_WIDEST)
    expect(cardWidth(1572)).toBe(CARD_WIDEST)
    expect(cardWidth(853)).toBe(CARD_WIDEST)
  })

  it('is what the legend’s column leaves of a narrower stage, down to 320 px', () => {
    expect(cardWidth(800)).toBe(507)
    expect(cardWidth(700)).toBe(407)
    expect(cardWidth(613)).toBe(CARD_NARROWEST)
    expect(cardWidth(400)).toBe(CARD_NARROWEST)
  })

  it('is one width for a stage’s size: nothing else is asked', () => {
    expect(cardPlace(room()).width).toBe(cardPlace(room({ legend: false, height: 80 })).width)
  })
})

describe('where the card stands along the foot, in a view that tells no caption', () => {
  it('has its foot a gap above the playback bar', () => {
    const { top, height } = cardPlace(room())
    expect(top + height).toBe(564 - CARD_GAP)
  })

  it('stands right of the legend’s column where a legend is on the stage: the whole column, however wide the legend is drawn', () => {
    expect(cardPlace(room()).left).toBe(276)
  })

  it('has its left edge on the bar’s where no legend stands there, and never within the left side’s reach', () => {
    expect(cardPlace(room({ legend: false, bar: { left: 40, top: 564, width: 642, height: 38 } })).left).toBe(40)
    expect(cardPlace(room({ legend: false })).left).toBe(OFF_THE_SIDE)
  })

  it('has its left edge on the bar’s where the bar stands at the centre of a wide stage, clear of the legend', () => {
    expect(cardPlace(room({ stageWidth: 1572, bar: { left: 465, top: 924, width: 642, height: 38 } })).left).toBe(465)
  })

  it('stands right of the open view’s card wherever the view has one, however far down that card reaches: a step into a diagram, where it hangs lower, does not move the card', () => {
    expect(cardPlace(room({ stageWidth: 1000, viewCard: SIMULATES_CARD })).left).toBe(360)
    expect(cardPlace(room({ stageWidth: 1000, viewCard: { ...SIMULATES_CARD, top: 52, height: 470 } })).left).toBe(360)
  })

  it('never stands within the right side’s reach: on a stage too narrow for it beside the legend and the view’s card it lies as far right as that allows', () => {
    expect(cardPlace(room({ viewCard: SIMULATES_CARD })).left).toBe(932 - OFF_THE_SIDE - 560)
    const narrow = cardPlace(room({ stageWidth: 520, bar: { left: 12, top: 564, width: 300, height: 38 } }))
    expect(narrow.width).toBe(CARD_NARROWEST)
    expect(narrow.left).toBe(520 - OFF_THE_SIDE - CARD_NARROWEST)
    expect(cardPlace(room({ stageWidth: 300, bar: { left: 12, top: 564, width: 200, height: 38 } })).left).toBe(OFF_THE_SIDE)
  })

  it('is given its height by a fit, as the playback bar is: also on the stage of 1280 x 720, where its 560 px end beside the stage’s right side', () => {
    for (const [stage, viewCard] of [
      [STAGE, SIMULATES_CARD],
      [STAGE, null],
      [{ width: 520, height: 614 }, null],
      [{ width: 1572, height: 614 }, SIMULATES_CARD],
    ] as const) {
      const at = cardPlace(room({ stageWidth: stage.width, viewCard, height: 128 }))
      expect(stageInsets(stage, [readByFit(at, stage.height)])).toEqual({ left: 0, top: 0, right: 0, bottom: stage.height - at.top })
    }
  })
})

describe('the card as it comes, folded on one row', () => {
  it('is up to 900 px wide along the foot, where the whole card is 560: its one line names the piece of work and says where it stands beside the six buttons', () => {
    expect(CARD_WIDEST_FOLDED).toBe(900)
    expect(cardPlace(room({ stageWidth: 1572, form: 'folded', height: 50 })).width).toBe(CARD_WIDEST_FOLDED)
    expect(cardPlace(room({ stageWidth: 1572, height: 128 })).width).toBe(CARD_WIDEST)
  })

  it('on the stage of 1280 x 720 it is what the legend’s column leaves, wide enough for one row, and stands where the whole card stands', () => {
    const folded = cardPlace(room({ form: 'folded', height: 50 }))
    const whole = cardPlace(room({ height: 50 }))
    expect(folded.width).toBeGreaterThanOrEqual(CARD_ONE_ROW)
    expect([folded.left, folded.top]).toEqual([whole.left, whole.top])
  })

  it('takes what the stage has right of the column of the view’s card, and never reaches back into that column', () => {
    const viewCard = { left: 12, top: 12, width: 341, height: 400 }
    const at = cardPlace(room({ stageWidth: 1228, form: 'folded', height: 50, viewCard }))
    expect(at.left).toBe(viewCard.left + viewCard.width + CARD_GAP)
    expect(at.left + at.width).toBe(1228 - OFF_THE_SIDE)
    expect(at.width).toBe(850)
  })
})

describe('the card on one row, in a view whose own card says its other lines', () => {
  const inObserve = (over: Partial<CardRoom> = {}) => room({ stageWidth: OBSERVES_STAGE.width, bar: OBSERVES_BAR, height: 50, viewCard: OBSERVES_CARD, form: 'row', ...over })

  it('is as wide as the legend’s column leaves of the stage, up to 760 px: wide enough for one row on the stage of 1280 x 720', () => {
    expect(cardPlace(inObserve()).width).toBe(639)
    expect(cardPlace(inObserve()).width).toBeGreaterThanOrEqual(CARD_ONE_ROW)
    expect(cardPlace(inObserve({ stageWidth: 1572 })).width).toBe(CARD_WIDEST_ROW)
    expect(cardPlace(inObserve({ stageWidth: 613 })).width).toBe(CARD_NARROWEST)
  })

  it('stands a gap above the playback bar’s row, right of the legend’s column, as the whole card does', () => {
    const at = cardPlace(inObserve())
    expect(at.top + at.height).toBe(OBSERVES_BAR.top - CARD_GAP)
    expect(at.left).toBe(932 - OFF_THE_SIDE - 639)
    expect(at.left).toBeGreaterThanOrEqual(12 + 256 + CARD_GAP)
  })

  it('is given nothing by a fit, at any size of the stage and in two rows too: what Observe frames is framed as with the card away', () => {
    for (const [stage, height] of [
      [OBSERVES_STAGE, 50],
      [OBSERVES_STAGE, 82],
      [{ width: 1572, height: 620 }, 50],
      [{ width: 520, height: 414 }, 82],
    ] as const) {
      const at = cardPlace(inObserve({ stageWidth: stage.width, height }))
      expect(stageInsets(stage, [ownBox(at)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
    }
  })

  it('the whole card on that stage took 186 px of its 414 from every fit', () => {
    const at = cardPlace(inObserve({ form: 'whole', height: 128 }))
    expect(stageInsets(OBSERVES_STAGE, [readByFit(at, OBSERVES_STAGE.height)]).bottom).toBe(186)
  })
})

describe('the card where a bar of the stage’s right-hand corner would lie under it: in 3D the camera’s bar', () => {
  /** The camera’s bar and the zoom bar under it as the page measures them in 3D: a window of 1280 x 720, Observe’s low stage there, 1920 x 1080. */
  const CAMERA = { x: 662, y: 520, width: 258, height: 38 }
  const ZOOM = { x: 716, y: 564, width: 204, height: 38 }
  const CAMERA_IN_OBSERVE = { x: 662, y: 320, width: 258, height: 38 }
  const CAMERA_LARGE = { x: 1302, y: 880, width: 258, height: 38 }
  const LARGE = { stageWidth: 1572, bar: { left: 465, top: 924, width: 642, height: 38 } }
  const LEGEND = { x: 12, y: 478, width: 256, height: 78 }
  const inObserve = (over: Partial<CardRoom> = {}) => room({ stageWidth: OBSERVES_STAGE.width, bar: OBSERVES_BAR, height: 50, viewCard: OBSERVES_CARD, form: 'row', ...over })

  it('along the foot it stands a gap above that bar, as wide and as far left as it was, and a fit gives it that much more', () => {
    const usual = cardPlace(room({ viewCard: SIMULATES_CARD, height: 128 }))
    const at = cardPlace(room({ viewCard: SIMULATES_CARD, height: 128, bars: [CAMERA, ZOOM, LEGEND, readByFit(usual, STAGE.height)] }))
    expect(at).toEqual({ ...usual, top: CAMERA.y - CARD_GAP - 128 })
    expect(usual.top - at.top).toBe(44)
    expect(stageInsets(STAGE, [readByFit(usual, STAGE.height)]).bottom).toBe(186)
    expect(stageInsets(STAGE, [readByFit(at, STAGE.height)])).toEqual({ left: 0, top: 0, right: 0, bottom: 230 })
  })

  it('stands where it stood once it is above the bar: its own box, read from the page again, lifts it no further', () => {
    const lifted = cardPlace(room({ viewCard: SIMULATES_CARD, height: 128, bars: [CAMERA] }))
    expect(cardPlace(room({ viewCard: SIMULATES_CARD, height: 128, bars: [CAMERA, readByFit(lifted, STAGE.height)] }))).toEqual(lifted)
    const row = cardPlace(inObserve({ bars: [CAMERA_IN_OBSERVE] }))
    expect(cardPlace(inObserve({ bars: [ownBox(row), CAMERA_IN_OBSERVE, ownBox(cardPlace(inObserve()))] }))).toEqual(row)
  })

  it('on one row it stands a gap above that bar and a fit still gives it nothing', () => {
    const at = cardPlace(inObserve({ bars: [CAMERA_IN_OBSERVE] }))
    expect(at).toEqual({ ...cardPlace(inObserve()), top: CAMERA_IN_OBSERVE.y - CARD_GAP - 50 })
    expect(stageInsets(OBSERVES_STAGE, [ownBox(at)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
  })

  it('in the corner it stands a gap above that bar at both sizes of the window, and is a corner for a fit still', () => {
    for (const [over, stageHeight, camera, caption, height] of [
      [{}, 614, CAMERA, WIDEST, 104],
      [LARGE, 974, CAMERA_LARGE, WIDEST_LARGE_STAGE, 84],
    ] as const) {
      const usual = cardPlace(room({ ...over, caption, height }))
      const at = cardPlace(room({ ...over, caption, height, bars: [camera] }))
      expect(at).toEqual({ ...usual, top: camera.y - CARD_GAP - height })
      expect(stageInsets({ width: at.left + at.width + 12, height: stageHeight }, [readByFit(at, stageHeight)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
    }
  })

  it('stands where it stood beside that bar: along the foot of the stage of 1920 x 1080, and in 2D, where the bar is not drawn', () => {
    expect(cardPlace(room({ ...LARGE, height: 128, bars: [CAMERA_LARGE] }))).toEqual(cardPlace(room({ ...LARGE, height: 128 })))
    expect(cardPlace(room({ height: 128, bars: [ZOOM, LEGEND] }))).toEqual(cardPlace(room({ height: 128 })))
  })

  it('gives way to nothing else of the stage’s bars: not to a bar on the playback bar’s row, a card, or a bar away from the right side', () => {
    const usual = cardPlace(room({ height: 128 }))
    const onTheRow = { ...CAMERA, y: 530 }
    const aCard = { ...CAMERA, y: 440, height: 80 }
    const awayFromTheSide = { ...CAMERA, x: 400 }
    expect(cardPlace(room({ height: 128, bars: [onTheRow, aCard, awayFromTheSide] }))).toEqual(usual)
  })

  it('stands above every bar of that corner it would lie on, the lowest first', () => {
    const over = { ...CAMERA, y: 380 }
    expect(cardPlace(room({ height: 128, bars: [over, CAMERA] })).top).toBe(over.y - CARD_GAP - 128)
    const clear = { ...CAMERA, y: 300 }
    expect(cardPlace(room({ height: 128, bars: [clear, CAMERA] })).top).toBe(CAMERA.y - CARD_GAP - 128)
  })
})

describe('where the card stands in the corner, in a view that tells a caption at the middle of the foot', () => {
  it('has its six buttons in two rows of three where the widest caption leaves no room for one row: 160 px on the stage of 1280 x 720', () => {
    expect(cornerWidth(932, WIDEST)).toBe(CARD_TWO_ROWS)
    expect(CARD_TWO_ROWS).toBeLessThanOrEqual(160)
  })

  it('is the card as it is where the widest caption leaves the room: 348 px on the stage of 1920 x 1080, and never wider than 560', () => {
    expect(cornerWidth(1572, WIDEST_LARGE_STAGE)).toBe(348)
    expect(cornerWidth(1572, WIDEST_LARGE_STAGE)).toBeGreaterThanOrEqual(CARD_NARROWEST)
    expect(cornerWidth(3000, WIDEST_LARGE_STAGE)).toBe(CARD_WIDEST)
  })

  it('stands beside the stage’s right side, as far from it as the bars, a gap above the bar’s row and clear of the widest caption’s span', () => {
    for (const [stageWidth, caption] of [
      [932, WIDEST],
      [1572, WIDEST_LARGE_STAGE],
    ]) {
      const at = cardPlace(room({ stageWidth, caption, height: 104 }))
      expect(at.left + at.width).toBe(stageWidth - 12)
      expect(at.top + at.height).toBe(564 - CARD_GAP)
      expect(at.left).toBeGreaterThanOrEqual((stageWidth + caption) / 2 + CARD_GAP)
    }
  })

  it('stands still from step to step and from view card to view card: nothing but the stage’s width and the widest caption is asked', () => {
    const at = cardPlace(room({ caption: WIDEST, height: 104 }))
    expect(cardPlace(room({ caption: WIDEST, height: 104, legend: false, viewCard: SIMULATES_CARD, bar: { left: 300, top: 564, width: 300, height: 38 } }))).toEqual(at)
  })

  it('is a corner for a fit, as the legend is at the left: the framing is the same with the card and without it', () => {
    for (const [stage, caption] of [
      [STAGE, WIDEST],
      [{ width: 1572, height: 614 }, WIDEST_LARGE_STAGE],
    ] as const) {
      const at = cardPlace(room({ stageWidth: stage.width, caption, height: 104 }))
      expect(stageInsets(stage, [readByFit(at, stage.height)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
    }
  })

  it('on a stage too narrow for two rows beside the caption they stand in that corner all the same, and never past the stage’s left edge', () => {
    expect(cardPlace(room({ stageWidth: 600, caption: 552 })).left).toBe(600 - 12 - CARD_TWO_ROWS)
    expect(cardPlace(room({ stageWidth: 150, caption: 102 })).left).toBe(12)
  })
})
