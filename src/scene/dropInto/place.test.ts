import { describe, expect, it } from 'vitest'
import { DROP_GROW_MS, DROP_SETTLE_MS, FRAME_PX, frameReach, wordsPlace } from './place'

describe('how far the frame stands outside its shape', () => {
  it('grows from the outline to 8 px in 150 ms and stays', () => {
    expect(frameReach(0, false, false)).toBe(0)
    const half = frameReach(DROP_GROW_MS / 2, false, false)!
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(FRAME_PX)
    expect(frameReach(DROP_GROW_MS, false, false)).toBe(FRAME_PX)
    expect(frameReach(5000, false, false)).toBe(FRAME_PX)
  })

  it('after a drop closes from 8 px onto the outline in 150 ms and is gone', () => {
    expect(frameReach(0, true, false)).toBe(FRAME_PX)
    const half = frameReach(DROP_SETTLE_MS / 2, true, false)!
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(FRAME_PX)
    expect(frameReach(DROP_SETTLE_MS, true, false)).toBeNull()
  })

  it('where less motion is asked it is whole at once and gone at once', () => {
    expect(frameReach(0, false, true)).toBe(FRAME_PX)
    expect(frameReach(0, true, true)).toBeNull()
  })
})

describe('where the words stand', () => {
  const stage = { width: 1000, height: 600 }
  const size = { width: 300, height: 40 }
  const frame = { left: 400, top: 300, right: 500, bottom: 340 }

  it('over the frame, 8 px clear of it, centred on it', () => {
    expect(wordsPlace(frame, size, stage, [])).toEqual({ left: 300, top: 252 })
  })

  it('under it where the stage has no room over it', () => {
    expect(wordsPlace({ ...frame, top: 30, bottom: 70 }, size, stage, [])).toEqual({ left: 300, top: 78 })
  })

  it('under it where a bar of the interface stands over it', () => {
    const bar = { x: 0, y: 240, width: 1000, height: 40 }
    expect(wordsPlace(frame, size, stage, [bar])).toEqual({ left: 300, top: 348 })
  })

  it('inside the stage where the shape is at its side, and never on the frame', () => {
    expect(wordsPlace({ ...frame, left: 0, right: 60 }, size, stage, []).left).toBe(4)
    const right = wordsPlace({ ...frame, left: 940, right: 1000 }, size, stage, [])
    expect(right.left).toBe(696)
    expect(right.top + size.height).toBeLessThanOrEqual(frame.top - 8)
  })
})
