import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../model/types'
import { calmOfBox, FREEHAND, freehandLine, freehandSides, type LineLook } from './line'
import { chance, seedOf, type Next } from './seed'

const LENGTHS = [1, 2, 5, 12, 19.2, 50, 160, 161, 350, 1_000, 10_000, 100_000]
/** Unit directions, none along an axis but the first: 3-4-5 and 5-12-13 triangles, so a length stays exact enough to read back. */
const SLANTS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.6, 0.8],
  [-0.8, 0.6],
  [-5 / 13, -12 / 13],
]

/** A generator that counts what is taken from it. */
function counting(text: string): { next: Next; taken: () => number } {
  const real = chance(seedOf(text))
  let taken = 0
  return {
    next: () => {
      taken += 1
      return real()
    },
    taken: () => taken,
  }
}

/** The cubics of one line from the origin, `length` long along a slant. */
function lineOf(text: string, length: number, look: LineLook, slant: readonly [number, number] = SLANTS[0]): number[] {
  const out: number[] = []
  freehandLine(chance(seedOf(text)), 0, 0, slant[0] * length, slant[1] * length, look, out)
  return out
}

/** Point `at` (0 to 3) of cubic `cubic`, as how far it lies along the line from A to B and how far across it. */
function placed(out: readonly number[], cubic: number, at: number, a: Vec2, b: Vec2): { along: number; across: number } {
  const length = Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2)
  const ux = (b.x - a.x) / length
  const uz = (b.z - a.z) / length
  const x = out[cubic * 8 + at * 2] - a.x
  const z = out[cubic * 8 + at * 2 + 1] - a.z
  return { along: x * ux + z * uz, across: -x * uz + z * ux }
}

/** How far a point placed so lies from the clean line, which ends at its two ends. */
function awayFromLine(point: { along: number; across: number }, length: number): number {
  const past = point.along < 0 ? -point.along : point.along > length ? point.along - length : 0
  return Math.sqrt(past * past + point.across * point.across)
}

/** The push of a line of a length, as the table says it. */
function pushOf(length: number): number {
  const gain = length <= FREEHAND.full ? 1 : Math.max(FREEHAND.gainLeast, Math.sqrt(FREEHAND.full / length))
  return Math.min(FREEHAND.amp, length * FREEHAND.ampShare) * gain
}

const ORIGIN: Vec2 = { x: 0, z: 0 }
const BOX: readonly Vec2[] = [
  { x: -60, z: -40 },
  { x: 60, z: -40 },
  { x: 60, z: 40 },
  { x: -60, z: 40 },
]

describe('a line by hand', () => {
  it('takes 9 numbers for one pass and 17 for two, whatever its length', () => {
    for (const length of LENGTHS) {
      for (const over of [false, true]) {
        const one = counting('n1|side|0|0')
        freehandLine(one.next, 0, 0, length, 0, { passes: 1, over }, [])
        expect(one.taken(), `one pass, ${length} long`).toBe(9)
        const two = counting('n1|side|0|0')
        freehandLine(two.next, 0, 0, length, 0, { passes: 2, over }, [])
        expect(two.taken(), `two passes, ${length} long`).toBe(17)
      }
    }
  })

  it('appends one cubic of 8 numbers a pass to what is there', () => {
    const out = [7]
    freehandLine(chance(1), 0, 0, 100, 0, { passes: 1 }, out)
    expect(out).toHaveLength(9)
    freehandLine(chance(1), 0, 0, 100, 0, { passes: 2 }, out)
    expect(out).toHaveLength(25)
    expect(out[0]).toBe(7)
    expect(out.every(Number.isFinite)).toBe(true)
  })

  it('is the same line every time it is drawn, and another line for another text', () => {
    const look: LineLook = { passes: 2, over: true }
    expect(lineOf('n1|side|0|0', 240, look)).toEqual(lineOf('n1|side|0|0', 240, look))
    expect(lineOf('n1|side|0|1', 240, look)).not.toEqual(lineOf('n1|side|0|0', 240, look))
  })

  it('draws as its first pass of two the line of one pass', () => {
    for (const length of LENGTHS) {
      const two = lineOf('n1|side|0|2', length, { passes: 2, over: true }, SLANTS[1])
      expect(two.slice(0, 8)).toEqual(lineOf('n1|side|0|2', length, { passes: 1, over: true }, SLANTS[1]))
      expect(two.slice(8)).not.toEqual(two.slice(0, 8))
    }
  })

  it('keeps its controls within 0.08 of 0.35 and of 0.70 of the way', () => {
    for (let seed = 0; seed < 300; seed++) {
      const out = lineOf(`n${seed}|side|0|0`, 400, { passes: 2 })
      for (const cubic of [0, 1]) {
        FREEHAND.at.forEach((share, control) => {
          const along = placed(out, cubic, control + 1, ORIGIN, { x: 400, z: 0 }).along / 400
          expect(Math.abs(along - share)).toBeLessThanOrEqual(FREEHAND.atWithin + 1e-9)
        })
      }
    }
  })

  it('bows to one side by 0.016 of its length and never by more than 2.56, the push of the pen', () => {
    expect(FREEHAND.bowMost).toBe(FREEHAND.amp)
    for (const [length, bow] of [
      [100, 1.6],
      [350, 2.56],
      [100_000, 2.56],
    ]) {
      const out = lineOf('n1|side|0|0', length, { passes: 2, calm: 0 })
      const across = [1, 2, 5, 6].map((at) => placed(out, at >> 2, at & 3, ORIGIN, { x: length, z: 0 }).across)
      for (const value of across) expect(Math.abs(value)).toBeCloseTo(bow, 9)
      expect(new Set(across.map(Math.sign)).size).toBe(1)
    }
    const sides = new Set(Array.from({ length: 40 }, (_, seed) => Math.sign(placed(lineOf(`n${seed}|side|0|0`, 100, { passes: 1, calm: 0 }), 0, 1, ORIGIN, { x: 100, z: 0 }).across)))
    expect(sides).toEqual(new Set([1, -1]))
  })

  it('pushes its second pass as far as the first, by numbers of its own', () => {
    let first = 0
    let second = 0
    for (let seed = 0; seed < 400; seed++) {
      const out = lineOf(`n${seed}|side|0|0`, 100, { passes: 2 })
      const bow = placed(lineOf(`n${seed}|side|0|0`, 100, { passes: 1, calm: 0 }), 0, 1, ORIGIN, { x: 100, z: 0 }).across
      first = Math.max(first, Math.abs(placed(out, 0, 1, ORIGIN, { x: 100, z: 0 }).across - bow))
      second = Math.max(second, Math.abs(placed(out, 1, 1, ORIGIN, { x: 100, z: 0 }).across - bow))
    }
    expect(first).toBeLessThanOrEqual(FREEHAND.amp)
    expect(first).toBeGreaterThan(FREEHAND.amp * 0.95)
    expect(second).toBeLessThanOrEqual(FREEHAND.amp)
    expect(second).toBeGreaterThan(FREEHAND.amp * 0.95)
    const both = lineOf('n1|side|0|0', 100, { passes: 2 })
    expect(placed(both, 1, 1, ORIGIN, { x: 100, z: 0 }).across).not.toBeCloseTo(placed(both, 0, 1, ORIGIN, { x: 100, z: 0 }).across, 3)
  })

  it('pushes a short line by a twelfth of its length at the most, and a long one less than a line of 160', () => {
    for (const length of LENGTHS) {
      const push = pushOf(length)
      for (let seed = 0; seed < 100; seed++) {
        const bow = placed(lineOf(`n${seed}|edge|1`, length, { passes: 1, calm: 0 }), 0, 1, ORIGIN, { x: length, z: 0 }).across
        const out = lineOf(`n${seed}|edge|1`, length, { passes: 1 })
        expect(Math.abs(placed(out, 0, 1, ORIGIN, { x: length, z: 0 }).across - bow)).toBeLessThanOrEqual(push + 1e-6)
        expect(Math.abs(placed(out, 0, 0, ORIGIN, { x: length, z: 0 }).across)).toBeLessThanOrEqual(push / 2 + 1e-6)
      }
    }
    expect(pushOf(6)).toBeCloseTo(0.5, 12)
    expect(pushOf(640)).toBeCloseTo(1.28, 12)
    expect(pushOf(100_000)).toBeCloseTo(FREEHAND.amp * FREEHAND.gainLeast, 12)
  })

  it('has no control point further than 5.2 from the clean line, its bow and its push together, for lengths from 1 to 100,000', () => {
    let furthest = 0
    for (const length of LENGTHS) {
      for (const slant of SLANTS) {
        const b = { x: slant[0] * length, z: slant[1] * length }
        for (let seed = 0; seed < 150; seed++) {
          const out = lineOf(`n${seed}|side|0|1`, length, { passes: 2, over: true }, slant)
          for (let at = 0; at < 8; at++) furthest = Math.max(furthest, awayFromLine(placed(out, at >> 2, at & 3, ORIGIN, b), length))
        }
      }
    }
    expect(furthest).toBeLessThanOrEqual(5.2)
    expect(furthest).toBeGreaterThan(3)
  })

  it('starts and ends beside its two ends where it is a free stroke', () => {
    for (const length of LENGTHS) {
      const out = lineOf('n1|head|end|a', length, { passes: 2 }, SLANTS[2])
      const b = { x: SLANTS[2][0] * length, z: SLANTS[2][1] * length }
      for (const cubic of [0, 1]) {
        expect(Math.abs(placed(out, cubic, 0, ORIGIN, b).along)).toBeLessThan(1e-6)
        expect(Math.abs(placed(out, cubic, 3, ORIGIN, b).along - length)).toBeLessThan(1e-6)
      }
    }
  })

  it('takes the same numbers as a free stroke and as a side: but for the run past the ends they are one line', () => {
    const free = lineOf('n1|side|0|0', 200, { passes: 2 })
    const side = lineOf('n1|side|0|0', 200, { passes: 2, over: true })
    for (const cubic of [0, 1]) {
      for (const control of [1, 2]) expect(side.slice(cubic * 8 + control * 2, cubic * 8 + control * 2 + 2)).toEqual(free.slice(cubic * 8 + control * 2, cubic * 8 + control * 2 + 2))
      for (const end of [0, 3]) expect(placed(side, cubic, end, ORIGIN, { x: 200, z: 0 }).across).toBeCloseTo(placed(free, cubic, end, ORIGIN, { x: 200, z: 0 }).across, 12)
    }
  })

  it('holds the calm from 0 to 1', () => {
    expect(lineOf('n1|side|0|0', 200, { passes: 2, calm: 7 })).toEqual(lineOf('n1|side|0|0', 200, { passes: 2 }))
    expect(lineOf('n1|side|0|0', 200, { passes: 2, calm: -3 })).toEqual(lineOf('n1|side|0|0', 200, { passes: 2, calm: 0 }))
    const half = lineOf('n1|side|0|0', 200, { passes: 1, calm: 0.5, over: true })
    const whole = lineOf('n1|side|0|0', 200, { passes: 1, over: true })
    expect(placed(half, 0, 0, ORIGIN, { x: 200, z: 0 }).along).toBeCloseTo(placed(whole, 0, 0, ORIGIN, { x: 200, z: 0 }).along / 2, 12)
  })

  it('appends nothing and takes no number for a length of nought or a number that is not finite', () => {
    const bad: readonly (readonly [number, number, number, number, number?])[] = [
      [5, 5, 5, 5],
      [0, 0, 1e-200, 0],
      [Number.NaN, 0, 10, 0],
      [0, 0, 10, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, 0, Number.NEGATIVE_INFINITY, 0],
      [-1e308, 0, 1e308, 0],
      [0, 0, 1e200, 1e200],
      [0, 0, 10, 0, Number.NaN],
    ]
    for (const [ax, az, bx, bz, calm] of bad) {
      const out: number[] = []
      const dice = counting('n1|side|0|0')
      freehandLine(dice.next, ax, az, bx, bz, { passes: 2, calm, over: true }, out)
      expect(out).toEqual([])
      expect(dice.taken()).toBe(0)
    }
  })
})

describe('the sides of a ring by hand', () => {
  it('are one cubic a side for one pass and two for two', () => {
    const one: number[] = []
    freehandSides('n1|side|0', BOX, 1, 1, one)
    expect(one).toHaveLength(4 * 8)
    const two: number[] = [1, 2]
    freehandSides('n1|side|0', BOX, 2, 1, two)
    expect(two).toHaveLength(2 + 8 * 8)
    expect(two.slice(0, 2)).toEqual([1, 2])
  })

  it('draws each side by the generator of its own number, from its point to the next and from the last to the first', () => {
    const out: number[] = []
    freehandSides('n1|side|0', BOX, 1, 1, out)
    BOX.forEach((a, k) => {
      const b = BOX[(k + 1) % BOX.length]
      const side: number[] = []
      freehandLine(chance(seedOf(`n1|side|0|${k}`)), a.x, a.z, b.x, b.z, { passes: 1, over: true }, side)
      expect(out.slice(k * 8, k * 8 + 8)).toEqual(side)
    })
  })

  it('appends the first pass of every side, then the second pass of every side', () => {
    const one: number[] = []
    const two: number[] = []
    freehandSides('n1|side|0', BOX, 1, 1, one)
    freehandSides('n1|side|0', BOX, 2, 1, two)
    expect(two.slice(0, one.length)).toEqual(one)
    BOX.forEach((a, k) => {
      const b = BOX[(k + 1) % BOX.length]
      const side: number[] = []
      freehandLine(chance(seedOf(`n1|side|0|${k}`)), a.x, a.z, b.x, b.z, { passes: 2, over: true }, side)
      expect(two.slice(one.length + k * 8, one.length + k * 8 + 8)).toEqual(side.slice(8))
    })
  })

  it('runs every side past both its corners by a tenth of its push at the least and 0.6 at the most', () => {
    for (let seed = 0; seed < 100; seed++) {
      const out: number[] = []
      freehandSides(`n${seed}|side|0`, BOX, 2, 1, out)
      for (let cubic = 0; cubic < 8; cubic++) {
        const k = cubic % 4
        const a = BOX[k]
        const b = BOX[(k + 1) % 4]
        const length = k % 2 === 0 ? 120 : 80
        const push = pushOf(length)
        const before = -placed(out, cubic, 0, a, b).along
        const after = placed(out, cubic, 3, a, b).along - length
        for (const run of [before, after]) {
          expect(run).toBeGreaterThanOrEqual(push * FREEHAND.over[0] - 1e-9)
          expect(run).toBeLessThanOrEqual(push * FREEHAND.over[1] + 1e-9)
        }
      }
    }
  })

  it('gives a ring twice as large the same side of the bow and the same shares along each line', () => {
    // 80 by 52 and 160 by 104: neither is small enough to be drawn calmer, and no side is long enough to bow by the most there is
    const once = BOX.map((p) => ({ x: (p.x * 2) / 3, z: p.z * 0.65 }))
    const twice = once.map((p) => ({ x: p.x * 2, z: p.z * 2 }))
    for (const calm of [0, 1]) {
      const small: number[] = []
      const large: number[] = []
      freehandSides('n1|side|0', once, 2, calm, small)
      freehandSides('n1|side|0', twice, 2, calm, large)
      for (let cubic = 0; cubic < 8; cubic++) {
        const k = cubic % 4
        const length = k % 2 === 0 ? 80 : 52
        for (const control of [1, 2]) {
          const s = placed(small, cubic, control, once[k], once[(k + 1) % 4])
          const l = placed(large, cubic, control, twice[k], twice[(k + 1) % 4])
          expect(l.along / (length * 2)).toBeCloseTo(s.along / length, 12)
          if (calm === 0) expect(Math.sign(l.across)).toBe(Math.sign(s.across))
          if (calm === 0) expect(l.across).toBeCloseTo(s.across * 2, 12)
        }
      }
    }
  })

  it('appends nothing for a ring of under 3 points, of more points than a ring of sides has, or with a number that is not finite', () => {
    const many = Array.from({ length: FREEHAND.sides + 1 }, (_, i) => ({ x: i * 10, z: i * i }))
    const rings: readonly (readonly Vec2[])[] = [[], [BOX[0]], [BOX[0], BOX[1]], many, [...BOX.slice(0, 3), { x: Number.NaN, z: 0 }], [...BOX.slice(0, 3), { x: 0, z: Number.POSITIVE_INFINITY }]]
    for (const ring of rings) {
      const out: number[] = []
      freehandSides('n1|side|0', ring, 2, 1, out)
      expect(out).toEqual([])
    }
    const most: number[] = []
    freehandSides('n1|side|0', many.slice(1), 1, 1, most)
    expect(most).toHaveLength(FREEHAND.sides * 8)
  })

  it('leaves out a side of no length and draws the others as they are drawn without it', () => {
    const doubled = [BOX[0], BOX[1], BOX[1], BOX[2], BOX[3]]
    const out: number[] = []
    freehandSides('n1|side|0', doubled, 1, 1, out)
    expect(out).toHaveLength(4 * 8)
    const first: number[] = []
    freehandLine(chance(seedOf('n1|side|0|0')), BOX[0].x, BOX[0].z, BOX[1].x, BOX[1].z, { passes: 1, over: true }, first)
    expect(out.slice(0, 8)).toEqual(first)
    const third: number[] = []
    freehandLine(chance(seedOf('n1|side|0|2')), BOX[1].x, BOX[1].z, BOX[2].x, BOX[2].z, { passes: 1, over: true }, third)
    expect(out.slice(8, 16)).toEqual(third)
  })
})

describe('a small shape is drawn calmer', () => {
  /** The corners of a box round the origin. */
  const boxOf = (width: number, depth: number): Vec2[] => [
    { x: -width / 2, z: -depth / 2 },
    { x: width / 2, z: -depth / 2 },
    { x: width / 2, z: depth / 2 },
    { x: -width / 2, z: depth / 2 },
  ]

  /** The most that the sides by hand of a box stand off its clean outline, both passes, each cubic read at 17 places. */
  function mostOff(text: string, width: number, depth: number): number {
    const ring = boxOf(width, depth)
    const out: number[] = []
    freehandSides(text, ring, 2, 1, out)
    let most = 0
    for (let cubic = 0; cubic < out.length / 8; cubic++) {
      const [x0, z0, x1, z1, x2, z2, x3, z3] = out.slice(cubic * 8, cubic * 8 + 8)
      for (let k = 0; k <= 16; k++) {
        const t = k / 16
        const u = 1 - t
        const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3
        const z = u * u * u * z0 + 3 * u * u * t * z1 + 3 * u * t * t * z2 + t * t * t * z3
        // off the outline of a box round the origin: inside it the nearest side, outside it the nearest side or corner
        const [dx, dz] = [Math.abs(x) - width / 2, Math.abs(z) - depth / 2]
        const off = dx <= 0 && dz <= 0 ? Math.min(-dx, -dz) : Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dz, 0) ** 2)
        most = Math.max(most, off)
      }
    }
    return most
  }

  it('keeps all of its push from a shorter side of 51.2 on, and a share of it by the shorter side below', () => {
    expect(calmOfBox(160, 64)).toBe(1)
    expect(calmOfBox(51.2, 600)).toBeCloseTo(1, 12)
    expect(calmOfBox(40, 24)).toBeCloseTo(24 / 51.2, 12)
    expect(calmOfBox(16, 16)).toBeCloseTo(16 / 51.2, 12)
    expect(calmOfBox(0, 16)).toBe(0)
  })

  it.each([
    [40, 24],
    [16, 16],
    [400, 20],
  ])('the sides of a box of %i by %i stand off it by a tenth of its shorter side at the most, over 300 seeds', (width, depth) => {
    let most = 0
    for (let seed = 0; seed < 300; seed++) most = Math.max(most, mostOff(`n${seed}|side|0`, width, depth))
    expect(most).toBeLessThanOrEqual(Math.min(width, depth) / 10)
    expect(most).toBeGreaterThan(Math.min(width, depth) / 50)
  })

  it('a box whose shorter side is 51.2 or more is drawn as before: the sides of a ring are the lines of its sides', () => {
    const ring = boxOf(160, 64)
    const out: number[] = []
    freehandSides('n1|side|0', ring, 1, 1, out)
    const side: number[] = []
    freehandLine(chance(seedOf('n1|side|0|0')), ring[0].x, ring[0].z, ring[1].x, ring[1].z, { passes: 1, over: true }, side)
    expect(out.slice(0, 8)).toEqual(side)
  })
})
