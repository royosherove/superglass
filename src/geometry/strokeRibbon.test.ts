import { describe, expect, it } from 'vitest'
import { joinRibbons, RIBBON_PIECES, strokeRibbon } from './strokeRibbon'
import type { StrokeRibbon } from './strokeRibbon'

const stroke = (...numbers: number[]): Float64Array => Float64Array.from(numbers)

interface Corner {
  x: number
  y: number
  z: number
}

const corners = (ribbon: StrokeRibbon): Corner[] =>
  Array.from({ length: ribbon.positions.length / 3 }, (_, i) => ({
    x: ribbon.positions[i * 3],
    y: ribbon.positions[i * 3 + 1],
    z: ribbon.positions[i * 3 + 2],
  }))

/** How much of the ground every triangle covers, signed: over nought where it faces up. */
function facesUp(ribbon: StrokeRibbon): number[] {
  const at = corners(ribbon)
  const areas: number[] = []
  for (let i = 0; i < ribbon.indices.length; i += 3) {
    const [a, b, c] = [at[ribbon.indices[i]], at[ribbon.indices[i + 1]], at[ribbon.indices[i + 2]]]
    areas.push(((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2)
  }
  return areas
}

const area = (ribbon: StrokeRibbon): number => facesUp(ribbon).reduce((sum, one) => sum + one, 0)

/** How far a corner lies from the nearest point of the strokes. */
function reach(ribbon: StrokeRibbon, strokes: readonly Float64Array[]): number {
  let most = 0
  for (const corner of corners(ribbon)) {
    let nearest = Infinity
    for (const line of strokes)
      for (let i = 0; i < line.length; i += 2) nearest = Math.min(nearest, Math.hypot(corner.x - line[i], corner.z - line[i + 1]))
    most = Math.max(most, nearest)
  }
  return most
}

/** A stroke that leaves the origin along x for 100 and then turns by `degrees` for 100 more. */
function turned(degrees: number): Float64Array {
  const turn = (degrees * Math.PI) / 180
  return stroke(0, 0, 100, 0, 100 + 100 * Math.cos(turn), 100 * Math.sin(turn))
}

const NOTHING = { positions: new Float32Array(0), indices: new Uint32Array(0), left: 0 }

describe('a stroke as a flat ribbon', () => {
  it('makes a straight stroke of 100 at a width of 2 a rectangle of 102 by 2, at its height', () => {
    const ribbon = strokeRibbon([stroke(10, 5, 110, 5)], 2, 7)
    const at = corners(ribbon)
    expect(at).toHaveLength(4)
    expect(at.map((corner) => corner.x).sort((a, b) => a - b)).toEqual([9, 9, 111, 111])
    expect(at.map((corner) => corner.z).sort((a, b) => a - b)).toEqual([4, 4, 6, 6])
    expect(at.map((corner) => corner.y)).toEqual([7, 7, 7, 7])
    expect(ribbon.indices).toHaveLength(6)
    expect(area(ribbon)).toBeCloseTo(102 * 2, 6)
    expect(ribbon.left).toBe(0)
  })

  it('keeps the width through a bend: both pieces share two corners that lie half a width from each of them', () => {
    const ribbon = strokeRibbon([stroke(0, 0, 100, 0, 100, 100)], 2, 0)
    const at = corners(ribbon)
    const shared = at.filter((corner) => Math.abs(corner.x - 100) < 2 && Math.abs(corner.z) < 2)
    expect(shared.map((corner) => [corner.x, corner.z]).sort()).toEqual([
      [101, -1],
      [101, -1],
      [99, 1],
      [99, 1],
    ])
    // Each piece of 100 is as wide as the stroke everywhere, and each of the two ends runs half a width on.
    expect(area(ribbon)).toBeCloseTo(200 * 2 + 2 * 2, 6)
  })

  it.each([
    ['its four sides', [stroke(0, 0, 160, 0), stroke(160, 0, 160, 80), stroke(160, 80, 0, 80), stroke(0, 80, 0, 0)]],
    ['one line round it', [stroke(0, 0, 160, 0, 160, 80, 0, 80, 0, 0)]],
  ])('covers the length of the outline of a box times the width within 3 percent, drawn as %s', (_, strokes) => {
    const covered = area(strokeRibbon(strokes, 2, 0))
    expect(covered / (480 * 2)).toBeGreaterThan(0.97)
    expect(covered / (480 * 2)).toBeLessThan(1.03)
  })

  it('turns every triangle up, also where a tight bend on a short piece crosses its inner corners', () => {
    const wavy = stroke(0, 0, 30, 4, 60, -3, 90, 5, 120, 0)
    // A piece of 1 between two square turns at a width of 6: its inner corners pass each other.
    const tight = stroke(0, 20, 40, 20, 40, 21, 0, 21)
    const signed = facesUp(strokeRibbon([wavy, tight], 6, 0))
    expect(signed).toHaveLength(14)
    expect(signed.filter((one) => !(one > 0))).toEqual([])
  })

  it('joins a bend along the middle of its directions up to two widths from the point', () => {
    const strokes = [turned(150)]
    const far = reach(strokeRibbon(strokes, 2, 0), strokes)
    expect(far).toBeGreaterThan(1.9 * 2)
    expect(far).toBeLessThanOrEqual(2 * 2)
  })

  it.each([152, 170, 179.9, 180])('ends both pieces at their own corners at a hairpin of %s degrees: no corner is further than two widths', (degrees) => {
    const strokes = [turned(degrees)]
    const ribbon = strokeRibbon(strokes, 2, 0)
    expect(ribbon.indices).toHaveLength(12)
    // Half a width to the side and, at the two ends, half a width on.
    expect(reach(ribbon, strokes)).toBeLessThanOrEqual(Math.SQRT2 + 1e-5)
  })

  it('makes eight strokes of six pieces 96 triangles', () => {
    const strokes = Array.from({ length: 8 }, (_, k) => stroke(0, k * 10, 10, k * 10 + 1, 20, k * 10, 30, k * 10 + 1, 40, k * 10, 50, k * 10 + 1, 60, k * 10))
    const ribbon = strokeRibbon(strokes, 2, 0)
    expect(ribbon.indices).toHaveLength(96 * 3)
    expect(ribbon.positions).toHaveLength(48 * 4 * 3)
    expect(Math.max(...ribbon.indices)).toBe(48 * 4 - 1)
  })
})

describe('what a ribbon refuses', () => {
  it.each([0, -2, Number.NaN, Infinity, -Infinity])('draws nothing at a width of %s', (width) => {
    expect(strokeRibbon([stroke(0, 0, 100, 0)], width, 0)).toEqual(NOTHING)
  })

  it('draws nothing of a stroke of one point, or of none, and draws the others', () => {
    const alone = strokeRibbon([stroke(0, 0, 100, 0)], 2, 0)
    expect(strokeRibbon([stroke(5, 5), stroke(0, 0, 100, 0), stroke()], 2, 0)).toEqual(alone)
    expect(strokeRibbon([stroke(5, 5)], 2, 0)).toEqual(NOTHING)
    expect(strokeRibbon([], 2, 0)).toEqual(NOTHING)
  })

  it('takes two equal points as one', () => {
    const clean = strokeRibbon([stroke(0, 0, 100, 0, 100, 50)], 2, 0)
    expect(strokeRibbon([stroke(0, 0, 0, 0, 100, 0, 100, 0, 100, 0, 100, 50, 100, 50)], 2, 0)).toEqual(clean)
    expect(strokeRibbon([stroke(3, 4, 3, 4, 3, 4)], 2, 0)).toEqual(NOTHING)
  })

  it('reads whole points alone: a last number without its pair is not a point', () => {
    expect(strokeRibbon([stroke(0, 0, 100, 0, 7)], 2, 0)).toEqual(strokeRibbon([stroke(0, 0, 100, 0)], 2, 0))
  })

  it('draws 65,536 pieces at the most and counts the rest, in the strokes that follow too', () => {
    const long = new Float64Array(70_001 * 2)
    for (let i = 0; i <= 70_000; i++) {
      long[i * 2] = i
      long[i * 2 + 1] = i % 2
    }
    const ribbon = strokeRibbon([long, stroke(0, 9, 5, 9, 5, 9, 10, 9)], 0.5, 0)
    expect(RIBBON_PIECES).toBe(65_536)
    expect(ribbon.indices).toHaveLength(65_536 * 6)
    expect(ribbon.positions).toHaveLength(65_536 * 12)
    expect(ribbon.left).toBe(70_000 - 65_536 + 2)
  })

  it.each([
    ['a point that is not a number', [stroke(0, 0, Number.NaN, 0, 100, 0)], 2, 0],
    ['a point without end', [stroke(0, 0, 50, Infinity)], 2, 0],
    ['two points without end at one place', [stroke(Infinity, 0, Infinity, 0)], 2, 0],
    ['a point further than a ribbon can say', [stroke(0, 0, 1e300, 0)], 2, 0],
    ['a width further than a ribbon can say', [stroke(0, 0, 100, 0)], 1e300, 0],
    ['a height that is not a number', [stroke(0, 0, 100, 0)], 2, Number.NaN],
    ['a height without end', [stroke(0, 0, 100, 0)], 2, -Infinity],
  ])('lets no number out that is not finite: %s makes the whole ribbon nothing', (_, strokes, width, y) => {
    expect(strokeRibbon([stroke(0, 50, 100, 50), ...strokes], width, y)).toEqual(NOTHING)
  })

  it('reckons two points that are nearer than a length can say as one, and divides by nothing', () => {
    const ribbon = strokeRibbon([stroke(0, 0, 1e-200, 0, 100, 0)], 2, 0)
    expect(ribbon).toEqual(strokeRibbon([stroke(0, 0, 100, 0)], 2, 0))
  })
})

describe('two ribbons joined into one', () => {
  const first = strokeRibbon([stroke(0, 0, 10, 0, 10, 10)], 2, 5)
  const second = strokeRibbon([stroke(40, 0, 50, 0), stroke(40, 8, 50, 8)], 1, 5)
  /** A straight ribbon of so many pieces. */
  const long = (pieces: number): StrokeRibbon => strokeRibbon([Float64Array.from({ length: (pieces + 1) * 2 }, (_, at) => (at % 2 === 0 ? at : 0))], 1, 0)

  it('holds the pieces of the first and then those of the second, to the number, with nothing left', () => {
    const joined = joinRibbons(first, second)
    expect([first.indices.length / 6, second.indices.length / 6, joined.indices.length / 6]).toEqual([2, 2, 4])
    expect([...joined.positions]).toEqual([...first.positions, ...second.positions])
    expect([...joined.indices.subarray(0, 12)]).toEqual([...first.indices])
    expect([...joined.indices.subarray(12)]).toEqual([...second.indices].map((corner) => corner + 8))
    expect(joined.left).toBe(0)
  })

  it('leaves both as they were, and a ribbon joined with an empty one is the same numbers', () => {
    const before = [[...first.positions], [...first.indices]]
    const empty = strokeRibbon([], 2, 5)
    expect(joinRibbons(first, empty)).toEqual(first)
    expect(joinRibbons(empty, first)).toEqual(first)
    expect([[...first.positions], [...first.indices]]).toEqual(before)
  })

  it('draws 65,536 pieces at the most: the second gives the pieces that there is room for, and the rest are counted with what both had left', () => {
    const [most, more] = [long(RIBBON_PIECES - 3), long(10)]
    const joined = joinRibbons(most, more)
    expect(joined.indices.length / 6).toBe(RIBBON_PIECES)
    expect(joined.positions.length).toBe(RIBBON_PIECES * 12)
    expect(joined.left).toBe(7)
    expect(joinRibbons({ ...most, left: 5 }, { ...more, left: 2 }).left).toBe(14)
    expect(joined.indices.subarray(joined.indices.length - 18).reduce((a, b) => Math.max(a, b))).toBe(RIBBON_PIECES * 4 - 1)
    expect(joinRibbons(long(RIBBON_PIECES), more)).toEqual({ ...long(RIBBON_PIECES), left: 10 })
  })
})
