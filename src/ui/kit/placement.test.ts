import { describe, expect, it } from 'vitest'
import { boxesOverlap, place } from './placement'
import type { PlaceOptions } from './placement'

const viewport = { width: 1000, height: 800 }
const anchor = { left: 400, top: 300, width: 100, height: 28 }
const size = { width: 200, height: 120 }

describe('place', () => {
  it('puts the element on the preferred side, centred, at the gap', () => {
    expect(place(anchor, size, viewport, { side: 'bottom', align: 'center', gap: 6 })).toEqual({ left: 350, top: 334, side: 'bottom' })
    expect(place(anchor, size, viewport, { side: 'top', align: 'center', gap: 6 })).toEqual({ left: 350, top: 174, side: 'top' })
    expect(place(anchor, size, viewport, { side: 'right', align: 'center', gap: 6 })).toEqual({ left: 506, top: 254, side: 'right' })
    expect(place(anchor, size, viewport, { side: 'left', align: 'center', gap: 6 })).toEqual({ left: 194, top: 254, side: 'left' })
  })

  it('aligns to the start or the end of the anchor edge', () => {
    expect(place(anchor, size, viewport, { side: 'bottom', align: 'start', gap: 4 }).left).toBe(400)
    expect(place(anchor, size, viewport, { side: 'bottom', align: 'end', gap: 4 }).left).toBe(300)
    expect(place(anchor, size, viewport, { side: 'right', align: 'start', gap: 2, alignOffset: -4 })).toEqual({ left: 502, top: 296, side: 'right' })
  })

  it('flips to the other side when the preferred one has no room and the other has more', () => {
    const low = { ...anchor, top: 740 }
    expect(place(low, size, viewport, { side: 'bottom' }).side).toBe('top')
    const high = { ...anchor, top: 20 }
    expect(place(high, size, viewport, { side: 'top' }).side).toBe('bottom')
    const right = { ...anchor, left: 880 }
    expect(place(right, size, viewport, { side: 'right' }).side).toBe('left')
  })

  it('stays on the preferred side when the other side is even tighter', () => {
    const tall = { width: 200, height: 700 }
    const a = { left: 400, top: 300, width: 100, height: 28 }
    // 464px below, 286px above: neither fits, below has more.
    expect(place(a, tall, viewport, { side: 'bottom' }).side).toBe('bottom')
  })

  it('shifts along the edge to stay a margin away from the viewport edges', () => {
    const nearRight = { ...anchor, left: 950, width: 40 }
    expect(place(nearRight, size, viewport, { side: 'bottom', align: 'start', margin: 8 }).left).toBe(1000 - 8 - 200)
    const nearLeft = { ...anchor, left: 2, width: 20 }
    expect(place(nearLeft, size, viewport, { side: 'bottom', align: 'center', margin: 8 }).left).toBe(8)
  })

  it('opens a context menu at a point and keeps it on screen in the corner', () => {
    const point = { left: 990, top: 790, width: 0, height: 0 }
    const p = place(point, size, viewport, { side: 'bottom', align: 'start', gap: 0 })
    expect(p.side).toBe('top')
    expect(p.left + size.width).toBeLessThanOrEqual(viewport.width - 8)
    expect(p.top).toBeGreaterThanOrEqual(8)
    expect(place({ left: 120, top: 90, width: 0, height: 0 }, size, viewport, { side: 'bottom', align: 'start', gap: 0 })).toEqual({ left: 120, top: 90, side: 'bottom' })
  })

  it('pins something larger than the viewport to the margin instead of pushing it off the top-left', () => {
    const huge = { width: 1200, height: 900 }
    const p = place(anchor, huge, viewport, { side: 'bottom', margin: 8 })
    expect(p.left).toBe(8)
    expect(p.top).toBe(8)
  })
})

describe('boxesOverlap', () => {
  it('is true for two boxes that share some of their area, and false for two that are apart or only touch', () => {
    const box = { left: 100, top: 100, width: 50, height: 20 }
    const across = { left: 140, top: 110, width: 50, height: 20 }
    expect(boxesOverlap(box, across)).toBe(true)
    expect(boxesOverlap(across, box)).toBe(true)
    expect(boxesOverlap(box, { left: 110, top: 105, width: 5, height: 5 })).toBe(true)
    // side by side, one under the other, corner to corner, far apart
    expect(boxesOverlap(box, { left: 150, top: 100, width: 50, height: 20 })).toBe(false)
    expect(boxesOverlap(box, { left: 100, top: 120, width: 50, height: 20 })).toBe(false)
    expect(boxesOverlap(box, { left: 150, top: 120, width: 10, height: 10 })).toBe(false)
    expect(boxesOverlap(box, { left: 300, top: 100, width: 50, height: 20 })).toBe(false)
  })
})

describe('place, with a box to keep off', () => {
  // As a menu that opens at a pointer, its corner at the point, with a wide bar over or under the pointer.
  const page = { width: 1400, height: 1000 }
  const menu = { width: 300, height: 400 }
  const atPointer: PlaceOptions = { side: 'bottom', align: 'start', gap: 0 }
  const pointer = (x: number, y: number) => ({ left: x, top: y, width: 0, height: 0 })
  const bar = (top: number) => ({ left: 200, top, width: 800, height: 40 })

  it('opens where it opens without the box while it does not lie on the box there', () => {
    const usual = { left: 500, top: 300, side: 'bottom' }
    expect(place(pointer(500, 300), menu, page, { ...atPointer, clearOf: null })).toEqual(usual)
    // The bar over the pointer: downward, as ever.
    expect(place(pointer(500, 300), menu, page, { ...atPointer, clearOf: bar(240) })).toEqual(usual)
    // A box beside the place, not under it.
    expect(place(pointer(500, 300), menu, page, { ...atPointer, clearOf: { left: 100, top: 340, width: 400, height: 40 } })).toEqual(usual)
  })

  it('opens on the side of the anchor that faces away from the box: upward from a pointer with the bar under it', () => {
    expect(place(pointer(500, 500), menu, page, { ...atPointer, clearOf: bar(540) })).toEqual({ left: 500, top: 100, side: 'top' })
  })

  it('opens just past the box where the side away from it has no room: under the bar, at the pointer’s own x', () => {
    expect(place(pointer(500, 300), menu, page, { ...atPointer, clearOf: bar(340) })).toEqual({ left: 500, top: 386, side: 'bottom' })
    // The same with the bar over a pointer that is low on the page: over the bar.
    expect(place(pointer(500, 900), menu, page, { ...atPointer, clearOf: bar(840) })).toEqual({ left: 500, top: 434, side: 'top' })
  })

  it('opens wholly before the box where neither of those has room: its foot over the bar’s top, at the pointer’s own x', () => {
    const laptop = { width: 1280, height: 720 }
    const short = { width: 300, height: 320 }
    // Upward from the pointer has 242 px, under the bar 266 px: the menu ends where the bar begins, over the pointer.
    expect(place(pointer(500, 250), short, laptop, { ...atPointer, clearOf: bar(400) })).toEqual({ left: 500, top: 74, side: 'top' })
    // The same with the bar over a pointer that is low on the page: the menu begins where the bar ends.
    expect(place(pointer(500, 500), short, laptop, { ...atPointer, clearOf: bar(300) })).toEqual({ left: 500, top: 346, side: 'bottom' })
  })

  it('always has a place off a bar 38 px tall for an element of 320 px in a page 720 px tall or taller, wherever the bar and the pointer are', () => {
    const short = { width: 300, height: 320 }
    const lyingOn: string[] = []
    for (const height of [720, 800, 860, 1000]) {
      const page = { width: 1280, height }
      for (let top = 8; top <= height - 46; top += 2) {
        const tools = { left: 200, top, width: 800, height: 38 }
        for (let y = 8; y <= height - 8; y += 4) {
          const at = place(pointer(500, y), short, page, { ...atPointer, clearOf: tools })
          const whole = at.top >= 8 && at.top + short.height <= height - 8
          if (!whole || boxesOverlap({ left: at.left, top: at.top, ...short }, tools)) lyingOn.push(`page ${height}, bar at ${top}, pointer at ${y}: ${at.top}`)
        }
      }
    }
    expect(lyingOn).toEqual([])
  })

  it('stays where it opens without the box where no place beside the anchor is off it: a small page', () => {
    const small = { width: 1280, height: 720 }
    const tall = { width: 300, height: 620 }
    const options = { ...atPointer, clearOf: bar(340) }
    expect(place(pointer(500, 300), tall, small, options)).toEqual(place(pointer(500, 300), tall, small, atPointer))
    expect(place(pointer(500, 300), tall, small, options)).toEqual({ left: 500, top: 92, side: 'bottom' })
  })

  it('keeps an element that opens sideways off a box beside its anchor in the same way', () => {
    const sideways: PlaceOptions = { side: 'right', align: 'start', gap: 2 }
    const column = (left: number) => ({ left, top: 0, width: 60, height: 1000 })
    expect(place({ left: 400, top: 300, width: 100, height: 28 }, menu, page, { ...sideways, clearOf: column(520) })).toEqual({ left: 98, top: 300, side: 'left' })
    expect(place({ left: 100, top: 300, width: 100, height: 28 }, menu, page, { ...sideways, clearOf: column(250) })).toEqual({ left: 318, top: 300, side: 'right' })
  })
})
