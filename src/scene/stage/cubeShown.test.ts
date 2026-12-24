import { describe, expect, it } from 'vitest'
import { aReaderLooks, handToTheStage } from '../readersStage'
import { CUBE_CORNER, CUBE_MARGIN, cubeCorner, cubeShown, cubeStands, LEAST_FRAME_FOR_CUBE } from './cubeShown'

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
