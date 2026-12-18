import { describe, expect, it } from 'vitest'
import { packArtwork, shapeThemes } from '../../art/registry'
import { nodeFootprint, pointInOutline } from '../../geometry/outline'
import { bodyOutlines } from '../../geometry/shapes3d'
import { INK_DARK, INK_LIGHT, labelOnBackground, luminance } from '../../model/colors'
import { CONCEPTS, conceptLook, createNode, KINDS } from '../../model/defaults'
import { nodeStandingHeight } from '../../model/geometry'
import type { ShapeKind, Size3, Vec2 } from '../../model/types'
import {
  BADGE_CORNER,
  BADGE_HALF,
  BADGE_LIFT,
  BADGE_MAX_GROWTH,
  BADGE_MIDDLE_CLEAR,
  BADGE_MIN_PIXELS,
  BADGE_PIPE_SHARE,
  BADGE_SHARE,
  BADGE_SMALLEST_HALF,
  BADGE_TARGET_BEYOND,
  BADGE_TARGET_PIXELS,
  BADGE_TARGET_SCALE,
  badgeAnchor,
  badgeColors,
  badgeGrowth,
  badgeHalf,
  badgeHint,
  badgeSpot,
  badgeTarget,
  chipDistance,
  CONTROLS_AHEAD,
  roomInside,
} from './badgeLayout'
import type { BadgeSpot } from './badgeLayout'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
/** Kinds with a flat top face the chip lies on. */
const FACED: ShapeKind[] = ['box', 'roundedBox', 'note', 'image', 'zone', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']

const SIZES: Size3[] = [
  { width: 160, depth: 80, height: 28 },
  { width: 80, depth: 160, height: 28 },
  { width: 120, depth: 120, height: 90 },
  { width: 440, depth: 300, height: 12 },
  { width: 300, depth: 70, height: 28 },
]

/** Points around the edge of the chip: the middles of its sides and the tips of its rounded corners. */
function chipEdge(spot: { x: number; z: number; half: number }): Vec2[] {
  const { x, z, half } = spot
  const tip = half * (1 - BADGE_CORNER) + (half * BADGE_CORNER) / Math.SQRT2
  return [
    { x: x + half, z },
    { x: x - half, z },
    { x, z: z + half },
    { x, z: z - half },
    { x: x + tip, z: z - tip },
    { x: x + tip, z: z + tip },
    { x: x - tip, z: z - tip },
    { x: x - tip, z: z + tip },
  ]
}

/**
 * The square the pointer lands on when a world unit is `pixels` screen pixels, as the scene places it: the chip
 * grown from the corner it is tucked into, and the square on it, moved toward that corner where the middle of the
 * shape leaves it no room.
 */
function pointerSquare(kind: ShapeKind, spot: BadgeSpot, pixels: number): { x: number; z: number; half: number; drawn: number; chip: Vec2 } {
  const growth = badgeGrowth(spot, pixels)
  const anchor = badgeAnchor(kind)
  const drawn = spot.half * growth
  const target = badgeTarget(spot, growth, pixels)
  const chip = { x: spot.x - anchor.x * spot.half * (growth - 1), z: spot.z - anchor.z * spot.half * (growth - 1) }
  return { x: chip.x + anchor.x * drawn * target.shift, z: chip.z + anchor.z * drawn * target.shift, half: drawn * target.scale, drawn, chip }
}

/** Zooms from far out to life size: screen pixels per world unit. */
const ZOOMS = [0.1, 0.2, 0.26, 0.3, 0.38, 0.5, 0.7, 1]

describe('badgeHalf', () => {
  it('is the same on every shape with room to spare', () => {
    expect(badgeHalf({ width: 160, depth: 80, height: 28 })).toBe(BADGE_HALF)
    expect(badgeHalf({ width: 900, depth: 600, height: 4 })).toBe(BADGE_HALF)
  })

  it('shrinks with a small shape instead of dwarfing it', () => {
    const half = badgeHalf({ width: 40, depth: 30, height: 20 })
    expect(half * 2).toBeCloseTo(30 * BADGE_SHARE)
    expect(half).toBeLessThan(BADGE_HALF)
    expect(badgeHalf({ width: 0, depth: 0, height: 0 })).toBe(0)
  })
})

describe('badgeSpot', () => {
  it('tucks the chip squarely into the north-east corner of a box', () => {
    const spot = badgeSpot('box', { width: 160, depth: 80, height: 28 })
    const east = 80 - (spot.x + spot.half)
    const north = spot.z - spot.half + 40
    expect(east).toBeCloseTo(north)
    expect(east).toBeGreaterThan(2.4)
    expect(east).toBeLessThan(5)
    expect(spot.y).toBeCloseTo(28 + BADGE_LIFT)
  })

  it('keeps clear of a rounded corner, equally from both edges', () => {
    const spot = badgeSpot('roundedBox', { width: 160, depth: 80, height: 28 })
    expect(80 - (spot.x + spot.half)).toBeCloseTo(spot.z - spot.half + 40, 1)
  })

  it.each(FACED)('lies wholly on the top face of a %s, in its north-east part', (kind) => {
    for (const size of SIZES) {
      const spot = badgeSpot(kind, size)
      const outline = bodyOutlines(kind, size.width, size.depth)[0]
      expect(spot.x).toBeGreaterThan(0)
      expect(spot.z).toBeLessThan(0)
      for (const p of chipEdge(spot)) expect(pointInOutline(outline, p), `${kind} ${size.width}x${size.depth}`).toBe(true)
    }
  })

  it.each(ALL_KINDS)('stays within the footprint of a %s at its default and its smallest size', (kind) => {
    for (const size of [KINDS[kind].size, { ...KINDS[kind].size, ...KINDS[kind].minSize }]) {
      const spot = badgeSpot(kind, size)
      expect(spot.half).toBeGreaterThan(0)
      expect(spot.x + spot.half).toBeLessThanOrEqual(size.width / 2 + 1e-6)
      expect(spot.x - spot.half).toBeGreaterThanOrEqual(-size.width / 2 - 1e-6)
      expect(spot.z - spot.half).toBeGreaterThanOrEqual(-size.depth / 2 - 1e-6)
      expect(spot.z + spot.half).toBeLessThanOrEqual(size.depth / 2 + 1e-6)
      expect(spot.x).toBeGreaterThanOrEqual(0)
      expect(spot.z).toBeLessThanOrEqual(0)
    }
  })

  it('sits on the north-east side of a wide diamond, not out at its east tip', () => {
    const spot = badgeSpot('diamond', { width: 300, depth: 60, height: 28 })
    expect(spot.x).toBeGreaterThan(20)
    expect(spot.x).toBeLessThan(75)
    expect(spot.z).toBeLessThan(-4)
  })

  it('lies on the crown of a pipe, at its east end', () => {
    const size = { width: 190, depth: 64, height: 64 }
    const spot = badgeSpot('pipe', size)
    expect(spot.z).toBe(0)
    expect(spot.y).toBeCloseTo(64 + BADGE_LIFT)
    expect(spot.x).toBeGreaterThan(190 / 4)
  })

  it('lies on the sheet for free text and on the base plate of a standing figure', () => {
    expect(badgeSpot('text', { width: 200, depth: 44, height: 0 }).y).toBeCloseTo(BADGE_LIFT)
    const figure = badgeSpot('actor', { width: 56, depth: 56, height: 120 })
    expect(figure.y).toBeGreaterThan(BADGE_LIFT)
    expect(figure.y).toBeLessThan(12)
  })

  it('falls back to the middle of a shape with no room for it, as a mark that is not a button', () => {
    const spot = badgeSpot('diamond', { width: 14, depth: 3, height: 10 })
    expect(Number.isFinite(spot.x) && Number.isFinite(spot.z)).toBe(true)
    expect(Math.abs(spot.x)).toBeLessThanOrEqual(7)
    expect(Math.abs(spot.z)).toBeLessThanOrEqual(1.5)
    expect(spot.pressable).toBe(false)
    // Nonsense sizes get the same, and an answer.
    expect(badgeSpot('ellipse', { width: 0, depth: 0, height: 0 }).pressable).toBe(false)
    expect(badgeSpot('diamond', { width: Number.NaN, depth: 40, height: 10 }).pressable).toBe(false)
  })

  it('is smaller on a small diamond, disc or cylinder, whose corner is far in: it keeps out of the middle', () => {
    // The smallest sizes the app allows (the check of the polish wave: at these the chip lay over the middle).
    for (const [kind, width, depth] of [
      ['diamond', 60, 50],
      ['diamond', 80, 60],
      ['diamond', 60, 81],
      ['ellipse', 40, 40],
      ['cylinder', 50, 50],
    ] as const) {
      const size = { width, depth, height: 28 }
      const spot = badgeSpot(kind, size)
      const where = `${kind} ${width}x${depth}`
      expect(spot.pressable, where).toBe(true)
      expect(spot.half, where).toBeLessThan(badgeHalf(size))
      expect(spot.half, where).toBeGreaterThanOrEqual(BADGE_SMALLEST_HALF)
      // Clear of the part round the centre, one way or the other, and still wholly on the face.
      const clearAcross = spot.x - spot.half >= (width / 2) * BADGE_MIDDLE_CLEAR
      const clearAlong = -spot.z - spot.half >= (depth / 2) * BADGE_MIDDLE_CLEAR
      expect(clearAcross || clearAlong, where).toBe(true)
      const outline = bodyOutlines(kind, width, depth)[0]
      for (const p of chipEdge(spot)) expect(pointInOutline(outline, p), where).toBe(true)
    }
    // With room to spare nothing changes: the chip is the size it is everywhere.
    expect(badgeSpot('diamond', { width: 300, depth: 200, height: 28 }).half).toBe(BADGE_HALF)
    expect(badgeSpot('ellipse', { width: 160, depth: 160, height: 28 }).half).toBe(BADGE_HALF)
    expect(badgeSpot('cylinder', { width: 120, depth: 120, height: 90 }).half).toBe(BADGE_HALF)
  })
})

describe('a mark at the bottom left', () => {
  /** Faces that look the same turned half round: what holds at one corner holds at the one across. */
  const TURNED_ALIKE: ShapeKind[] = ['box', 'roundedBox', 'zone', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cylinder']
  /** The faces that do not reach the corners of their footprint. */
  const NO_CORNER: ShapeKind[] = ['diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person']
  /** A round mark of 20 units, where the shape has the room. */
  const round = (face: Size3) => Math.min(10, Math.min(face.width, face.depth) / 4)
  /** Points round the edge of a round mark. */
  const rim = (spot: { x: number; z: number; half: number }): Vec2[] =>
    Array.from({ length: 16 }, (_, k) => ({ x: spot.x + spot.half * Math.cos((k * Math.PI) / 8), z: spot.z + spot.half * Math.sin((k * Math.PI) / 8) }))
  /** The face a mark lies on: of a person the shoulders. */
  const faceOf = (kind: ShapeKind, size: Size3) => bodyOutlines(kind, size.width, size.depth).at(-1) ?? []

  it.each(TURNED_ALIKE)('lies on a %s where the chip lies, turned half round the middle', (kind) => {
    for (const size of SIZES) {
      const chip = badgeSpot(kind, size)
      const mark = badgeSpot(kind, size, null, 'bottom-left')
      expect(mark.x).toBeCloseTo(-chip.x, 6)
      expect(mark.z).toBeCloseTo(-chip.z, 6)
      expect({ y: mark.y, pressable: mark.pressable }).toEqual({ y: chip.y, pressable: chip.pressable })
      expect(mark.half).toBeCloseTo(chip.half, 6)
      // The chip keeps a share of the shape clear round its middle; a mark, which is no button, may grow over
      // the middle: as wide as the shorter side, on its face.
      expect(mark.room).toBeGreaterThanOrEqual(mark.half * 2)
      expect(mark.room).toBeLessThanOrEqual(Math.min(size.width, size.depth) + 1e-6)
    }
  })

  it('grows from its corner over the middle of a shape, and no further than a round mark stays on the face', () => {
    const size: Size3 = { width: 160, depth: 100, height: 40 }
    const shoulders = faceOf('person', size)
    const mark = badgeSpot('person', size, null, 'bottom-left', round)
    expect(mark.room).toBeGreaterThan(mark.half * 2)
    // Grown to its room from its south-west corner, the mark still lies on the shoulders.
    const grown = { x: mark.x - mark.half + mark.room / 2, z: mark.z + mark.half - mark.room / 2, half: mark.room / 2 - 1e-6 }
    for (const p of rim(grown)) expect(pointInOutline(shoulders, p)).toBe(true)
    // On a box it may grow from its corner as far as the far edge.
    const box = badgeSpot('box', size, null, 'bottom-left', round)
    expect(box.room).toBeCloseTo(size.depth / 2 + box.z + box.half, 6)
    expect(box.room).toBeGreaterThan(size.depth / 2)
  })

  it.each(NO_CORNER)('lies wholly on the face of a %s, toward its south-west, with a rim of the face round it', (kind) => {
    for (const size of SIZES) {
      const spot = badgeSpot(kind, size, null, 'bottom-left', round)
      expect(spot.pressable).toBe(true)
      expect(spot.x).toBeLessThan(0)
      expect(spot.z).toBeGreaterThan(0)
      const face = faceOf(kind, size)
      for (const p of rim({ ...spot, half: spot.half + 1 })) expect(pointInOutline(face, p)).toBe(true)
      expect(spot.y).toBeCloseTo(size.height + BADGE_LIFT, 6)
    }
  })

  it('lies on the shoulders of a person, where the chip stands beside the head; beside a standing figure, which covers its plinth from above, it takes the south-west corner of the footprint', () => {
    const size: Size3 = { width: 80, depth: 80, height: 100 }
    const person = badgeSpot('person', size, null, 'bottom-left', round)
    expect(Math.hypot(person.x - person.half + 40, person.z + person.half - 40)).toBeGreaterThan(4)
    expect(pointInOutline(faceOf('person', size), person)).toBe(true)
    const chip = badgeSpot('actor', size)
    const mark = badgeSpot('actor', size, null, 'bottom-left')
    // No button, it may grow from its corner as wide as the footprint.
    expect(mark).toEqual({ ...chip, x: -chip.x, z: -chip.z, room: 80 })
    expect(mark.x - mark.half).toBeCloseTo(-40, 6)
    expect(mark.z + mark.half).toBeCloseTo(40, 6)
  })

  it('lies on the crown of a pipe, at its west end', () => {
    const size: Size3 = { width: 200, depth: 40, height: 40 }
    const chip = badgeSpot('pipe', size)
    const mark = badgeSpot('pipe', size, null, 'bottom-left')
    // It may grow from its corner as far as the far side of the tube.
    expect(mark).toEqual({ ...chip, x: -chip.x, room: 20 + chip.half })
  })

  it('takes the width it is given in place of the chip\'s, and is smaller only where the face is', () => {
    expect(badgeSpot('ellipse', { width: 300, depth: 200, height: 20 }, null, 'bottom-left', () => 7).half).toBe(7)
    const small = badgeSpot('diamond', { width: 44, depth: 44, height: 20 }, null, 'bottom-left', () => 7)
    expect(small.half).toBeLessThan(7)
    expect(small.half).toBeGreaterThanOrEqual(BADGE_SMALLEST_HALF)
  })

  it('has no place on a face too small to hold it out of the middle: a mark that is not a button, as the chip', () => {
    const size: Size3 = { width: 10, depth: 10, height: 10 }
    const { x, y, z, half } = badgeSpot('diamond', size)
    expect(badgeSpot('diamond', size, null, 'bottom-left')).toMatchObject({ x, y, z, half, pressable: false })
  })

  describe('on a picture', () => {
    const size: Size3 = { width: 96, depth: 96, height: 24 }
    /** A picture whose outline is a disc. */
    const disc: Vec2[] = Array.from({ length: 48 }, (_, k) => ({ x: 40 * Math.cos((k * Math.PI) / 24), z: 40 * Math.sin((k * Math.PI) / 24) }))
    /** A picture with its south-west cut away deep: no place there is far enough inside every side. */
    const star: Vec2[] = Array.from({ length: 16 }, (_, k) => {
      const reach = k % 2 === 0 ? 46 : 8
      return { x: reach * Math.cos((k * Math.PI) / 8), z: reach * Math.sin((k * Math.PI) / 8) }
    })

    it('lies inside the outline of the picture, level with the top of the relief', () => {
      const spot = badgeSpot('art', size, { footprint: disc, top: 31 }, 'bottom-left', round)
      expect(spot.y).toBeCloseTo(31 + BADGE_LIFT, 6)
      expect(spot.x).toBeLessThan(0)
      expect(spot.z).toBeGreaterThan(0)
      for (const p of rim(spot)) expect(pointInOutline(disc, p)).toBe(true)
    })

    it('takes the south-west corner of the bounds of a picture whose outline does not hold it whole, as the chip takes the north-east', () => {
      const spot = badgeSpot('art', size, { footprint: star, top: 31 }, 'bottom-left', round)
      const chip = badgeSpot('art', size, { footprint: star, top: 31 }, 'top-right', round)
      expect(spot.x - spot.half).toBeCloseTo(-46, 6)
      expect(spot.z + spot.half).toBeCloseTo(46, 6)
      expect(chip.x + chip.half).toBeCloseTo(46, 6)
      expect(chip.z - chip.half).toBeCloseTo(-46, 6)
    })
  })
})

describe('badgeGrowth', () => {
  const box: Size3 = { width: 160, depth: 80, height: 28 }
  const roomy: Size3 = { width: 900, depth: 600, height: 4 }

  it('leaves the chip alone while it is big enough on screen', () => {
    expect(badgeGrowth(badgeSpot('box', box), 1)).toBe(1)
    expect(badgeGrowth(badgeSpot('box', box), 4)).toBe(1)
  })

  it('grows a chip that would be a speck to the smallest size that can be found and hit', () => {
    const pixels = 0.6
    const growth = badgeGrowth(badgeSpot('box', roomy), pixels)
    expect(growth).toBeGreaterThan(1)
    expect(BADGE_HALF * 2 * growth * pixels).toBeCloseTo(BADGE_MIN_PIXELS)
  })

  it('stops growing before it gets out of hand', () => {
    expect(badgeGrowth(badgeSpot('box', roomy), 0.05)).toBe(BADGE_MAX_GROWTH)
  })

  it('never grows out of its corner: the middle of a shape that is small on screen stays free', () => {
    const spot = badgeSpot('box', box)
    const grown = spot.half * 2 * badgeGrowth(spot, 0.05)
    // From the corner it is tucked into, the chip stops short of both lines through the middle: on a box
    // that is wider than deep, it is the line across that stops it.
    expect(grown).toBeCloseTo(spot.room, 6)
    expect(grown).toBeLessThan(BADGE_HALF * 2 * BADGE_MAX_GROWTH)
    expect(-(spot.z - spot.half) - grown).toBeCloseTo((box.depth / 2) * BADGE_MIDDLE_CLEAR, 6)
    expect(spot.x + spot.half - grown).toBeGreaterThan((box.width / 2) * BADGE_MIDDLE_CLEAR)
    // And a chip with no room at all stays as it is.
    const small: Size3 = { width: 40, depth: 30, height: 20 }
    expect(badgeGrowth(badgeSpot('diamond', { width: 14, depth: 3, height: 10 }), 0.05)).toBe(1)
    expect(badgeSpot('box', small).room).toBeGreaterThanOrEqual(badgeHalf(small) * 2)
  })

  it('takes at most a share of the width of a pipe, whose chip lies on its middle line', () => {
    const pipe: Size3 = { width: 400, depth: 64, height: 64 }
    const spot = badgeSpot('pipe', pipe)
    expect(spot.half * 2 * badgeGrowth(spot, 0.05)).toBeCloseTo(64 * BADGE_PIPE_SHARE)
  })

  it('is 1 for nonsense', () => {
    expect(badgeGrowth({ half: 0, room: 40 }, 1)).toBe(1)
    expect(badgeGrowth({ half: BADGE_HALF, room: 40 }, 0)).toBe(1)
    expect(badgeGrowth({ half: BADGE_HALF, room: 40 }, Number.NaN)).toBe(1)
    expect(badgeGrowth({ half: BADGE_HALF, room: Number.NaN }, 0.1)).toBe(1)
  })

  it('grows from the corner the chip is tucked into (the east end on a pipe)', () => {
    expect(badgeAnchor('box')).toEqual({ x: 1, z: -1 })
    expect(badgeAnchor('pipe')).toEqual({ x: 1, z: 0 })
  })
})

describe('the square the pointer lands on', () => {
  const roomy = { half: BADGE_HALF, room: 200 }

  /** In screen pixels: the chip as drawn, the square's side, and how far the square reaches past the chip toward the corner and toward the middle. */
  function onScreen(spot: Pick<BadgeSpot, 'half' | 'room'>, pixels: number) {
    const growth = badgeGrowth(spot, pixels)
    const { scale, shift } = badgeTarget(spot, growth, pixels)
    const drawn = spot.half * growth * pixels
    return { drawn: drawn * 2, side: drawn * scale * 2, overCorner: drawn * (scale + shift - 1), towardMiddle: drawn * (scale - shift - 1) }
  }

  it('is 32 pixels across round a chip drawn at least 20 across, at life size and zoomed out, where the corner has the room', () => {
    for (const pixels of [1, 0.7, 0.5, 0.3]) {
      const seen = onScreen(roomy, pixels)
      expect(seen.drawn, `drawn at ${pixels}`).toBeGreaterThanOrEqual(20 - 1e-9)
      expect(seen.side, `the square at ${pixels}`).toBeCloseTo(BADGE_TARGET_PIXELS)
      expect(seen.overCorner, `centred at ${pixels}`).toBeCloseTo(seen.towardMiddle)
    }
  })

  it('is a little more than the chip, centred on it, where the chip is larger than that on screen', () => {
    const { scale, shift } = badgeTarget(roomy, 1, 4)
    expect([scale, shift]).toEqual([expect.closeTo(BADGE_TARGET_SCALE), expect.closeTo(0)])
  })

  it('gives way toward the middle where the chip has no room, and reaches over the corner instead, 8 pixels past the chip at the most: it is never smaller than the chip', () => {
    // A chip that fills its room: nothing toward the middle.
    for (const pixels of [1, 0.5, 0.25]) {
      const seen = onScreen({ half: 10, room: 20 }, pixels)
      expect([seen.towardMiddle, seen.overCorner], `at ${pixels}`).toEqual([expect.closeTo(0), expect.closeTo(BADGE_TARGET_BEYOND)])
    }
    // Room for the chip and one unit more toward the middle.
    const seen = onScreen({ half: 10, room: 21 }, 1)
    expect([seen.towardMiddle, seen.overCorner]).toEqual([expect.closeTo(1), expect.closeTo(BADGE_TARGET_BEYOND)])
    for (const nonsense of [badgeTarget({ half: 0, room: 20 }, 1, 1), badgeTarget(roomy, 1, 0), badgeTarget(roomy, Number.NaN, 1)]) expect(nonsense).toEqual({ scale: 1, shift: 0 })
  })

  const BASIC = ALL_KINDS.filter((kind) => kind !== 'art')

  /** Every size from the smallest the app allows for a kind to three times its usual one, 13 steps each way. */
  function allowedSizes(kind: ShapeKind): Size3[] {
    const { size, minSize } = KINDS[kind]
    const sizes: Size3[] = []
    for (let i = 0; i <= 12; i++) {
      for (let j = 0; j <= 12; j++) {
        sizes.push({
          width: minSize.width + ((size.width * 3 - minSize.width) * i * i) / 144,
          depth: minSize.depth + ((size.depth * 3 - minSize.depth) * j * j) / 144,
          height: size.height,
        })
      }
    }
    return sizes
  }

  it.each(BASIC)('never holds the middle of a %s, at any size the app allows and however far the view is zoomed', (kind) => {
    for (const size of [KINDS[kind].size, ...SIZES, ...allowedSizes(kind)]) {
      const spot = badgeSpot(kind, size)
      // Every such shape has room for a chip that can be pressed.
      expect(spot.pressable, `${kind} ${size.width}x${size.depth}`).toBe(true)
      for (const pixels of [...ZOOMS, 2]) {
        const square = pointerSquare(kind, spot, pixels)
        const holdsMiddle = Math.abs(square.x) <= square.half && Math.abs(square.z) <= square.half
        expect(holdsMiddle, `${kind} ${size.width}x${size.depth} at ${pixels}`).toBe(false)
      }
    }
  })

  it.each(BASIC)('comes no nearer the middle of a %s than the margin, or than the chip at its own size already is', (kind) => {
    for (const size of [KINDS[kind].size, { ...KINDS[kind].size, ...KINDS[kind].minSize }, ...SIZES]) {
      const spot = badgeSpot(kind, size)
      // On a shape too small or too round to give the chip a corner, the chip itself lies near the middle.
      const west = Math.min((size.width / 2) * BADGE_MIDDLE_CLEAR, spot.x - spot.half)
      const south = Math.max((-size.depth / 2) * BADGE_MIDDLE_CLEAR, spot.z + spot.half)
      for (const pixels of ZOOMS) {
        const square = pointerSquare(kind, spot, pixels)
        const where = `${kind} ${size.width}x${size.depth} at ${pixels}`
        expect(square.half, where).toBeGreaterThanOrEqual(square.drawn - 1e-9)
        expect(square.x - square.half, where).toBeGreaterThanOrEqual(west - 1e-9)
        // A pipe's chip lies on the line through the middle, along the crown.
        if (kind !== 'pipe') expect(square.z + square.half, where).toBeLessThanOrEqual(south + 1e-9)
      }
    }
  })
})

describe('roomInside', () => {
  const square: Vec2[] = [
    { x: -10, z: -10 },
    { x: 10, z: -10 },
    { x: 10, z: 10 },
    { x: -10, z: 10 },
  ]

  it('moves every side of a rectangle in, whichever way the outline runs', () => {
    for (const outline of [square, square.slice().reverse()]) {
      const room = roomInside(outline, 4)
      expect(Math.max(...room.map((p) => p.x))).toBeCloseTo(6)
      expect(Math.min(...room.map((p) => p.x))).toBeCloseTo(-6)
      expect(Math.max(...room.map((p) => p.z))).toBeCloseTo(6)
      expect(Math.min(...room.map((p) => p.z))).toBeCloseTo(-6)
    }
  })

  it('cuts a sharp tip back to where the sides are far enough apart', () => {
    // A flat diamond: 4 inside both sides at the east tip is far from the tip itself.
    const diamond: Vec2[] = [
      { x: 0, z: -10 },
      { x: 100, z: 0 },
      { x: 0, z: 10 },
      { x: -100, z: 0 },
    ]
    const room = roomInside(diamond, 4)
    const east = Math.max(...room.map((p) => p.x))
    expect(east).toBeCloseTo(100 * (1 - 4 / (1000 / Math.hypot(100, 10))), 3)
  })

  it('is empty when nothing is that far inside', () => {
    expect(roomInside(square, 11)).toHaveLength(0)
  })
})

describe('badgeColors', () => {
  it('contrasts the chip with the fill it lies on, and the mark with the chip', () => {
    const onDark = badgeColors(false, '#1b2a4a', '#ffffff')
    expect(luminance(onDark.plate)).toBeGreaterThan(0.6)
    expect(onDark.mark).toBe(INK_DARK)
    const onLight = badgeColors(false, '#ffe27a', '#0b1526')
    expect(luminance(onLight.plate)).toBeLessThan(0.1)
    expect(onLight.mark).toBe(INK_LIGHT)
  })

  it('goes by the background for shapes drawn on the sheet', () => {
    for (const kind of ['text', 'zone', 'person', 'actor'] as ShapeKind[]) {
      const onBackground = labelOnBackground(createNode({ layerId: 'l', kind }))
      expect(onBackground).toBe(true)
      expect(badgeColors(onBackground, '#ffffff', '#0b1526').mark).toBe(INK_DARK)
      expect(badgeColors(onBackground, '#101010', '#f3f5f9').mark).toBe(INK_LIGHT)
    }
  })

  it('goes by the artwork: a picture named underneath is on the sheet, one that carries its name is not', () => {
    const picture = (attrs: string) =>
      `<svg viewBox="0 0 100 100"${attrs}><rect x="0" y="0" width="100" height="100" fill="#101010" data-role="body"/></svg>`
    const captioned = createNode({ layerId: 'l', artSvg: picture('') })
    const named = createNode({ layerId: 'l', artSvg: picture(' data-label="face"') })
    // A dark picture on a light sheet: the chip of the captioned one is read against the sheet …
    expect(badgeColors(labelOnBackground(captioned), '#101010', '#f3f5f9').mark).toBe(INK_LIGHT)
    // … and the chip of the one that carries its name against the picture's own colour.
    expect(badgeColors(labelOnBackground(named), '#101010', '#f3f5f9').mark).toBe(INK_DARK)
  })
})

describe('the badge of a shape made of artwork', () => {
  // A footprint with its north-east corner cut away: like a robot whose antenna stands in the middle.
  const footprint: Vec2[] = [
    { x: -6, z: -48 },
    { x: 6, z: -48 },
    { x: 36, z: -18 },
    { x: 36, z: 36 },
    { x: -36, z: 36 },
    { x: -36, z: -18 },
  ]
  const size: Size3 = { width: 96, depth: 96, height: 24 }

  it('takes the north-east corner of the bounds of the picture, level with the top of the relief', () => {
    const spot = badgeSpot('art', size, { footprint, top: 35 })
    expect(spot.y).toBeCloseTo(35 + BADGE_LIFT, 6)
    // The corner of the box around the picture, not a place inside its outline: beside the antenna, clear of
    // the face.
    expect(spot.x + spot.half).toBeCloseTo(36, 6)
    expect(spot.z - spot.half).toBeCloseTo(-48, 6)
    expect(spot.half).toBe(BADGE_HALF)
  })

  it('goes by the picture, not by the room a wider shape has around it', () => {
    const wide = badgeSpot('art', { width: 300, depth: 96, height: 24 }, { footprint, top: 35 })
    const snug = badgeSpot('art', size, { footprint, top: 35 })
    expect(wide).toEqual(snug)
    // A small picture gets a small chip, still in its own corner.
    const tiny = footprint.map((p) => ({ x: p.x / 12, z: p.z / 12 }))
    const spot = badgeSpot('art', { width: 96, depth: 96, height: 4 }, { footprint: tiny, top: 6 })
    expect(spot.half * 2).toBeCloseTo(6 * BADGE_SHARE, 6)
    expect(spot.x + spot.half).toBeCloseTo(3, 6)
    expect(spot.z - spot.half).toBeCloseTo(-4, 6)
    expect(spot.y).toBeCloseTo(6 + BADGE_LIFT, 6)
  })

  it('falls back to the corner of the shape when the picture has no outline to speak of', () => {
    const spot = badgeSpot('art', size, { footprint: [], top: 30 })
    expect(spot.x + spot.half).toBeCloseTo(48, 6)
    expect(spot.z - spot.half).toBeCloseTo(-48, 6)
    expect(Number.isFinite(spot.room)).toBe(true)
  })
})

describe('the badge on every picture of every shape theme', () => {
  const themes = shapeThemes()
    .map((theme) => theme.id)
    .filter((id) => id !== 'classic')

  it('has pictures to look at', () => {
    expect(themes.length).toBeGreaterThan(0)
  })

  it.each(themes)('%s: in the north-east corner of the picture, and never over its middle', (theme) => {
    let pictures = 0
    for (const concept of CONCEPTS) {
      const look = conceptLook(concept, theme)
      if (look.kind !== 'art' || !packArtwork(look.art)) continue
      pictures++
      const node = { kind: look.kind, size: look.size, art: look.art }
      const footprint = nodeFootprint(node)
      const spot = badgeSpot('art', look.size, { footprint, top: nodeStandingHeight(node) })
      const where = `${theme}/${concept.id}`
      const xs = footprint.map((p) => p.x)
      const zs = footprint.map((p) => p.z)
      const east = Math.max(...xs)
      const north = Math.min(...zs)
      // The middle of the picture: an artist may draw off the middle of the frame.
      const middle = { x: (Math.min(...xs) + east) / 2, z: (north + Math.max(...zs)) / 2 }
      // Tucked into the corner of the picture's bounds …
      expect(spot.x + spot.half, where).toBeCloseTo(east, 6)
      expect(spot.z - spot.half, where).toBeCloseTo(north, 6)
      // … which is in the north-east quarter of the picture, the whole chip of it.
      expect(spot.x - spot.half, where).toBeGreaterThan(middle.x)
      expect(spot.z + spot.half, where).toBeLessThan(middle.z)
      for (const pixels of ZOOMS) {
        const square = pointerSquare('art', spot, pixels)
        // What the pointer lands on never reaches the lines through the middle, at any zoom …
        expect(square.x - square.half, `${where} at ${pixels}`).toBeGreaterThan(middle.x + (east - middle.x) * BADGE_MIDDLE_CLEAR - 1e-6)
        expect(square.z + square.half, `${where} at ${pixels}`).toBeLessThan(middle.z - (middle.z - north) * BADGE_MIDDLE_CLEAR + 1e-6)
        // … and the chip stays in the corner it is drawn in.
        expect(square.chip.x + square.drawn, `${where} at ${pixels}`).toBeCloseTo(east, 6)
        expect(square.chip.z - square.drawn, `${where} at ${pixels}`).toBeCloseTo(north, 6)
      }
    }
    expect(pictures).toBeGreaterThan(100)
  })
})

describe('who gets the pointer on a chip', () => {
  it('the chip, ahead of a connector whose reach it lies in', () => {
    // The kitchen sample: the connector's reach at 2159.7, the chip at 2182.3 on the same ray.
    expect(chipDistance(2182.3, Infinity, 2159.7)).toBeLessThan(2159.7)
    // With the shape's own body behind it.
    expect(chipDistance(2182.3, 2183.2, 2159.7)).toBeLessThan(2159.7)
  })

  it('whatever solid thing is in front of the chip and hides it', () => {
    expect(chipDistance(2182.3, 1900, 2159.7)).toBe(2182.3)
    expect(chipDistance(2182.3, 2182.2, Infinity)).toBe(2182.3)
  })

  it('the chip where it is, with nothing else on the ray', () => {
    expect(chipDistance(500, Infinity, Infinity)).toBe(500)
    expect(chipDistance(500, 501, 800)).toBe(500)
    expect(chipDistance(0.001, Infinity, 0.002)).toBeGreaterThanOrEqual(0)
  })

  // A handle or a connection dot answers from far in front of everything: -1e6, plus its rank, plus how far
  // from its centre the pointer is (handles/HitArea.tsx, interaction/view/ConnectionDots.tsx).
  const corner = -1e6 + 1 + 0.47
  const dot = -1e6 + 1 + 0.2

  it('the chip, where it is drawn, ahead of the handle and the dots of a selected shape', () => {
    expect(corner).toBeLessThan(CONTROLS_AHEAD)
    expect(chipDistance(2182.3, Infinity, Infinity, corner, true)).toBeLessThan(corner)
    // Ahead of the front-most of them, and of a connector's reach as well.
    expect(chipDistance(2182.3, 2183.2, 2159.7, Math.min(corner, dot), true)).toBeLessThan(dot)
  })

  it('the handle or the dot on the little more the pointer has to land on round the chip', () => {
    expect(chipDistance(2182.3, Infinity, Infinity, corner, false)).toBe(2182.3)
    expect(chipDistance(2182.3, Infinity, 2159.7, dot, false)).toBe(2182.3)
  })

  it('a shape in front of the chip, even where a handle stands as well', () => {
    expect(chipDistance(2182.3, 1900, Infinity, corner, true)).toBe(2182.3)
  })
})

describe('the hint of a chip', () => {
  it('names the diagram it opens and the key for it', () => {
    expect(badgeHint('CI', '⌘↵')).toBe('Open the diagram inside CI (⌘↵)')
    expect(badgeHint('Prod\npipeline ', undefined)).toBe('Open the diagram inside Prod pipeline')
    expect(badgeHint('  ', 'Ctrl+Enter')).toBe('Open the diagram inside this shape (Ctrl+Enter)')
  })
})
