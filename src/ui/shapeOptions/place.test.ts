import { describe, expect, it } from 'vitest'
import { joined, shareUnder, sideFor } from './place'

const box = (left: number, right: number) => ({ left, right, top: 100, bottom: 200 })

const RIGHT = { left: 696, right: 1256 }
const LEFT = { left: 60, right: 620 }

describe('where the dialog of a shape\'s options stands', () => {
  it('is the right while the shapes stand clear of it there, whatever lies at the left', () => {
    expect(sideFor(box(300, 400), RIGHT, LEFT)).toBe('right')
    expect(sideFor(box(596, 696), RIGHT, LEFT)).toBe('right')
  })

  it('is the left where any of the shapes would lie under it and the left is clear of them', () => {
    expect(shareUnder(box(646, 746), RIGHT)).toBe(0.5)
    expect(sideFor(box(636, 726), RIGHT, LEFT)).toBe('left')
    expect(sideFor(box(900, 1000), RIGHT, LEFT)).toBe('left')
  })

  it('stays the right where neither side is clear of the shapes, whichever covers less of them', () => {
    expect(sideFor(box(600, 1000), RIGHT, LEFT)).toBe('right')
    expect(sideFor(box(400, 700), RIGHT, LEFT)).toBe('right')
  })

  it('is the right where the shapes are not drawn', () => {
    expect(sideFor(null, RIGHT, LEFT)).toBe('right')
  })

  it('is the left where the shape stands clear of it and its readable name, wider than the shape, would not', () => {
    const shape = box(668, 694)
    const name = { left: 655, right: 707, top: 204, bottom: 218 }
    expect(sideFor(shape, RIGHT, LEFT)).toBe('right')
    expect(joined(shape, name)).toEqual({ left: 655, right: 707, top: 100, bottom: 218 })
    expect(sideFor(joined(shape, name), RIGHT, LEFT)).toBe('left')
    expect(joined(shape, null)).toBe(shape)
    expect(joined(null, name)).toBe(name)
  })
})
