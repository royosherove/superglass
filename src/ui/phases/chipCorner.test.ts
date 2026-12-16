import { describe, expect, it } from 'vitest'
import { boxIn, chipCornerNow, chipDragBegun, chipStands, chipStoodIn, FIRST_CORNER, nearestCorner, nextRound, ROUND } from './chipCorner'

const FRAME = { x: 8, y: 8, width: 1000, height: 500 }
const CHIP = { width: 236, height: 38 }

describe('the corner of the chip that stays while the phases’ window is put away', () => {
  it('is the bottom right until a person moves it, and the corners go round clockwise from there', () => {
    expect(FIRST_CORNER).toBe('bottomRight')
    expect(ROUND).toEqual(['bottomRight', 'bottomLeft', 'topLeft', 'topRight'])
  })

  it('a press on the chip is a drag once the pointer has gone 6 px, in any direction, and not before', () => {
    expect(chipDragBegun({ x: 10, y: 10 }, { x: 15, y: 10 })).toBe(false)
    expect(chipDragBegun({ x: 10, y: 10 }, { x: 14, y: 14 })).toBe(false)
    expect(chipDragBegun({ x: 10, y: 10 }, { x: 16, y: 10 })).toBe(true)
    expect(chipDragBegun({ x: 10, y: 10 }, { x: 10, y: 4 })).toBe(true)
  })

  it('a chip let go rests in the nearest of the four corners, by where it is; half way between two it goes back to the one it came from', () => {
    const frame = { x: 8, y: 8, width: 600, height: 400 }
    const size = { width: 200, height: 30 }
    const at = (x: number, y: number) => ({ x, y, ...size })
    expect(nearestCorner(at(30, 40), frame, [], 'bottomRight')).toBe('topLeft')
    expect(nearestCorner(at(380, 60), frame, [], 'bottomRight')).toBe('topRight')
    expect(nearestCorner(at(60, 300), frame, [], 'bottomRight')).toBe('bottomLeft')
    expect(nearestCorner(at(300, 350), frame, [], 'topLeft')).toBe('bottomRight')
    // Half way between the two lower corners, and in the very middle of the four.
    for (const from of ROUND) expect(nearestCorner(at(208, 193), frame, [], from), from).toBe(from)
    expect(nearestCorner(at(208, 378), frame, [], 'bottomLeft')).toBe('bottomLeft')
    expect(nearestCorner(at(208, 378), frame, [], 'bottomRight')).toBe('bottomRight')
  })

  it('a corner in which something stands is passed for the nearest that is free; where none is free it is the nearest of the four', () => {
    const frame = { x: 8, y: 8, width: 600, height: 400 }
    const at = { x: 300, y: 20, width: 200, height: 30 }
    const cube = { x: 540, y: 0, width: 68, height: 68 }
    expect(nearestCorner(at, frame, [cube], 'bottomLeft')).toBe('topLeft')
    expect(nearestCorner({ ...at, y: 300 }, frame, [cube], 'bottomLeft')).toBe('bottomRight')
    expect(nearestCorner(at, frame, [{ x: 0, y: 0, width: 700, height: 500 }], 'bottomLeft')).toBe('topRight')
  })

  it('one corner on goes round the four and comes back to the first', () => {
    expect(ROUND.map(nextRound)).toEqual(['bottomLeft', 'topLeft', 'topRight', 'bottomRight'])
  })

  it('says the corner in which the chip stands on the page as its seat told it last, and none once no chip is drawn', () => {
    expect(chipCornerNow()).toBeNull()
    chipStoodIn('topLeft')
    expect(chipCornerNow()).toBe('topLeft')
    chipStoodIn(null)
    expect(chipCornerNow()).toBeNull()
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
