import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { EDGE, GAP, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, WIDTH_OF_SHAPE } from './measures'
import { placeModel } from './place'
import type { Placed, Room, ScreenBox, Sight } from './place'

/** The corners of a box of that size whose top middle is at `top`. */
function boxUnder(top: Vec3, width: number, height: number, depth: number): Vec3[] {
  return [-1, 1].flatMap((x) => [0, -1].flatMap((y) => [-1, 1].map((z) => ({ x: top.x + (x * width) / 2, y: top.y + y * height, z: top.z + (z * depth) / 2 }))))
}

/**
 * A camera without perspective that looks along -z, level, one pixel a unit: the screen's x is the world's x, its
 * up is the world's y, and the middle of the shape's top, the world's origin, is drawn at `at`.
 */
function sight({ at = { x: 640, y: 400 }, ...changed }: Partial<Sight> & { at?: { x: number; y: number } } = {}): Sight {
  const pixels = changed.pixels ?? 1
  return {
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    ahead: { x: 0, y: 0, z: -1 },
    near: 10,
    far: 5000,
    pixels,
    depth: 1000,
    draws: (point) => ({ x: at.x + point.x * pixels, y: at.y - point.y * pixels }),
    ...changed,
  }
}
const room = (bars: readonly ScreenBox[] = []): Room => ({ width: 1280, height: 800, bars })

const TOP = { x: 0, y: 0, z: 0 }
/** Which side of a shape whose top edge is at 400 on the screen the model stands on. */
const sideOf = (placed: Placed | null): 'above' | 'below' | 'nowhere' => (placed ? (placed.box.y < 400 ? 'above' : 'below') : 'nowhere')
/** A model 1,000 wide, 100 high and 500 deep, its origin at one bottom corner. */
const MODEL = boxUnder({ x: 500, y: 100, z: 250 }, 1000, 100, 500)
/** A shape 150 wide and 40 high: 150 by 40 pixels on this screen, its top edge at 400. */
const SHAPE = boxUnder(TOP, 150, 40, 100)

describe('where the small model stands', () => {
  it('is 1.4 times its shape wide, never under 200 pixels, never over 320', () => {
    expect([WIDTH_OF_SHAPE, LEAST_WIDTH, MOST_WIDTH]).toEqual([1.4, 200, 320])
    expect(placeModel(TOP, SHAPE, MODEL, sight(), room())?.box.width).toBeCloseTo(210)
    expect(placeModel(TOP, boxUnder(TOP, 30, 40, 30), MODEL, sight(), room())?.box.width).toBeCloseTo(200)
    expect(placeModel(TOP, boxUnder(TOP, 400, 40, 100), MODEL, sight(), room())?.box.width).toBeCloseTo(320)
    // The same shape seen from twice as far is half as wide on the screen: the model keeps its least width.
    expect(placeModel(TOP, SHAPE, MODEL, sight({ pixels: 0.5 }), room())?.box.width).toBeCloseTo(200)
  })

  it('is never higher than 0.7 of that width', () => {
    const tall = boxUnder({ x: 0, y: 900, z: 0 }, 300, 900, 300)
    const placed = placeModel(TOP, SHAPE, tall, sight(), room())
    expect(HEIGHT_OF_WIDTH).toBe(0.7)
    expect(placed?.box.height).toBeCloseTo(0.7 * 210)
    expect(placed?.box.width).toBeCloseTo(49)
  })

  it('stands 28 pixels over its shape’s box, its middle over the shape’s', () => {
    const placed = placeModel(TOP, SHAPE, MODEL, sight(), room())
    expect(GAP).toBe(28)
    expect(sideOf(placed)).toBe('above')
    expect(placed?.box.x).toBeCloseTo(640 - 105)
    expect(placed?.box.y).toBeCloseTo(400 - 28 - 21)
    expect(placed?.box.height).toBeCloseTo(21)
    // In the world: the model's origin is its left bottom corner, 0.21 of its size, 28 units over the shape's top.
    expect(placed?.scale).toBeCloseTo(0.21)
    expect(placed?.position.x).toBeCloseTo(-105)
    expect(placed?.position.y).toBeCloseTo(28)
    expect(placed?.position.z).toBeCloseTo(0)
  })

  it('says its shape’s box on the screen as the camera draws it', () => {
    expect(placeModel(TOP, SHAPE, MODEL, sight(), room())?.shape).toEqual({ x: 640 - 75, y: 400, width: 150, height: 40 })
  })

  it('stands as far below its shape where above would leave the canvas', () => {
    const placed = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y: 40 } }), room())
    // The shape's box ends 40 pixels under its top edge, which is 40 pixels under the canvas's.
    expect(placed?.box.y).toBeCloseTo(40 + 40 + 28)
    expect(placed?.position.y).toBeCloseTo(-40 - 28 - 21)
  })

  it('stands below where above would lie on a bar of the stage', () => {
    const bar = { x: 500, y: 340, width: 300, height: 30 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar])))).toBe('below')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([{ ...bar, x: 900 }])))).toBe('above')
  })

  it('moves sideways as far as keeps it inside the canvas', () => {
    expect(EDGE).toBe(8)
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 20, y: 400 } }), room())?.box.x).toBeCloseTo(8)
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 1270, y: 400 } }), room())?.box.x).toBeCloseTo(1280 - 8 - 210)
  })

  it('has no place where neither side has room', () => {
    const low = { width: 1280, height: 90, bars: [] }
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y: 40 } }), low)).toBeNull()
  })

  it('the model’s depth span lies inside the camera’s planes, or it has no place', () => {
    // At 0.21 of its size the model reaches 105 units towards the eye from its origin.
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 116, near: 10 }), room())).not.toBeNull()
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 114, near: 10 }), room())).toBeNull()
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 1000, far: 1000 }), room())).toBeNull()
  })
})
