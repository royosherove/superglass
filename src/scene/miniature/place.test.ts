import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { EDGE, GAP, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, NAME_AIR, WIDTH_OF_SHAPE } from './measures'
import { placeModel } from './place'
import type { Placed, Room, ScreenBox, Side, Sight } from './place'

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
const room = (taken: readonly ScreenBox[] = [], changed: Partial<Room> = {}): Room => ({ width: 1280, height: 800, taken, handles: false, name: null, ...changed })

const TOP = { x: 0, y: 0, z: 0 }
/** Which side of its shape the model stands on, by the two boxes on the screen. */
function sideOf(placed: Placed | null): Side | 'nowhere' {
  if (!placed) return 'nowhere'
  const { box, shape } = placed
  if (box.y + box.height <= shape.y) return 'above'
  if (box.y >= shape.y + shape.height) return 'below'
  return box.x >= shape.x + shape.width ? 'right' : 'left'
}
/** A model 1,000 wide, 100 high and 500 deep, its origin at one bottom corner. */
const MODEL = boxUnder({ x: 500, y: 100, z: 250 }, 1000, 100, 500)
/** A shape 150 wide and 40 high: 150 by 40 pixels on this screen, its top edge at 400. */
const SHAPE = boxUnder(TOP, 150, 40, 100)
/** A canvas too narrow for a model beside a shape in its middle. */
const NARROW = { width: 400 }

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

  it('stands above its shape where that fits; else right of it; else left; else below', () => {
    // 40 pixels under the top of the canvas the model has no room above its shape.
    const tried = [
      placeModel(TOP, SHAPE, MODEL, sight(), room()),
      placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y: 40 } }), room()),
      placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 1200, y: 40 } }), room()),
      placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 40 } }), room([], NARROW)),
    ]
    expect(tried.map(sideOf)).toEqual(['above', 'right', 'left', 'below'])
    expect(tried.map((placed) => placed?.side)).toEqual(['above', 'right', 'left', 'below'])
  })

  it('right and left of its shape it stands 28 pixels off the shape’s box, the middles level', () => {
    // The shape's box is 150 by 40 pixels with its top edge at 40: its middle is at 60.
    const right = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y: 40 } }), room())
    expect(right?.box.x).toBeCloseTo(640 + 75 + 28)
    expect(right?.box.y).toBeCloseTo(60 - 21 / 2)
    // In the world: the model's origin, its left bottom corner, is 103 units right of the shape's top and 30.5 under it.
    expect(right?.position.x).toBeCloseTo(103)
    expect(right?.position.y).toBeCloseTo(-30.5)
    const left = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 1200, y: 40 } }), room())
    expect(left?.box.x).toBeCloseTo(1200 - 75 - 28 - 210)
    expect(left?.box.y).toBeCloseTo(60 - 21 / 2)
  })

  it('beside its shape it moves up or down as far as keeps it inside the canvas', () => {
    // A model 49 pixels wide and 147 high.
    const tall = boxUnder({ x: 0, y: 900, z: 0 }, 300, 900, 300)
    const atTop = placeModel(TOP, SHAPE, tall, sight({ at: { x: 640, y: 40 } }), room())
    expect([sideOf(atTop), atTop?.box.x, atTop?.box.y].map((one) => (typeof one === 'number' ? Math.round(one) : one))).toEqual(['right', 743, 8])
    // At the lower edge, where something of the stage lies over the place above the shape.
    const over = { x: 500, y: 560, width: 200, height: 150 }
    const atFoot = placeModel(TOP, SHAPE, tall, sight({ at: { x: 640, y: 750 } }), room([over]))
    expect(sideOf(atFoot)).toBe('right')
    expect(atFoot?.box.y).toBeCloseTo(800 - 8 - 147)
  })

  it('stands as far below its shape where above would leave the canvas and neither side has room', () => {
    const placed = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 40 } }), room([], NARROW))
    // The shape's box ends 40 pixels under its top edge, which is 40 pixels under the canvas's.
    expect(placed?.box.y).toBeCloseTo(40 + 40 + 28)
    expect(placed?.position.y).toBeCloseTo(-40 - 28 - 21)
  })

  it('lies on no bar of the stage, not on the view cube’s corner and not on the marker of a selection: the next side is taken', () => {
    const bar = { x: 500, y: 340, width: 300, height: 30 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar])))).toBe('right')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([{ ...bar, x: 900 }])))).toBe('above')
    // The marker stands over the shape, where the model would stand.
    const marker = { x: 625, y: 330, width: 30, height: 42 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([marker])))).toBe('right')
    // Under the view cube: above would reach into its corner, the right has no room.
    const cube = { x: 1160, y: 0, width: 120, height: 120 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 1100, y: 160 } }), room([cube])))).toBe('left')
    // Something on every side but one.
    const rightOf = { x: 750, y: 380, width: 50, height: 80 }
    const leftOf = { x: 480, y: 380, width: 50, height: 80 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar, rightOf])))).toBe('left')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar, rightOf, leftOf])))).toBe('below')
  })

  it('beside a shape that wears the handles of a selection it stands below before right or left', () => {
    const bar = { x: 500, y: 340, width: 300, height: 30 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([], { handles: true })))).toBe('above')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar], { handles: true })))).toBe('below')
    // A canvas that ends 30 pixels under the shape: below has no room.
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room([bar], { handles: true, height: 470 })))).toBe('right')
  })

  it('moves sideways as far as keeps it inside the canvas', () => {
    expect(EDGE).toBe(8)
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 20, y: 400 } }), room())?.box.x).toBeCloseTo(8)
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 1270, y: 400 } }), room())?.box.x).toBeCloseTo(1280 - 8 - 210)
  })

  it('above a name that stands over its shape and reaches into the gap it stands farther off, 4 pixels clear of the name', () => {
    expect(NAME_AIR).toBe(4)
    // On one line the name ends 22 pixels over the shape: the model stands where it stands without a name.
    const oneLine = { x: 611, y: 381, width: 58, height: 16 }
    expect(placeModel(TOP, SHAPE, MODEL, sight(), room([], { name: oneLine }))?.box.y).toBeCloseTo(400 - 28 - 21)
    const twoLines = { x: 611, y: 365, width: 58, height: 32 }
    const placed = placeModel(TOP, SHAPE, MODEL, sight(), room([], { name: twoLines }))
    expect(sideOf(placed)).toBe('above')
    expect(placed?.box.y).toBeCloseTo(365 - 4 - 21)
  })

  it('below a name that reaches under its shape it stands 4 pixels under the name', () => {
    // The shape's box ends at 80; the name under it ends at 115.
    const under = { x: 160, y: 83, width: 80, height: 32 }
    const placed = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 40 } }), room([], { ...NARROW, name: under }))
    expect(sideOf(placed)).toBe('below')
    expect(placed?.box.y).toBeCloseTo(115 + 4)
  })

  it('a name that stands right of its shape sends the model to the left, and one that stands left of it leaves the right', () => {
    const at = sight({ at: { x: 640, y: 40 } })
    // So short that the model 28 pixels off the shape would stand clear of it: the side is the name's all the same.
    const short = { x: 718, y: 52, width: 20, height: 16 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, at, room([], { name: short })))).toBe('left')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, at, room([], { name: { ...short, x: 718, width: 90 } })))).toBe('left')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, at, room([], { name: { ...short, x: 472, width: 90 } })))).toBe('right')
  })

  it('a place nearer than 4 pixels to the name is no place: the next side is taken', () => {
    const at = sight({ at: { x: 640, y: 40 } })
    // The name over the shape is wider than the shape. Beside the shape the model's box begins at 49.5.
    const clear = { x: 520, y: 20, width: 240, height: 25 }
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, at, room([], { name: clear })))).toBe('right')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, at, room([], { name: { ...clear, height: 28 } })))).toBe('below')
  })

  it('has no place where no side has room', () => {
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 40 } }), room([], { ...NARROW, height: 90 }))).toBeNull()
  })

  it('the model’s depth span lies inside the camera’s planes, or it has no place', () => {
    // At 0.21 of its size the model reaches 105 units towards the eye from its origin.
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 116, near: 10 }), room())).not.toBeNull()
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 114, near: 10 }), room())).toBeNull()
    expect(placeModel(TOP, SHAPE, MODEL, sight({ depth: 1000, far: 1000 }), room())).toBeNull()
  })
})
