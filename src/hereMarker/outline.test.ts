import { describe, expect, it } from 'vitest'
import { SHAPES, SIZES } from './choice'
import { formBox, INNER_RIM, OUTER_RIM, outlineOf, SIZE_PX } from './outline'
import type { Point } from './place'

/** The form of a marker of a size, with the room it is drawn in on the screen. */
const drawn = (shape: (typeof SHAPES)[number], size: (typeof SIZES)[number]) => {
  const room = formBox(SIZE_PX[size])
  const outline = outlineOf(shape, room.width / room.height)
  const onScreen = (point: Point): Point => ({ x: point.x * room.width, y: point.y * room.height })
  return { room, outline, onScreen }
}

const every = <Result>(check: (shape: (typeof SHAPES)[number], size: (typeof SIZES)[number]) => Result): Result[] => SHAPES.flatMap((shape) => SIZES.map((size) => check(shape, size)))

describe('the forms of the marker', () => {
  it('comes in three sizes of the screen: 28 x 36, 32 x 42 and 40 x 52 px', () => {
    expect(SIZE_PX).toEqual({ small: { width: 28, height: 36 }, medium: { width: 32, height: 42 }, large: { width: 40, height: 52 } })
  })

  it('draws a form inside a rim of 2 px and one of 1 px', () => {
    expect([OUTER_RIM, INNER_RIM]).toEqual([2, 1])
    expect(formBox(SIZE_PX.medium)).toEqual({ x: 3, y: 3, width: 26, height: 36 })
  })

  it('begins every form at its tip, the middle of the lower edge, and nothing else of it is as low', () => {
    every((shape, size) => {
      const [tip, ...rest] = drawn(shape, size).outline.body
      expect(tip).toEqual({ x: 0.5, y: 1 })
      for (const point of rest) expect(point.y).toBeLessThan(1)
    })
  })

  it('keeps every form, its hole and its dot inside the box of 1 x 1, and fills the box from side to side and to its top', () => {
    every((shape, size) => {
      const { body, hole, dot } = drawn(shape, size).outline
      const points = [...body, ...(hole ?? []), ...(dot ?? [])]
      for (const { x, y } of points) {
        expect(x).toBeGreaterThanOrEqual(-1e-9)
        expect(x).toBeLessThanOrEqual(1 + 1e-9)
        expect(y).toBeGreaterThanOrEqual(-1e-9)
      }
      expect(Math.min(...body.map(({ x }) => x))).toBeCloseTo(0, 2)
      expect(Math.max(...body.map(({ x }) => x))).toBeCloseTo(1, 2)
      expect(Math.min(...body.map(({ y }) => y))).toBeCloseTo(0, 2)
    })
  })

  it('is the same on its left and on its right', () => {
    every((shape, size) => {
      const { body } = drawn(shape, size).outline
      const mirrored = body.map(({ x, y }) => ({ x: 1 - x, y })).reverse()
      for (const [index, point] of body.slice(1).entries()) {
        expect(point.x).toBeCloseTo(mirrored[index].x, 9)
        expect(point.y).toBeCloseTo(mirrored[index].y, 9)
      }
    })
  })

  it('gives a drop and a pin a head that is a circle on the screen, as wide as the form', () => {
    for (const shape of ['drop', 'pin'] as const) for (const size of SIZES) {
      const { room, outline, onScreen } = drawn(shape, size)
      const middle = { x: room.width / 2, y: room.width / 2 }
      for (const point of outline.body.slice(1).map(onScreen)) expect(Math.hypot(point.x - middle.x, point.y - middle.y)).toBeCloseTo(room.width / 2, 6)
    }
  })

  it('runs a drop\'s sides straight from its head to the tip: each side touches the head and does not cut it', () => {
    for (const size of SIZES) {
      const { room, outline, onScreen } = drawn('drop', size)
      const [tip, leaves] = outline.body.map(onScreen)
      const middle = { x: room.width / 2, y: room.width / 2 }
      const alongSide = { x: tip.x - leaves.x, y: tip.y - leaves.y }
      const fromMiddle = { x: leaves.x - middle.x, y: leaves.y - middle.y }
      expect(alongSide.x * fromMiddle.x + alongSide.y * fromMiddle.y).toBeCloseTo(0, 6)
    }
  })

  it('gives a drop a dot in the middle of its head and no hole', () => {
    for (const size of SIZES) {
      const { room, outline, onScreen } = drawn('drop', size)
      expect(outline.hole).toBeNull()
      const dot = (outline.dot ?? []).map(onScreen)
      expect(dot.length).toBeGreaterThan(8)
      for (const point of dot) expect(Math.hypot(point.x - room.width / 2, point.y - room.width / 2)).toBeCloseTo(0.18 * room.width, 6)
    }
  })

  it('makes a pin a ring with a hole on a needle: a hole, no dot, and a needle a quarter as wide as the head where it leaves it', () => {
    for (const size of SIZES) {
      const { room, outline, onScreen } = drawn('pin', size)
      expect(outline.dot).toBeNull()
      const hole = (outline.hole ?? []).map(onScreen)
      for (const point of hole) expect(Math.hypot(point.x - room.width / 2, point.y - room.width / 2)).toBeCloseTo(0.23 * room.width, 6)
      const leaves = onScreen(outline.body[1])
      expect((leaves.x - room.width / 2) * 2).toBeCloseTo(0.22 * room.width, 6)
      const dropLeaves = onScreen(drawn('drop', size).outline.body[1])
      expect(leaves.x - room.width / 2).toBeLessThan((dropLeaves.x - room.width / 2) / 3)
    }
  })

  it('makes an arrow a shaft on a head that points down: no hole, no dot, the head wider than the shaft', () => {
    const { body, hole, dot } = outlineOf('arrow', 26 / 36)
    expect([hole, dot]).toEqual([null, null])
    expect(body).toHaveLength(7)
    const shaft = body.filter(({ y }) => y === 0).map(({ x }) => x)
    expect(Math.max(...shaft) - Math.min(...shaft)).toBeCloseTo(0.36, 9)
    const head = body.filter(({ y }) => y > 0 && y < 1).map(({ x }) => x)
    expect(Math.max(...head) - Math.min(...head)).toBe(1)
  })

  it('tells the three forms apart by their edges', () => {
    const edges = SHAPES.map((shape) => JSON.stringify(outlineOf(shape, 26 / 36)))
    expect(new Set(edges).size).toBe(3)
  })
})
