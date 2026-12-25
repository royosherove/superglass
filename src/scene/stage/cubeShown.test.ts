import { describe, expect, it } from 'vitest'
import { aReaderLooks, handToTheStage } from '../readersStage'
import { CUBE_CORNER, CUBE_MARGIN, cubeCorner, cubeDrawn, cubePassInFilm, cubeShown, cubeStands, filmHasShapeOfStage, LEAST_FRAME_FOR_CUBE } from './cubeShown'

describe('when the view cube is on the stage', () => {
  it('in the 3D view, not in the flat one', () => {
    expect(cubeShown({ viewMode: '3d', exporting: false, presenting: false, showUI: true })).toBe(true)
    expect(cubeShown({ viewMode: '2d', exporting: false, presenting: false, showUI: true })).toBe(false)
  })

  it('never in a picture: not while one is made, and not while someone presents', () => {
    expect(cubeShown({ viewMode: '3d', exporting: true, presenting: false, showUI: true })).toBe(false)
    expect(cubeShown({ viewMode: '3d', exporting: false, presenting: true, showUI: true })).toBe(false)
    expect(cubeShown({ viewMode: '3d', exporting: true, presenting: true, showUI: true })).toBe(false)
    expect(cubeShown({ viewMode: '2d', exporting: false, presenting: true, showUI: true })).toBe(false)
  })
})

describe('when the view cube is drawn', () => {
  const atWork = { exporting: false, filmShowsTools: false, presenting: false, showUI: true } as const
  const capture = { ...atWork, exporting: true } as const
  const film = { ...capture, filmShowsTools: true } as const

  it.each([
    ['at work in the 3D view', { ...atWork, viewMode: '3d' }, true, true],
    ['at work in the flat view', { ...atWork, viewMode: '2d' }, false, false],
    ['at work in front of a room', { ...atWork, viewMode: '3d', presenting: true }, false, false],
    ['in a capture in the 3D view', { ...capture, viewMode: '3d' }, false, false],
    ['in a capture in the flat view', { ...capture, viewMode: '2d' }, false, false],
    ['in the film that asked for the tools of the canvas, in the 3D view', { ...film, viewMode: '3d' }, true, false],
    ['in that film in the flat view', { ...film, viewMode: '2d' }, false, false],
    ['at work with the word of a film left on', { ...atWork, filmShowsTools: true, viewMode: '3d' }, true, true],
  ] as const)('%s', (_, ui, drawn, onStage) => {
    // What is drawn, and beside it what the room of the page, the fit of a view and the cards are told: that never moves in a film.
    expect([cubeDrawn(ui), cubeShown(ui)]).toEqual([drawn, onStage])
  })
})

describe('a film that has the shape of the stage', () => {
  it.each([
    ['a canvas of 1281 by 545 recorded as 1280 by 544', { width: 1281, height: 545 }, { width: 1280, height: 544 }, true],
    ['a canvas of 2560 by 1088 recorded as 1920 by 816', { width: 2560, height: 1088 }, { width: 1920, height: 816 }, true],
    ['a stage of 1280 by 544 in Full HD', { width: 1280, height: 544 }, { width: 1920, height: 1080 }, false],
    ['a stage of 1280 by 720 in Full HD', { width: 1280, height: 720 }, { width: 1920, height: 1080 }, true],
    ['a stage of 1280 by 718 in Full HD', { width: 1280, height: 718 }, { width: 1920, height: 1080 }, false],
    ['an upright stage in a wide film', { width: 600, height: 900 }, { width: 900, height: 600 }, false],
    ['a stage of no size', { width: 0, height: 0 }, { width: 1280, height: 544 }, false],
    ['a film of no size', { width: 1280, height: 544 }, { width: 0, height: 0 }, false],
    ['sizes that are no numbers', { width: Number.NaN, height: 544 }, { width: 1280, height: Number.POSITIVE_INFINITY }, false],
  ])('%s', (_, stage, film, same) => {
    expect(filmHasShapeOfStage(stage, film)).toBe(same)
  })
})

describe('where the view cube stands in a film', () => {
  /** Where the pass that draws the cube lays it in a film: how far its middle stands in from the right edge of the film and down from its top, and how far it is across, in pixels. */
  function inFilm(stage: { width: number; height: number }, film: { width: number; height: number }): { fromRight: number; fromTop: number; across: number } {
    const squeeze = cubePassInFilm(stage, film)
    // The pass spans the stage from -1 to 1 each way; the cube is 60 px across with its middle `CUBE_MARGIN` in from the top and the right.
    const [x, y] = [(1 - (2 * CUBE_MARGIN) / stage.width) * squeeze.x, (1 - (2 * CUBE_MARGIN) / stage.height) * squeeze.y]
    return { fromRight: ((1 - x) / 2) * film.width, fromTop: ((1 - y) / 2) * film.height, across: (60 / stage.width) * squeeze.x * film.width }
  }
  const near = ({ fromRight, fromTop, across }: ReturnType<typeof inFilm>) => [fromRight, fromTop, across].map((pixels) => Math.round(pixels * 10) / 10)

  it('in Full HD on a stage of 1280 by 544: its middle 102 px in from the right edge of the film and 234 down from its top, 90 px across and not stretched', () => {
    expect(near(inFilm({ width: 1280, height: 544 }, { width: 1920, height: 1080 }))).toEqual([102, 234, 90])
    const { x, y } = cubePassInFilm({ width: 1280, height: 544 }, { width: 1920, height: 1080 })
    // As wide as it is high: a pixel of the stage is one and a half pixels of the film both ways.
    expect([(x * 1920) / 1280, (y * 1080) / 544].map((scale) => Math.round(scale * 1e6) / 1e6)).toEqual([1.5, 1.5])
  })

  it('in an upright film on a wide stage: in the corner of the box of the stage in the middle of the film', () => {
    // A stage of 1280 by 544 in a film of 1080 by 1920 is 1080 by 459 there, 730.5 px under the top of the film.
    expect(near(inFilm({ width: 1280, height: 544 }, { width: 1080, height: 1920 }))).toEqual([57.4, 787.9, 50.6])
  })

  it.each([
    ['a canvas of 1281 by 545 recorded as 1280 by 544', { width: 1281, height: 545 }, { width: 1280, height: 544 }],
    ['a canvas of 2560 by 1088 recorded as 1920 by 816', { width: 2560, height: 1088 }, { width: 1920, height: 816 }],
    ['a stage of 1280 by 720 in Full HD', { width: 1280, height: 720 }, { width: 1920, height: 1080 }],
    ['a film of no size', { width: 1280, height: 544 }, { width: 0, height: 0 }],
    ['a stage of no size', { width: 0, height: 0 }, { width: 1920, height: 1080 }],
  ])('in a film of the shape of the stage the pass is as the helper lays it, to the number: %s', (_, stage, film) => {
    expect(cubePassInFilm(stage, film)).toEqual({ x: 1, y: 1 })
  })
})

describe('how far the view cube reaches into the stage', () => {
  it('its middle stands 68 px in from the top and the right edge; turned onto a corner it reaches 120 px in and down, and no further', () => {
    expect(CUBE_MARGIN).toBe(68)
    expect(CUBE_CORNER).toBe(120)
    // Half the longest diagonal of a cube that is 60 px across.
    const reach = CUBE_MARGIN + (60 * Math.sqrt(3)) / 2
    expect(reach).toBeLessThanOrEqual(CUBE_CORNER)
    expect(CUBE_CORNER - reach).toBeLessThan(1)
  })
})

describe('where the view cube stands', () => {
  /** How far a cube of 60 px across reaches from its middle, turned onto a corner. */
  const turned = (scale: number): number => (60 * scale * Math.sqrt(3)) / 2

  it('in the app at the top on the right, on a stage of any size', () => {
    expect([cubeCorner({ width: 1280, height: 720 }), cubeCorner({ width: 200, height: 100 })]).toEqual([{ x: 1160, y: 0, width: 120, height: 120 }, { x: 80, y: 0, width: 120, height: 120 }])
  })

  // The stage is a reader's from here to the end of this file.
  it('on the stage of a reader too, though that stage presents: in the 3D view, at the foot on the right', () => {
    const presents = { exporting: false, presenting: true, showUI: false } as const
    const before = cubeShown({ ...presents, viewMode: '3d' })
    aReaderLooks()
    expect([before, cubeShown({ ...presents, viewMode: '3d' }), cubeShown({ ...presents, viewMode: '2d' }), cubeShown({ ...presents, viewMode: '3d', exporting: true })]).toEqual([false, true, false, false])
    expect(cubeCorner({ width: 868, height: 480 })).toEqual({ x: 756, y: 368, width: 112, height: 112 })
  })

  it('smaller and nearer to the edges in a small frame, and never past the edges or out of the room that it says it keeps', () => {
    for (const frame of [{ width: 868, height: 480 }, { width: 343, height: 420 }, { width: 868, height: 300 }]) {
      const { margin, reach, scale } = cubeStands(frame)!
      expect([margin - turned(scale) > 0, margin + turned(scale) <= reach], JSON.stringify(frame)).toEqual([true, true])
    }
    expect([cubeStands({ width: 868, height: 480 })?.scale, cubeStands({ width: 343, height: 420 })?.scale, cubeStands({ width: 868, height: 300 })?.scale]).toEqual([1, 0.7, 0.7])
  })

  it('nowhere in a frame that has no room for it: the least frame that has one leaves it clear of a bar of two rows', () => {
    const { width, height } = LEAST_FRAME_FOR_CUBE
    expect([cubeStands({ width: width - 1, height }), cubeStands({ width, height: height - 1 })]).toEqual([null, null])
    // The bar ends 48 px under the top of the frame, and its second row 36 px lower.
    expect(cubeCorner({ width, height })!.y).toBeGreaterThanOrEqual(48 + 36)
  })

  it('nowhere on the stage of a reader that is shown for a phone', () => {
    handToTheStage({ forAPhone: true })
    expect([cubeStands({ width: 390, height: 500 }), cubeCorner({ width: 390, height: 500 })]).toEqual([null, null])
    handToTheStage({ forAPhone: undefined })
    expect(cubeStands({ width: 390, height: 500 })).not.toBeNull()
  })
})
