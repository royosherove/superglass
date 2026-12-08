import { describe, expect, it } from 'vitest'
import { FLOOR, roomIsKept } from './roomFloor'

/* Whether the view "Phases" keeps room for its window and the tools' band: by the per cent the drawing stands at with that room kept, all phases at once. */

describe('the floor of the room the view “Phases” keeps', () => {
  it('is one number: 20 per cent', () => {
    expect(FLOOR).toBe(20)
  })

  it('each side of it: at 20 per cent the room is kept, a hundredth under it is not', () => {
    expect(roomIsKept(20)).toBe(true)
    expect(roomIsKept(19.99)).toBe(false)
  })

  it('keeps the room of the example in three phases at a laptop’s size: 27 and 31 per cent in 3D, 48 flat', () => {
    expect([27, 31, 48].map(roomIsKept)).toEqual([true, true, true])
  })

  it('keeps none on a large drawing (5 to 11 per cent with the room) nor on the example in a window 600 px tall (8 and 14)', () => {
    expect([5, 6, 9, 11, 8, 14].map(roomIsKept)).toEqual([false, false, false, false, false, false])
  })
})
