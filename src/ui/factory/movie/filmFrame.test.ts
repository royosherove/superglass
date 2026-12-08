import { describe, expect, it } from 'vitest'
import { frameOnStage } from './filmFrame'

describe('the film\'s frame on the stage', () => {
  it('is the largest 16:9 rectangle in the middle of a taller stage, with a band above and one below', () => {
    const { frame, bands } = frameOnStage('16:9', { width: 932, height: 614 })
    expect(frame.width).toBe(932)
    expect(frame.height).toBeCloseTo(524.25, 6)
    expect(frame.y).toBeCloseTo((614 - 524.25) / 2, 6)
    expect(bands).toHaveLength(2)
    expect(bands.every((band) => band.width === 932)).toBe(true)
  })

  it('has a band at each side where the film is upright on a wide stage, and the usual shape where the movie names none', () => {
    const upright = frameOnStage('9:16', { width: 1280, height: 720 })
    expect(upright.frame.height).toBe(720)
    expect(upright.frame.width).toBeCloseTo(405, 6)
    expect(upright.bands.map((band) => Math.round(band.width))).toEqual([438, 438])
    expect(frameOnStage(undefined, { width: 1280, height: 720 }).frame).toEqual({ x: 0, y: 0, width: 1280, height: 720 })
  })

  it('leaves no band where the stage has the film\'s shape, and the bands with the frame cover the stage', () => {
    expect(frameOnStage('16:9', { width: 1920, height: 1080 }).bands).toEqual([])
    const { frame, bands } = frameOnStage('1:1', { width: 1000, height: 600 })
    const area = (part: { width: number; height: number }): number => part.width * part.height
    expect(area(frame) + bands.reduce((sum, band) => sum + area(band), 0)).toBeCloseTo(1000 * 600, 6)
  })
})
