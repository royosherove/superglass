import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const invalidate = vi.hoisted(() => vi.fn())
vi.mock('../bridge', () => ({ bridge: { root: null }, invalidate }))

import { bridge } from '../bridge'
import type { Box } from './plateLayout'
import {
  CAPTION_ABOVE,
  CAPTION_BARE,
  CAPTION_CHARS,
  CAPTION_LARGE,
  CAPTION_LINES,
  captionFont,
  captionForAudience,
  captionHeight,
  captionIsBare,
  captionLines,
  captionLower,
  captionMetrics,
  captionPlace,
  captionRoom,
  captionWidest,
  legendCorner,
  setLegendCorner,
  setTextBoxes,
  stageBars,
  textBoxes,
  textBoxesOf,
  USUAL_BARS,
} from './stageText'

const box = (x: number, y: number, width = 100, height = 20): Box => ({ x, y, width, height })

describe('the boxes of the texts on the stage', () => {
  beforeEach(() => {
    for (const owner of ['caption', 'plates', 'legend', 'badges'] as const) setTextBoxes(owner, [])
    invalidate.mockClear()
  })

  it('answers nothing while nothing is drawn', () => {
    expect(textBoxes()).toEqual([])
    expect(textBoxes('plates')).toEqual([])
    expect(textBoxesOf('caption')).toEqual([])
  })

  it('gives everybody’s boxes, or everybody’s but one owner’s own', () => {
    setTextBoxes('caption', [box(300, 600)])
    setTextBoxes('plates', [box(10, 10), box(200, 10)])
    setTextBoxes('legend', [box(16, 500)])
    setTextBoxes('badges', [box(50, 300)])
    expect(textBoxes()).toEqual([box(300, 600), box(10, 10), box(200, 10), box(16, 500), box(50, 300)])
    // What a shape's line gives way to: the caption, the plates, the legend plate.
    expect(textBoxes('badges')).toEqual([box(300, 600), box(10, 10), box(200, 10), box(16, 500)])
    expect(textBoxes('plates')).toEqual([box(300, 600), box(16, 500), box(50, 300)])
    expect(textBoxesOf('legend')).toEqual([box(16, 500)])
  })

  it('asks for one more frame when an owner’s boxes are other than before, and for none when they are the same', () => {
    setTextBoxes('caption', [box(300, 600)])
    expect(invalidate).toHaveBeenCalledTimes(1)
    setTextBoxes('caption', [box(300, 600)])
    setTextBoxes('caption', [box(300.2, 600.3)])
    expect(invalidate).toHaveBeenCalledTimes(1)
    setTextBoxes('caption', [box(300, 590)])
    expect(invalidate).toHaveBeenCalledTimes(2)
    setTextBoxes('caption', [box(300, 590), box(0, 0)])
    expect(invalidate).toHaveBeenCalledTimes(3)
    setTextBoxes('caption', [])
    expect(invalidate).toHaveBeenCalledTimes(4)
    setTextBoxes('caption', [])
    setTextBoxes('plates', [])
    expect(invalidate).toHaveBeenCalledTimes(4)
  })

  it('keeps its own copy: a list its owner changes afterwards changes nothing', () => {
    const mine = [box(1, 2)]
    setTextBoxes('plates', mine)
    mine[0].x = 500
    mine.push(box(9, 9))
    expect(textBoxes()).toEqual([box(1, 2)])
  })

  it('answers the same list until something changes', () => {
    setTextBoxes('plates', [box(1, 2)])
    expect(textBoxes('badges')).toBe(textBoxes('badges'))
    const before = textBoxes()
    setTextBoxes('legend', [box(3, 4)])
    expect(textBoxes()).not.toBe(before)
    expect(textBoxes()).toEqual([box(1, 2), box(3, 4)])
  })
})

describe('the bars and cards of the interface on the stage', () => {
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height })
  const element = (box: ReturnType<typeof rect>, hidden = false) => ({ getBoundingClientRect: () => box, hidden })
  const scene = bridge as unknown as { root: unknown }
  let now = 10_000
  let elements: Array<ReturnType<typeof element>> = []

  beforeEach(() => {
    // Past what was read the last time.
    now += 1000
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('document', { querySelectorAll: () => elements })
    vi.stubGlobal('getComputedStyle', (el: { hidden: boolean }) => ({ visibility: el.hidden ? 'hidden' : 'visible' }))
    // A stage of 932 x 614 that begins 52 px from the left of the page and 80 from its top.
    scene.root = { gl: { domElement: { getBoundingClientRect: () => rect(52, 80, 932, 614) } } }
  })

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    scene.root = null
  })

  it('answers them in pixels of the stage, without what is hidden, empty or beside the stage', () => {
    elements = [
      element(rect(64, 92, 320, 96)), // the open view's card, at the top left of the stage
      element(rect(64, 644, 642, 38)), // the playback bar
      element(rect(64, 550, 240, 86), true), // a card that is hidden
      element(rect(1000, 100, 200, 300)), // beside the stage
      element(rect(100, 100, 0, 0)), // nothing
    ]
    expect(stageBars()).toEqual([
      { x: 12, y: 12, width: 320, height: 96 },
      { x: 12, y: 564, width: 642, height: 38 },
    ])
  })

  it('reads the page four times a second at the most, and asks for a frame when a bar came, went or moved', () => {
    elements = [element(rect(64, 644, 642, 38))]
    const first = stageBars()
    expect(first).toHaveLength(1)
    invalidate.mockClear()
    elements = [element(rect(64, 644, 642, 38)), element(rect(64, 92, 320, 96))]
    now += 100
    expect(stageBars()).toBe(first)
    expect(invalidate).not.toHaveBeenCalled()
    now += 200
    expect(stageBars()).toHaveLength(2)
    expect(invalidate).toHaveBeenCalledTimes(1)
    // The same bars the next time: the same list, and no frame.
    now += 300
    const again = stageBars()
    now += 300
    expect(stageBars()).toBe(again)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('reads once more when a kept answer has aged, though nothing is drawn, and asks for a frame only where a bar came', () => {
    elements = [element(rect(64, 644, 642, 38))]
    stageBars()
    invalidate.mockClear()
    now += 100
    stageBars()
    stageBars()
    expect(vi.getTimerCount()).toBe(1)
    elements = [element(rect(64, 644, 642, 38)), element(rect(64, 92, 320, 96))]
    now += 150
    vi.advanceTimersByTime(150)
    expect(invalidate).toHaveBeenCalledTimes(1)
    now += 10
    expect(stageBars()).toHaveLength(2)
    now += 240
    vi.advanceTimersByTime(240)
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reads the page at once for whoever asks so, however lately it was read', () => {
    elements = [element(rect(64, 644, 642, 38))]
    const first = stageBars()
    invalidate.mockClear()
    elements = [element(rect(64, 644, 642, 38)), element(rect(64, 92, 320, 96))]
    now += 10
    expect(stageBars()).toBe(first)
    expect(stageBars(true)).toHaveLength(2)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('has none where there is no stage to measure', () => {
    scene.root = null
    expect(stageBars()).toEqual([])
  })
})

describe('the corner of the legend plate', () => {
  it('is the bottom left until a capture of slides asks for the top right, and a change asks for a frame', () => {
    expect(legendCorner()).toBe('bottomLeft')
    invalidate.mockClear()
    setLegendCorner('bottomLeft')
    expect(invalidate).not.toHaveBeenCalled()
    setLegendCorner('topRight')
    expect(legendCorner()).toBe('topRight')
    expect(invalidate).toHaveBeenCalledTimes(1)
    setLegendCorner('topRight')
    expect(invalidate).toHaveBeenCalledTimes(1)
    setLegendCorner('bottomLeft')
    expect(legendCorner()).toBe('bottomLeft')
    expect(invalidate).toHaveBeenCalledTimes(2)
  })
})

describe('the size of the caption', () => {
  it('sets its words at 2.1% of the stage’s height, between 14 and 40 px', () => {
    expect(captionFont(400)).toBe(14)
    expect(captionFont(614)).toBe(14)
    expect(captionFont(720)).toBeCloseTo(15.12, 5)
    expect(captionFont(1080)).toBeCloseTo(22.68, 5)
    expect(captionFont(1400)).toBeCloseTo(29.4, 5)
    expect(captionFont(2400)).toBe(40)
    expect(captionFont(Number.NaN)).toBe(14)
  })

  it('sets its title at eight tenths of its words', () => {
    for (const height of [400, 614, 1080, 2400]) {
      const metrics = captionMetrics(height, false)
      expect(metrics.font).toBe(captionFont(height))
      expect(metrics.titleFont).toBeCloseTo(metrics.font * 0.8, 10)
    }
  })

  it('is a third larger for an audience, once', () => {
    expect(CAPTION_LARGE).toBeCloseTo(4 / 3, 10)
    for (const height of [400, 614, 1080, 2400]) {
      const usual = captionMetrics(height, false)
      const large = captionMetrics(height, true)
      expect(large.font).toBeCloseTo((usual.font * 4) / 3, 10)
      expect(large.titleFont).toBeCloseTo((usual.titleFont * 4) / 3, 10)
      expect(large.line).toBeCloseTo((usual.line * 4) / 3, 10)
      expect(large.padY).toBeCloseTo((usual.padY * 4) / 3, 10)
    }
    // Presenting with a caption that already says 'large' is still one third: whoever paints passes one flag.
    expect(captionMetrics(1080, true).font).toBeCloseTo(30.24, 5)
    expect(captionMetrics(2400, true).font).toBeCloseTo(53.333, 2)
    expect(captionMetrics(400, true).font).toBeCloseTo(18.667, 2)
  })
})

describe('the caption for an audience', () => {
  it('is large when it says so, and while someone presents whatever its size says', () => {
    expect(captionForAudience(undefined, false)).toBe(false)
    expect(captionForAudience('normal', false)).toBe(false)
    expect(captionForAudience('large', false)).toBe(true)
    expect(captionForAudience(undefined, true)).toBe(true)
    expect(captionForAudience('normal', true)).toBe(true)
    expect(captionForAudience('large', true)).toBe(true)
  })

  it('is a third larger once while presenting, with a caption that says large too: never twice', () => {
    for (const height of [500, 614, 900, 1400]) {
      const usual = captionMetrics(height, captionForAudience(undefined, false)).font
      const presenting = captionMetrics(height, captionForAudience(undefined, true)).font
      const large = captionMetrics(height, captionForAudience('large', false)).font
      const both = captionMetrics(height, captionForAudience('large', true)).font
      expect(presenting).toBeCloseTo((usual * 4) / 3, 10)
      expect(large).toBe(presenting)
      expect(both).toBe(presenting)
    }
    // The words on stages 500, 614, 900 and 1400 px high: 14, 14, 18.9 and 29.4 px; for an audience 18.67, 18.67, 25.2 and 39.2.
    expect([500, 614, 900, 1400].map((height) => Number(captionFont(height).toFixed(2)))).toEqual([14, 14, 18.9, 29.4])
    expect([500, 614, 900, 1400].map((height) => Number(captionMetrics(height, true).font.toFixed(2)))).toEqual([18.67, 18.67, 25.2, 39.2])
  })

  it('has nothing under it in a picture, while presenting and with the interface hidden', () => {
    expect(captionIsBare({ exporting: false, presenting: false, showUI: true })).toBe(false)
    expect(captionIsBare({ exporting: true, presenting: false, showUI: true })).toBe(true)
    expect(captionIsBare({ exporting: false, presenting: true, showUI: true })).toBe(true)
    expect(captionIsBare({ exporting: false, presenting: false, showUI: false })).toBe(true)
  })
})

describe('the lines of the caption', () => {
  /** Every character is 6 wide. */
  const measure = (text: string): number => text.length * 6
  const long =
    'The reviewer reads the close pack line by line and sends it back with changes when the accruals do not add up; then the lead agent takes the pack apart again, asks the ledger for every entry of March and writes the summary a second time.'

  it('breaks at 64 characters however wide the frame is', () => {
    const lines = captionLines(long, 10_000, measure)
    expect(lines).toHaveLength(CAPTION_LINES)
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(CAPTION_CHARS)
    // Full lines: each is as long as the words allow.
    expect(lines[0].length).toBeGreaterThan(CAPTION_CHARS - 12)
    expect(lines[2].endsWith('…')).toBe(true)
  })

  it('breaks earlier where the frame is narrower than 64 characters', () => {
    const lines = captionLines(long, 240, measure)
    expect(lines).toHaveLength(3)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(240)
  })

  it('leaves a short caption as it is, a line break starting a new line', () => {
    expect(captionLines('Reviewer approves.', 600, measure)).toEqual(['Reviewer approves.'])
    expect(captionLines('One.\nTwo.', 600, measure)).toEqual(['One.', 'Two.'])
    expect(captionLines('   ', 600, measure)).toEqual([])
  })

  it('cuts a word longer than a line at 64 characters', () => {
    const lines = captionLines('x'.repeat(150), 10_000, measure)
    expect(lines.map((line) => line.length)).toEqual([64, 64, 22])
  })

  it('gives one line where one is asked, cut at 64 characters and at its room, and three where none is said', () => {
    expect(captionLines('Reviewer approves.', 600, measure, 1)).toEqual(['Reviewer approves.'])
    const [wide, ...more] = captionLines(long, 10_000, measure, 1)
    expect([more, wide.length <= CAPTION_CHARS, wide.length > CAPTION_CHARS - 12, wide.endsWith('…')]).toEqual([[], true, true, true])
    const [narrow, ...rest] = captionLines(long, 240, measure, 1)
    expect([rest, measure(narrow) <= 240, narrow.endsWith('…')]).toEqual([[], true, true])
    expect(captionLines(long, 240, measure)).toHaveLength(CAPTION_LINES)
  })
})

describe('where the caption stands', () => {
  it('has its lower edge 6% of the frame above the bottom when nothing stands under it', () => {
    expect(CAPTION_BARE).toBe(0.06)
    expect(captionLower(720, true, 300)).toBeCloseTo(43.2, 10)
    expect(captionLower(1080, true, 0)).toBeCloseTo(64.8, 10)
  })

  it('stands 12 px above what stands along the bottom of the stage otherwise', () => {
    expect(CAPTION_ABOVE).toBe(12)
    expect(captionLower(720, false, 50)).toBe(62)
    expect(captionLower(720, false, 181)).toBe(193)
    expect(captionLower(720, false, 0)).toBe(12)
  })

})

describe('where the caption stands among the bars and cards of the interface', () => {
  /** A caption of a title and three full lines of 14 px words, and a short one of one line. */
  const full = { width: 398, height: 93.46 }
  const short = { width: 139, height: 38.36 }
  const card: Box = { x: 12, y: 12, width: 320, height: 94.98 }
  /** What floats on a stage this large, as measured in the app: the open view's card, the legend card, the playback bar, zoom and grid, and in the 3D view the camera's bar and the view cube's corner. */
  const stage = (width: number, height: number, spatial: boolean, legend: Box, playbackWide: number): Box[] => {
    const bars: Box[] = [
      { x: width - 270, y: height - 50, width: 258, height: 38 },
      { x: 12, y: height - 50, width: playbackWide, height: 38 },
      card,
      legend,
    ]
    if (spatial) bars.push({ x: width - 270, y: height - 94, width: 258, height: 38 }, { x: width - 120, y: 0, width: 120, height: 120 })
    return bars
  }
  const boxOf = (frame: { height: number }, size: { width: number; height: number }, place: { left: number; lower: number }): Box => ({
    x: place.left,
    y: frame.height - place.lower - size.height,
    width: size.width,
    height: size.height,
  })
  const lies = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  const covered = (box: Box, bars: readonly Box[]): number => bars.reduce((sum, bar) => sum + lies(box, bar), 0)

  it('stands at the bottom centre, 12 px above the highest of what stands along the bottom under it', () => {
    // A window of 1280 x 720: the stage is 932 x 614.
    const frame = { width: 932, height: 614 }
    const legend: Box = { x: 12, y: 444, width: 240, height: 112 }
    // The flat view: the playback bar alone is under it (its top 50 px above the bottom).
    expect(captionPlace(frame, full, stage(932, 614, false, legend, 642))).toEqual({ left: 267, lower: 62 })
    // The 3D view: it crosses the camera's bar by 3 px, whose top is 94 px above the bottom.
    expect(captionPlace(frame, full, stage(932, 614, true, legend, 642))).toEqual({ left: 267, lower: 106 })
    // A short one crosses neither that nor the legend card.
    expect(captionPlace(frame, short, stage(932, 614, true, legend, 642))).toEqual({ left: 396.5, lower: 62 })
    // A wide one for an audience reaches over the legend card: above that, 170 px above the bottom.
    expect(captionPlace(frame, { width: 520, height: 120 }, stage(932, 614, true, legend, 642))).toEqual({ left: 206, lower: 182 })
  })

  it('stands 12 px above the bottom where nothing stands under it', () => {
    expect(captionPlace({ width: 932, height: 614 }, full, [])).toEqual({ left: 267, lower: 12 })
    // What floats higher than 140 px above the bottom does not stand along it.
    expect(captionPlace({ width: 932, height: 614 }, full, [{ x: 300, y: 300, width: 200, height: 40 }])).toEqual({ left: 267, lower: 12 })
  })

  it('does not count a card that hangs from the top of a low stage as standing along the bottom', () => {
    // A stage of 242 px: the card's lower edge is within 140 px of the bottom, and there is no room above it.
    const frame = { width: 848, height: 242 }
    const place = captionPlace(frame, short, [card, { x: 12, y: 192, width: 558, height: 38 }])
    expect(place).toEqual({ left: 354.5, lower: 62 })
  })

  it('keeps its place above the legend card on a low stage while that is clear of the card at the top', () => {
    // A window of 1000 x 560: the stage is 652 x 454, the legend card's top 170 px above its bottom.
    const bars = stage(652, 454, true, { x: 12, y: 284, width: 240, height: 112 }, 362)
    expect(captionPlace({ width: 652, height: 454 }, full, bars)).toEqual({ left: 127, lower: 182 })
  })

  it('moves aside, above the playback bar, where the place above the legend card is under the card at the top', () => {
    // A window of 900 x 480 with the dock open, the flat view: the stage is 848 x 242.
    let frame = { width: 848, height: 242 }
    let bars = stage(848, 242, false, { x: 12, y: 115, width: 240, height: 69 }, 558)
    // Where it stood: above the legend card, a quarter of it under the card at the top.
    expect(covered(boxOf(frame, full, { left: 225, lower: 139 }), bars)).toBeGreaterThan(9000)
    let place = captionPlace(frame, full, bars)
    expect(place).toEqual({ left: 344, lower: 62 })
    expect(covered(boxOf(frame, full, place), bars)).toBe(0)
    // The groups of buttons inside the playback bar are toolbars too, 5 px lower than the bar: it stands 12 px
    // above the bar all the same, not above one of them.
    const inner: Box[] = [
      { x: 17, y: 197, width: 157, height: 28 },
      { x: 338, y: 197, width: 227, height: 28 },
    ]
    expect(captionPlace(frame, full, [...bars, ...inner])).toEqual({ left: 344, lower: 62 })

    // A window of 760 x 480, the flat view: the stage is 708 x 374.
    frame = { width: 708, height: 374 }
    bars = stage(708, 374, false, { x: 12, y: 204, width: 240, height: 112 }, 418)
    expect(covered(boxOf(frame, full, { left: 155, lower: 182 }), bars)).toBeGreaterThan(1000)
    place = captionPlace(frame, full, bars)
    expect(place).toEqual({ left: 264, lower: 62 })
    expect(covered(boxOf(frame, full, place), bars)).toBe(0)
  })

  it('goes as far aside as the frame goes, and takes the place where the least of it is covered where nothing is free', () => {
    // A window of 1000 x 560 with the dock open, the 3D view: the stage is 652 x 322.
    let frame = { width: 652, height: 322 }
    let bars = stage(652, 322, true, { x: 12, y: 152, width: 240, height: 112 }, 362)
    let place = captionPlace(frame, full, bars)
    // Above the camera's bar, as far right as the frame goes: 2 px clear of the legend card, under nothing.
    expect(place).toEqual({ left: 254, lower: 106 })
    expect(covered(boxOf(frame, full, place), bars)).toBe(0)
    // Where it stood, a third of it was under the card at the top.
    expect(covered(boxOf(frame, full, { left: 127, lower: 182 }), bars)).toBeGreaterThan(12000)

    // A window of 1000 x 500 with the dock open: the stage is 652 x 262, too low for a caption of three lines
    // between the card at the top and the bars.
    frame = { width: 652, height: 262 }
    bars = stage(652, 262, true, { x: 12, y: 115, width: 240, height: 89 }, 362)
    place = captionPlace(frame, full, bars)
    const box = boxOf(frame, full, place)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(4)
    expect(box.x + box.width).toBeLessThanOrEqual(frame.width)
    const now = covered(box, bars)
    // Less than where it stood (half of it under the card), and less than at the centre above each bar.
    expect(now).toBeLessThan(covered(boxOf(frame, full, { left: 127, lower: 159 }), bars) * 0.6)
    for (const lower of [159, 106, 62, 12]) expect(now).toBeLessThanOrEqual(covered(boxOf(frame, full, { left: 127, lower }), bars))
    // A short caption has room on the same stage: at the centre, above the camera's bar.
    expect(captionPlace(frame, short, bars)).toEqual({ left: 256.5, lower: 106 })
  })

  it('stays where it is for half a square pixel, and in the frame when it is as wide as the frame', () => {
    const frame = { width: 652, height: 322 }
    const bars = stage(652, 322, true, { x: 12, y: 152, width: 240, height: 112 }, 362)
    const nudged = bars.map((bar) => ({ ...bar, y: bar.y + 0.001 }))
    expect(captionPlace(frame, full, nudged).left).toBe(captionPlace(frame, full, bars).left)
    const wide = captionPlace(frame, { width: 650, height: 93.46 }, bars)
    expect(wide.left).toBeGreaterThanOrEqual(0)
    expect(wide.left + 650).toBeLessThanOrEqual(652)
    expect(wide.lower).toBeLessThanOrEqual(322 - 93.46 - 4)
    // Wider than the frame: at the centre, since there is nowhere to go.
    expect(captionPlace(frame, { width: 700, height: 93.46 }, bars).left).toBe(-24)
  })
})

describe('captionRoom', () => {
  const tallest = (height: number, large: boolean): number => captionHeight(captionMetrics(height, large), CAPTION_LINES, true)

  it('is the tallest caption and what is under it: three lines, a title, its padding', () => {
    const metrics = captionMetrics(720, false)
    expect(tallest(720, false)).toBeCloseTo(3 * metrics.line + metrics.titleLine + 2 * metrics.padY, 10)
    // 15.12 px words: 63.5 of lines, 17.2 of title, 20.3 of padding.
    expect(tallest(720, false)).toBeCloseTo(100.94, 1)
  })

  it('with nothing under it: 6% of the frame and the caption', () => {
    expect(captionRoom(720, { large: false, bare: true })).toBeCloseTo(43.2 + tallest(720, false), 10)
    expect(captionRoom(1080, { large: false, bare: true })).toBeCloseTo(64.8 + tallest(1080, false), 10)
    expect(captionRoom(720, { large: true, bare: true })).toBeCloseTo(43.2 + tallest(720, true), 10)
  })

  it('above the bars otherwise: as high as the playback bar where there is no stage to measure', () => {
    expect(captionRoom(720, { large: false, bare: false })).toBeCloseTo(USUAL_BARS + CAPTION_ABOVE + tallest(720, false), 10)
    expect(captionRoom(614, { large: false, bare: false })).toBeCloseTo(USUAL_BARS + CAPTION_ABOVE + tallest(614, false), 10)
  })

  it('above what stands under the widest caption on the stage that is there', () => {
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height })
    const scene = bridge as unknown as { root: unknown }
    // A stage of 932 x 614 that begins 52 px from the left of the page and 80 from its top, in the 3D view.
    const elements = [rect(714, 600, 258, 38), rect(714, 644, 258, 38), rect(64, 644, 642, 38), rect(64, 92, 320, 95), rect(64, 524, 240, 112)].map((box) => ({ getBoundingClientRect: () => box }))
    vi.spyOn(performance, 'now').mockImplementation(() => 1e9)
    vi.stubGlobal('document', { querySelectorAll: () => elements })
    vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
    scene.root = { size: { width: 932, height: 614 }, gl: { domElement: { getBoundingClientRect: () => rect(52, 80, 932, 614) } } }
    try {
      // 64 characters of 14 px words reach over the legend card, whose top is 170 px above the bottom.
      expect(captionRoom(614, { large: false, bare: false })).toBeCloseTo(170 + CAPTION_ABOVE + tallest(614, false), 10)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      scene.root = null
    }
  })

  it('is measured with the widest caption that `captionWidest` names: a card that stands a pixel beside that span is not under it, one that reaches a pixel into it is', () => {
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height })
    const scene = bridge as unknown as { root: unknown }
    // A stage of 932 x 614 at the page's corner. One card stands on its foot, 100 px tall, right of the widest caption, which stands at the middle.
    const spanEnds = (932 + captionWidest(932, captionMetrics(614, false))) / 2
    let card = rect(spanEnds + 1, 514, 100, 100)
    const clock = vi.spyOn(performance, 'now')
    vi.stubGlobal('document', { querySelectorAll: () => [{ getBoundingClientRect: () => card }] })
    vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
    scene.root = { size: { width: 932, height: 614 }, gl: { domElement: { getBoundingClientRect: () => rect(0, 0, 932, 614) } } }
    try {
      // The page is read anew at each of the two moments.
      clock.mockReturnValue(2e9)
      expect(captionRoom(614, { large: false, bare: false })).toBeCloseTo(CAPTION_ABOVE + tallest(614, false), 10)
      card = rect(spanEnds - 1, 514, 100, 100)
      clock.mockReturnValue(3e9)
      expect(captionRoom(614, { large: false, bare: false })).toBeCloseTo(100 + CAPTION_ABOVE + tallest(614, false), 10)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      scene.root = null
    }
  })

  it('is taller for an audience by a third of the caption, not of what is under it', () => {
    const usual = captionRoom(900, { large: false, bare: true })
    const large = captionRoom(900, { large: true, bare: true })
    expect(large - usual).toBeCloseTo(tallest(900, false) / 3, 10)
  })

  it('grows with the stage between the two limits of the words', () => {
    const rooms = [400, 614, 1080, 2400].map((height) => captionRoom(height, { large: false, bare: true }))
    expect(rooms[0]).toBeLessThan(rooms[1])
    expect(rooms[1]).toBeLessThan(rooms[2])
    expect(rooms[2]).toBeLessThan(rooms[3])
    // 400 and 614 have the same words (14 px): only the 6% differs.
    expect(rooms[1] - rooms[0]).toBeCloseTo(214 * 0.06, 10)
  })
})

describe('the names of shapes in the book: a name in hand, every other name, what is printed at a rim', () => {
  const owners = ['caption', 'plates', 'legend', 'doors', 'hand', 'badges', 'names'] as const
  beforeEach(() => {
    for (const owner of owners) setTextBoxes(owner, [])
    invalidate.mockClear()
  })
  afterEach(() => {
    for (const owner of owners) setTextBoxes(owner, [])
  })

  it('leaves the ordinary names out of what a line under a shape gives way to, and keeps the names in hand and the rim in', () => {
    setTextBoxes('caption', [box(300, 600)])
    setTextBoxes('doors', [box(0, 40)])
    setTextBoxes('hand', [box(400, 200)])
    setTextBoxes('badges', [box(50, 300)])
    setTextBoxes('names', [box(700, 100), box(700, 140)])
    // A line gives way to no ordinary name: `names` is in no answer for the lines.
    expect(textBoxes('badges')).toEqual([box(300, 600), box(0, 40), box(400, 200)])
  })

  it('gives a tag every box of the book, the ordinary names among them', () => {
    setTextBoxes('caption', [box(300, 600)])
    setTextBoxes('doors', [box(0, 40)])
    setTextBoxes('hand', [box(400, 200)])
    setTextBoxes('badges', [box(50, 300)])
    setTextBoxes('names', [box(700, 100)])
    expect(textBoxes()).toEqual([box(300, 600), box(0, 40), box(400, 200), box(50, 300), box(700, 100)])
    expect(textBoxesOf('names')).toEqual([box(700, 100)])
    expect(textBoxesOf('hand')).toEqual([box(400, 200)])
  })

  it('leaves out an owner’s own boxes for the new owners as for the old', () => {
    setTextBoxes('hand', [box(400, 200)])
    setTextBoxes('names', [box(700, 100)])
    expect(textBoxes('names')).toEqual([box(400, 200)])
    expect(textBoxes('hand')).toEqual([box(700, 100)])
  })

  it('asks for a frame when the names move, and for none when they stay', () => {
    setTextBoxes('names', [box(700, 100)])
    expect(invalidate).toHaveBeenCalledTimes(1)
    setTextBoxes('names', [box(700.2, 100)])
    expect(invalidate).toHaveBeenCalledTimes(1)
    setTextBoxes('names', [box(710, 100)])
    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('keeps the marker on what is selected for who asks for it by name, and in no answer of the whole book: what reads the whole book answers what it answered before', () => {
    setTextBoxes('names', [box(700, 100)])
    const whole = textBoxes()
    const withoutTheLines = textBoxes('badges')
    setTextBoxes('here', [box(690, 60)])
    try {
      expect(textBoxesOf('here')).toEqual([box(690, 60)])
      expect(textBoxes()).toEqual(whole)
      expect(textBoxes('badges')).toEqual(withoutTheLines)
    } finally {
      setTextBoxes('here', [])
    }
  })

  it('keeps the start and end flags for who asks for them by name, and in no answer of the whole book: nothing steps aside for a flag', () => {
    setTextBoxes('names', [box(700, 100)])
    setTextBoxes('starts', [box(690, 60), box(40, 40)])
    try {
      expect(textBoxesOf('starts')).toEqual([box(690, 60), box(40, 40)])
      expect(textBoxes()).toEqual([box(700, 100)])
      for (const without of ['plates', 'badges', 'names', 'hand', 'breaks', 'starts'] as const) expect(textBoxes(without)).not.toContainEqual(box(690, 60))
    } finally {
      setTextBoxes('starts', [])
    }
    expect(textBoxesOf('starts')).toEqual([])
  })
})
