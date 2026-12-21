import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../model/types'
import { FILL, fillLines, freehandFill, type FillBlock, type FillLine } from './fillLines'
import { CUBIC, freehandLine } from './line'
import { chance, seedOf } from './seed'

type Rings = readonly (readonly Vec2[])[]

/** A box about the origin, clockwise as seen from above. */
function box(width: number, depth: number, x = 0, z = 0): Vec2[] {
  const w = width / 2
  const d = depth / 2
  return [
    { x: x - w, z: z - d },
    { x: x + w, z: z - d },
    { x: x + w, z: z + d },
    { x: x - w, z: z + d },
  ]
}

function diamond(width: number, depth: number): Vec2[] {
  return [
    { x: 0, z: -depth / 2 },
    { x: width / 2, z: 0 },
    { x: 0, z: depth / 2 },
    { x: -width / 2, z: 0 },
  ]
}

function hexagon(width: number, depth: number): Vec2[] {
  const w = width / 2
  const d = depth / 2
  return [
    { x: -w / 2, z: -d },
    { x: w / 2, z: -d },
    { x: w, z: 0 },
    { x: w / 2, z: d },
    { x: -w / 2, z: d },
    { x: -w, z: 0 },
  ]
}

/** A corner piece: a box of 160 by 120 with its upper right quarter cut away. */
const CORNER: Vec2[] = [
  { x: -80, z: -60 },
  { x: 0, z: -60 },
  { x: 0, z: 0 },
  { x: 80, z: 0 },
  { x: 80, z: 60 },
  { x: -80, z: 60 },
]

/** Two triangles that meet at the origin: the outline crosses itself there. */
const BOW_TIE: Vec2[] = [
  { x: -80, z: -40 },
  { x: 80, z: 40 },
  { x: 80, z: -40 },
  { x: -80, z: 40 },
]

/** A comb: so many teeth, each 4 wide and 4 apart, 200 deep. */
function comb(teeth: number): Vec2[] {
  const ring: Vec2[] = []
  for (let t = 0; t < teeth; t++) ring.push({ x: t * 8, z: 100 }, { x: t * 8, z: -100 }, { x: t * 8 + 4, z: -100 }, { x: t * 8 + 4, z: 100 })
  ring.push({ x: teeth * 8, z: 100 }, { x: teeth * 8, z: 104 }, { x: 0, z: 104 })
  const middle = teeth * 4
  return ring.map((p) => ({ x: p.x - middle, z: p.z }))
}

const across = (x: number, z: number): number => x * FILL.slantSine + z * FILL.slantCosine
const along = (x: number, z: number): number => x * FILL.slantCosine - z * FILL.slantSine

/** Whether a point is inside an outline by even-odd: the count of sides that a ray to the right crosses. */
function inside(rings: Rings, x: number, z: number): boolean {
  let crossed = 0
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!
      const b = ring[(i + 1) % ring.length]!
      if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) crossed += 1
    }
  }
  return crossed % 2 === 1
}

/** Nine points along every piece of the lines, none of them an end. */
function pointsOn(lines: readonly FillLine[]): Vec2[] {
  const points: Vec2[] = []
  for (const line of lines) {
    for (let i = 0; i < line.pieces.length; i += 4) {
      const [ax, az, bx, bz] = line.pieces.slice(i, i + 4) as [number, number, number, number]
      for (let step = 1; step <= 9; step++) points.push({ x: ax + ((bx - ax) * step) / 10, z: az + ((bz - az) * step) / 10 })
    }
  }
  return points
}

function countOfPieces(lines: readonly FillLine[]): number {
  return lines.reduce((sum, line) => sum + line.pieces.length / 4, 0)
}

/** How far across the slant every line lies, by its first piece. */
function placesOf(lines: readonly FillLine[]): Map<number, number> {
  return new Map(lines.map((line) => [line.number, across(line.pieces[0]!, line.pieces[1]!)]))
}

const OUTLINES: [string, Rings][] = [
  ['a box', [box(160, 80)]],
  ['a diamond', [diamond(160, 100)]],
  ['a hexagon', [hexagon(180, 100)]],
  ['a corner piece', [CORNER]],
  ['a frame with a hole', [box(200, 140), box(100, 60)]],
  ['an outline that crosses itself', [BOW_TIE]],
]

describe('the fill lines of an outline', () => {
  it('lie at a slant of 45 degrees, five line widths apart, numbered from the middle outward', () => {
    const lines = fillLines([box(160, 80)], 2)
    // The box reaches 120 x 0.7071 = 84.85 to both sides across the slant: lines 0 to 8 on each side.
    expect(lines.map((line) => line.number)).toEqual([0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8])
    for (const line of lines) {
      expect(line.pieces).toHaveLength(4)
      const [ax, az, bx, bz] = line.pieces as [number, number, number, number]
      expect(across(ax, az)).toBeCloseTo(line.number * 10, 9)
      expect(across(bx, bz)).toBeCloseTo(line.number * 10, 9)
      // Up to the right as seen from above: x grows as z falls, by the same amount.
      expect(bx - ax).toBeGreaterThan(0)
      expect(bz - az).toBeCloseTo(-(bx - ax), 9)
    }
    expect(FILL.slantCosine * FILL.slantCosine + FILL.slantSine * FILL.slantSine).toBeCloseTo(1, 12)
  })

  it('says how wide a fill line is against the line of its shape, and how much room the block of a name keeps round the name', () => {
    expect([FILL.widthShare, FILL.blockMargin]).toEqual([0.5, 0.35])
  })

  it.each(OUTLINES)('has no line outside %s', (_name, rings) => {
    const lines = fillLines(rings, 2)
    expect(lines.length).toBeGreaterThan(8)
    const points = pointsOn(lines)
    expect(points.filter((p) => !inside(rings, p.x, p.z))).toEqual([])
  })

  it('leaves a hole empty and cuts a line that crosses it in two', () => {
    const rings = [box(200, 140), box(100, 60)]
    const lines = fillLines(rings, 2)
    expect(pointsOn(lines).filter((p) => Math.abs(p.x) < 50 && Math.abs(p.z) < 30)).toEqual([])
    expect(lines.find((line) => line.number === 0)!.pieces).toHaveLength(8)
  })

  it('has no line through the block of the name', () => {
    const block: FillBlock = { x: 0, z: 0, width: 90, depth: 24 }
    const rings = [box(160, 80)]
    const lines = fillLines(rings, 2, block)
    const through = pointsOn(lines).filter((p) => Math.abs(p.x) < 45 && Math.abs(p.z) < 12)
    expect(through).toEqual([])
    // The lines that met the block stand in two pieces and end on its rim; the others are as without a block.
    const whole = fillLines(rings, 2)
    for (const line of lines) {
      const before = whole.find((other) => other.number === line.number)!
      if (line.pieces.length === 4) {
        expect(line.pieces).toEqual(before.pieces)
        continue
      }
      expect(line.pieces).toHaveLength(8)
      expect(line.pieces.slice(0, 2)).toEqual(before.pieces.slice(0, 2))
      expect(line.pieces.slice(6)).toEqual(before.pieces.slice(2))
      for (const at of [2, 4]) {
        const onRim = Math.abs(Math.abs(line.pieces[at]!) - 45) < 1e-9 || Math.abs(Math.abs(line.pieces[at + 1]!) - 12) < 1e-9
        expect(onRim).toBe(true)
      }
    }
    expect(lines.filter((line) => line.pieces.length === 8).length).toBeGreaterThan(5)
    expect(lines.map((line) => line.number)).toEqual(whole.map((line) => line.number))
  })

  it('leaves out a block that stands off the middle, and one that covers the shape leaves no line', () => {
    const rings = [box(160, 80)]
    const lines = fillLines(rings, 2, { x: 40, z: -20, width: 60, depth: 30 })
    expect(pointsOn(lines).filter((p) => p.x > 10 && p.x < 70 && p.z > -35 && p.z < -5)).toEqual([])
    expect(countOfPieces(lines)).toBeGreaterThan(17)
    expect(fillLines(rings, 2, { x: 0, z: 0, width: 200, depth: 100 })).toEqual([])
  })

  it('gives the same lines for the same shape at every asking', () => {
    const block: FillBlock = { x: 0, z: 0, width: 90, depth: 24 }
    const first = fillLines([hexagon(180, 100)], 2, block)
    expect(fillLines([hexagon(180, 100)], 2, { ...block })).toEqual(first)
    expect(fillLines([hexagon(180, 100)], 2, block)).toEqual(first)
    const drawn = freehandFill('shape-1', [hexagon(180, 100)], 2, block)
    expect(freehandFill('shape-1', [hexagon(180, 100)], 2, block)).toEqual(drawn)
    expect(freehandFill('shape-2', [hexagon(180, 100)], 2, block)).not.toEqual(drawn)
  })

  it('does not change the outline that it is handed', () => {
    const ring = Object.freeze(box(160, 80).map((p) => Object.freeze(p)))
    expect(fillLines([ring], 2).length).toBe(17)
  })
})

describe('a resize', () => {
  it.each([
    ['wider and deeper', box(160, 80), box(220, 130)],
    ['a little wider', box(160, 80), box(161, 80)],
    ['a larger diamond', diamond(160, 100), diamond(200, 140)],
  ])('keeps the lines it had and adds lines at the rim: %s', (_name, small, large) => {
    const before = fillLines([small], 2)
    const after = fillLines([large], 2)
    const placesBefore = placesOf(before)
    const placesAfter = placesOf(after)
    // Every line of before is there after, with its number, at its place, and first in the list.
    for (const [number, place] of placesBefore) expect(placesAfter.get(number)).toBeCloseTo(place, 9)
    expect(after.slice(0, before.length).map((line) => line.number)).toEqual(before.map((line) => line.number))
    // What is new lies further from the middle than every line of before.
    const furthest = Math.max(...before.map((line) => Math.abs(line.number)))
    for (const line of after.slice(before.length)) expect(Math.abs(line.number)).toBeGreaterThan(furthest)
    // A line that stays only grows: its old ends lie on its new piece.
    for (const line of before) {
      const grown = after.find((other) => other.number === line.number)!
      expect(along(grown.pieces[0]!, grown.pieces[1]!)).toBeLessThanOrEqual(along(line.pieces[0]!, line.pieces[1]!) + 1e-9)
      expect(along(grown.pieces[2]!, grown.pieces[3]!)).toBeGreaterThanOrEqual(along(line.pieces[2]!, line.pieces[3]!) - 1e-9)
    }
  })

  it('keeps the stroke by hand of a line that stays: the same numbers of chance for the same line', () => {
    const before = fillLines([box(160, 80)], 2)
    const drawn = freehandFill('shape-1', [box(160, 80)], 2)
    const again: number[] = []
    for (const line of before) {
      const [ax, az, bx, bz] = line.pieces as [number, number, number, number]
      freehandLine(chance(seedOf(`shape-1|fill|${line.number}`)), ax, az, bx, bz, { passes: 1, calm: FILL.calm }, again)
    }
    expect(Array.from(drawn)).toEqual(again)
  })
})

describe('the bounds of a fill', () => {
  it.each([
    [1_000, 1_000, 2],
    [100_000, 100_000, 2],
    [100_000, 40, 0.01],
    [1e9, 1e9, 1],
  ])('a shape of %d by %d at a width of %d has 64 lines at the most, a 64th of its span apart', (width, depth, lineWidth) => {
    const lines = fillLines([box(width, depth)], lineWidth)
    expect(lines.length).toBeLessThanOrEqual(FILL.lines)
    expect(lines.length).toBeGreaterThanOrEqual(FILL.lines - 1)
    const span = (width + depth) * FILL.slantCosine
    const places = placesOf(lines)
    expect(places.get(1)! - places.get(0)!).toBeCloseTo(span / 64, 6 - Math.log10(span))
  })

  it('a shape of 320 line widths of span still has five line widths between its lines', () => {
    // 640 units of span at a width of 2: the 64th of the span is the five line widths.
    const side = 320 / FILL.slantCosine
    const lines = fillLines([box(side, side)], 2)
    expect(lines.length).toBe(63)
    expect(placesOf(lines).get(1)).toBeCloseTo(10, 9)
  })

  it('one stroke of one pass a piece, whatever the size', () => {
    for (const rings of [[box(160, 80)], [box(100_000, 100_000)], [box(200, 140), box(100, 60)]]) {
      expect(freehandFill('a', rings, 2).length).toBe(countOfPieces(fillLines(rings, 2)) * CUBIC)
    }
  })

  it('reads 2,048 points of a ring at the most', () => {
    let read = 0
    const ring: Vec2[] = []
    for (let i = 0; i < 100_000; i++) {
      // A square walked round in 100,000 steps.
      const side = Math.floor(i / 25_000)
      const on = (i % 25_000) / 25_000
      const x = side === 0 ? -100 + 200 * on : side === 1 ? 100 : side === 2 ? 100 - 200 * on : -100
      const z = side === 0 ? -100 : side === 1 ? -100 + 200 * on : side === 2 ? 100 : 100 - 200 * on
      ring.push({
        get x() {
          read += 1
          return x
        },
        z,
      })
    }
    const lines = fillLines([ring], 2)
    expect(read).toBeLessThanOrEqual(FILL.points)
    expect(lines.length).toBe(fillLines([box(200, 200)], 2).length)
  })

  it('a shape of more than four rings gets no lines', () => {
    const four = [box(400, 400), box(40, 40, -100, 0), box(40, 40, 0, 0), box(40, 40, 100, 0)]
    expect(fillLines(four, 2).length).toBeGreaterThan(40)
    expect(fillLines([...four, box(40, 40, 0, 100)], 2)).toEqual([])
  })

  it('an outline that cuts its lines into more than 256 pieces gets no lines', () => {
    expect(countOfPieces(fillLines([comb(8)], 2))).toBeGreaterThan(64)
    expect(countOfPieces(fillLines([comb(8)], 2))).toBeLessThanOrEqual(FILL.pieces)
    expect(fillLines([comb(60)], 2)).toEqual([])
    expect(freehandFill('a', [comb(60)], 2)).toEqual(new Float64Array(0))
  })

  it('drops a piece that is shorter than the line is wide', () => {
    for (const lineWidth of [1, 2, 6]) {
      const lines = fillLines([diamond(160, 100)], lineWidth)
      for (const line of lines) {
        const [ax, az, bx, bz] = line.pieces as [number, number, number, number]
        expect(along(bx, bz) - along(ax, az)).toBeGreaterThanOrEqual(lineWidth)
      }
    }
  })
})

describe('an outline that cannot be filled', () => {
  const NOT_FINITE = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]

  it.each([
    ['no ring', []],
    ['a ring of no point', [[]]],
    ['a ring of two points', [[{ x: -50, z: 0 }, { x: 50, z: 0 }]]],
    ['one point three times', [[{ x: 5, z: 5 }, { x: 5, z: 5 }, { x: 5, z: 5 }]]],
    ['three points on one line across the slant', [[{ x: -50, z: -50 }, { x: 0, z: 0 }, { x: 50, z: 50 }]]],
    ['three points on one line along the slant', [[{ x: -50, z: 50 }, { x: 0, z: 0 }, { x: 50, z: -50 }]]],
    ['a box of no depth', [box(160, 0)]],
    ['a box and a ring of two points', [box(160, 80), [{ x: 0, z: 0 }, { x: 1, z: 1 }]]],
  ] as [string, Rings][])('gets no lines and no stroke: %s', (_name, rings) => {
    expect(fillLines(rings, 2)).toEqual([])
    expect(freehandFill('a', rings, 2)).toEqual(new Float64Array(0))
  })

  it('gets no lines where a number is not finite: a point, the width, the block', () => {
    for (const bad of NOT_FINITE) {
      expect(fillLines([[...box(160, 80), { x: bad, z: 0 }]], 2)).toEqual([])
      expect(fillLines([[...box(160, 80), { x: 0, z: bad }]], 2)).toEqual([])
      expect(fillLines([box(160, 80)], bad)).toEqual([])
      expect(fillLines([box(160, 80)], 2, { x: bad, z: 0, width: 10, depth: 10 })).toEqual([])
      expect(fillLines([box(160, 80)], 2, { x: 0, z: 0, width: bad, depth: 10 })).toEqual([])
    }
    // A reach across the slant, and one along it, that no number holds.
    const far = 1.5e308
    expect(
      fillLines(
        [
          [
            { x: -far, z: -far },
            { x: far, z: -far },
            { x: far, z: far },
            { x: -far, z: far },
          ],
        ],
        2,
      ),
    ).toEqual([])
    expect(
      fillLines(
        [
          [
            { x: far, z: -far },
            { x: 0, z: 10 },
            { x: -10, z: 0 },
          ],
        ],
        2,
      ),
    ).toEqual([])
    expect(fillLines([box(160, 80)], 1e308)).toEqual([])
  })

  it('gets no lines at a width of nought or less, and a block of a size under nought is no block', () => {
    expect(fillLines([box(160, 80)], 0)).toEqual([])
    expect(fillLines([box(160, 80)], -2)).toEqual([])
    expect(fillLines([box(160, 80)], 2, { x: 0, z: 0, width: -10, depth: 10 })).toEqual([])
  })

  it('ends for an outline far from the middle, for a tiny one, for a vast one and for a tiny width', () => {
    const far = fillLines([box(160, 80, 1e15, 1e15)], 2)
    expect(far.length).toBeLessThanOrEqual(FILL.lines)
    const tiny = fillLines([box(1e-200, 1e-200)], 1e-300)
    expect(tiny.length).toBeLessThanOrEqual(FILL.lines)
    const thin = fillLines([box(160, 80)], 1e-300)
    expect(thin.length).toBeLessThanOrEqual(FILL.lines)
    expect(thin.length).toBeGreaterThanOrEqual(FILL.lines - 1)
    const vast = fillLines([box(1e308, 1e308)], 2)
    expect(vast.length).toBeLessThanOrEqual(FILL.lines)
    for (const lines of [far, tiny, thin, vast]) for (const line of lines) for (const number of line.pieces) expect(Number.isFinite(number)).toBe(true)
  })
})
