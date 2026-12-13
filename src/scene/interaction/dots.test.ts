import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { nameRoom } from '../nodes/labelLayout'
import { DOT_SIDES, dotUnderName, outlineToward, overlapsSource, sideAnchor } from './dots'

/** The example artwork, 96 × 96: a body spanning x 12…84 low in the picture, an antenna up the middle to the top. */
const ROBOT = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')

const close = (a: { x: number; z: number }, b: { x: number; z: number }) => {
  expect(a.x).toBeCloseTo(b.x, 4)
  expect(a.z).toBeCloseTo(b.z, 4)
}

describe('sideAnchor', () => {
  it('sits in the middle of each side of a box, pointing away from it', () => {
    const box = createNode({ layerId: 'base', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 } })
    close(sideAnchor(box, 'n').point, { x: 100, z: 10 })
    close(sideAnchor(box, 'e').point, { x: 180, z: 50 })
    close(sideAnchor(box, 's').point, { x: 100, z: 90 })
    close(sideAnchor(box, 'w').point, { x: 20, z: 50 })
    close(sideAnchor(box, 'n').normal, { x: 0, z: -1 })
    close(sideAnchor(box, 'e').normal, { x: 1, z: 0 })
  })

  it('stays on the real outline of shapes that are not rectangles', () => {
    const slanted = createNode({ layerId: 'base', kind: 'parallelogram', x: 0, z: 0, size: { width: 170, depth: 80 } })
    // The east side of a parallelogram slants: its middle is well inside the bounding box.
    const east = sideAnchor(slanted, 'e').point
    expect(east.z).toBeCloseTo(0)
    expect(east.x).toBeLessThan(85)
    expect(east.x).toBeGreaterThan(60)

    const cloud = createNode({ layerId: 'base', kind: 'cloud', x: 0, z: 0 })
    for (const side of DOT_SIDES) {
      const { point } = sideAnchor(cloud, side)
      expect(Math.abs(point.x)).toBeLessThanOrEqual(cloud.size.width / 2 + 1e-6)
      expect(Math.abs(point.z)).toBeLessThanOrEqual(cloud.size.depth / 2 + 1e-6)
      expect(Math.hypot(point.x, point.z)).toBeGreaterThan(20)
    }
  })

  it('stands below the name on the south side of a shape that has its name underneath', () => {
    const person = createNode({ layerId: 'base', kind: 'person', x: 100, z: 50 })
    const room = nameRoom(person)!
    // The name starts below the shape and runs further south.
    expect(room.top).toBeGreaterThan(person.size.depth / 2)
    expect(room.bottom).toBeGreaterThan(room.top)
    const south = sideAnchor(person, 's')
    expect(south.belowName).toBe(true)
    close(south.point, { x: 100, z: 50 + room.bottom })
    close(south.normal, { x: 0, z: 1 })
    // The other sides stay on the outline, and so does every side of a shape named on its face or not at all.
    for (const side of ['n', 'e', 'w'] as const) expect(sideAnchor(person, side).belowName).toBe(false)
    expect(sideAnchor(person, 'n').point.z).toBeGreaterThanOrEqual(50 - person.size.depth / 2 - 1e-6)
    const box = createNode({ layerId: 'base', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80 } })
    expect(nameRoom(box)).toBeNull()
    expect(sideAnchor(box, 's').belowName).toBe(false)
    const unnamed = createNode({ layerId: 'base', kind: 'person', x: 100, z: 50, label: '' })
    expect(nameRoom(unnamed)).toBeNull()
    expect(sideAnchor(unnamed, 's').belowName).toBe(false)
  })

  it('stands beyond the name where the name lies: under a shape turned a quarter that is its west side', () => {
    const quarter = createNode({ layerId: 'base', kind: 'person', x: 0, z: 0, rotation: 90 })
    const room = nameRoom(quarter)!
    // The name still turns with its shape: after a quarter turn clockwise (seen from above) it lies to the west.
    close(sideAnchor(quarter, 'w').point, { x: -room.bottom, z: 0 })
    close(sideAnchor(quarter, 'w').normal, { x: -1, z: 0 })
    expect(sideAnchor(quarter, 'w').belowName).toBe(true)
    expect(sideAnchor(quarter, 's').belowName).toBe(false)
  })

  it('stays on its side of the stage when the shape is rotated, on the outline as the shape stands', () => {
    const turned = createNode({ layerId: 'base', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 }, rotation: 90 })
    // Turned a quarter the box stands 80 wide and 160 deep.
    close(sideAnchor(turned, 'e').point, { x: 40, z: 0 })
    close(sideAnchor(turned, 'e').normal, { x: 1, z: 0 })
    close(sideAnchor(turned, 'n').point, { x: 0, z: -80 })
    close(sideAnchor(turned, 'n').normal, { x: 0, z: -1 })
    const slanted = createNode({ layerId: 'base', kind: 'box', x: 0, z: 0, size: { width: 80, depth: 80 }, rotation: 45 })
    // A square turned 45° is met at its corners.
    close(sideAnchor(slanted, 'e').point, { x: 40 * Math.SQRT2, z: 0 })
    close(sideAnchor(slanted, 's').point, { x: 0, z: 40 * Math.SQRT2 })
  })

  it('sits on the outline around the picture of a shape made of artwork', () => {
    const robot = createNode({ layerId: 'base', artSvg: ROBOT, x: 200, z: 100 })
    // The picture stops short of its frame on the east and west (the body, with its outline, ends near x = ±37)
    // and reaches almost to the top of it where the antenna is.
    const east = sideAnchor(robot, 'e').point
    expect(east.z).toBeCloseTo(100)
    expect(east.x).toBeGreaterThan(200 + 34)
    expect(east.x).toBeLessThan(200 + 40)
    const north = sideAnchor(robot, 'n').point
    expect(north.x).toBeCloseTo(200)
    expect(north.z).toBeGreaterThan(100 - 48)
    expect(north.z).toBeLessThan(100 - 40)
    // Twice the size: twice as far out.
    const big = { ...robot, size: { ...robot.size, width: 192, depth: 192 } }
    expect(sideAnchor(big, 'e').point.x - 200).toBeCloseTo((east.x - 200) * 2)
  })
})

describe('outlineToward', () => {
  it('is the point of the outline that faces a point on the plane', () => {
    const box = createNode({ layerId: 'base', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 } })
    close(outlineToward(box, { x: 500, z: 0 }), { x: 80, z: 0 })
    close(outlineToward(box, { x: 0, z: -300 }), { x: 0, z: -40 })
    // Toward a far corner direction it leaves through the nearer side.
    close(outlineToward(box, { x: 400, z: 400 }), { x: 40, z: 40 })
  })

  it('falls back to the centre when asked about the centre itself', () => {
    const box = createNode({ layerId: 'base', kind: 'box', x: 30, z: 40 })
    close(outlineToward(box, { x: 30, z: 40 }), { x: 30, z: 40 })
  })

  it('stops at the outline around the picture of a shape made of artwork', () => {
    const robot = createNode({ layerId: 'base', artSvg: ROBOT, x: 0, z: 0 })
    const west = outlineToward(robot, { x: -500, z: 0 })
    expect(west.z).toBeCloseTo(0)
    expect(west.x).toBeLessThan(-34)
    expect(west.x).toBeGreaterThan(-40)
  })
})

describe('overlapsSource', () => {
  const a = createNode({ layerId: 'base', x: 0, z: 0 }) // 160 × 80

  it('is true while a same-sized shape there would cover part of the source', () => {
    expect(overlapsSource(a, { x: 100, z: 0 })).toBe(true)
    expect(overlapsSource(a, { x: 0, z: 70 })).toBe(true)
  })

  it('is false once it is clear, including when the two only touch', () => {
    expect(overlapsSource(a, { x: 160, z: 0 })).toBe(false)
    expect(overlapsSource(a, { x: 240, z: 0 })).toBe(false)
    expect(overlapsSource(a, { x: 0, z: 81 })).toBe(false)
  })
})

describe('dotUnderName', () => {
  const box = { x: 600, y: 420, width: 80, height: 16 }

  it('is 14 px under the middle of the foot of a readable name that stands under the shape', () => {
    expect(dotUnderName(box, { x: 0, y: 1 })).toEqual({ x: 640, y: 450 })
    // Seen from a corner in the 3D view the south side faces down and aside: the name is still under it.
    expect(dotUnderName(box, { x: -0.7, y: 0.4 })).toEqual({ x: 640, y: 450 })
  })

  it('is nowhere without such a name: the dot stays where it is', () => {
    expect(dotUnderName(null, { x: 0, y: 1 })).toBeNull()
  })

  it('is nowhere while the south side faces sideways or away: the name is under the shape, not under that side', () => {
    // A shape turned a quarter on its sheet (the cosine of a right angle is not quite nothing), and one seen from behind.
    expect(dotUnderName(box, { x: -1, y: 6e-17 })).toBeNull()
    expect(dotUnderName(box, { x: 1, y: 0.1 })).toBeNull()
    expect(dotUnderName(box, { x: 0, y: -1 })).toBeNull()
    expect(dotUnderName(box, { x: 0, y: 0 })).toBeNull()
  })
})
