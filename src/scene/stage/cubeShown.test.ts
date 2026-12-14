import { describe, expect, it } from 'vitest'
import { CUBE_CORNER, CUBE_MARGIN, cubeShown } from './cubeShown'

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
