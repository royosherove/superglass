import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { EDGE, GAP, GROWN_STEP, GROWN_TIMES, HEIGHT_OF_WIDTH, LEAST_WIDTH, MOST_WIDTH, NAME_AIR, WIDTH_OF_SHAPE } from './measures'
import { partWay, placeGrown, placeModel, placeStanding, swollen } from './place'
import type { Placed, Room, ScreenBox, Side, Sight } from './place'
import { roundOf } from './round'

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

describe('where a small model that stands already is placed', () => {
  /** Under the top edge of the canvas there is no place over the shape: a model that comes stands right of it. */
  const AT_TOP = sight({ at: { x: 640, y: 40 } })

  it('keeps its side while that side is a place: it does not go back over its shape when there is room again', () => {
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, AT_TOP, room()))).toBe('right')
    expect(sideOf(placeModel(TOP, SHAPE, MODEL, sight(), room()))).toBe('above')
    const kept = placeStanding({ side: 'right', ofShape: null }, TOP, SHAPE, MODEL, sight(), room())
    expect(kept?.side).toBe('right')
    expect(sideOf(kept)).toBe('right')
    // As large and as far off its shape as a model that comes on that side.
    expect(kept?.box.width).toBeCloseTo(210)
    expect(kept?.box.x).toBeCloseTo(640 + 75 + GAP)
  })

  it('takes the first side that is a place, in the order of a model that comes, where its own is none any more', () => {
    const onTheRight = { x: 730, y: 380, width: 60, height: 60 }
    expect(placeStanding({ side: 'right', ofShape: null }, TOP, SHAPE, MODEL, sight(), room([onTheRight]))?.side).toBe('above')
    expect(placeStanding({ side: 'right', ofShape: null }, TOP, SHAPE, MODEL, AT_TOP, room([{ ...onTheRight, y: 20 }]))?.side).toBe('left')
    // Beside a shape that wears the handles of a selection, below comes before the sides.
    expect(placeStanding({ side: 'above', ofShape: null }, TOP, SHAPE, MODEL, AT_TOP, room([], { handles: true }))?.side).toBe('below')
  })

  it('stands where a model that comes stands, on the side that both take', () => {
    expect(placeStanding({ side: 'above', ofShape: null }, TOP, SHAPE, MODEL, sight(), room())).toEqual(placeModel(TOP, SHAPE, MODEL, sight(), room()))
  })

  it('has no place where no side has room', () => {
    expect(placeStanding({ side: 'below', ofShape: null }, TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 40 } }), room([], { ...NARROW, height: 90 }))).toBeNull()
  })

  it('grown under the pointer it stands on the kept side', () => {
    const small = placeStanding({ side: 'right', ofShape: null }, TOP, SHAPE, MODEL, sight(), room())!
    const grown = placeGrown(small, TOP, SHAPE, MODEL, sight(), room())
    expect(grown?.side).toBe('right')
    expect(grown?.scale).toBeCloseTo(GROWN_TIMES * small.scale)
  })
})

describe('where a small model that a zoom carries is placed', () => {
  /** Twice as near: the shape is 300 pixels wide. */
  const NEAR = { pixels: 2 }
  /** As wide against its shape as a model that came beside a shape 150 pixels wide. */
  const CARRIED = { side: 'above', ofShape: 1.4 } as const

  it('is as wide against its shape as it was, past the most width of a model that comes, and says that width', () => {
    expect(placeModel(TOP, SHAPE, MODEL, sight(NEAR), room())?.box.width).toBeCloseTo(MOST_WIDTH)
    const placed = placeStanding(CARRIED, TOP, SHAPE, MODEL, sight(NEAR), room())
    expect(placed?.box.width).toBeCloseTo(420)
    expect(placed?.width).toBeCloseTo(420)
    expect(placed?.side).toBe('above')
    expect((placed?.box.y ?? 0) + (placed?.box.height ?? 0)).toBeCloseTo(400 - GAP)
  })

  it('is never under the least width of a model that comes', () => {
    expect(placeStanding(CARRIED, TOP, SHAPE, MODEL, sight({ pixels: 0.25 }), room())?.box.width).toBeCloseTo(LEAST_WIDTH)
  })

  it('where its side has no room for that size it is the largest size, a tenth less at a time, that has room there', () => {
    // 70 pixels under the top of the canvas there are 34 over the shape: a model 336 wide is 33.6 high.
    const placed = placeStanding(CARRIED, TOP, SHAPE, MODEL, sight({ ...NEAR, at: { x: 640, y: 70 } }), room())
    expect(placed?.side).toBe('above')
    expect(placed?.box.width).toBeCloseTo(0.8 * 420)
  })

  it('takes the next side, at its size, where its own side has room for no size', () => {
    const placed = placeStanding(CARRIED, TOP, SHAPE, MODEL, sight({ ...NEAR, at: { x: 640, y: 40 } }), room())
    expect(placed?.side).toBe('right')
    expect(placed?.box.width).toBeCloseTo(420)
  })

  it('grown under the pointer it is double the size it was carried to', () => {
    const small = placeStanding(CARRIED, TOP, SHAPE, MODEL, sight(NEAR), room())!
    const grown = placeGrown(small, TOP, SHAPE, MODEL, sight(NEAR), room())
    expect(grown?.box.width).toBeCloseTo(GROWN_TIMES * 420)
    expect(grown?.side).toBe('above')
  })

  it('is placed once where its side has room: as many looks of the camera as for a model that comes, and one more at its shape', () => {
    let looks = 0
    const counted = (): Sight => {
      const seen = sight(NEAR)
      return { ...seen, draws: (point) => (looks++, seen.draws(point)) }
    }
    placeModel(TOP, SHAPE, MODEL, counted(), room())
    const forOneThatComes = looks
    looks = 0
    placeStanding(CARRIED, TOP, SHAPE, MODEL, counted(), room())
    expect(looks).toBe(forOneThatComes + SHAPE.length)
  })
})

describe('where a small model stands from frame to frame of a zoom', () => {
  /** A frame of the stage: how many pixels a unit takes, and how far down the canvas the top of the shape is drawn. */
  interface Frame {
    pixels: number
    y: number
    x?: number
  }
  /** One frame after another, each told where the model stood in the frame before that had a place for it. */
  function carried(came: Placed, frames: readonly Frame[], space: Room = room(), inHand = false, ofShape = came.width / came.shape.width): (Placed | null)[] {
    let before = came
    return frames.map(({ pixels, y, x = 640 }) => {
      const placed = placeStanding({ side: before.side, ofShape, before, inHand }, TOP, SHAPE, MODEL, sight({ pixels, at: { x, y } }), space)
      before = placed ?? before
      return placed
    })
  }
  const widths = (placed: readonly (Placed | null)[]): number[] => placed.map((one) => one?.width ?? 0)
  const sides = (placed: readonly (Placed | null)[]): (Side | undefined)[] => placed.map((one) => one?.side)
  /** A tenth nearer with every frame. */
  const nearer = (frames: number, y: (frame: number) => number): Frame[] => Array.from({ length: frames }, (_, frame) => ({ pixels: 1.1 ** (frame + 1), y: y(frame + 1) }))
  /** 100 pixels under the top of the canvas a model 640 wide has a place over the shape, and no wider one. */
  const UNDER_TOP = (): number => 100
  /** The top of the shape goes up the canvas as it is drawn larger: the room over it gets less, 40 pixels of the model's width a frame. */
  const RISING = (frame: number): number => 100 - 4 * frame
  const came = (y = 100): Placed => placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y } }), room())!

  it('through a zoom in it is never narrower than in the frame before, and it keeps its side while that side holds the width it had', () => {
    const frames = carried(came(), nearer(16, UNDER_TOP))
    const wide = widths(frames)
    wide.forEach((width, frame) => expect(width).toBeGreaterThanOrEqual(wide[frame - 1] ?? 210))
    // As wide against its shape as it was while there is room for that, then as wide as its side holds.
    expect(wide[10]).toBeCloseTo(210 * 1.1 ** 11)
    expect(wide[15]).toBeCloseTo(640, 0)
    expect(new Set(sides(frames))).toEqual(new Set(['above']))
  })

  it('where its side no longer holds the width it had it takes the side that holds the widest model, once, and is no narrower there', () => {
    const frames = carried(came(), nearer(16, RISING))
    const wide = widths(frames)
    wide.forEach((width, frame) => expect(width).toBeGreaterThanOrEqual(wide[frame - 1] ?? 210))
    // Right of the shape, the next side of a model that comes, has room for that frame's width too: under the shape there is room for more.
    expect(sides(frames)).toEqual([...Array.from({ length: 6 }, () => 'above'), ...Array.from({ length: 10 }, () => 'below')])
    expect(wide[15]).toBeCloseTo(210 * 1.1 ** 16)
  })

  it('it gets narrower only where no side holds the width it had: as wide as a side holds, never under the least width, and it has a place again when a side has room', () => {
    // Under a shape at the top of a narrow canvas 140 pixels high: room for a model 340, 260, 220 and 164 wide.
    const space = room([], { ...NARROW, height: 140 })
    const under = placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 200, y: 30 } }), space)!
    expect(under.side).toBe('below')
    const frames = carried(under, [1.2, 1.3, 1.44, 1.3].map((pixels) => ({ pixels, y: 30, x: 200 })), space)
    expect(frames[0]?.width).toBeCloseTo(210 * 1.2)
    expect(frames[1]?.width).toBeCloseTo(220, 0)
    expect(frames[2]).toBeNull()
    expect(frames[3]?.width).toBeCloseTo(220, 0)
    expect(LEAST_WIDTH).toBe(200)
  })

  it('through a zoom out it is never wider than in the frame before, keeps the side it took and ends as wide as it came', () => {
    for (const [y, side] of [[RISING, 'below'], [UNDER_TOP, 'above']] as const) {
      const inward = nearer(16, y)
      const taken = carried(came(), inward).at(-1)!
      const outward = [...inward.slice(0, -1).reverse(), { pixels: 1, y: 100 }]
      const frames = carried(taken, outward, room(), false, 1.4)
      // It holds its width until its shape is so small that this is its width against it, then gets narrower with its shape.
      frames.forEach((one, frame) => expect(one?.width).toBeCloseTo(Math.min(taken.width, 210 * outward[frame].pixels)))
      expect(new Set(sides(frames))).toEqual(new Set([side]))
      expect(frames.at(-1)?.width).toBeCloseTo(210)
    }
  })

  it('while the view rests it keeps its width and its side, and is placed once', () => {
    const last = nearer(16, UNDER_TOP).at(-1)!
    const stood = carried(came(), nearer(16, UNDER_TOP)).at(-1)!
    let looks = 0
    const seen = sight({ pixels: last.pixels, at: { x: 640, y: last.y } })
    const rests = placeStanding({ side: stood.side, ofShape: 1.4, before: stood }, TOP, SHAPE, MODEL, { ...seen, draws: (point) => (looks++, seen.draws(point)) }, room())
    expect(rests?.width).toBe(stood.width)
    expect(rests?.side).toBe(stood.side)
    let forOnePlace = 0
    placeModel(TOP, SHAPE, MODEL, { ...seen, draws: (point) => (forOnePlace++, seen.draws(point)) }, room(), MODEL, { times: 1, side: stood.side, width: stood.width })
    expect(looks).toBe(forOnePlace + SHAPE.length)
  })

  it('it does not hop to and fro between two sides: six notches in and six out change its side once, where the one it stood on lost the width it had', () => {
    // On a canvas 100 pixels high there is room right and left of the shape alone, 20 pixels more on the right.
    const low = room([], { height: 100 })
    const onTheLeft = placeStanding({ side: 'left', ofShape: null }, TOP, SHAPE, MODEL, sight({ at: { x: 630, y: 40 } }), low)!
    const notches = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0].map((notch) => ({ pixels: 1.2 ** notch, y: 40, x: 630 }))
    expect(sides(carried(onTheLeft, notches, low))).toEqual([...Array.from({ length: 4 }, () => 'left'), ...Array.from({ length: 8 }, () => 'right')])
  })

  /** A notch of the wheel: a fifth nearer than the one before, the top of the shape 8 pixels higher on the canvas. From the fourth on there is no room over the shape for the model's width. */
  const notch = (count: number): Frame => ({ pixels: 1.2 ** count, y: 100 - 8 * count })
  /** A frame in which the view rests where that frame left it, for a model that came over its shape, 210 pixels wide. */
  function atRest(stood: Placed, { pixels, y }: Frame, space: Room = room(), inHand = false, seen: (view: Sight) => Sight = (view) => view): Placed | null {
    return placeStanding({ side: stood.side, ofShape: 1.4, before: stood, inHand, came: { side: 'above', width: 210 }, rests: true }, TOP, SHAPE, MODEL, seen(sight({ pixels, at: { x: 640, y } })), space)
  }
  /** The model after those notches, one frame each, from where it came. */
  const afterNotches = (counts: readonly number[], space: Room = room()): Placed[] => carried(came(), counts.map(notch), space).map((placed) => placed!)

  it('once a zoom has ended and it is no wider than it came, it stands again on the side it came on: six notches in, six out and one frame at rest', () => {
    const frames = afterNotches([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0])
    // Through the zoom it keeps the side it took, as before.
    expect(sides(frames)).toEqual([...Array.from({ length: 3 }, () => 'above'), ...Array.from({ length: 9 }, () => 'below')])
    const back = atRest(frames.at(-1)!, notch(0))
    expect(back?.side).toBe('above')
    expect(sideOf(back)).toBe('above')
    expect(back?.width).toBeCloseTo(210)
    expect(back).toEqual(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 640, y: 100 } }), room()))
  })

  it('one notch short of that it is wider than it came, and stays', () => {
    const stood = afterNotches([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]).at(-1)!
    const rests = atRest(stood, notch(1))
    expect(rests?.side).toBe('below')
    expect(rests?.width).toBeCloseTo(210 * 1.2)
  })

  it('where the side it came on is no place for its width it stays, and goes back in the first frame at rest in which it is one', () => {
    // A bar lies where the model stood over its shape.
    const bar = room([{ x: 600, y: 40, width: 80, height: 20 }])
    const stood = afterNotches([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0], bar).at(-1)!
    const stays = atRest(stood, notch(0), bar)
    expect(stays?.side).toBe('below')
    expect(atRest(stays!, notch(0))?.side).toBe('above')
  })

  it('in hand it does not go back', () => {
    const stood = afterNotches([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0]).at(-1)!
    expect(atRest(stood, notch(0), room(), true)?.side).toBe('below')
  })

  it('a frame at rest places it twice at the most: once on its side and once on the side it came on; back there, once', () => {
    let looks = 0
    const counted = (view: Sight): Sight => ({ ...view, draws: (point) => (looks++, view.draws(point)) })
    let forOnePlace = 0
    const seen = sight({ at: { x: 640, y: 100 } })
    placeModel(TOP, SHAPE, MODEL, { ...seen, draws: (point) => (forOnePlace++, seen.draws(point)) }, room(), MODEL, { times: 1, side: 'below', width: 210 })
    const stood = afterNotches([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0]).at(-1)!
    const back = atRest(stood, notch(0), room(), false, counted)!
    expect(looks).toBe(2 * forOnePlace + SHAPE.length)
    // A second frame at rest changes nothing more.
    looks = 0
    expect(atRest(back, notch(0), room(), false, counted)).toEqual(back)
    expect(looks).toBe(forOnePlace + SHAPE.length)
  })

  it('in hand it changes no side: it is the largest of its tenths that has a place on its side, as before', () => {
    const [inHand] = carried({ ...came(), width: 372 }, [{ pixels: 1.1 ** 7, y: RISING(7) }], room(), true, 1.4)
    expect(inHand?.side).toBe('above')
    expect(inHand?.width).toBeCloseTo(0.8 * 210 * 1.1 ** 7)
  })

  it('no frame of a zoom looks through the camera more often than for 59 places', () => {
    let most = 0
    let looks = 0
    const ofShape = 1.4
    let before = came()
    for (const { pixels, y } of nearer(16, RISING)) {
      const seen = sight({ pixels, at: { x: 640, y } })
      looks = 0
      before = placeStanding({ side: before.side, ofShape, before }, TOP, SHAPE, MODEL, { ...seen, draws: (point) => (looks++, seen.draws(point)) }, room()) ?? before
      most = Math.max(most, looks)
    }
    let forOnePlace = 0
    placeModel(TOP, SHAPE, MODEL, { ...sight(), draws: (point) => (forOnePlace++, sight().draws(point)) }, room())
    expect(most).toBeGreaterThan(forOnePlace)
    expect(most).toBeLessThanOrEqual(59 * forOnePlace)
  })
})

describe('where the small model that turns stands', () => {
  const ROUND = roundOf(MODEL)

  it('it is as large as at the angle it comes at; its box, the gap and its place on the canvas are those of the round of its turn', () => {
    const placed = placeModel(TOP, SHAPE, MODEL, sight(), room(), ROUND.points)
    expect(placed?.scale).toBeCloseTo(0.21)
    expect(placed?.box.width).toBeCloseTo(2 * ROUND.radius * 0.21)
    expect(placed?.box.height).toBeCloseTo(21)
    expect(placed?.box.y).toBeCloseTo(400 - 28 - 21)
    expect((placed?.box.x ?? 0) + (placed?.box.width ?? 0) / 2).toBeCloseTo(640)
  })

  it('a canvas that holds the model at the angle it comes at, and not its turn, is no place', () => {
    // The model is 210 pixels wide as it comes and its round 239.
    const narrow = room([], { width: 230 })
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 115, y: 400 } }), narrow)?.side).toBe('above')
    expect(placeModel(TOP, SHAPE, MODEL, sight({ at: { x: 115, y: 400 } }), narrow, ROUND.points)).toBeNull()
  })

  it('a turn whose round reaches past the camera’s planes has no place', () => {
    // Away from the eye the model as it comes reaches no farther than its origin, and its round 67 units farther.
    const far = sight({ depth: 1000, far: 1050 })
    expect(placeModel(TOP, SHAPE, MODEL, far, room())).not.toBeNull()
    expect(placeModel(TOP, SHAPE, MODEL, far, room(), ROUND.points)).toBeNull()
  })
})

describe('how the small model swells into place', () => {
  /** The box of the model as the camera draws it at that place and size. */
  function boxAt({ position, scale }: Pick<Placed, 'position' | 'scale'>, seen: Sight): ScreenBox {
    const at = MODEL.map((corner) => seen.draws({ x: position.x + corner.x * scale, y: position.y + corner.y * scale, z: position.z + corner.z * scale }))
    const [xs, ys] = [at.map((one) => one.x), at.map((one) => one.y)]
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  }
  /** The middle of the side of a box that faces the shape. */
  function footOf(side: Side, box: ScreenBox): { x: number; y: number } {
    if (side === 'above' || side === 'below') return { x: box.x + box.width / 2, y: side === 'above' ? box.y + box.height : box.y }
    return { x: side === 'right' ? box.x : box.x + box.width, y: box.y + box.height / 2 }
  }

  it('it grows about its foot: the foot stays where it is', () => {
    const stands: [Side, Sight, Room][] = [
      ['above', sight(), room()],
      ['right', sight({ at: { x: 640, y: 40 } }), room()],
      ['left', sight({ at: { x: 1200, y: 40 } }), room()],
      ['below', sight({ at: { x: 200, y: 40 } }), room([], NARROW)],
    ]
    for (const [side, seen, canvas] of stands) {
      const placed = placeModel(TOP, SHAPE, MODEL, seen, canvas)!
      expect(placed.side).toBe(side)
      const foot = footOf(side, placed.box)
      expect(seen.draws(placed.foot).x).toBeCloseTo(foot.x)
      expect(seen.draws(placed.foot).y).toBeCloseTo(foot.y)
      for (const size of [0.001, 0.4, 1, 1.07]) {
        const box = boxAt(swollen(placed, size), seen)
        expect(box.width).toBeCloseTo(placed.box.width * size)
        expect(footOf(side, box).x).toBeCloseTo(foot.x)
        expect(footOf(side, box).y).toBeCloseTo(foot.y)
      }
    }
  })
})

describe('where the small model stands while it is in hand', () => {
  /** The small model and the grown one of the same shape, as that camera and canvas give them. */
  function both(seen: Sight, canvas: Room = room()): { small: Placed; grown: Placed | null } {
    const small = placeModel(TOP, SHAPE, MODEL, seen, canvas)!
    return { small, grown: placeGrown(small, TOP, SHAPE, MODEL, seen, canvas) }
  }
  const holds = (outer: ScreenBox, inner: ScreenBox): boolean =>
    outer.x <= inner.x + 1e-6 && outer.y <= inner.y + 1e-6 && outer.x + outer.width >= inner.x + inner.width - 1e-6 && outer.y + outer.height >= inner.y + inner.height - 1e-6

  it('the grown model stands on the side of the small one, the same gap off its shape, at the first size that is a place: double, else less, else as it is', () => {
    expect([GROWN_TIMES, GROWN_STEP]).toEqual([2, 0.1])
    // Over its shape with room to spare: double, its foot where the small one's is.
    const above = both(sight())
    expect(above.grown?.side).toBe('above')
    expect(above.grown?.scale).toBeCloseTo(2 * above.small.scale)
    expect(above.grown?.box.height).toBeCloseTo(42)
    expect((above.grown?.box.y ?? 0) + 42).toBeCloseTo(400 - GAP)
    // Right of a shape at the top edge: double, still right, still 28 pixels off.
    const right = both(sight({ at: { x: 640, y: 40 } }))
    expect([right.small.side, right.grown?.side]).toEqual(['right', 'right'])
    expect(right.grown?.scale).toBeCloseTo(2 * right.small.scale)
    expect(right.grown?.box.x).toBeCloseTo(640 + 75 + GAP)
    // 70 pixels under the top of the canvas a model 21 pixels high has 34 over its shape: 1.6 times has room, 1.7 has not.
    const less = both(sight({ at: { x: 640, y: 70 } }))
    expect([less.small.side, less.grown?.side]).toEqual(['above', 'above'])
    expect((less.grown?.scale ?? 0) / less.small.scale).toBeCloseTo(1.6)
    // 58 pixels under it there are 22: not even 1.1 times has room, and the model stays as it is.
    const none = both(sight({ at: { x: 640, y: 58 } }))
    expect([none.small.side, none.grown]).toEqual(['above', null])
  })

  it('the box of the grown model holds the box of the small one', () => {
    // In the middle of the stage, at its left edge where both are moved sideways, and beside a shape at the top edge.
    for (const seen of [sight(), sight({ at: { x: 120, y: 400 } }), sight({ at: { x: 640, y: 40 } }), sight({ at: { x: 1200, y: 40 } })]) {
      const { small, grown } = both(seen)
      expect(grown).not.toBeNull()
      expect(holds(grown!.box, small.box)).toBe(true)
    }
  })

  it('on its way to the grown place its near side stays where it is', () => {
    const { small, grown } = both(sight())
    for (const part of [0, 0.3, 1]) {
      const at = partWay(small, grown!, part)
      expect(at.scale).toBeCloseTo(small.scale * (1 + part))
      // The model's own lowest corners are its foot's height: 28 pixels over its shape at every part of the way.
      expect(at.position.y).toBeCloseTo(28)
      expect(at.foot.y).toBeCloseTo(28)
    }
  })
})
