import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { setTextBoxes, stageBars } from '../factory/stageText'
import { cardOnBasic, cubeCornerOf, freeBeside, freeNow, freeOf, legendCornerOf, standsAtFirstRun } from './freeNow'
import { freePart } from './freePart'

const STAGE = { width: 1280, height: 720 }
/** The open view's card (it hangs from the top along the left edge) and the playback bar along the foot. */
const CARD = { x: 12, y: 12, width: 320, height: 300 }
const BAR = { x: 12, y: 670, width: 640, height: 38 }

/** A stage of this size on the page, with these bars and cards of the interface floating over it. */
function stage(boxes: ReadonlyArray<{ x: number; y: number; width: number; height: number }>, size: { width: number; height: number } = STAGE, at: { left: number; top: number } = { left: 0, top: 0 }): void {
  bridge.store = {
    getState: () => ({
      gl: { domElement: { getBoundingClientRect: () => ({ ...at, right: at.left + size.width, bottom: at.top + size.height, width: size.width, height: size.height }) } },
      size,
      invalidate: () => {},
    }),
  } as unknown as RootStore
  vi.stubGlobal('document', {
    querySelectorAll: () => boxes.map((box) => ({ getBoundingClientRect: () => ({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width, height: box.height }) })),
  })
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', showUI: true, exporting: false, presenting: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
  bridge.store = null
  standsAtFirstRun(false)
  // What was read of the page is forgotten.
  stageBars(true)
})

describe('the free part of a stage, for whoever frames into it: one rule of where nothing floats', () => {
  it('is the same part for the camera rig and for the playback in the AI factory interface', () => {
    stage([CARD, BAR])
    expect(freeOf(STAGE, true)).toEqual({ x: 332, y: 0, width: 948, height: 670 })
    expect(freeOf(STAGE, true)).toEqual(freeNow(true))
  })

  it('counts a tutorial’s card on Basic’s stage for whoever says so (the rig’s fits), and is the whole stage in Basic for everybody else', () => {
    stage([CARD, BAR])
    useUI.setState({ appMode: 'basic' })
    expect(freeOf(STAGE, true)).toBeNull()
    expect(freeOf(STAGE, true, true)).toEqual(freePart(STAGE, [CARD, BAR]))
  })

  it('counts a card of a first run on Basic’s stage as it counts a tutorial’s: for the rig’s fits, from when the card’s frame says that it stands until it says that it went, and for nobody else', () => {
    stage([CARD, BAR])
    useUI.setState({ appMode: 'basic' })
    expect(freeOf(STAGE, true, cardOnBasic(false))).toBeNull()
    standsAtFirstRun(true)
    expect(freeOf(STAGE, true, cardOnBasic(false))).toEqual(freePart(STAGE, [CARD, BAR]))
    expect([freeOf(STAGE, true), freeNow(true), legendCornerOf(STAGE)]).toEqual([null, null, null])
    standsAtFirstRun(false)
    expect(freeOf(STAGE, true, cardOnBasic(false))).toBeNull()
    expect(cardOnBasic(true)).toBe(true)
  })

  it('is the whole stage in a tutorial too with the interface hidden, while presenting and in a capture', () => {
    stage([CARD, BAR])
    for (const state of [{ showUI: false }, { presenting: true }, { exporting: true }]) {
      useUI.setState({ appMode: 'basic', ...state })
      expect(freeOf(STAGE, true, true)).toBeNull()
      useUI.setState({ showUI: true, exporting: false, presenting: false })
    }
  })

  it('is the same part while a caption is told: the caption’s room is the playback’s hold’s alone, so a fit and the layer’s sign stand where they stood', () => {
    stage([CARD, BAR])
    const without = freeOf(STAGE, true)
    // The scene has drawn a caption across the middle of the stage, 12 px above the playback bar.
    setTextBoxes('caption', [{ x: 400, y: 584, width: 480, height: 74 }])
    try {
      expect(freeOf(STAGE, true)).toEqual(without)
      expect(freeNow(true)).toEqual(without)
    } finally {
      setTextBoxes('caption', [])
    }
  })
})

describe('the free part of the stage beside a dialog that hangs over it: the same sum, with the dialog as one card more', () => {
  /** The dialog of "Connect this shape to…" in a window of 1280 x 720: from the top, 24 px off the right-hand edge. */
  const DIALOG = { left: 776, top: 86, right: 1256, bottom: 563 }

  it('ends at the dialog’s left edge, and at the bars as a fit reads them', () => {
    stage([BAR])
    expect(freeBeside(DIALOG, true)).toEqual({ x: 0, y: 0, width: 776, height: 670 })
  })

  it('is one sum with the cards: a view’s card on the other side and the dialog leave two fifths of the stage between them, as two cards do', () => {
    stage([CARD, BAR])
    expect(freeBeside(DIALOG, true)).toEqual(freePart(STAGE, [CARD, BAR, { x: 776, y: 86, width: 504, height: 477 }]))
    expect(freeBeside(DIALOG, true)?.width).toBeCloseTo(STAGE.width * 0.4, 6)
  })

  it('takes the dialog’s side whole: the air the dialog keeps from the window’s edge is no room for a shape', () => {
    stage([])
    expect(freeBeside(DIALOG, true)).toEqual({ x: 0, y: 0, width: 776, height: 720 })
    // A dialog that hangs toward the left-hand edge takes the left side.
    expect(freeBeside({ left: 24, top: 86, right: 504, bottom: 563 }, true)).toEqual({ x: 504, y: 0, width: 776, height: 720 })
  })

  it('counts the dialog where nothing else floats: with the interface hidden it is on the screen all the same', () => {
    stage([CARD, BAR])
    useUI.setState({ showUI: false })
    expect(freeOf(STAGE, true)).toBeNull()
    expect(freeBeside(DIALOG, true)).toEqual({ x: 0, y: 0, width: 776, height: 720 })
  })

  it('is measured from the stage’s corner on the page, and gives up no more than a fit gives a card', () => {
    stage([], { width: 932, height: 614 }, { left: 52, top: 80 })
    expect(freeBeside(DIALOG, true)).toEqual({ x: 0, y: 0, width: 724, height: 614 })
    // A stage that the dialog would take two thirds of keeps 55 per cent, as beside any card.
    stage([], { width: 720, height: 614 }, { left: 0, top: 80 })
    expect(freeBeside({ left: 216, top: 86, right: 696, bottom: 563 }, true)).toEqual({ x: 0, y: 0, width: 396, height: 614 })
  })

  it('is null where there is no stage to measure', () => {
    expect(freeBeside(DIALOG, true)).toBeNull()
  })
})

describe('the room beside a card that stands in the middle of the stage: the larger side it leaves free', () => {
  /** The stage at 1280 x 720 with the side panel open: 932 x 614, its corner 52 px in and 80 px down the window. */
  const SIZE = { width: 932, height: 614 }
  const AT = { left: 52, top: 80 }
  /** The open card of a shape, 324 px wide, by where its left-hand edge stands on the stage. */
  const card = (x: number) => ({ left: AT.left + x, top: AT.top + 180, right: AT.left + x + 324, bottom: AT.top + 420 })

  it('is that side whole, from the card’s edge to the stage’s, and nothing of it lies under the card', () => {
    stage([], SIZE, AT)
    // Left of the middle: the room is on the card's right.
    expect(freeBeside(card(200), true)).toEqual({ x: 524, y: 0, width: 408, height: 614 })
    // Right of the middle: on its left.
    expect(freeBeside(card(500), true)).toEqual({ x: 0, y: 0, width: 500, height: 614 })
  })

  it('is the right-hand side where the card stands in the very middle and the two are one size', () => {
    stage([], SIZE, AT)
    expect(freeBeside(card(304), true)).toEqual({ x: 628, y: 0, width: 304, height: 614 })
  })

  it('is measured in what the bars and the other cards leave: beside a view’s card the side that card stands on is the smaller one', () => {
    // A view's card along the left-hand edge of this stage, and the playback bar along its foot.
    stage(
      [
        { x: AT.left + 12, y: AT.top + 12, width: 320, height: 300 },
        { x: AT.left + 12, y: AT.top + 564, width: 640, height: 38 },
      ],
      SIZE,
      AT,
    )
    expect(freeBeside(card(420), true)).toEqual({ x: 744, y: 0, width: 188, height: 564 })
  })

  it('stays the sum it was for a card that hangs toward an edge, and for a thing as low as a bar', () => {
    stage([], SIZE, AT)
    // The card at the right-hand edge takes its side whole, which is under what a side gives up.
    expect(freeBeside(card(608), true)).toEqual({ x: 0, y: 0, width: 608, height: 614 })
    // A bar takes no width, wherever it is.
    expect(freeBeside({ left: AT.left + 300, top: AT.top + 300, right: AT.left + 620, bottom: AT.top + 338 }, true)).toEqual({ x: 0, y: 0, width: 932, height: 614 })
  })
})

describe('the legend’s corner, for the camera’s least move', () => {
  /** The legend's title line, 58 px above the foot of the stage, over the playback bar's row. */
  const LEGEND = { x: 12, y: 628, width: 154, height: 34 }

  it('is read from the boxes a fit reads: where the legend stands, with its air, down to the foot', () => {
    stage([CARD, BAR, LEGEND])
    stageBars(true)
    expect(legendCornerOf(STAGE)).toEqual({ x: 0, y: 616, width: 178, height: 104 })
  })

  it('is null where nothing floats for the camera: with the interface hidden, while presenting, in a capture, in Basic', () => {
    stage([CARD, BAR, LEGEND])
    stageBars(true)
    for (const state of [{ showUI: false }, { presenting: true }, { exporting: true }, { appMode: 'basic' as const }]) {
      useUI.setState(state)
      expect(legendCornerOf(STAGE)).toBeNull()
      useUI.setState({ appMode: 'factory', showUI: true, exporting: false, presenting: false })
    }
  })
})

describe('the view cube’s corner, for the camera’s least move', () => {
  const opened = useUI.getState().viewMode
  afterEach(() => useUI.setState({ viewMode: opened }))

  it('is the stage’s top right-hand corner where the 3D view shows the cube, 120 px in and down', () => {
    useUI.setState({ viewMode: '3d' })
    expect(cubeCornerOf(STAGE)).toEqual({ x: 1160, y: 0, width: 120, height: 120 })
  })

  it('stands where nothing of the interface floats too: the scene draws the cube, with the interface hidden as with it', () => {
    useUI.setState({ viewMode: '3d', showUI: false })
    expect(cubeCornerOf(STAGE)).toEqual({ x: 1160, y: 0, width: 120, height: 120 })
  })

  it('is null where no cube is on the stage: in the flat view, while presenting, in a capture', () => {
    for (const state of [{ viewMode: '2d' as const }, { presenting: true }, { exporting: true }]) {
      useUI.setState({ viewMode: '3d', ...state })
      expect(cubeCornerOf(STAGE)).toBeNull()
      useUI.setState({ exporting: false, presenting: false })
    }
  })
})

describe('the free part of the stage, for the playback', () => {
  it('is what the bars and cards along the edges leave of the stage, as a fit reads it', () => {
    stage([CARD, BAR])
    expect(freeNow(true)).toEqual({ x: 332, y: 0, width: 948, height: 670 })
    expect(freeNow(true)).toEqual(freePart(STAGE, [CARD, BAR]))
    // The card alone takes its width; the bar alone its height.
    stage([CARD])
    expect(freeNow(true)).toEqual({ x: 332, y: 0, width: 948, height: 720 })
    stage([BAR])
    expect(freeNow(true)).toEqual({ x: 0, y: 0, width: 1280, height: 670 })
  })

  it('is null for the whole stage: nothing floats, or what floats takes no room', () => {
    stage([])
    expect(freeNow(true)).toBeNull()
    // A toolbar over a selection, and the legend in its corner at the foot.
    stage([
      { x: 500, y: 300, width: 220, height: 38 },
      { x: 12, y: 500, width: 240, height: 170 },
    ])
    expect(freeNow(true)).toBeNull()
  })

  it('is null where nothing floats for the camera: in Basic, with the interface hidden, while presenting, in a capture', () => {
    stage([CARD, BAR])
    expect(freeNow(true)).not.toBeNull()
    for (const state of [{ appMode: 'basic' as const }, { showUI: false }, { presenting: true }, { exporting: true }]) {
      useUI.setState(state)
      expect(freeNow(true)).toBeNull()
      useUI.setState({ appMode: 'factory', showUI: true, exporting: false, presenting: false })
    }
    expect(freeNow(true)).not.toBeNull()
  })

  it('is null with no stage to measure', () => {
    expect(freeNow(true)).toBeNull()
    stage([CARD, BAR], { width: 0, height: 0 })
    expect(freeNow(true)).toBeNull()
  })

  it('reads the page four times a second at the most unless it is asked to read it now', () => {
    vi.useFakeTimers()
    try {
      stage([CARD])
      expect(freeNow(true)).toEqual({ x: 332, y: 0, width: 948, height: 720 })
      // The card is gone from the page; what was read a moment ago still stands, for a quarter of a second.
      stage([])
      expect(freeNow()).toEqual({ x: 332, y: 0, width: 948, height: 720 })
      vi.advanceTimersByTime(300)
      expect(freeNow()).toBeNull()
      // Asked to read now, it does.
      stage([CARD])
      expect(freeNow()).toBeNull()
      expect(freeNow(true)).toEqual({ x: 332, y: 0, width: 948, height: 720 })
    } finally {
      vi.useRealTimers()
    }
  })
})
