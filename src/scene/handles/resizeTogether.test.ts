import { describe, expect, it } from 'vitest'
import { artworkFor } from '../../art'
import { createEdge, createNode, KINDS } from '../../model/defaults'
import { footprintCorners, footprintUnion } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { EdgeItem, NodeItem, ShapeKind, Vec2 } from '../../model/types'
import { EXTENT, LIMITS, WORLD } from '../../model/validate'
import { sizedByHandles } from '../../solid/solid'
import { LEGO_PERSON } from '../../solid/testing/figures'
import { partsOf } from '../../solid/testing/partsOf'
import { pictureAspect, RESIZE_HANDLES, resizeTogether } from './resizeMath'
import type { ResizedTogether, ResizeHandle } from './resizeMath'

type Corner = Pick<ResizeHandle, 'x' | 'z'>

const CORNERS = RESIZE_HANDLES.filter((h) => h.x !== 0 && h.z !== 0)
const SIDES = RESIZE_HANDLES.filter((h) => h.x === 0 || h.z === 0)
const SE: Corner = { x: 1, z: 1 }
const NW: Corner = { x: -1, z: -1 }

/** Every answer the rows of this file got, for the row that walks their numbers. */
const ANSWERS: ResizedTogether[] = []

function together(...asked: Parameters<typeof resizeTogether>): ResizedTogether | null {
  const answer = resizeTogether(...asked)
  if (answer) ANSWERS.push(answer)
  return answer
}

/** The answer, where there must be one. */
function answered(...asked: Parameters<typeof resizeTogether>): ResizedTogether {
  const answer = together(...asked)
  if (!answer) throw new Error('resizeTogether answered nothing')
  return answer
}

type Over = Partial<{ kind: ShapeKind; x: number; z: number; width: number; depth: number; rotation: number }>

function shape(id: string, over: Over = {}): NodeItem {
  const size = { width: over.width ?? 160, depth: over.depth ?? 80 }
  return { ...createNode({ layerId: 'l', kind: over.kind ?? 'box', x: over.x ?? 0, z: over.z ?? 0, rotation: over.rotation ?? 0, size }), id }
}

/** Three boxes whose footprints lie in a box from (-80, -40) to (350, 360). */
function three(rotations: [number, number, number] = [0, 0, 0]): NodeItem[] {
  return [
    shape('a', { rotation: rotations[0] }),
    shape('b', { x: 300, z: 100, width: 100, depth: 60, rotation: rotations[1] }),
    shape('c', { x: 100, z: 300, width: 200, depth: 120, rotation: rotations[2] }),
  ]
}

function link(id: string, from: string, to: string, waypoints?: Vec2[]): EdgeItem {
  return createEdge({ id, source: from, target: to, waypoints })
}

/** The shapes with the places and footprints of an answer. */
function laid(shapes: readonly NodeItem[], answer: ResizedTogether): NodeItem[] {
  return shapes.map((s, i) => {
    const { position, width, depth } = answer.shapes[i]
    return { ...s, position, size: { ...s.size, width, depth } }
  })
}

function boxOf(shapes: readonly NodeItem[]): Rect2 {
  const box = footprintUnion(shapes)
  if (!box) throw new Error('no shapes')
  return box
}

/** The corner of a box across from the corner in hand. */
function across(box: Rect2, corner: Corner): Vec2 {
  return { x: corner.x > 0 ? box.minX : box.maxX, z: corner.z > 0 ? box.minZ : box.maxZ }
}

/** Every number anywhere in a value. */
function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value]
  return value && typeof value === 'object' ? Object.values(value).flatMap(numbersIn) : []
}

describe('resizing several shapes by one factor', () => {
  it('scales every place and footprint about the corner across from the one in hand', () => {
    expect(answered(three(), SE, 2, [])).toEqual({
      factor: 2,
      shapes: [
        { id: 'a', position: { x: 80, z: 40 }, width: 320, depth: 160 },
        { id: 'b', position: { x: 680, z: 240 }, width: 200, depth: 120 },
        { id: 'c', position: { x: 280, z: 640 }, width: 400, depth: 240 },
      ],
      bends: [],
    })
    expect(answered(three(), NW, 0.5, []).shapes).toEqual([
      { id: 'a', position: { x: 175, z: 180 }, width: 80, depth: 40 },
      { id: 'b', position: { x: 325, z: 230 }, width: 50, depth: 30 },
      { id: 'c', position: { x: 225, z: 330 }, width: 100, depth: 60 },
    ])
  })

  it.each(CORNERS.flatMap((corner) => [2, 0.5].map((factor) => [corner.id, factor, corner] as const)))(
    'leaves the corner across from %s where it was at a factor of %s',
    (_id, factor, corner) => {
      const before = boxOf(three())
      const after = boxOf(laid(three(), answered(three(), corner, factor, [])))
      expect(across(after, corner).x).toBeCloseTo(across(before, corner).x, 9)
      expect(across(after, corner).z).toBeCloseTo(across(before, corner).z, 9)
      expect(after.maxX - after.minX).toBeCloseTo((before.maxX - before.minX) * factor, 9)
      expect(after.maxZ - after.minZ).toBeCloseTo((before.maxZ - before.minZ) * factor, 9)
    },
  )

  it.each([0, 20, 45, 90, 133, 180, 270, 301])('scales the box round shapes turned by %i degrees, each shape to a hundredth', (rotation) => {
    const shapes = three([rotation, rotation + 30, -rotation])
    const before = boxOf(shapes)
    for (const corner of CORNERS) {
      for (const factor of [1.37, 0.73]) {
        const answer = answered(shapes, corner, factor, [])
        const fixed = across(before, corner)
        const after = boxOf(laid(shapes, answer))
        for (const side of ['minX', 'maxX'] as const) expect(Math.abs(after[side] - (fixed.x + (before[side] - fixed.x) * factor))).toBeLessThan(0.02)
        for (const side of ['minZ', 'maxZ'] as const) expect(Math.abs(after[side] - (fixed.z + (before[side] - fixed.z) * factor))).toBeLessThan(0.02)
        answer.shapes.forEach((s, i) => {
          const { position, size } = shapes[i]
          expect(Math.abs(s.width - size.width * factor)).toBeLessThanOrEqual(0.005 + 1e-9)
          expect(Math.abs(s.depth - size.depth * factor)).toBeLessThanOrEqual(0.005 + 1e-9)
          expect(Math.abs(s.position.x - (fixed.x + (position.x - fixed.x) * factor))).toBeLessThanOrEqual(0.005 + 1e-9)
          expect(Math.abs(s.position.z - (fixed.z + (position.z - fixed.z) * factor))).toBeLessThanOrEqual(0.005 + 1e-9)
        })
      }
    }
  })

  it('answers a place, a width and a depth for each shape and nothing else of it', () => {
    for (const s of answered(three([10, 20, 30]), SE, 1.5, []).shapes) expect(Object.keys(s).sort()).toEqual(['depth', 'id', 'position', 'width'])
  })

  it('leaves every shape as it stands at a factor of 1', () => {
    const shapes = three([0, 45, 301])
    const asTheyStand = shapes.map((s) => ({ id: s.id, position: s.position, width: s.size.width, depth: s.size.depth }))
    for (const corner of CORNERS) {
      expect(answered(shapes, corner, 1, [])).toEqual({ factor: 1, shapes: asTheyStand, bends: [] })
      expect(answered(shapes, corner, 1, [], true)).toEqual({ factor: 1, shapes: asTheyStand, bends: [] })
    }
  })

  it('takes one shape alone as a list of one', () => {
    expect(answered([shape('a', { x: 10, z: 20 })], SE, 1.5, []).shapes).toEqual([{ id: 'a', position: { x: 50, z: 40 }, width: 240, depth: 120 }])
    // Turned by 30 degrees its box is 178.56 by 149.28, and that box is what grows from its corner.
    expect(answered([shape('a', { x: 10, z: 20, rotation: 30 })], SE, 1.5, []).shapes).toEqual([{ id: 'a', position: { x: 54.64, z: 57.32 }, width: 240, depth: 120 }])
  })

  it('leaves the middle of the box where it was when it is asked to, whichever corner is in hand', () => {
    const answer = answered(three(), SE, 2, [], true)
    expect(answer.shapes).toEqual([
      { id: 'a', position: { x: -135, z: -160 }, width: 320, depth: 160 },
      { id: 'b', position: { x: 465, z: 40 }, width: 200, depth: 120 },
      { id: 'c', position: { x: 65, z: 440 }, width: 400, depth: 240 },
    ])
    expect(answered(three(), NW, 2, [], true)).toEqual(answer)
  })

  it('writes every number to hundredths, and never a negative zero', () => {
    const answer = answered([shape('a', { x: 0.2, z: 0.2, width: 80.4, depth: 40.4 }), shape('b', { x: 77.77, z: 31.13, width: 44.44, depth: 33.33 })], NW, 0.9137, [
      link('e', 'a', 'b', [{ x: 12.345, z: -0.004 }]),
    ])
    const numbers = [...numbersIn(answer.shapes), ...numbersIn(answer.bends)]
    expect(numbers).toHaveLength(10)
    for (const n of numbers) expect(Math.abs(n * 100 - Math.round(n * 100))).toBeLessThan(1e-6)
    // A place a hair under nought comes out as nought, not as a negative zero.
    for (const n of numbersIn(answered([shape('a', { x: -0.004, z: -0.004 }), shape('b', { x: 200, z: 200 })], SE, 1, []))) expect(Object.is(n, -0)).toBe(false)
  })

  it('snaps nothing to a grid: a shape may stand between its lines after', () => {
    expect(answered(three(), SE, 1.03, []).shapes[1]).toEqual({ id: 'b', position: { x: 311.4, z: 104.2 }, width: 103, depth: 61.8 })
  })

  it.each([
    ['no shape', [], SE, 2],
    ['a box of no width', [shape('a', { x: 1_000_000, width: 1e-11 })], SE, 2],
    ['a box of no depth', [shape('a', { z: 1_000_000, depth: 1e-11 })], SE, 2],
    ['a place that is no number', [shape('a'), shape('b', { x: Number.NaN })], SE, 2],
    ['a place without end', [shape('a'), shape('b', { z: Number.POSITIVE_INFINITY })], SE, 2],
    ['a place without end the other way', [shape('a'), shape('b', { x: Number.NEGATIVE_INFINITY })], SE, 2],
    ['a width that is no number', [shape('a'), shape('b', { width: Number.NaN })], SE, 2],
    ['a depth without end', [shape('a'), shape('b', { depth: Number.POSITIVE_INFINITY })], SE, 2],
    ['a width of nought', [shape('a'), shape('b', { width: 0 })], SE, 2],
    ['a depth under nought', [shape('a'), shape('b', { depth: -5 })], SE, 2],
    ...SIDES.map((side) => [`the side handle ${side.id}`, three(), side, 2] as const),
    ['a handle that names no side', three(), { x: 0, z: 0 } as const, 2],
    ['a factor that is no number', three(), SE, Number.NaN],
    ['a factor without end', three(), SE, Number.POSITIVE_INFINITY],
    ['a factor without end the other way', three(), SE, Number.NEGATIVE_INFINITY],
  ] as const)('answers nothing for %s, and does not throw', (_what, shapes, corner, factor) => {
    expect(together(shapes, corner, factor, [])).toBeNull()
    expect(together(shapes, corner, factor, [], true)).toBeNull()
  })

  it('answers nothing where a number of the answer would not be finite', () => {
    // So far apart that the way from one to the other is no number.
    expect(together([shape('a', { x: -1e308 }), shape('b', { x: 1e308 })], SE, 0.5, [])).toBeNull()
    expect(together(three(), SE, 2, [link('e', 'a', 'b', [{ x: Number.NaN, z: 0 }])])).toBeNull()
  })

  it('changes nothing of what it is handed', () => {
    const shapes = three([0, 20, 45])
    const bends = [link('e', 'a', 'b', [{ x: 100, z: 20 }])]
    const was = structuredClone({ shapes, bends })
    answered(shapes, SE, 1.7, bends)
    expect({ shapes, bends }).toEqual(was)
  })
})

describe('the bends of connectors when several shapes are resized by one factor', () => {
  it('moves the bends of a connector between two of the shapes as a place is moved', () => {
    const answer = answered(three(), SE, 2, [link('e', 'a', 'b', [{ x: 100, z: 20 }, { x: 200, z: 50.5 }])])
    expect(answer.bends).toEqual([{ id: 'e', waypoints: [{ x: 280, z: 80 }, { x: 480, z: 141 }] }])
    const aboutTheMiddle = answered(three(), SE, 2, [link('e', 'b', 'a', [{ x: 100, z: 20 }])], true)
    expect(aboutTheMiddle.bends).toEqual([{ id: 'e', waypoints: [{ x: 65, z: -120 }] }])
  })

  it('moves the bends of a connector from a shape to itself', () => {
    expect(answered(three(), NW, 0.5, [link('loop', 'c', 'c', [{ x: 250, z: 360 }])]).bends).toEqual([{ id: 'loop', waypoints: [{ x: 300, z: 360 }] }])
  })

  it('leaves out a connector with an end that is not one of the shapes: its bends stay where they were put', () => {
    const outside = [link('out', 'a', 'z', [{ x: 100, z: 20 }]), link('in', 'z', 'b', [{ x: 100, z: 20 }]), link('neither', 'y', 'z', [{ x: 1, z: 2 }])]
    expect(answered(three(), SE, 2, outside).bends).toEqual([])
  })

  it('leaves out a connector with no bends', () => {
    expect(answered(three(), SE, 2, [link('plain', 'a', 'b'), { ...link('empty', 'a', 'c'), waypoints: [] }]).bends).toEqual([])
  })

  it('moves each of the 200 bends a connector may have, once', () => {
    const waypoints = Array.from({ length: LIMITS.waypoints }, (_, i) => ({ x: i * 3, z: -i }))
    const [moved] = answered(three(), SE, 1.5, [link('long', 'a', 'c', waypoints)]).bends
    expect(moved.waypoints).toEqual(waypoints.map((p) => ({ x: -80 + (p.x + 80) * 1.5, z: -40 + (p.z + 40) * 1.5 })))
  })

  it('takes the connectors of a drawing in any order and answers them in that order', () => {
    const drawing = new Map([link('e2', 'b', 'c', [{ x: 0, z: 0 }]), link('e1', 'a', 'b', [{ x: 10, z: 10 }])].map((e) => [e.id, e]))
    expect(answered(three(), SE, 2, drawing.values()).bends.map((b) => b.id)).toEqual(['e2', 'e1'])
  })
})

describe('where a resize of several shapes stops', () => {
  const asTheyStand = (shapes: readonly NodeItem[]) => shapes.map((s) => ({ id: s.id, position: s.position, width: s.size.width, depth: s.size.depth }))

  it('stops shrinking, all together, where the first shape reaches the least size of its kind', () => {
    // The second box is 100 by 60 and a box is never under 40 by 30: its depth gets there first, at a half.
    const stopped = answered(three(), SE, 0.2, [])
    expect(stopped).toEqual(answered(three(), SE, 0.5, []))
    expect(stopped.factor).toBe(0.5)
    expect(stopped.shapes[1]).toMatchObject({ width: 50, depth: 30 })
  })

  it.each([0, -0.5, -1, -1e9])('rests at the least size at a factor of %s: nothing flips', (factor) => {
    for (const corner of CORNERS) expect(answered(three(), corner, factor, [])).toEqual(answered(three(), corner, 0.5, []))
  })

  it('shrinks nothing while one shape stands at its least size', () => {
    const shapes = [shape('a'), shape('least', { x: 300, width: KINDS.box.minSize.width, depth: KINDS.box.minSize.depth })]
    for (const factor of [0.99, 0.5, 0, -3]) expect(answered(shapes, SE, factor, [])).toEqual({ factor: 1, shapes: asTheyStand(shapes), bends: [] })
    expect(answered(shapes, SE, 2, []).factor).toBe(2)
  })

  it('makes nothing jump for a shape that stands under its least size', () => {
    const shapes = [shape('a'), shape('under', { x: 300, width: 1, depth: 1 })]
    for (const factor of [1, 0.5, 0]) expect(answered(shapes, NW, factor, [])).toEqual({ factor: 1, shapes: asTheyStand(shapes), bends: [] })
    expect(answered(shapes, NW, 2, []).shapes[1]).toMatchObject({ width: 2, depth: 2 })
  })

  it('stops growing where the first footprint reaches the largest a file holds', () => {
    // The third box is 200 wide: five hundred times that is the largest side.
    const stopped = answered(three(), SE, 1e9, [])
    expect(stopped.factor).toBe(EXTENT / 200)
    expect(stopped.shapes[2]).toEqual({ id: 'c', position: { x: 89920, z: 169960 }, width: EXTENT, depth: 60000 })
  })

  it('stops growing where the first place reaches the edge of what a file holds, on either side', () => {
    const east = answered([shape('a'), shape('b', { x: 900_000 })], SE, 5, [])
    expect(east.factor).toBeCloseTo(1_000_080 / 900_080, 12)
    expect(east.shapes[1].position.x).toBe(WORLD)
    const west = answered([shape('a', { x: -900_000 }), shape('b')], NW, 5, [])
    expect(west.shapes[0].position.x).toBe(-WORLD)
    const north = answered([shape('a', { z: -900_000 }), shape('b')], NW, 5, [])
    expect(north.shapes[0].position.z).toBe(-WORLD)
    const aboutTheMiddle = answered([shape('a'), shape('b', { x: 900_000 })], SE, 5, [], true)
    expect(aboutTheMiddle.shapes.map((s) => s.position.x)).toEqual([-100_000, WORLD])
  })

  it('stops growing where a bend that moves reaches that edge, and not for a bend that stays', () => {
    const far = [{ x: 600_000, z: 0 }]
    const stopped = answered(three(), SE, 3, [link('e', 'a', 'b', far)])
    expect(stopped.factor).toBeCloseTo(1_000_080 / 600_080, 12)
    expect(stopped.bends[0].waypoints[0].x).toBe(WORLD)
    expect(answered(three(), SE, 3, [link('out', 'a', 'z', far)]).factor).toBe(3)
  })

  it('makes nothing jump for a shape that stands beyond what a file holds', () => {
    const wide = [shape('a'), shape('wide', { x: 400, width: EXTENT * 1.5 })]
    expect(answered(wide, SE, 2, [])).toEqual({ factor: 1, shapes: asTheyStand(wide), bends: [] })
    expect(answered(wide, SE, 0.5, []).factor).toBe(0.5)
    const far = [shape('a'), shape('far', { x: WORLD * 2 })]
    expect(answered(far, SE, 2, [])).toEqual({ factor: 1, shapes: asTheyStand(far), bends: [] })
  })

  it('keeps every footprint and place inside the bounds after rounding, exactly at the least and at the largest factor', () => {
    const uneven = [
      shape('a', { width: 160.37, depth: 80.11 }),
      shape('b', { kind: 'note', x: 310.07, z: 99.13, width: 70.37, depth: 67.31, rotation: 20 }),
      shape('c', { kind: 'zone', x: 97.3, z: 301.9, width: 133.33, depth: 91.77 }),
    ]
    for (const corner of CORNERS) {
      for (const fromCentre of [false, true]) {
        const least = answered(uneven, corner, 0, [], fromCentre)
        const most = answered(uneven, corner, 1e12, [], fromCentre)
        expect(answered(uneven, corner, least.factor, [], fromCentre)).toEqual(least)
        expect(answered(uneven, corner, most.factor, [], fromCentre)).toEqual(most)
        expect(least.factor).toBeLessThan(1)
        expect(most.factor).toBeGreaterThan(1)
        uneven.forEach(({ kind }, i) => {
          expect(least.shapes[i].width).toBeGreaterThanOrEqual(KINDS[kind].minSize.width)
          expect(least.shapes[i].depth).toBeGreaterThanOrEqual(KINDS[kind].minSize.depth)
          expect(Math.max(most.shapes[i].width, most.shapes[i].depth)).toBeLessThanOrEqual(EXTENT)
          expect(Math.max(Math.abs(most.shapes[i].position.x), Math.abs(most.shapes[i].position.z))).toBeLessThanOrEqual(WORLD)
        })
        // The stop is exact: one side stands at its least size, and one at the largest.
        expect(uneven.some(({ kind }, i) => least.shapes[i].width === KINDS[kind].minSize.width || least.shapes[i].depth === KINDS[kind].minSize.depth)).toBe(true)
        expect(most.shapes.some((s) => s.width === EXTENT || s.depth === EXTENT)).toBe(true)
      }
    }
  })
})

describe('what keeps its proportions when several shapes are resized by one factor', () => {
  /** Wider than it is deep (3 : 2), so that a loss of the proportions shows. */
  const BANNER =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">' +
    '<rect x="4" y="4" width="112" height="72" fill="#2fc55e" data-role="body"/></svg>'
  const artwork = (over: Partial<{ width: number; depth: number; rotation: number }> = {}): NodeItem => {
    const made = createNode({ layerId: 'l', artSvg: BANNER, x: 40, z: 30, rotation: over.rotation ?? 0 })
    return { ...made, id: 'art', size: { ...made.size, width: over.width ?? made.size.width, depth: over.depth ?? made.size.depth } }
  }
  const picture = artworkFor(artwork())
  const beside = () => shape('beside', { x: 400, z: 300 })
  /** How far a footprint is from a width : depth, in units; rounding to hundredths alone accounts for 0.005 × (1 + ratio). */
  const off = (s: { width: number; depth: number }, ratio: number) => Math.abs(s.width - s.depth * ratio)
  /** The factors from the least to the largest that these shapes can be resized by, in even steps of growth. */
  const everyFactor = (shapes: readonly NodeItem[], steps = 240): number[] => {
    const least = answered(shapes, SE, 0, []).factor
    const most = answered(shapes, SE, 1e12, []).factor
    return Array.from({ length: steps + 1 }, (_, i) => least * (most / least) ** (i / steps))
  }

  it.each([0, 20, 45, 90, 133, 180, 270, 301])('keeps a shape turned by %i degrees at its angle and its width to its depth', (rotation) => {
    const shapes = [shape('turned', { x: 37, z: -12, width: 170, depth: 60, rotation }), beside()]
    for (const corner of CORNERS) {
      for (const factor of [0.61, 1.37, 3]) {
        const answer = answered(shapes, corner, factor, [])
        expect(off(answer.shapes[0], 170 / 60)).toBeLessThanOrEqual(0.005 * (1 + 170 / 60) + 1e-9)
        // Each corner of the turned footprint is where that corner went: the angle is the one it had.
        const fixed = across(boxOf(shapes), corner)
        const now = footprintCorners(laid(shapes, answer)[0])
        footprintCorners(shapes[0]).forEach((was, i) => {
          expect(Math.abs(now[i].x - (fixed.x + (was.x - fixed.x) * factor))).toBeLessThan(0.02)
          expect(Math.abs(now[i].z - (fixed.z + (was.z - fixed.z) * factor))).toBeLessThan(0.02)
        })
      }
    }
  })

  it('keeps the width to the depth of a picture, turned or not', () => {
    for (const rotation of [0, 30]) {
      const shapes = [shape('picture', { kind: 'image', width: 200, depth: 120, rotation }), beside()]
      for (const factor of everyFactor(shapes, 60)) expect(off(answered(shapes, NW, factor, []).shapes[0], 200 / 120)).toBeLessThanOrEqual(0.005 * (1 + 200 / 120) + 1e-9)
    }
  })

  it('keeps artwork in the proportions of its picture at every factor it can be resized by', () => {
    // 100 by 66.67 is the picture's 3 : 2 as near as hundredths come.
    for (const start of [artwork(), artwork({ width: 100, depth: 66.67, rotation: 20 })]) {
      expect(pictureAspect(start.size, picture)).toBe(1.5)
      const shapes = [start, beside()]
      for (const factor of everyFactor(shapes)) {
        for (const fromCentre of [false, true]) expect(pictureAspect(laid(shapes, answered(shapes, SE, factor, [], fromCentre))[0].size, picture)).toBe(1.5)
      }
    }
    // Three times 100 by 66.67 is 300 by 200, as the picture has it, not 300 by 200.01.
    expect(answered([artwork({ width: 100, depth: 66.67 }), beside()], SE, 3, []).shapes[0]).toMatchObject({ width: 300, depth: 200 })
  })

  it('still has artwork in the shape of its picture after hundreds of resizes, one after another', () => {
    /** Many resizes of two shapes together, each starting from where the last one left them. */
    const resizedOverAndOver = (first: NodeItem, byPicture: boolean): NodeItem => {
      let seed = 7
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      let shapes = [first, beside()]
      for (let i = 0; i < 400; i++) {
        // To some width between 40 and 400, from each corner in turn and now and then about the middle.
        const width = 40 + random() * 360
        shapes = laid(shapes, answered(shapes, CORNERS[i % 4], width / shapes[0].size.width, [], i % 5 === 0))
        if (byPicture) expect(pictureAspect(shapes[0].size, picture)).toBe(1.5)
      }
      return shapes[0]
    }
    expect(off(resizedOverAndOver(artwork({ rotation: 20 }), true).size, 1.5)).toBeLessThanOrEqual(0.0125 + 1e-9)
    // A picture of the same size goes by its own rounded size: the rounding of every resize is carried into the next.
    expect(off(resizedOverAndOver(shape('picture', { kind: 'image', x: 40, z: 30, width: 120, depth: 80, rotation: 20 }), false).size, 1.5)).toBeGreaterThan(0.0125)
  })

  it('keeps the proportions that stretched artwork has', () => {
    const stretched = artwork({ width: 120, depth: 96 })
    expect(pictureAspect(stretched.size, picture)).toBeUndefined()
    expect(answered([stretched, beside()], SE, 1.5, []).shapes[0]).toMatchObject({ width: 180, depth: 144 })
    expect(answered([stretched, beside()], SE, 1, []).shapes[0]).toMatchObject({ width: 120, depth: 96 })
  })

  it('goes by the size artwork has while its picture is not there', () => {
    const waiting: NodeItem = { ...artwork({ width: 100, depth: 66.67 }), artSvg: undefined, art: 'a-pack-that-is-not-loaded' }
    expect(artworkFor(waiting)).toBeNull()
    expect(answered([waiting, beside()], SE, 3, []).shapes[0]).toMatchObject({ width: 300, depth: 200.01 })
  })

  it('answers a footprint for a figure of parts that its body is fitted into whole, the height following', () => {
    const lego: NodeItem = { ...shape('lego', { kind: 'art', x: 40, z: 30 }), parts: partsOf(LEGO_PERSON), size: { width: 120, depth: 147, height: 147 } }
    const sized = (factor: number) => {
      const { width, depth } = answered([lego, beside()], SE, factor, []).shapes[0]
      return sizedByHandles(lego, { width, depth }, false, undefined)
    }
    // The body is 120 : 147 : 147 in whole units at every size.
    expect(sized(2)).toEqual({ width: 240, depth: 293, height: 293 })
    expect(sized(0.5)).toEqual({ width: 60, depth: 73, height: 73 })
  })
})

describe('many lists of shapes resized by one factor', () => {
  const KINDS_OF_SHAPE = Object.keys(KINDS) as ShapeKind[]
  const FACTORS = [-1e9, -1, 0, 1e-9, 0.3, 0.999, 1, 1.001, 2.5, 1e3, 1e7, 1e12]
  const SEEDS = [7]

  it.each(SEEDS)('answers nothing, or finite numbers inside the least sizes and what a file holds (seed %i)', (first) => {
    let seed = first
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const pick = <T,>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
    const place = (reach: number) => Math.round((random() * 2 - 1) * reach * 100) / 100
    for (let list = 0; list < 1500; list++) {
      const reach = pick([200, 20_000, 900_000])
      const shapes = Array.from({ length: 1 + Math.floor(random() * 6) }, (_, i) => {
        const kind = pick(KINDS_OF_SHAPE)
        const { width, depth } = KINDS[kind].minSize
        const grown = pick([1, 1, 3, 40])
        return shape(`s${i}`, {
          kind,
          x: place(reach),
          z: place(reach),
          width: Math.round(width * (1 + random() * grown) * 100) / 100,
          depth: Math.round(depth * (1 + random() * grown) * 100) / 100,
          rotation: pick([0, 0, 90, Math.floor(random() * 360)]),
        })
      })
      const bends = Array.from({ length: Math.floor(random() * 4) }, (_, i) =>
        link(`e${i}`, pick(shapes).id, pick([...shapes.map((s) => s.id), 'outside']), Array.from({ length: Math.floor(random() * 4) }, () => ({ x: place(WORLD), z: place(WORLD) }))),
      )
      const answer = together(shapes, pick(CORNERS), pick(FACTORS) * (random() < 0.5 ? 1 : random()), bends, random() < 0.3)
      if (!answer) continue
      for (const n of numbersIn(answer)) expect(Number.isFinite(n)).toBe(true)
      answer.shapes.forEach((s, i) => {
        const least = KINDS[shapes[i].kind].minSize
        expect(s.width).toBeGreaterThanOrEqual(least.width)
        expect(s.depth).toBeGreaterThanOrEqual(least.depth)
        expect(Math.max(s.width, s.depth)).toBeLessThanOrEqual(EXTENT)
        expect(Math.max(Math.abs(s.position.x), Math.abs(s.position.z))).toBeLessThanOrEqual(WORLD)
      })
      for (const { waypoints } of answer.bends) for (const p of waypoints) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThanOrEqual(WORLD)
    }
  })
})

describe('every answer of a resize of several shapes', () => {
  it('holds finite numbers alone', () => {
    expect(ANSWERS.length).toBeGreaterThan(50)
    for (const answer of ANSWERS) for (const n of numbersIn(answer)) expect(Number.isFinite(n) && !Object.is(n, -0)).toBe(true)
  })
})
