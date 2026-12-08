import { describe, expect, it } from 'vitest'
import { MOST_GIVEN } from '../../scene/stage/freePart'
import { besideLegend } from './fit'

const FREE = { x: 0, y: 0, width: 932, height: 560 }

describe('the part of the stage the lanes are fitted into', () => {
  it('begins at the far side of the legend and ends where the free part ends', () => {
    expect(besideLegend(FREE, { x: 0, y: 250, width: 276, height: 364 })).toEqual({ x: 276, y: 0, width: 656, height: 560 })
  })

  it('is as high as the free part, whatever the height of the legend', () => {
    expect(besideLegend({ ...FREE, y: 40 }, { x: 0, y: 500, width: 276, height: 114 })).toEqual({ x: 276, y: 40, width: 656, height: 560 })
  })

  it('gives up nothing where the free part begins past the legend already', () => {
    const free = { ...FREE, x: 300 }
    expect(besideLegend(free, { x: 0, y: 250, width: 276, height: 364 })).toEqual(free)
  })

  it('is none where the legend would take more of the width than a side of the stage gives up', () => {
    const narrow = { ...FREE, width: 500 }
    expect(besideLegend(narrow, { x: 0, y: 250, width: 500 * MOST_GIVEN + 1, height: 364 })).toBeNull()
    expect(besideLegend(narrow, { x: 0, y: 250, width: 500 * MOST_GIVEN, height: 364 })).not.toBeNull()
  })
})
