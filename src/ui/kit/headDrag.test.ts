import { describe, expect, it } from 'vitest'
import { clampInto, dragBegun, draggedTo, DRAG_BEGINS, LONG_STEP, settled, shrunk, SNAPS_HOME, STEP, stepOf } from './headDrag'

const PART = { x: 8, y: 40, width: 900, height: 400 }
const WINDOW = { width: 640, height: 108 }

describe('headDrag: a press becomes a drag after 4 px', () => {
  it('nearer than that it stays a press, at that distance and past it the window is taken', () => {
    const from = { x: 100, y: 100 }
    expect(DRAG_BEGINS).toBe(4)
    expect(dragBegun(from, { x: 102, y: 102 })).toBe(false)
    expect(dragBegun(from, { x: 103.9, y: 100 })).toBe(false)
    expect(dragBegun(from, { x: 104, y: 100 })).toBe(true)
    expect(dragBegun(from, { x: 97, y: 97 })).toBe(true)
  })

  it('the window follows the pointer’s whole way from where it stood', () => {
    expect(draggedTo({ x: 146, y: 12 }, { x: 300, y: 20 }, { x: 420, y: 250 })).toEqual({ x: 266, y: 242 })
  })
})

describe('headDrag: a window stays inside the part it is handed', () => {
  it('a place inside the part is left as it is', () => {
    expect(clampInto({ x: 100, y: 200 }, WINDOW, PART)).toEqual({ x: 100, y: 200 })
  })

  it('past an edge it is brought in by the least move, at each of the four corners', () => {
    expect(clampInto({ x: -500, y: -500 }, WINDOW, PART)).toEqual({ x: 8, y: 40 })
    expect(clampInto({ x: 5000, y: -500 }, WINDOW, PART)).toEqual({ x: 268, y: 40 })
    expect(clampInto({ x: -500, y: 5000 }, WINDOW, PART)).toEqual({ x: 8, y: 332 })
    expect(clampInto({ x: 5000, y: 5000 }, WINDOW, PART)).toEqual({ x: 268, y: 332 })
  })

  it('a window larger than the part: its top and its left win, so the head stays in sight', () => {
    const small = { x: 20, y: 30, width: 300, height: 80 }
    expect(clampInto({ x: 400, y: 400 }, WINDOW, small)).toEqual({ x: 20, y: 30 })
    expect(clampInto({ x: -400, y: -400 }, WINDOW, small)).toEqual({ x: 20, y: 30 })
  })

  it('a clamp answers a new place and writes nothing: the place asked is as it was', () => {
    const asked = Object.freeze({ x: 5000, y: 5000 })
    const part = Object.freeze({ ...PART })
    clampInto(asked, WINDOW, part)
    expect(asked).toEqual({ x: 5000, y: 5000 })
    expect(part).toEqual(PART)
  })

  it('the air kept from each edge comes off the four sides, and never leaves less than nothing', () => {
    expect(shrunk({ x: 0, y: 34, width: 932, height: 340 }, 8)).toEqual({ x: 8, y: 42, width: 916, height: 324 })
    expect(shrunk({ x: 0, y: 0, width: 10, height: 10 }, 8)).toEqual({ x: 8, y: 8, width: 0, height: 0 })
  })
})

describe('headDrag: where a move ends', () => {
  const home = { x: 146, y: 12 }

  it('a drop within 12 px of the first place is the first place again', () => {
    expect(SNAPS_HOME).toBe(12)
    expect(settled({ x: 150, y: 20 }, home)).toBeNull()
    expect(settled({ x: 146, y: 24 }, home)).toBeNull()
    expect(settled({ x: 146, y: 24.5 }, home)).toEqual({ x: 146, y: 25 })
    expect(settled({ x: 400, y: 300 }, home)).toEqual({ x: 400, y: 300 })
  })

  it('a place is kept in whole pixels; where nobody knows the first place nothing snaps', () => {
    expect(settled({ x: 146.4, y: 12.6 }, null)).toEqual({ x: 146, y: 13 })
  })
})

describe('headDrag: the arrow keys', () => {
  it('an arrow moves 16 px its way, with Shift 64; any other key moves nothing', () => {
    expect([STEP, LONG_STEP]).toEqual([16, 64])
    expect(stepOf('ArrowLeft', false)).toEqual({ x: -16, y: 0 })
    expect(stepOf('ArrowRight', false)).toEqual({ x: 16, y: 0 })
    expect(stepOf('ArrowUp', false)).toEqual({ x: 0, y: -16 })
    expect(stepOf('ArrowDown', true)).toEqual({ x: 0, y: 64 })
    expect(stepOf('Enter', false)).toBeNull()
    expect(stepOf('a', true)).toBeNull()
  })
})
