import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nodeFootprint, pointInOutline, sideAnchor, standingOutline } from '../../geometry/outline'
import type { CompassSide } from '../../geometry/outline'
import { getRoutes, ROUTE_METRICS } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { rotateLocal, unrotateLocal } from '../../model/geometry'
import type { NodeItem, Vec2 } from '../../model/types'
import { nameOnStage, nameRoom } from '../nodes/labelLayout'
import {
  ATTACH_PX,
  attachmentAt,
  attachmentAtLocal,
  attachmentOnSide,
  attachmentPoint,
  endFor,
  sameEnd,
} from './attach'
import type { Attachment } from './attach'

const ROBOT = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')

const SNAP = { snap: true }
const FREE = { snap: false }

/** A box 200 wide and 120 deep whose centre is at (300, 100): edges at x 200 / 400 and z 40 / 160. */
function box(patch: Partial<Parameters<typeof createNode>[0]> = {}): NodeItem {
  return createNode({ id: 'box', layerId: 'l', kind: 'box', x: 300, z: 100, size: { width: 200, depth: 120, height: 24 }, ...patch })
}

function side(a: Attachment): string {
  return a.side
}

function offsetOf(a: Attachment): number {
  if (a.side === 'auto') throw new Error('expected an attachment to a side')
  return a.offset
}

/** How far the point an attachment stands for is from a world point. */
function landsAt(node: NodeItem, a: Attachment, world: Vec2): number {
  if (a.side === 'auto') throw new Error('expected an attachment to a side')
  const p = attachmentPoint(node, a.side, a.offset)
  return Math.hypot(p.x - world.x, p.z - world.z)
}

describe('near an edge the end attaches to that side at that point', () => {
  const node = box()

  it('on every side, with the position along it', () => {
    // 5 in from each edge, well away from the middle of the side.
    const north = attachmentAt(node, { x: 350, z: 45 }, SNAP)
    expect(north).toEqual({ side: 'n', offset: 0.51 })
    const south = attachmentAt(node, { x: 240, z: 155 }, SNAP)
    expect(south).toEqual({ side: 's', offset: -0.612 })
    const east = attachmentAt(node, { x: 395, z: 130 }, SNAP)
    expect(east).toEqual({ side: 'e', offset: 0.51 })
    const west = attachmentAt(node, { x: 205, z: 70 }, SNAP)
    expect(west).toEqual({ side: 'w', offset: -0.51 })
  })

  it('is the inverse of sideAnchor: the end lands under the pointer, on the outline', () => {
    for (const [point, on] of [
      [{ x: 350, z: 45 }, { x: 350, z: 40 }],
      [{ x: 240, z: 155 }, { x: 240, z: 160 }],
      [{ x: 395, z: 130 }, { x: 400, z: 130 }],
      [{ x: 205, z: 70 }, { x: 200, z: 70 }],
    ] as const) {
      expect(landsAt(node, attachmentAt(node, point, FREE), on)).toBeLessThan(0.11)
    }
  })

  it('runs to the ends of a side and stops there', () => {
    expect(attachmentAt(node, { x: 398.5, z: 40.5 }, FREE)).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, { x: 201.5, z: 159.5 }, FREE)).toEqual({ side: 's', offset: -1 })
    for (const point of [{ x: 399, z: 42 }, { x: 201, z: 158 }, { x: 398, z: 100 }, { x: 420, z: 20 }]) {
      const offset = offsetOf(attachmentAt(node, point, FREE))
      expect(Math.abs(offset)).toBeLessThanOrEqual(1)
    }
  })

  it('takes a point outside the shape to the nearest edge', () => {
    expect(attachmentAt(node, { x: 350, z: 33 }, SNAP)).toEqual({ side: 'n', offset: 0.51 })
    expect(attachmentAt(node, { x: 409, z: 130 }, SNAP)).toEqual({ side: 'e', offset: 0.51 })
  })
})

describe('over the middle the end attaches automatically', () => {
  const node = box()

  it('anywhere in the inner half of the shape: its outline shrunk to a half about its centre', () => {
    // The box is x 200 … 400, z 40 … 160: its inner half is x 250 … 350, z 70 … 130.
    expect(attachmentAt(node, { x: 300, z: 100 }, SNAP)).toEqual({ side: 'auto' })
    expect(attachmentAt(node, { x: 260, z: 80 }, SNAP)).toEqual({ side: 'auto' })
    expect(attachmentAt(node, { x: 340, z: 125 }, FREE)).toEqual({ side: 'auto' })
  })

  it('everywhere else on the shape the end stands on the outline beside the pointer, however deep inside', () => {
    // 20 and 29 units in from the north edge, 40 east of its middle: the point of the outline straight above.
    expect(attachmentAt(node, { x: 340, z: 60 }, SNAP)).toEqual({ side: 'n', offset: 0.408 })
    expect(attachmentAt(node, { x: 340, z: 69 }, SNAP)).toEqual({ side: 'n', offset: 0.408 })
    expect(landsAt(node, attachmentAt(node, { x: 340, z: 69 }, SNAP), { x: 340, z: 40 })).toBeLessThan(0.11)
    // In a corner of the shape, 15 in from the west edge and 20 from the north one: the nearer side has it.
    expect(attachmentAt(node, { x: 215, z: 60 }, SNAP)).toEqual({ side: 'w', offset: -0.68 })
    expect(attachmentAt(node, { x: 385, z: 140 }, FREE)).toEqual({ side: 'e', offset: 0.68 })
  })

  it('changes over half way from the centre to the outline, at every zoom: a share of the shape, not pixels', () => {
    for (const scale of [undefined, 1, 2, 0.5, 20]) {
      // 31 units in from the north edge is the middle, 29 in is the north side; so it is from the west edge.
      expect(side(attachmentAt(node, { x: 340, z: 71 }, { snap: true, scale }))).toBe('auto')
      expect(side(attachmentAt(node, { x: 340, z: 69 }, { snap: true, scale }))).toBe('n')
      expect(side(attachmentAt(node, { x: 252, z: 100 }, { snap: true, scale }))).toBe('auto')
      expect(side(attachmentAt(node, { x: 248, z: 100 }, { snap: true, scale }))).toBe('w')
    }
  })

  it('always leaves a middle, however small the shape is on screen', () => {
    // 20 units a pixel: the box is 10 by 6 pixels, and its inner half is still the middle.
    const far = { snap: true, scale: 20 }
    expect(attachmentAt(node, { x: 300, z: 100 }, far)).toEqual({ side: 'auto' })
    expect(side(attachmentAt(node, { x: 300, z: 72 }, far))).toBe('auto')
    expect(side(attachmentAt(node, { x: 300, z: 68 }, far))).toBe('n')
  })

  it('treats a missing or nonsensical scale as one unit a pixel', () => {
    for (const scale of [undefined, 0, -3, Number.NaN]) {
      // 7 units from the middle of the north side is inside the snap of 12 pixels, 13 units is beyond it.
      expect(attachmentAt(node, { x: 307, z: 45 }, { snap: true, scale })).toEqual({ side: 'n', offset: 0 })
      expect(attachmentAt(node, { x: 313, z: 45 }, { snap: true, scale })).toEqual({ side: 'n', offset: 0.133 })
    }
  })
})

describe('snapping to the middle of a side', () => {
  const node = box()

  it('snaps where the end would stand nearer than the snap distance to the middle, and not beyond it', () => {
    expect(ATTACH_PX.middle).toBe(12)
    expect(attachmentAt(node, { x: 307, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 0 })
    expect(attachmentAt(node, { x: 293, z: 155 }, SNAP)).toEqual({ side: 's', offset: 0 })
    expect(attachmentAt(node, { x: 395, z: 108 }, SNAP)).toEqual({ side: 'e', offset: 0 })
    expect(attachmentAt(node, { x: 205, z: 92 }, SNAP)).toEqual({ side: 'w', offset: 0 })
    expect(attachmentAt(node, { x: 311, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 0 })
    expect(attachmentAt(node, { x: 313, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 0.133 })
  })

  it('is measured along the outline, so it holds at every depth inside the shape and just outside it', () => {
    // 8 units east of the middle of the north side: on the outline, 25 units inside it and 10 outside it.
    for (const z of [40, 65, 30]) expect(attachmentAt(node, { x: 308, z }, SNAP)).toEqual({ side: 'n', offset: 0 })
  })

  it('an end let go 5 mm from the middle of a side stays there (19 px at 96 px an inch, 25 px at most)', () => {
    for (const z of [40, 60, 30]) {
      expect(attachmentAt(node, { x: 319, z }, SNAP)).toEqual({ side: 'n', offset: 0.194 })
      expect(attachmentAt(node, { x: 325, z }, SNAP)).toEqual({ side: 'n', offset: 0.255 })
    }
  })

  it('is off while Mod is held: the end stays exactly where it is put', () => {
    expect(attachmentAt(node, { x: 307, z: 45 }, FREE)).toEqual({ side: 'n', offset: 0.071 })
    expect(attachmentAt(node, { x: 395, z: 108 }, FREE)).toEqual({ side: 'e', offset: 0.136 })
    // Dead on the middle it is the middle either way, and never a negative zero.
    expect(Object.is(offsetOf(attachmentAt(node, { x: 300, z: 45 }, FREE)), 0)).toBe(true)
    expect(Object.is(offsetOf(attachmentAt(node, { x: 299.99999, z: 45 }, FREE)), 0)).toBe(true)
  })

  it('is measured in pixels', () => {
    // Two units a pixel: 14 units from the middle is 7 pixels, inside the snap; half a unit a pixel: 28, outside.
    expect(attachmentAt(node, { x: 314, z: 45 }, { snap: true, scale: 2 })).toEqual({ side: 'n', offset: 0 })
    expect(offsetOf(attachmentAt(node, { x: 314, z: 45 }, { snap: true, scale: 0.5 }))).toBeCloseTo(0.143, 3)
  })

  it('never takes more than a share of the side on a shape that is small on screen', () => {
    // 20 units a pixel: 12 pixels would be 240 units, more than the whole side. The snap stops at 30% of half of it.
    const far = { snap: true, scale: 20 }
    expect(attachmentAt(node, { x: 329, z: 41 }, far)).toEqual({ side: 'n', offset: 0 })
    expect(offsetOf(attachmentAt(node, { x: 332, z: 41 }, far))).toBeCloseTo(0.327, 3)
    expect(attachmentAt(node, { x: 201, z: 117 }, far)).toEqual({ side: 'w', offset: 0 })
    expect(offsetOf(attachmentAt(node, { x: 201, z: 120 }, far))).toBeCloseTo(0.34, 3)
  })
})

describe('the two ends of a side hold an end as its middle does', () => {
  // The box of this file: its north side ends at x 202 and 398 (a hair short of the corners at 200 and 400), its east side at z 41.2 and 158.8.
  const node = box()

  it('an end let go nearer than 12 px to an end of the side it would stand on stands on that end: -1 or 1', () => {
    expect(attachmentAt(node, { x: 392, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, { x: 208, z: 45 }, SNAP)).toEqual({ side: 'n', offset: -1 })
    expect(attachmentAt(node, { x: 392, z: 155 }, SNAP)).toEqual({ side: 's', offset: 1 })
    expect(attachmentAt(node, { x: 208, z: 155 }, SNAP)).toEqual({ side: 's', offset: -1 })
    expect(attachmentAt(node, { x: 395, z: 48 }, SNAP)).toEqual({ side: 'e', offset: -1 })
    expect(attachmentAt(node, { x: 395, z: 152 }, SNAP)).toEqual({ side: 'e', offset: 1 })
    expect(attachmentAt(node, { x: 205, z: 48 }, SNAP)).toEqual({ side: 'w', offset: -1 })
    expect(attachmentAt(node, { x: 205, z: 152 }, SNAP)).toEqual({ side: 'w', offset: 1 })
    // 11 units from the end of the north side it is held, 13 units from it the end stays where it is let go.
    expect(attachmentAt(node, { x: 387, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, { x: 385, z: 45 }, SNAP)).toEqual({ side: 'n', offset: 0.867 })
  })

  it('is measured along the outline, so it holds at every depth inside the shape and just outside it', () => {
    // 8 units west of the end of the north side: on the outline, 6 units inside it and 10 outside it.
    for (const z of [40, 46, 30]) expect(attachmentAt(node, { x: 390, z }, SNAP)).toEqual({ side: 'n', offset: 1 })
  })

  it('is off while Mod is held: the end stays exactly where it is put', () => {
    expect(attachmentAt(node, { x: 392, z: 45 }, FREE)).toEqual({ side: 'n', offset: 0.939 })
    expect(attachmentAt(node, { x: 395, z: 48 }, FREE)).toEqual({ side: 'e', offset: -0.884 })
  })

  it('is measured in pixels', () => {
    // Two units a pixel: 20 units from the end are 10 pixels, inside the hold; half a unit a pixel: 8 units are 16, outside.
    expect(attachmentAt(node, { x: 378, z: 45 }, { snap: true, scale: 2 })).toEqual({ side: 'n', offset: 1 })
    expect(offsetOf(attachmentAt(node, { x: 390, z: 45 }, { snap: true, scale: 0.5 }))).toBeCloseTo(0.918, 3)
  })

  it('on a side that is short on screen an end takes no more of it than the middle does, and the middle holds as before', () => {
    // 20 units a pixel: 12 pixels would be 240 units. Each hold stops at 15 per cent of the side: 30 units on the north side, 18 on the east.
    const far = { snap: true, scale: 20 }
    expect(attachmentAt(node, { x: 370, z: 41 }, far)).toEqual({ side: 'n', offset: 1 })
    expect(offsetOf(attachmentAt(node, { x: 366, z: 41 }, far))).toBeCloseTo(0.673, 3)
    expect(attachmentAt(node, { x: 399, z: 142 }, far)).toEqual({ side: 'e', offset: 1 })
    expect(offsetOf(attachmentAt(node, { x: 399, z: 138 }, far))).toBeCloseTo(0.646, 3)
    expect(attachmentAt(node, { x: 329, z: 41 }, far)).toEqual({ side: 'n', offset: 0 })
    // Between the middle's share and an end's the side is free.
    expect(offsetOf(attachmentAt(node, { x: 350, z: 41 }, far))).toBeCloseTo(0.51, 3)
  })

  it('at a corner, where two sides end, an end that is moved stays on the side it is on', () => {
    // 5 units along the north side from the north-east corner, and 5 units down the east side from it.
    const [onNorth, onEast] = [{ x: 395, z: 40 }, { x: 400, z: 45 }]
    expect(attachmentAt(node, onNorth, { ...SNAP, keep: 'e' })).toEqual({ side: 'e', offset: -1 })
    expect(attachmentAt(node, onEast, { ...SNAP, keep: 'n' })).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, onNorth, { ...SNAP, keep: 'n' })).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, onEast, { ...SNAP, keep: 'e' })).toEqual({ side: 'e', offset: -1 })
    // An end that comes from elsewhere takes the side it is let go on; one kept on a side far from the corner too.
    expect(attachmentAt(node, onNorth, SNAP)).toEqual({ side: 'n', offset: 1 })
    expect(attachmentAt(node, onEast, SNAP)).toEqual({ side: 'e', offset: -1 })
    expect(attachmentAt(node, onNorth, { ...SNAP, keep: 's' })).toEqual({ side: 'n', offset: 1 })
  })

  it('where a side ends beside the middle of the next (a round shape, a diamond) that middle has the end, as before', () => {
    const round = createNode({ id: 'c', layerId: 'l', kind: 'cylinder', x: 0, z: 0 })
    const nearEastTip = sideAnchor(nodeFootprint(round), 'n', 1)
    expect(Math.hypot(nearEastTip.x - 60, nearEastTip.z)).toBeLessThan(ATTACH_PX.middle)
    expect(attachmentAtLocal(round, nearEastTip, SNAP)).toEqual({ side: 'e', offset: 0 })
    expect(attachmentAtLocal(round, nearEastTip, { ...SNAP, keep: 'n' })).toEqual({ side: 'e', offset: 0 })
    const diamond = createNode({ id: 'd', layerId: 'l', kind: 'diamond', x: 0, z: 0 })
    const tip = sideAnchor(nodeFootprint(diamond), 'e', 0)
    expect(attachmentAtLocal(diamond, { x: tip.x - 6, z: tip.z - 3 }, { ...SNAP, keep: 'n' })).toEqual({ side: 'e', offset: 0 })
  })
})

/** The way out of each side. */
const OUT = { n: { x: 0, z: -1 }, e: { x: 1, z: 0 }, s: { x: 0, z: 1 }, w: { x: -1, z: 0 } } as const

describe('rotated shapes', () => {
  it('reads the shape as it stands: a side is a side of the stage, however the shape is rotated', () => {
    const turned = box({ rotation: 90 })
    // After a quarter turn it stands 120 wide and 200 deep: x 240 … 360, z 0 … 200.
    const east = attachmentAt(turned, { x: 355, z: 150 }, SNAP)
    expect(east).toEqual({ side: 'e', offset: 0.51 })
    const south = attachmentAt(turned, { x: 330, z: 195 }, SNAP)
    expect(south).toEqual({ side: 's', offset: 0.51 })
    const west = attachmentAt(turned, { x: 245, z: 40 }, SNAP)
    expect(west).toEqual({ side: 'w', offset: -0.612 })
    const north = attachmentAt(turned, { x: 270, z: 5 }, SNAP)
    expect(north).toEqual({ side: 'n', offset: -0.51 })
    expect(attachmentAt(turned, { x: 300, z: 100 }, SNAP)).toEqual({ side: 'auto' })
    // Outside the unturned box but inside the turned one, 20 in from its edge at z = 0: it is the box as it
    // stands that counts, and the end stands on its north side.
    expect(attachmentAt(turned, { x: 300, z: 20 }, SNAP)).toEqual({ side: 'n', offset: 0 })
    expect(landsAt(turned, east, { x: 360, z: 150 })).toBeLessThan(0.11)
    expect(landsAt(turned, south, { x: 330, z: 200 })).toBeLessThan(0.11)
  })

  it('works at any angle', () => {
    for (const rotation of [17, 45, 123, 200, 331, -60]) {
      const turned = box({ rotation })
      for (const [lx, lz, want] of [
        [60, -55, 'n'],
        [-70, 56, 's'],
        [96, 30, 'e'],
        [-95, -25, 'w'],
      ] as const) {
        const world = rotateLocal(turned, lx, lz)
        const point = { x: turned.position.x + world.x, z: turned.position.z + world.z }
        const found = attachmentAt(turned, point, FREE)
        // The side of the stage is one that this edge of the turned box faces.
        const edgeFaces = rotateLocal(turned, OUT[want].x, OUT[want].z)
        expect(found.side).not.toBe('auto')
        if (found.side !== 'auto') expect(OUT[found.side].x * edgeFaces.x + OUT[found.side].z * edgeFaces.z).toBeGreaterThan(0)
        if (found.side === 'auto') continue
        // The end lands on that edge of the turned box, level with the pointer or straight above or below it.
        const lands = attachmentPoint(turned, found.side, found.offset)
        const own = unrotateLocal(turned, lands.x - turned.position.x, lands.z - turned.position.z)
        expect(want === 'n' || want === 's' ? Math.abs(own.z) : Math.abs(own.x)).toBeCloseTo(want === 'n' || want === 's' ? 60 : 100, 6)
        expect(Math.abs(found.side === 'n' || found.side === 's' ? lands.x - point.x : lands.z - point.z)).toBeLessThan(0.11)
      }
      expect(attachmentAt(turned, turned.position, SNAP)).toEqual({ side: 'auto' })
    }
  })
})

describe('shapes that are not rectangles', () => {
  it('diamond: the end lies on the slanted edge under the pointer, and the tips are the middles of the sides', () => {
    // 150 wide and 110 deep: tips at (±75, 0) and (0, ±55).
    const diamond = createNode({ id: 'd', layerId: 'l', kind: 'diamond', x: 0, z: 0 })
    const outline = nodeFootprint(diamond)
    // Just inside the north-east edge, a little above its middle: the north side is nearer (straight up).
    const found = attachmentAt(diamond, { x: 30, z: -28 }, FREE)
    expect(found.side).toBe('n')
    const at = attachmentPoint(diamond, 'n', offsetOf(found))
    expect(at.x).toBeCloseTo(30, 0)
    // On the edge from the north tip (0, -55) to the east tip (75, 0): z = -55 + x * 55 / 75.
    expect(at.z).toBeCloseTo(-55 + (at.x * 55) / 75, 5)
    // On a diamond taller than it is wide the slanted edges are nearer sideways: they belong to east and west.
    const tall = createNode({ id: 't', layerId: 'l', kind: 'diamond', x: 0, z: 0, size: { width: 80, depth: 140, height: 24 } })
    const sideways = attachmentAt(tall, { x: 16, z: -35 }, FREE)
    expect(sideways).toEqual({ side: 'e', offset: -0.51 })
    const sidewaysAt = attachmentPoint(tall, 'e', offsetOf(sideways))
    expect(sidewaysAt.z).toBeCloseTo(-35, 0)
    expect(sidewaysAt.x).toBeCloseTo(40 - (Math.abs(sidewaysAt.z) * 40) / 70, 5)

    // Near a tip the end snaps onto the tip, from both slopes and from inside it, where the nearest point of the
    // outline is on the slanted edge above or below: the snap is measured along that edge, from the place the
    // end would have on it to the tip. With snapping off it stays on that edge.
    expect(attachmentAt(diamond, { x: -70, z: 2 }, SNAP)).toEqual({ side: 'w', offset: 0 })
    expect(attachmentAt(diamond, { x: -70, z: -2 }, SNAP)).toEqual({ side: 'w', offset: 0 })
    expect(attachmentAt(diamond, { x: -67, z: 0 }, SNAP)).toEqual({ side: 'w', offset: 0 })
    // 12 in from the tip on its centre line, the slope straight above is 14.9 from the tip: a place of its own.
    expect(attachmentAt(diamond, { x: -63, z: 0 }, SNAP)).toEqual({ side: 'n', offset: -0.857 })
    expect(attachmentAt(diamond, { x: 66, z: -5 }, SNAP)).toEqual({ side: 'e', offset: 0 })
    expect(attachmentAt(diamond, { x: 3, z: 50 }, SNAP)).toEqual({ side: 's', offset: 0 })
    expect(attachmentAt(diamond, { x: -4, z: -46 }, SNAP)).toEqual({ side: 'n', offset: 0 })
    expect(offsetOf(attachmentAt(diamond, { x: 3, z: 50 }, FREE))).toBeGreaterThan(0)
    expect(side(attachmentAt(diamond, { x: -63, z: -1 }, FREE))).toBe('n')
    expect(attachmentPoint(diamond, 'w', 0)).toEqual({ x: -75, z: 0 })
    // Further along the edge than the snap distance from the tip's line, the end stays where it is put.
    expect(attachmentAt(diamond, { x: -60, z: -10 }, SNAP)).toEqual(attachmentAt(diamond, { x: -60, z: -10 }, FREE))

    // The middle of a diamond is a diamond half its size.
    expect(attachmentAt(diamond, { x: 0, z: 0 }, SNAP)).toEqual({ side: 'auto' })
    expect(attachmentAt(diamond, { x: 20, z: -10 }, SNAP)).toEqual({ side: 'auto' })
    expect(side(attachmentAt(diamond, { x: 30, z: -10 }, SNAP))).toBe('n')
    // In the corner of its bounding box, outside the diamond: the nearest edge, never the middle.
    expect(pointInOutline(outline, { x: 60, z: -45 })).toBe(false)
    expect(side(attachmentAt(diamond, { x: 60, z: -45 }, SNAP))).not.toBe('auto')
  })

  it('ellipse: the end lies on the curve', () => {
    // 130 wide and 90 deep.
    const ellipse = createNode({ id: 'e', layerId: 'l', kind: 'ellipse', x: 500, z: -200 })
    const onCurve = (p: Vec2) => ((p.x - 500) / 65) ** 2 + ((p.z + 200) / 45) ** 2
    for (const [dx, dz, want] of [
      [20, -40, 'n'],
      [-25, 39, 's'],
      [61, 12, 'e'],
      [-60, -14, 'w'],
    ] as const) {
      const found = attachmentAt(ellipse, { x: 500 + dx, z: -200 + dz }, FREE)
      expect(found.side).toBe(want)
      const at = attachmentPoint(ellipse, want, offsetOf(found))
      // The outline is a polygon drawn along the ellipse: on the curve to within a hair.
      expect(onCurve(at)).toBeGreaterThan(0.97)
      expect(onCurve(at)).toBeLessThan(1.01)
      expect(want === 'n' || want === 's' ? at.x - 500 : at.z + 200).toBeCloseTo(want === 'n' || want === 's' ? dx : dz, 0)
    }
    expect(attachmentAt(ellipse, { x: 500, z: -200 }, SNAP)).toEqual({ side: 'auto' })
    expect(attachmentAt(ellipse, { x: 503, z: -241 }, SNAP)).toEqual({ side: 'n', offset: 0 })
  })

  it('artwork: the end lies on the picture, not on the square the picture is drawn in', () => {
    // 96 x 96: a body with rounded corners under an antenna.
    const robot = createNode({ id: 'r', layerId: 'l', artSvg: ROBOT, x: 0, z: 0 })
    const outline = nodeFootprint(robot)
    const east = sideAnchor(outline, 'e', 0)
    const south = sideAnchor(outline, 's', 0)
    // The picture has air around it inside its square.
    expect(east.x).toBeLessThan(48)

    const onEast = attachmentAt(robot, { x: east.x - 4, z: 14 }, FREE)
    expect(onEast.side).toBe('e')
    const at = attachmentPoint(robot, 'e', offsetOf(onEast))
    expect(at).toEqual(sideAnchor(outline, 'e', offsetOf(onEast)))
    expect(at.z).toBeCloseTo(14, 0)
    // Right on the picture's outline: a hair further out is off it, a hair further in is on it.
    expect(pointInOutline(outline, { x: at.x + 0.5, z: at.z })).toBe(false)
    expect(pointInOutline(outline, { x: at.x - 0.5, z: at.z })).toBe(true)

    expect(attachmentAt(robot, { x: 5, z: south.z - 3 }, SNAP)).toEqual({ side: 's', offset: 0 })
    expect(attachmentAt(robot, { x: 0, z: 12 }, SNAP)).toEqual({ side: 'auto' })
    // In the empty corner of the square beside the antenna: off the picture, so an edge and never the middle.
    expect(pointInOutline(outline, { x: 44, z: -44 })).toBe(false)
    expect(side(attachmentAt(robot, { x: 44, z: -44 }, SNAP))).not.toBe('auto')

    // Turned a quarter, the side of the picture that was east faces south: the same place of it is on the south
    // side of the stage now, as far towards the west as it was towards the south.
    const turned = createNode({ id: 't', layerId: 'l', artSvg: ROBOT, x: 200, z: 0, rotation: 90 })
    const turnedEast = attachmentAt(turned, { x: 200 - 14, z: east.x - 4 }, FREE)
    expect(turnedEast).toEqual({ side: 's', offset: -offsetOf(onEast) })
    const world = attachmentPoint(turned, 's', offsetOf(turnedEast))
    const back = unrotateLocal(turned, world.x - 200, world.z)
    expect(back.x).toBeCloseTo(at.x, 6)
    expect(back.z).toBeCloseTo(at.z, 6)
  })

  it('a shape with no outline to speak of attaches automatically', () => {
    const flat = box({ size: { width: 0, depth: 0, height: 0 } })
    expect(() => attachmentAt(flat, { x: 300, z: 100 }, SNAP)).not.toThrow()
  })
})

describe('an end that is moved along its own shape stays on the side it is on', () => {
  it('all round a round shape, where one point of the outline belongs to two sides', () => {
    const round = createNode({ id: 'c', layerId: 'l', kind: 'cylinder', x: 0, z: 0 })
    const outline = nodeFootprint(round)
    // Along the south-east quarter of the circle every point can be reached from the east and from the south.
    for (const offset of [0.2, 0.3, 0.4, 0.55, 0.7, 0.85]) {
      const onEast = sideAnchor(outline, 'e', offset)
      const kept = attachmentAtLocal(round, onEast, { ...FREE, keep: 'e' })
      expect(kept.side).toBe('e')
      expect(offsetOf(kept)).toBeCloseTo(offset, 2)
      // The same point, for an end that is on the south side.
      const south = attachmentAtLocal(round, onEast, { ...FREE, keep: 's' })
      expect(south.side).toBe('s')
      expect(landsAt(round, south, onEast)).toBeLessThan(0.5)
    }
  })

  it('but goes to another side when that one is clearly nearer', () => {
    const node = box()
    // 5 in from the north edge, far from the east one.
    expect(attachmentAt(node, { x: 350, z: 45 }, { ...FREE, keep: 'e' }).side).toBe('n')
    // Round the corner: 3 down the east side, the north side is 3 away.
    expect(attachmentAt(node, { x: 400, z: 43 }, { ...FREE, keep: 'n' }).side).toBe('e')
    // At the very corner the two are as near as each other: it stays.
    expect(attachmentAt(node, { x: 400, z: 40 }, { ...FREE, keep: 'n' }).side).toBe('n')
    expect(attachmentAt(node, { x: 400, z: 40 }, { ...FREE, keep: 'e' }).side).toBe('e')
  })

  it('"as near" is a pixel, whatever the zoom', () => {
    const node = box()
    // 2 units down the east side from the corner: e is 0.8 away, n 2.3.
    const p = { x: 400, z: 42 }
    expect(attachmentAt(node, p, { ...FREE, keep: 'n' }).side).toBe('e')
    expect(attachmentAt(node, p, { ...FREE, keep: 'n', scale: 4 }).side).toBe('n')
  })

  it('changes nothing for an end that is not on a side of this shape', () => {
    const node = box()
    for (const point of [{ x: 350, z: 45 }, { x: 395, z: 130 }, { x: 300, z: 100 }, { x: 399, z: 41 }]) {
      expect(attachmentAt(node, point, { ...SNAP, keep: undefined })).toEqual(attachmentAt(node, point, SNAP))
    }
  })
})

describe('the local form and the helpers around the rule', () => {
  const node = box({ rotation: 30 })

  it('attachmentAt is attachmentAtLocal with the position and the turn undone', () => {
    for (const local of [{ x: 40, z: -57 }, { x: -97, z: 20 }, { x: 0, z: 0 }, { x: 99, z: 59 }]) {
      const world = rotateLocal(node, local.x, local.z)
      const point = { x: node.position.x + world.x, z: node.position.z + world.z }
      expect(attachmentAt(node, point, SNAP)).toEqual(attachmentAtLocal(node, local, SNAP))
    }
  })

  it('attachmentPoint is sideAnchor of the shape as it stands, at its place on the stage', () => {
    const outline = standingOutline(node)
    for (const s of ['n', 'e', 's', 'w'] as CompassSide[]) {
      for (const offset of [-1, -0.4, 0, 0.75, 1]) {
        const stands = sideAnchor(outline, s, offset)
        const world = attachmentPoint(node, s, offset)
        expect(world.x).toBeCloseTo(node.position.x + stands.x, 9)
        expect(world.z).toBeCloseTo(node.position.z + stands.z, 9)
      }
    }
  })

  it('endFor spells out the offset, so patching an end clears an old one', () => {
    expect(endFor(node, { side: 'auto' })).toEqual({ nodeId: 'box', side: 'auto', offset: undefined })
    expect('offset' in endFor(node, { side: 'auto' })).toBe(true)
    expect(endFor(node, { side: 'e', offset: -0.25 })).toEqual({ nodeId: 'box', side: 'e', offset: -0.25 })
  })

  it('sameEnd compares the shape, the side and the place along it', () => {
    expect(sameEnd({ nodeId: 'a', side: 'auto' }, { nodeId: 'a', side: 'auto', offset: undefined })).toBe(true)
    expect(sameEnd({ nodeId: 'a', side: 'n', offset: 0.5 }, { nodeId: 'a', side: 'n', offset: 0.5 })).toBe(true)
    expect(sameEnd({ nodeId: 'a', side: 'n', offset: 0.5 }, { nodeId: 'a', side: 'n', offset: 0.501 })).toBe(false)
    expect(sameEnd({ nodeId: 'a', side: 'n', offset: 0.5 }, { nodeId: 'b', side: 'n', offset: 0.5 })).toBe(false)
    expect(sameEnd({ nodeId: 'a', side: 'n', offset: 0.5 }, { nodeId: 'a', side: 's', offset: 0.5 })).toBe(false)
    // An end in a lane of its own (no offset) is not the same as one pinned to the middle.
    expect(sameEnd({ nodeId: 'a', side: 'n' }, { nodeId: 'a', side: 'n', offset: 0 })).toBe(false)
  })
})

describe('the name written under a shape', () => {
  /** A picture with its name underneath, a box to connect it to, and a connector whose target end is on the picture. */
  function named(end: { side: 's' | 'w'; offset: number }, patch: Partial<Parameters<typeof createNode>[0]> = {}) {
    const doc = createDocument('t')
    const layerId = doc.layers[0].id
    const robot = createNode({ id: 'robot', layerId, artSvg: ROBOT, x: 60, z: 0, label: 'Robot', ...patch })
    const box = createNode({ id: 'far', layerId, kind: 'box', x: -320, z: 0 })
    doc.nodes[robot.id] = robot
    doc.nodes[box.id] = box
    const edge = createEdge({ id: 'e', source: 'far', target: 'robot' })
    edge.target = { nodeId: 'robot', ...end }
    doc.edges[edge.id] = edge
    const points = getRoutes(doc).get('e')!.points
    const last = points[points.length - 1]
    return { robot, local: unrotateLocal(robot, last.x - robot.position.x, last.z - robot.position.z) }
  }

  it('is where the router ends a connector on the south side: just below the name', () => {
    for (const offset of [-0.4, 0, 0.3]) {
      const { robot, local } = named({ side: 's', offset })
      const name = nameRoom(robot, ROUTE_METRICS.captionClear)!
      expect(name).not.toBeNull()
      expect(Math.abs(local.x)).toBeLessThanOrEqual(name.halfWidth)
      expect(local.z).toBeCloseTo(name.bottom, 6)
      expect(local.x).toBeCloseTo(sideAnchor(nodeFootprint(robot), 's', offset).x, 6)
    }
  })

  it('stays level under a rotated shape: under a shape turned a quarter it lies to the south of the stage, and an end on the south starts below it', () => {
    const { robot, local } = named({ side: 's', offset: 0.2 }, { rotation: 90 })
    // Back from the shape's own frame to the stage: the name is counted from the middle of the shape there.
    const onStage = rotateLocal(robot, local.x, local.z)
    expect(onStage.z).toBeCloseTo(nameOnStage(robot, ROUTE_METRICS.captionClear)!.bottom, 6)
  })

  it('past the end of the name the connector starts on the outline again', () => {
    const { robot, local } = named({ side: 's', offset: 0.95 })
    const name = nameRoom(robot, ROUTE_METRICS.captionClear)!
    const onOutline = sideAnchor(nodeFootprint(robot), 's', 0.95)
    expect(Math.abs(onOutline.x)).toBeGreaterThan(name.halfWidth)
    expect(local.z).toBeCloseTo(onOutline.z, 6)
    expect(local.z).toBeLessThan(name.top)
  })

  it('is null for a shape whose name is on its face, and for a shape without a name', () => {
    expect(nameRoom(box({ label: 'Service' }), ROUTE_METRICS.captionClear)).toBeNull()
    expect(nameRoom(createNode({ id: 'r', layerId: 'l', artSvg: ROBOT, x: 0, z: 0, label: '' }), ROUTE_METRICS.captionClear)).toBeNull()
  })
})

describe('the place along one given side', () => {
  /** Where an attachment to a side of `node` is, in the shape's own frame. */
  function placeOf(node: NodeItem, a: Attachment): Vec2 {
    if (a.side === 'auto') throw new Error('expected an attachment to a side')
    return sideAnchor(nodeFootprint(node), a.side, a.offset)
  }

  it('is level with the point, wherever the point is', () => {
    const b = box()
    // 30 below the south edge, well off the shape: still the south side, level with the point.
    const south = attachmentOnSide(b, 's', { x: 25, z: 90 }, FREE)
    expect(side(south)).toBe('s')
    expect(placeOf(b, south).x).toBeCloseTo(25, 1)
    expect(placeOf(b, south).z).toBeCloseTo(60, 6)
    const east = attachmentOnSide(b, 'e', { x: 140, z: -30 }, FREE)
    expect(side(east)).toBe('e')
    expect(placeOf(b, east).z).toBeCloseTo(-30, 1)
    // Beyond the end of the side it is the end of the side.
    expect(attachmentOnSide(b, 's', { x: 400, z: 90 }, FREE)).toEqual({ side: 's', offset: 1 })
    expect(attachmentOnSide(b, 's', { x: -400, z: 90 }, FREE)).toEqual({ side: 's', offset: -1 })
  })

  it('snaps to the middle of the side when close, unless snapping is off', () => {
    const b = box()
    expect(attachmentOnSide(b, 's', { x: 6, z: 90 }, SNAP)).toEqual({ side: 's', offset: 0 })
    expect(placeOf(b, attachmentOnSide(b, 's', { x: 6, z: 90 }, FREE)).x).toBeCloseTo(6, 1)
    expect(placeOf(b, attachmentOnSide(b, 's', { x: 12, z: 90 }, SNAP)).x).toBeCloseTo(12, 1)
    // In pixels: zoomed out to half size, 12 units are 6 pixels.
    expect(attachmentOnSide(b, 's', { x: 12, z: 90 }, { snap: true, scale: 2 })).toEqual({ side: 's', offset: 0 })
  })

  it('and to an end of the side when close to it, unless snapping is off', () => {
    const b = box()
    expect(attachmentOnSide(b, 's', { x: 92, z: 90 }, SNAP)).toEqual({ side: 's', offset: 1 })
    expect(attachmentOnSide(b, 's', { x: -90, z: 90 }, SNAP)).toEqual({ side: 's', offset: -1 })
    expect(attachmentOnSide(b, 's', { x: 92, z: 90 }, FREE)).toEqual({ side: 's', offset: 0.939 })
    expect(placeOf(b, attachmentOnSide(b, 's', { x: 84, z: 90 }, SNAP)).x).toBeCloseTo(84, 1)
  })

  it('agrees with the rule for a point on that side of the shape', () => {
    const b = box()
    for (const x of [-80, -31, 0, 4, 47, 90]) {
      // 5 inside the south edge the rule itself answers with the south side.
      expect(attachmentOnSide(b, 's', { x, z: 55 }, SNAP)).toEqual(attachmentAtLocal(b, { x, z: 55 }, SNAP))
    }
  })
})
