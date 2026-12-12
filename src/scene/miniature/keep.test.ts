import { describe, expect, it } from 'vitest'
import { createKeep, inKept, keptArea } from './keep'
import { GONE_MS, KEPT_GROW } from './measures'

/** A shape 100 by 40 pixels on the screen and its model, 200 by 60, 28 pixels over it with its middle over the shape's. */
const SHAPE = { x: 300, y: 300, width: 100, height: 40 }
const MODEL = { x: 250, y: 212, width: 200, height: 60 }
const kept = (x: number, y: number, model = MODEL): boolean => inKept(keptArea(SHAPE, model), { x, y })

describe('the area a small model is kept in', () => {
  it('is the smallest convex outline round the shape’s box and the model’s box, grown by 6 px', () => {
    expect(KEPT_GROW).toBe(6)
    // The shape's box, the model's box and the gap between them.
    expect(kept(350, 320)).toBe(true)
    expect(kept(350, 240)).toBe(true)
    expect(kept(350, 286)).toBe(true)
    // Aslant from a corner of the shape to a lower corner of the model: the outline has no hole there.
    expect(kept(280, 290)).toBe(true)
    expect(kept(420, 290)).toBe(true)
    // Six pixels outside a side are kept, eight are not.
    expect(kept(350, 212 - 5)).toBe(true)
    expect(kept(350, 212 - 8)).toBe(false)
    expect(kept(350, 340 + 5)).toBe(true)
    expect(kept(350, 340 + 8)).toBe(false)
    expect(kept(250 - 5, 240)).toBe(true)
    expect(kept(250 - 8, 240)).toBe(false)
    // Beside the shape and under the model's corner is outside the outline.
    expect(kept(255, 335)).toBe(false)
  })

  it('holds for a model below its shape as for one above', () => {
    const below = { x: 250, y: 368, width: 200, height: 60 }
    expect(kept(350, 354, below)).toBe(true)
    expect(kept(280, 350, below)).toBe(true)
    expect(kept(350, 300 - 8, below)).toBe(false)
  })

  it('holds for a model beside its shape: the gap between them is kept, a place over the gap is not', () => {
    // 28 pixels right of the shape, its middle level with the shape's.
    const right = { x: 428, y: 290, width: 200, height: 60 }
    expect(kept(414, 320, right)).toBe(true)
    expect(kept(414, 296, right)).toBe(true)
    expect(kept(528, 320, right)).toBe(true)
    expect(kept(414, 290 - 8, right)).toBe(false)
    expect(kept(300 - 8, 320, right)).toBe(false)
  })
})

describe('how long a small model is kept', () => {
  it('the model stays while the pointer is in the kept area, or a press on it is down', () => {
    const keep = createKeep()
    expect(keep.gone(60_000)).toBe(false)
    keep.points(false, 0)
    keep.points(true, 100)
    expect(keep.gone(60_000)).toBe(false)
    keep.holds(true, 200)
    keep.points(false, 300)
    expect(keep.due()).toBeNull()
    expect(keep.gone(60_000)).toBe(false)
  })

  it('150 ms outside it and it goes; back sooner and it stays', () => {
    expect(GONE_MS).toBe(150)
    const keep = createKeep()
    keep.points(false, 1000)
    keep.points(false, 1100)
    expect(keep.due()).toBe(1150)
    expect(keep.gone(1149)).toBe(false)
    expect(keep.gone(1150)).toBe(true)

    const back = createKeep()
    back.points(false, 1000)
    back.points(true, 1140)
    expect(back.gone(5000)).toBe(false)
    back.points(false, 5000)
    expect(back.due()).toBe(5150)
  })

  it('a press on the model that is let go outside the kept area leaves it 150 ms from then', () => {
    const keep = createKeep()
    keep.holds(true, 0)
    keep.points(false, 100)
    keep.holds(false, 5000)
    expect(keep.gone(5149)).toBe(false)
    expect(keep.gone(5150)).toBe(true)
  })
})
