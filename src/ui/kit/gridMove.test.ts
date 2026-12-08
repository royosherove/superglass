import { describe, expect, it } from 'vitest'
import { gridMove } from './gridMove'

/** Eight cells, three per row:  0 1 2 / 3 4 5 / 6 7 */
const all = Array.from({ length: 8 }, () => true)

describe('gridMove', () => {
  it('walks left and right in reading order, across rows, and stops at the ends', () => {
    expect(gridMove('ArrowRight', 1, all, 3)).toBe(2)
    expect(gridMove('ArrowRight', 2, all, 3)).toBe(3)
    expect(gridMove('ArrowLeft', 3, all, 3)).toBe(2)
    expect(gridMove('ArrowLeft', 0, all, 3)).toBe(-1)
    expect(gridMove('ArrowRight', 7, all, 3)).toBe(-1)
  })

  it('moves up and down within the column', () => {
    expect(gridMove('ArrowDown', 1, all, 3)).toBe(4)
    expect(gridMove('ArrowDown', 4, all, 3)).toBe(7)
    expect(gridMove('ArrowUp', 7, all, 3)).toBe(4)
    expect(gridMove('ArrowUp', 1, all, 3)).toBe(-1)
    expect(gridMove('ArrowDown', 7, all, 3)).toBe(-1)
  })

  it('goes to the end of a short last row when there is no cell straight below', () => {
    expect(gridMove('ArrowDown', 5, all, 3)).toBe(7)
    expect(gridMove('ArrowDown', 2, all, 3)).toBe(5)
  })

  it('steps over disabled cells', () => {
    const some = all.map((_, i) => i !== 4 && i !== 2)
    expect(gridMove('ArrowRight', 1, some, 3)).toBe(3)
    expect(gridMove('ArrowDown', 1, some, 3)).toBe(7)
    expect(gridMove('ArrowUp', 7, some, 3)).toBe(1)
    expect(gridMove('End', 0, some, 3)).toBe(1)
  })

  it('Home and End go to the ends of the row, or of the grid with the modifier', () => {
    expect(gridMove('Home', 5, all, 3)).toBe(3)
    expect(gridMove('End', 3, all, 3)).toBe(5)
    expect(gridMove('End', 6, all, 3)).toBe(7)
    expect(gridMove('Home', 5, all, 3, true)).toBe(0)
    expect(gridMove('End', 1, all, 3, true)).toBe(7)
    expect(gridMove('Home', 3, all, 3)).toBe(-1)
  })

  it('ignores other keys and positions outside the grid', () => {
    expect(gridMove('Enter', 1, all, 3)).toBe(-1)
    expect(gridMove('ArrowRight', 9, all, 3)).toBe(-1)
    expect(gridMove('ArrowRight', 0, [], 3)).toBe(-1)
  })
})
