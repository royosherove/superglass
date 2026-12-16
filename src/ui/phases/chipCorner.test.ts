import { describe, expect, it } from 'vitest'
import { boxIn, chipStands, FIRST_CORNER, ROUND } from './chipCorner'

const FRAME = { x: 8, y: 8, width: 1000, height: 500 }
const CHIP = { width: 236, height: 38 }

describe('the corner of the chip that stays while the phases’ window is put away', () => {
  it('is the bottom right until a person moves it, and the corners go round clockwise from there', () => {
    expect(FIRST_CORNER).toBe('bottomRight')
    expect(ROUND).toEqual(['bottomRight', 'bottomLeft', 'topLeft', 'topRight'])
  })

  it('stands whole inside the frame, against the two edges of its corner', () => {
    expect(boxIn('bottomRight', FRAME, CHIP)).toEqual({ x: 772, y: 470, ...CHIP })
    expect(boxIn('bottomLeft', FRAME, CHIP)).toEqual({ x: 8, y: 470, ...CHIP })
    expect(boxIn('topLeft', FRAME, CHIP)).toEqual({ x: 8, y: 8, ...CHIP })
    expect(boxIn('topRight', FRAME, CHIP)).toEqual({ x: 772, y: 8, ...CHIP })
  })

  it('stands in the corner asked where nothing stands there, whatever stands elsewhere', () => {
    const legend = { x: 12, y: 400, width: 200, height: 96 }
    expect(chipStands('bottomRight', FRAME, CHIP, [legend])).toEqual({ corner: 'bottomRight', box: { x: 772, y: 470, ...CHIP } })
    expect(chipStands('topLeft', FRAME, CHIP, [legend]).corner).toBe('topLeft')
  })

  it('goes to the next corner round that is free where something stands in the corner asked', () => {
    const runControls = { x: 300, y: 462, width: 700, height: 38 }
    const legend = { x: 12, y: 400, width: 200, height: 96 }
    expect(chipStands('bottomRight', FRAME, CHIP, [runControls]).corner).toBe('bottomLeft')
    expect(chipStands('bottomRight', FRAME, CHIP, [runControls, legend])).toEqual({ corner: 'topLeft', box: { x: 8, y: 8, ...CHIP } })
    expect(chipStands('topRight', FRAME, CHIP, [{ x: 888, y: 0, width: 120, height: 120 }]).corner).toBe('bottomRight')
  })

  it('a thing that only touches the chip’s edge takes no corner, and where all four are taken the chip stays in the corner asked', () => {
    expect(chipStands('bottomRight', FRAME, CHIP, [{ x: 500, y: 470, width: 272, height: 38 }]).corner).toBe('bottomRight')
    expect(chipStands('bottomLeft', FRAME, CHIP, [{ x: 0, y: 0, width: 1016, height: 516 }]).corner).toBe('bottomLeft')
  })
})
