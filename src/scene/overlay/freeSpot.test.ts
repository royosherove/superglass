import { describe, expect, it } from 'vitest'
import robot from '../../art/testing/robot.svg?raw'
import { createDocument, createNode } from '../../model/defaults'
import type { Rect2 } from '../../model/geometry'
import { captionBlock, nameOnStage } from '../nodes/labelLayout'
import { freeSpot, shapeRoom } from './freeSpot'

const layerId = createDocument('Test').layers[0].id

/** A rectangle `width` x `depth` centred on a point. */
function rect(x: number, z: number, width: number, depth: number): Rect2 {
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 }
}

/** The room of a 100 x 60 shape, around its own position. */
const ROOM = rect(0, 0, 100, 60)
const GRID = { step: 20, gap: 20 }

function clear(a: Rect2, b: Rect2, gap: number): boolean {
  return a.minX >= b.maxX + gap || a.maxX <= b.minX - gap || a.minZ >= b.maxZ + gap || a.maxZ <= b.minZ - gap
}

describe('the room a shape takes', () => {
  it('is its footprint for a shape that carries its name on its face', () => {
    const box = createNode({ layerId, kind: 'box', x: 100, z: 40, size: { width: 160, depth: 80, height: 40 } })
    expect(shapeRoom(box)).toEqual({ minX: 20, maxX: 180, minZ: 0, maxZ: 80 })
  })

  it('reaches down over the name under a picture, and as wide as that name', () => {
    const picture = createNode({ layerId, artSvg: robot, label: 'A robot with quite a long name', x: 0, z: 0 })
    const caption = captionBlock(picture)
    if (!caption) throw new Error('the picture has no caption')
    const room = shapeRoom(picture)
    expect(room.minZ).toBe(-picture.size.depth / 2)
    expect(room.maxZ).toBeCloseTo(picture.size.depth / 2 + caption.gap + caption.depth)
    expect(caption.width).toBeGreaterThan(picture.size.width)
    expect(room.maxX).toBeCloseTo(caption.width / 2)
    // No name, no room for one.
    expect(shapeRoom({ ...picture, label: '' }).maxZ).toBe(picture.size.depth / 2)
  })

  it('turns with the shape', () => {
    const box = createNode({ layerId, kind: 'box', x: 0, z: 0, rotation: 90, size: { width: 160, depth: 80, height: 40 } })
    const room = shapeRoom(box)
    expect([room.minX, room.maxX, room.minZ, room.maxZ].map(Math.round)).toEqual([-40, 40, -80, 80])
  })

  it('takes the name of a rotated shape where it lies: level, under the south of the stage', () => {
    const person = createNode({ layerId, kind: 'person', x: 0, z: 0, rotation: 90, label: 'Customer of the day' })
    const name = nameOnStage(person)!
    const room = shapeRoom(person)
    expect(room.maxZ).toBeCloseTo(name.bottom, 6)
    expect(room.minZ).toBeCloseTo(-person.size.width / 2, 6)
    expect(room.minX).toBeCloseTo(Math.min(-person.size.depth / 2, -name.halfWidth), 6)
  })
})

describe('finding free space to land on', () => {
  it('lands where it was asked to when nothing is there', () => {
    expect(freeSpot({ x: 130, z: -45 }, ROOM, [], GRID)).toEqual({ x: 130, z: -45 })
    expect(freeSpot({ x: 0, z: 0 }, ROOM, [rect(400, 0, 100, 60)], GRID)).toEqual({ x: 0, z: 0 })
  })

  it('steps aside to the nearest spot that keeps the gap when something is there', () => {
    const taken = [rect(0, 0, 160, 80)]
    const spot = freeSpot({ x: 0, z: 0 }, ROOM, taken, GRID)
    // Down is the shorter way out of a wide shape: half of each depth plus the gap.
    expect(spot).toEqual({ x: 0, z: 100 })
    expect(clear(rect(spot.x, spot.z, 100, 60), taken[0], GRID.gap)).toBe(true)
  })

  it('goes east first when several ways out are equally short', () => {
    expect(freeSpot({ x: 0, z: 0 }, rect(0, 0, 100, 100), [rect(0, 0, 100, 100)], GRID)).toEqual({ x: 120, z: 0 })
  })

  it('takes the shortest way out from where it was dropped, not from the middle of what is there', () => {
    // Dropped near the west edge of a wide shape: out to the west, not all the way across it.
    const spot = freeSpot({ x: -140, z: 0 }, ROOM, [rect(0, 0, 400, 300)], GRID)
    expect(spot).toEqual({ x: -280, z: 0 })
  })

  it('stays on the grid it was dropped on', () => {
    const spot = freeSpot({ x: 40, z: 60 }, ROOM, [rect(50, 50, 130, 90), rect(200, 60, 80, 80)], GRID)
    expect(spot.x % 20).toBe(0)
    expect(spot.z % 20).toBe(0)
  })

  it('lets several pictures aimed at one point settle side by side around it', () => {
    const taken: Rect2[] = []
    const spots = []
    for (let i = 0; i < 6; i++) {
      const spot = freeSpot({ x: 0, z: 0 }, ROOM, taken, GRID)
      spots.push(spot)
      const landed = rect(spot.x, spot.z, 100, 60)
      for (const other of taken) expect(clear(landed, other, GRID.gap)).toBe(true)
      taken.push(landed)
    }
    expect(spots[0]).toEqual({ x: 0, z: 0 })
    expect(new Set(spots.map((s) => `${s.x},${s.z}`)).size).toBe(6)
    // All of them close by: none was sent further than two shapes away.
    for (const s of spots) expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(260)
  })

  it('lands where it was asked to after all when there is no free space within reach', () => {
    expect(freeSpot({ x: 0, z: 0 }, ROOM, [rect(0, 0, 10_000, 10_000)], { ...GRID, reach: 10 })).toEqual({ x: 0, z: 0 })
  })
})
