import { describe, expect, it } from 'vitest'
import type { Rect2 } from '../../model/geometry'
import { alignmentGuides, alignmentShift, lockedAxis, resolveDrag, shiftRect, snapPoint } from './snapping'
import type { DragInput } from './snapping'

/** A rectangle from its centre and size. */
function rect(cx: number, cz: number, w: number, d: number): Rect2 {
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
}

/** A drag of one 160 × 80 shape that starts at the origin. */
function drag(over: Partial<DragInput>): DragInput {
  return {
    raw: { x: 0, z: 0 },
    grabStart: { x: 0, z: 0 },
    movingStart: [rect(0, 0, 160, 80)],
    targets: [],
    grid: 0,
    align: true,
    toleranceX: 6,
    toleranceZ: 6,
    constrain: false,
    ...over,
  }
}

describe('alignmentShift', () => {
  const target = rect(300, 200, 100, 60) // x lines 250 / 300 / 350, z lines 170 / 200 / 230

  it('pulls a centre onto a centre', () => {
    expect(alignmentShift([rect(296, 0, 160, 80)], [target], 'x', 6)).toBe(4)
  })

  it('pulls an edge onto an edge, whichever edges they are', () => {
    // left edge 252 → the target's left edge at 250
    expect(alignmentShift([rect(332, 0, 160, 80)], [target], 'x', 6)).toBe(-2)
    // right edge 247 → the target's left edge at 250 (the two end up side by side)
    expect(alignmentShift([rect(167, 0, 160, 80)], [target], 'x', 6)).toBe(3)
  })

  it('does not mix edges with centres', () => {
    // right edge 297 is 3 away from the target's centre line at 300: a coincidence, not an alignment
    expect(alignmentShift([rect(217, 0, 160, 80)], [target], 'x', 6)).toBeNull()
    // centre 252 next to the target's left edge at 250
    expect(alignmentShift([rect(252, 0, 20, 80)], [target], 'x', 1)).toBeNull()
  })

  it('takes the closest of several candidates', () => {
    const near = rect(500, 0, 100, 60) // centre 500
    const nearer = rect(503, 300, 100, 60) // centre 503
    expect(alignmentShift([rect(502, 100, 160, 80)], [near, nearer], 'x', 6)).toBe(1)
  })

  it('reports nothing beyond the tolerance or without targets', () => {
    expect(alignmentShift([rect(290, 0, 160, 80)], [target], 'x', 6)).toBeNull()
    expect(alignmentShift([rect(300, 0, 160, 80)], [], 'x', 6)).toBeNull()
  })

  it('works along z as along x', () => {
    expect(alignmentShift([rect(0, 203, 160, 80)], [target], 'z', 6)).toBe(-3)
  })

  it('judges every moving rectangle: the grabbed shape and the block around the whole selection', () => {
    const grabbed = rect(0, 0, 160, 80)
    const block = rect(100, 0, 360, 80) // right edge 280
    const wall = rect(383, 0, 200, 400) // left edge 283
    expect(alignmentShift([grabbed, block], [wall], 'x', 6)).toBe(3)
  })
})

describe('alignmentGuides', () => {
  it('draws one guide per shared line, long enough to reach every shape on it', () => {
    const moving = rect(100, 0, 160, 80)
    const above = rect(100, -300, 160, 80)
    const below = rect(100, 400, 160, 80)
    const guides = alignmentGuides([moving], [above, below], ['x'])
    // Same width and centre: left edges, centres and right edges all coincide.
    expect(guides.map((g) => g.at).sort((a, b) => a - b)).toEqual([20, 100, 180])
    for (const g of guides) {
      expect(g.axis).toBe('x')
      expect(g.from).toBe(-340)
      expect(g.to).toBe(440)
    }
  })

  it('draws nothing for shapes that are merely near', () => {
    expect(alignmentGuides([rect(0, 0, 160, 80)], [rect(1, 300, 160, 80)], ['x', 'z'])).toEqual([])
  })

  it('does not repeat a line shared by the grabbed shape and the selection block', () => {
    const grabbed = rect(0, 0, 160, 80)
    const block = rect(0, 100, 160, 280)
    const guides = alignmentGuides([grabbed, block], [rect(0, 600, 160, 80)], ['x'])
    expect(guides.filter((g) => g.at === 0)).toHaveLength(1)
    expect(guides.find((g) => g.at === 0)?.from).toBe(-40)
  })

  it('only looks at the axes it is asked about', () => {
    const guides = alignmentGuides([rect(0, 0, 160, 80)], [rect(0, 0, 160, 80)], ['z'])
    expect(guides.every((g) => g.axis === 'z')).toBe(true)
    expect(guides).toHaveLength(3)
  })
})

describe('lockedAxis', () => {
  it('keeps the axis that moved less still', () => {
    expect(lockedAxis({ x: 40, z: 9 })).toBe('z')
    expect(lockedAxis({ x: -3, z: 12 })).toBe('x')
    expect(lockedAxis({ x: 0, z: 0 })).toBe('z')
  })
})

describe('resolveDrag', () => {
  it('snaps the grabbed shape to the grid', () => {
    const { delta } = resolveDrag(drag({ raw: { x: 47, z: -31 }, grid: 20 }))
    expect(delta).toEqual({ x: 40, z: -40 })
  })

  it('brings a shape that started off the grid onto it', () => {
    const { delta } = resolveDrag(
      drag({ raw: { x: 6, z: 0 }, grabStart: { x: 7, z: 13 }, movingStart: [rect(7, 13, 160, 80)], grid: 20 }),
    )
    expect(delta.x).toBe(13) // 7 + 13 = 20
    expect(delta.z).toBe(7) // 13 + 7 = 20
  })

  it('rounds free movement to whole units', () => {
    const { delta, guides } = resolveDrag(drag({ raw: { x: 12.4, z: -7.6 } }))
    expect(delta).toEqual({ x: 12, z: -8 })
    expect(guides).toEqual([])
  })

  it('prefers lining up with another shape over the grid, and says so with a guide', () => {
    // The other shape's centre is at x = 205, off the grid. Dragging to 203 is within reach of it.
    const other = rect(205, 300, 100, 60)
    const { delta, guides } = resolveDrag(drag({ raw: { x: 203, z: 0 }, targets: [other], grid: 20 }))
    expect(delta.x).toBe(205)
    expect(guides).toContainEqual({ axis: 'x', at: 205, from: -40, to: 330 })
  })

  it('falls back to the grid on the axis where nothing lines up', () => {
    const other = rect(205, 300, 100, 60)
    const { delta } = resolveDrag(drag({ raw: { x: 203, z: 33 }, targets: [other], grid: 20 }))
    expect(delta).toEqual({ x: 205, z: 40 })
  })

  it('with alignment off (Mod held) neither shapes nor guides get in the way', () => {
    const other = rect(205, 300, 100, 60)
    const { delta, guides } = resolveDrag(drag({ raw: { x: 203.2, z: 0 }, targets: [other], align: false }))
    expect(delta.x).toBe(203)
    expect(guides).toEqual([])
  })

  it('Shift keeps to the dominant axis and leaves the other exactly where it was', () => {
    const start = { x: 7, z: 13 }
    const { delta } = resolveDrag(
      drag({ raw: { x: 90, z: 31 }, grabStart: start, movingStart: [rect(7, 13, 160, 80)], grid: 20, constrain: true }),
    )
    expect(delta.z).toBe(0)
    expect(start.x + delta.x).toBe(100)
  })

  it('Shift along z', () => {
    const { delta } = resolveDrag(drag({ raw: { x: 12, z: -77 }, grid: 20, constrain: true }))
    expect(delta).toEqual({ x: 0, z: -80 })
  })

  it('shows no guide on the axis Shift has locked', () => {
    // Same row as the other shape (z lines coincide) but moving along x only.
    const other = rect(400, 0, 160, 80)
    const { guides } = resolveDrag(drag({ raw: { x: 60, z: 2 }, targets: [other], grid: 20, constrain: true }))
    expect(guides.some((g) => g.axis === 'z')).toBe(false)
  })

  it('a locked axis stays put whatever the travel, and takes no part in lining up', () => {
    // A layer seen edge-on is dragged along one axis only: the other may not move, not even to align.
    const other = rect(400, 3, 160, 80)
    const along = resolveDrag(drag({ raw: { x: 0, z: 0 }, targets: [other], grid: 20, lock: 'z' }))
    expect(along.delta).toEqual({ x: 0, z: 0 })
    const moved = resolveDrag(drag({ raw: { x: 47, z: 9 }, targets: [other], grid: 20, lock: 'z' }))
    expect(moved.delta).toEqual({ x: 40, z: 0 })
    expect(moved.guides.some((g) => g.axis === 'z')).toBe(false)
    // It wins over Shift, which would have picked the axis by the travel.
    expect(resolveDrag(drag({ raw: { x: 3, z: 90 }, grid: 20, lock: 'z', constrain: true })).delta).toEqual({ x: 0, z: 0 })
    expect(resolveDrag(drag({ raw: { x: 90, z: 47 }, grid: 20, lock: 'x' })).delta).toEqual({ x: 0, z: 40 })
  })

  it('shows guides for a line the grid happens to share with another shape', () => {
    const other = rect(400, 120, 160, 80) // top edge at z = 80
    const { delta, guides } = resolveDrag(drag({ raw: { x: 61, z: 30 }, targets: [other], grid: 20 }))
    expect(delta).toEqual({ x: 60, z: 40 })
    // The grid put the moved shape's bottom edge (80) on the other's top edge: a z guide spanning both.
    expect(guides).toEqual([{ axis: 'z', at: 80, from: -20, to: 480 }])
  })

  it('respects a separate tolerance per axis', () => {
    const other = rect(10, 10, 160, 80)
    const { delta } = resolveDrag(drag({ raw: { x: 2, z: 2 }, targets: [other], toleranceX: 10, toleranceZ: 1 }))
    expect(delta.x).toBe(10)
    expect(delta.z).toBe(2)
  })
})

describe('helpers', () => {
  it('shiftRect moves a rectangle', () => {
    expect(shiftRect(rect(0, 0, 10, 10), { x: 5, z: -5 })).toEqual({ minX: 0, maxX: 10, minZ: -10, maxZ: 0 })
  })

  it('snapPoint uses the grid when there is one and whole units otherwise', () => {
    expect(snapPoint({ x: 47, z: -31 }, 20)).toEqual({ x: 40, z: -40 })
    expect(snapPoint({ x: 47.4, z: -31.6 }, 0)).toEqual({ x: 47, z: -32 })
  })
})
