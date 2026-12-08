import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { artworkFor } from '../../art'
import { createNode, KINDS } from '../../model/defaults'
import { rotateLocal, unrotateLocal } from '../../model/geometry'
import type { NodeItem, ShapeKind, Vec2 } from '../../model/types'
import {
  keepsAspect,
  pictureAspect,
  proportionsOf,
  RESIZE_HANDLES,
  resizeHandlePoint,
  resizeHandlesFor,
  resizeNode,
} from './resizeMath'
import type { ResizeHandle, ResizeOptions } from './resizeMath'

const FREE: ResizeOptions = { min: { width: 40, depth: 30 }, grid: 0, keepAspect: false, fromCentre: false }

function box(over: Partial<{ x: number; z: number; width: number; depth: number; rotation: number }> = {}): NodeItem {
  return createNode({
    layerId: 'l',
    kind: 'box',
    x: over.x ?? 0,
    z: over.z ?? 0,
    rotation: over.rotation ?? 0,
    size: { width: over.width ?? 160, depth: over.depth ?? 80 },
  })
}

const handle = (id: ResizeHandle['id']) => RESIZE_HANDLES.find((h) => h.id === id)!

/** The node as it would be after applying a resize result. */
function resized(node: NodeItem, r: { position: Vec2; width: number; depth: number }): NodeItem {
  return { ...node, position: r.position, size: { ...node.size, width: r.width, depth: r.depth } }
}

/** Drags a handle by a plane offset and returns the result. */
function drag(node: NodeItem, id: ResizeHandle['id'], dx: number, dz: number, opts: Partial<ResizeOptions> = {}) {
  const h = handle(id)
  const from = resizeHandlePoint(node, h)
  return resizeNode(node, h, { x: from.x + dx, z: from.z + dz }, { ...FREE, ...opts })
}

describe('resize handle positions', () => {
  it('sit on the corners and side midpoints of an unrotated footprint', () => {
    const n = box({ x: 100, z: 50 })
    expect(resizeHandlePoint(n, handle('nw'))).toEqual({ x: 20, z: 10 })
    expect(resizeHandlePoint(n, handle('n'))).toEqual({ x: 100, z: 10 })
    expect(resizeHandlePoint(n, handle('se'))).toEqual({ x: 180, z: 90 })
    expect(resizeHandlePoint(n, handle('w'))).toEqual({ x: 20, z: 50 })
  })

  it('turn with the shape: after a quarter turn clockwise the east handle points south', () => {
    const p = resizeHandlePoint(box({ rotation: 90 }), handle('e'))
    expect(p.x).toBeCloseTo(0)
    expect(p.z).toBeCloseTo(80)
  })
})

describe('resizing an unrotated shape', () => {
  it('a side handle changes one dimension and keeps the opposite side in place', () => {
    const r = drag(box(), 'e', 40, 25)
    expect(r).toEqual({ position: { x: 20, z: 0 }, width: 200, depth: 80 })
    const west = drag(box(), 'w', -40, 0)
    expect(west).toEqual({ position: { x: -20, z: 0 }, width: 200, depth: 80 })
    const north = drag(box(), 'n', 300, -20)
    expect(north).toEqual({ position: { x: 0, z: -10 }, width: 160, depth: 100 })
  })

  it('a corner handle changes both dimensions with the opposite corner fixed', () => {
    const r = drag(box(), 'se', 40, 20)
    expect(r).toEqual({ position: { x: 20, z: 10 }, width: 200, depth: 100 })
    const nw = drag(box(), 'nw', 30, 10)
    expect(nw).toEqual({ position: { x: 15, z: 5 }, width: 130, depth: 70 })
  })

  it('never goes below the minimum size, and stops there instead of flipping', () => {
    const r = drag(box(), 'e', -500, 0)
    expect(r.width).toBe(40)
    // west side still at x = −80
    expect(r.position.x - r.width / 2).toBeCloseTo(-80)
    const corner = drag(box(), 'nw', 900, 900)
    expect(corner.width).toBe(40)
    expect(corner.depth).toBe(30)
    expect(corner.position.x + corner.width / 2).toBeCloseTo(80)
    expect(corner.position.z + corner.depth / 2).toBeCloseTo(40)
  })

  it('leaves the shape untouched when the handle has not moved', () => {
    const n = box({ x: 13, z: -7, width: 173, depth: 91 })
    for (const h of RESIZE_HANDLES) {
      const r = resizeNode(n, h, resizeHandlePoint(n, h), FREE)
      expect(r).toEqual({ position: { x: 13, z: -7 }, width: 173, depth: 91 })
    }
  })
})

describe('resizing a rotated shape', () => {
  it('works along the shape own sides: a quarter turn maps the east handle to world south', () => {
    const n = box({ rotation: 90 })
    const r = drag(n, 'e', 0, 40)
    expect(r.width).toBeCloseTo(200)
    expect(r.depth).toBeCloseTo(80)
    expect(r.position.x).toBeCloseTo(0)
    expect(r.position.z).toBeCloseTo(20)
  })

  it.each([0, 20, 45, 90, 133, 180, 270, 301])('keeps the opposite corner / side fixed at %i degrees', (rotation) => {
    const n = box({ x: 37, z: -12, rotation })
    for (const h of RESIZE_HANDLES) {
      const pull = rotateLocal(n, h.x * 35 + 6, h.z * 22 - 4)
      const from = resizeHandlePoint(n, h)
      const r = resizeNode(n, h, { x: from.x + pull.x, z: from.z + pull.z }, FREE)
      const after = resized(n, r)
      const opposite = { x: -h.x as -1 | 0 | 1, z: -h.z as -1 | 0 | 1 }
      const before = resizeHandlePoint(n, opposite)
      const now = resizeHandlePoint(after, opposite)
      // A side handle pins the whole opposite side; compare along the axis it moves.
      const d = unrotateLocal(n, now.x - before.x, now.z - before.z)
      if (h.x !== 0) expect(Math.abs(d.x)).toBeLessThan(0.02)
      if (h.z !== 0) expect(Math.abs(d.z)).toBeLessThan(0.02)
      // …and the dragged handle follows the pointer.
      const moved = resizeHandlePoint(after, h)
      const m = unrotateLocal(n, moved.x - from.x - pull.x, moved.z - from.z - pull.z)
      if (h.x !== 0) expect(Math.abs(m.x)).toBeLessThan(0.02)
      if (h.z !== 0) expect(Math.abs(m.z)).toBeLessThan(0.02)
    }
  })
})

describe('resize modifiers', () => {
  it('Alt resizes about the centre', () => {
    const r = drag(box({ x: 10, z: 10 }), 'e', 30, 0, { fromCentre: true })
    expect(r).toEqual({ position: { x: 10, z: 10 }, width: 220, depth: 80 })
    const corner = drag(box(), 'nw', -10, -5, { fromCentre: true })
    expect(corner).toEqual({ position: { x: 0, z: 0 }, width: 180, depth: 90 })
  })

  it('Alt still respects the minimum size', () => {
    const r = drag(box(), 'e', -400, 0, { fromCentre: true })
    expect(r).toEqual({ position: { x: 0, z: 0 }, width: 40, depth: 80 })
  })

  it('Shift keeps the aspect ratio on corner handles, driven by the side pulled further', () => {
    const r = drag(box(), 'se', 80, 0)
    expect(r.width).toBe(240)
    expect(r.depth).toBe(80)
    const locked = drag(box(), 'se', 80, 0, { keepAspect: true })
    expect(locked.width).toBe(240)
    expect(locked.depth).toBe(120)
    // north-west corner stays put
    expect(locked.position.x - locked.width / 2).toBeCloseTo(-80)
    expect(locked.position.z - locked.depth / 2).toBeCloseTo(-40)
    const byDepth = drag(box(), 'se', 0, 40, { keepAspect: true })
    expect(byDepth.depth).toBe(120)
    expect(byDepth.width).toBe(240)
  })

  it('Shift cannot shrink a shape below the minimum of either dimension', () => {
    const r = drag(box(), 'se', -600, -600, { keepAspect: true })
    // 160 × 80 with minimums 40 × 30: depth hits its minimum first
    expect(r.depth).toBeCloseTo(30)
    expect(r.width).toBeCloseTo(60)
  })

  it('Shift does nothing on side handles', () => {
    expect(drag(box(), 'e', 40, 0, { keepAspect: true })).toEqual(drag(box(), 'e', 40, 0))
  })
})

describe('resize snapping', () => {
  it('puts the dragged side on a grid line when the shape is square to the grid', () => {
    const n = box({ x: 5, z: 3 }) // sides at x = −75 / 85, z = −37 / 43: off the grid
    const r = drag(n, 'e', 31, 0, { grid: 20 })
    // east side was at 85, pulled to 116, snaps to 120
    expect(r.position.x + r.width / 2).toBeCloseTo(120)
    expect(r.position.x - r.width / 2).toBeCloseTo(-75)
    const corner = drag(n, 'nw', -9, -9, { grid: 20 })
    expect(corner.position.x - corner.width / 2).toBeCloseTo(-80)
    expect(corner.position.z - corner.depth / 2).toBeCloseTo(-40)
    expect(corner.position.x + corner.width / 2).toBeCloseTo(85)
    expect(corner.position.z + corner.depth / 2).toBeCloseTo(43)
  })

  it('still snaps the side after a quarter or half turn', () => {
    const quarter = drag(box({ x: 5, z: 3, rotation: 90 }), 'e', 0, 31, { grid: 20 })
    // local east points to world south: that side was at z = 83, pulled to 114, snaps to 120
    expect(quarter.position.z + quarter.width / 2).toBeCloseTo(120)
    const half = drag(box({ x: 5, z: 3, rotation: 180 }), 'e', -31, 0, { grid: 20 })
    // local east points to world west: that side was at x = −75, pulled to −106, snaps to −100
    expect(half.position.x - half.width / 2).toBeCloseTo(-100)
  })

  it('rounds the size to whole grid steps at other angles', () => {
    const n = box({ rotation: 30 })
    const pull = rotateLocal(n, 27, 0)
    const from = resizeHandlePoint(n, handle('e'))
    const r = resizeNode(n, handle('e'), { x: from.x + pull.x, z: from.z + pull.z }, { ...FREE, grid: 20 })
    expect(r.width).toBe(180)
    expect(r.depth).toBe(80)
  })

  it('snapping never beats the minimum size', () => {
    const r = drag(box(), 'e', -150, 0, { grid: 100 })
    expect(r.width).toBe(40)
  })

  it('snaps the driving side and keeps the ratio when Shift is held', () => {
    const r = drag(box(), 'se', 33, 0, { grid: 20, keepAspect: true })
    expect(r.width).toBe(200)
    expect(r.depth).toBe(100)
  })

  it('snaps both sides symmetrically when resizing about the centre', () => {
    const r = drag(box(), 'e', 27, 0, { grid: 20, fromCentre: true })
    expect(r).toEqual({ position: { x: 0, z: 0 }, width: 200, depth: 80 })
  })
})

describe('what resizing may do to proportions', () => {
  it('gives artwork its four corner handles only, and every other kind all eight', () => {
    expect(resizeHandlesFor('art').map((h) => h.id)).toEqual(['nw', 'ne', 'se', 'sw'])
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      expect(proportionsOf(kind)).toBe(kind === 'art' ? 'locked' : kind === 'image' ? 'kept' : 'free')
      if (kind !== 'art') expect(resizeHandlesFor(kind)).toBe(RESIZE_HANDLES)
    }
  })

  it('Shift keeps an ordinary shape in proportion, and frees a picture and artwork', () => {
    expect([keepsAspect('roundedBox', false), keepsAspect('roundedBox', true)]).toEqual([false, true])
    expect([keepsAspect('image', false), keepsAspect('image', true)]).toEqual([true, false])
    expect([keepsAspect('art', false), keepsAspect('art', true)]).toEqual([true, false])
  })
})

describe('resizing artwork', () => {
  const ROBOT = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')
  /** Wider than it is deep (3 : 2), so that losing the proportions is something these tests would notice. */
  const BANNER =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">' +
    '<rect x="4" y="4" width="112" height="72" fill="#2fc55e" data-role="body"/>' +
    '<circle cx="60" cy="40" r="20" fill="#ffd23f"/></svg>'
  const CORNERS = resizeHandlesFor('art')

  function artwork(over: Partial<{ svg: string; x: number; z: number; rotation: number }> = {}): NodeItem {
    const { svg = BANNER, x = 0, z = 0, rotation = 0 } = over
    return createNode({ layerId: 'l', artSvg: svg, x, z, rotation })
  }

  /** The options a drag on artwork runs with, for the modifier keys that are down. */
  function held(keys: Partial<{ shift: boolean; alt: boolean; grid: number }> = {}): ResizeOptions {
    return {
      min: KINDS.art.minSize,
      grid: keys.grid ?? 0,
      keepAspect: keepsAspect('art', keys.shift ?? false),
      fromCentre: keys.alt ?? false,
    }
  }

  /** Sizes are stored to the hundredth, so the proportions are kept to within that rounding. */
  function expectProportions(r: { width: number; depth: number }, ratio: number): void {
    expect(Math.abs(r.width / r.depth - ratio)).toBeLessThan(0.002)
  }

  it('starts out as an artwork shape with the proportions of its picture', () => {
    const n = artwork()
    expect(n.kind).toBe('art')
    expect([n.size.width, n.size.depth]).toEqual([120, 80])
    expect(artwork({ svg: ROBOT }).size).toEqual({ width: 96, depth: 96, height: 24 })
  })

  it('is scaled as a whole by every corner, without Shift, with the opposite corner fixed', () => {
    for (const h of CORNERS) {
      const r = drag(artwork(), h.id, h.x * 60, h.z * 10, held())
      expect(r).toEqual({ position: { x: h.x * 30, z: h.z * 20 }, width: 180, depth: 120 })
      // the corner opposite the handle is where it was
      expect(r.position.x - (h.x * r.width) / 2).toBeCloseTo(-h.x * 60)
      expect(r.position.z - (h.z * r.depth) / 2).toBeCloseTo(-h.z * 40)
    }
  })

  it('follows whichever side the pointer has pulled further', () => {
    expect(drag(artwork(), 'se', 0, 40, held())).toEqual({ position: { x: 30, z: 20 }, width: 180, depth: 120 })
    expect(drag(artwork(), 'se', 60, 40, held())).toEqual({ position: { x: 30, z: 20 }, width: 180, depth: 120 })
    // pushed in along the width, left alone along the depth: the depth holds it at full size
    expect(drag(artwork(), 'se', -50, 0, held())).toEqual({ position: { x: 0, z: 0 }, width: 120, depth: 80 })
  })

  it('Shift frees its proportions: the picture is fitted into the shape, so nothing is stretched', () => {
    // Pulled out along the width only: the width follows, the depth stays.
    expect(drag(artwork(), 'se', 60, 0, held({ shift: true }))).toEqual({ position: { x: 30, z: 0 }, width: 180, depth: 80 })
    expect(drag(artwork(), 'nw', 0, -40, held({ shift: true }))).toEqual({ position: { x: 0, z: -20 }, width: 120, depth: 120 })
    // Without Shift the same drags scale it as a whole.
    expectProportions(drag(artwork(), 'se', 60, 0, held()), 1.5)
    expectProportions(drag(artwork(), 'nw', 0, -40, held()), 1.5)
  })

  it('stops shrinking at the smallest artwork size, still in proportion', () => {
    const banner = drag(artwork(), 'se', -900, -900, held())
    // 120 × 80 with a minimum of 24 × 24: the depth gets there first
    expect(banner).toEqual({ position: { x: -42, z: -28 }, width: 36, depth: 24 })
    const robot = drag(artwork({ svg: ROBOT }), 'nw', 900, 900, held())
    expect(robot).toEqual({ position: { x: 36, z: 36 }, width: 24, depth: 24 })
    const centred = drag(artwork(), 'se', -900, -900, held({ alt: true }))
    expect(centred).toEqual({ position: { x: 0, z: 0 }, width: 36, depth: 24 })
  })

  it('Alt scales it about its centre', () => {
    const r = drag(artwork({ x: 10, z: -6 }), 'se', 30, 0, held({ alt: true }))
    expect(r).toEqual({ position: { x: 10, z: -6 }, width: 180, depth: 120 })
    const smaller = drag(artwork(), 'nw', 15, 2, held({ alt: true }))
    expect(smaller.position).toEqual({ x: 0, z: 0 })
    expect(smaller.width).toBe(114)
    expectProportions(smaller, 1.5)
  })

  it('snaps the side that leads to the grid and lets the other follow', () => {
    const r = drag(artwork(), 'se', 33, 0, held({ grid: 20 }))
    // east side was at 60, pulled to 93, snaps to 100
    expect(r.position.x + r.width / 2).toBeCloseTo(100)
    expect(r.width).toBe(160)
    expect(r.depth).toBeCloseTo(106.67)
    expectProportions(r, 1.5)
    // north-west corner stays put
    expect(r.position.x - r.width / 2).toBeCloseTo(-60)
    expect(r.position.z - r.depth / 2).toBeCloseTo(-40, 1)
  })

  it.each([0, 30, 90, 217])('keeps its proportions and the opposite corner when turned %i degrees', (rotation) => {
    const n = artwork({ x: 37, z: -12, rotation })
    for (const h of CORNERS) {
      const pull = rotateLocal(n, h.x * 41, h.z * 9)
      const from = resizeHandlePoint(n, h)
      const r = resizeNode(n, h, { x: from.x + pull.x, z: from.z + pull.z }, held())
      expectProportions(r, 1.5)
      expect(r.width).toBeCloseTo(161)
      const before = resizeHandlePoint(n, { x: -h.x as -1 | 1, z: -h.z as -1 | 1 })
      const now = resizeHandlePoint(resized(n, r), { x: -h.x as -1 | 1, z: -h.z as -1 | 1 })
      expect(Math.hypot(now.x - before.x, now.z - before.z)).toBeLessThan(0.02)
    }
  })

  it('goes by the proportions of its picture for as long as the shape still has them', () => {
    const picture = artworkFor(artwork())
    expect(pictureAspect({ width: 120, depth: 80 }, picture)).toBe(1.5)
    // 3 : 2 as nearly as sizes stored to the hundredth can be
    expect(pictureAspect({ width: 160, depth: 106.67 }, picture)).toBe(1.5)
    expect(pictureAspect({ width: 36.01, depth: 24 }, picture)).toBe(1.5)
    // stretched on purpose: the proportions the shape has now are the ones to keep
    expect(pictureAspect({ width: 120, depth: 96 }, picture)).toBeUndefined()
    expect(pictureAspect({ width: 160, depth: 106.5 }, picture)).toBeUndefined()
    // nothing to go by but the shape itself
    expect(pictureAspect({ width: 120, depth: 80 }, null)).toBeUndefined()

    // 160 × 106.67, its depth dragged out to 120: 180 wide by the picture, a hair short by its own rounded size.
    const scaled: NodeItem = { ...artwork(), size: { width: 160, depth: 106.67, height: 22 } }
    const aspect = pictureAspect(scaled.size, picture)
    expect(drag(scaled, 'se', 0, 13.33, { ...held(), aspect })).toMatchObject({ width: 180, depth: 120 })
    expect(drag(scaled, 'se', 0, 13.33, held())).toMatchObject({ width: 179.99, depth: 120 })
    // A stretched shape is scaled as it is, with nothing jumping when the corner is grabbed.
    const stretched: NodeItem = { ...artwork(), size: { width: 120, depth: 96, height: 22 } }
    const own = { ...held(), aspect: pictureAspect(stretched.size, picture) }
    expect(drag(stretched, 'se', 0, 0, own)).toMatchObject({ width: 120, depth: 96 })
    expect(drag(stretched, 'se', 60, 0, own)).toMatchObject({ width: 180, depth: 144 })
  })

  it('still has the shape of its picture after hundreds of resizes', () => {
    const picture = artworkFor(artwork())
    /** Many corner drags one after another, each starting from where the last one left the shape. */
    const resizedOverAndOver = (byPicture: boolean): NodeItem => {
      let seed = 7
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      let n = artwork({ rotation: 20 })
      for (let i = 0; i < 400; i++) {
        const h = CORNERS[i % 4]
        const keys = held({ alt: i % 5 === 0, grid: i % 3 === 0 ? 20 : 0 })
        // Pulled along its own diagonal to some width between 40 and 400 (half as far when it grows both ways).
        const width = 40 + random() * 360
        const reach = keys.fromCentre ? 0.5 : 1
        const pull = rotateLocal(n, h.x * (width - n.size.width) * reach, h.z * (width / 1.5 - n.size.depth) * reach)
        const from = resizeHandlePoint(n, h)
        const aspect = byPicture ? pictureAspect(n.size, picture) : undefined
        n = resized(n, resizeNode(n, h, { x: from.x + pull.x, z: from.z + pull.z }, { ...keys, aspect }))
        if (byPicture) expect(pictureAspect(n.size, picture)).toBe(1.5)
      }
      return n
    }
    /** How far the width is from one and a half times the depth; rounding alone accounts for 0.0125. */
    const off = (n: NodeItem) => Math.abs(n.size.width - n.size.depth * 1.5)
    expect(off(resizedOverAndOver(true))).toBeLessThanOrEqual(0.0125 + 1e-9)
    // Going by the shape alone, the rounding of every resize is carried into the next and the proportions wander.
    expect(off(resizedOverAndOver(false))).toBeGreaterThan(0.0125)
  })

  it('stays above the minimum wherever the pointer goes, and in proportion whatever keys but Shift are held', () => {
    const offsets = [-400, -130, -61, -7, 0, 3, 28, 95, 310]
    for (const n of [artwork(), artwork({ svg: ROBOT, rotation: 15 })]) {
      const ratio = n.size.width / n.size.depth
      for (const h of CORNERS) {
        const everyWay = [held(), held({ shift: true }), held({ alt: true }), held({ grid: 20 }), held({ alt: true, grid: 20 })]
        for (const keys of everyWay) {
          for (const dx of offsets) {
            for (const dz of offsets) {
              const r = drag(n, h.id, dx, dz, keys)
              if (keys.keepAspect) expectProportions(r, ratio)
              expect(r.width).toBeGreaterThanOrEqual(KINDS.art.minSize.width)
              expect(r.depth).toBeGreaterThanOrEqual(KINDS.art.minSize.depth)
            }
          }
        }
      }
    }
  })
})
