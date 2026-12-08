import { describe, expect, it } from 'vitest'
import { cubeShown } from './cubeShown'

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
