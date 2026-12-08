import { describe, expect, it } from 'vitest'
import { pointerRests, samePixel } from './hover'

describe('a pointer at rest where the scene last heard of it', () => {
  const over = { clientX: 400, clientY: 300, overStage: true }

  it('is one that is over the stage, with no button down, on the pixel of the last event', () => {
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 0 }, over)).toBe(true)
    // Rounding between the two sources of the position is not a move.
    expect(pointerRests({ clientX: 400.4, clientY: 299.5, buttons: 0 }, over)).toBe(true)
  })

  it('is not one with a button down: that press or drag decides what is hovered', () => {
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 1 }, over)).toBe(false)
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 4 }, over)).toBe(false)
  })

  it('is not one that has left the stage, or gone on since the scene last heard of it', () => {
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 0 }, { ...over, overStage: false })).toBe(false)
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 0 }, { ...over, clientX: 420 })).toBe(false)
    expect(pointerRests({ clientX: 400, clientY: 300, buttons: 0 }, { ...over, clientY: 296 })).toBe(false)
  })

  it('is not known before the scene has heard of the pointer at all', () => {
    expect(pointerRests(null, over)).toBe(false)
    expect(pointerRests(undefined, over)).toBe(false)
  })

  it('the same pixel, give or take rounding', () => {
    expect(samePixel(10, 10, 10.9, 9.1)).toBe(true)
    expect(samePixel(10, 10, 11.5, 10)).toBe(false)
    expect(samePixel(10, 10, 10, 8)).toBe(false)
  })
})
