import { describe, expect, it } from 'vitest'
import { bodyOutlines } from '../geometry/shapes3d'
import type { Vec2 } from '../model/types'
import { CUBIC, FREEHAND, freehandLine, freehandSides } from './line'
import { freehandLoop } from './loop'
import { freehandOutline, freehandRing, freehandStroke, OUTLINE_RINGS } from './outline'
import { chance, seedOf } from './seed'

const BOX: Vec2[] = [
  { x: -80, z: -40 },
  { x: 80, z: -40 },
  { x: 80, z: 40 },
  { x: -80, z: 40 },
]

/** A ring of `count` points round a circle of this radius, without a sine: a square's sides cut evenly and pushed out to the circle. */
function round(count: number, radius: number): Vec2[] {
  const out: Vec2[] = []
  const side = count / 4
  const corners = [BOX[0]!, BOX[1]!, BOX[2]!, BOX[3]!].map((p) => ({ x: Math.sign(p.x), z: Math.sign(p.z) }))
  for (let c = 0; c < 4; c++) {
    const from = corners[c]!
    const to = corners[(c + 1) % 4]!
    for (let k = 0; k < side; k++) {
      const x = from.x + ((to.x - from.x) * k) / side
      const z = from.z + ((to.z - from.z) * k) / side
      const length = Math.sqrt(x * x + z * z)
      out.push({ x: (x / length) * radius, z: (z / length) * radius })
    }
  }
  return out
}

const cubics = (line: Float64Array): number => line.length / CUBIC

describe('the door of a ring', () => {
  it('draws a ring of a few points side by side: a cubic a side and a pass, the first pass first', () => {
    const one = freehandRing('a', BOX, 1)
    const two = freehandRing('a', BOX, 2)
    expect(cubics(one)).toBe(4)
    expect(cubics(two)).toBe(8)
    expect([...two.subarray(0, one.length)]).toEqual([...one])
    const sides: number[] = []
    freehandSides('a', BOX, 2, 1, sides)
    expect([...two]).toEqual(sides)
  })

  it('chooses sides or a loop by the one number of the table', () => {
    const most = round(FREEHAND.sides, 60)
    expect(most).toHaveLength(FREEHAND.sides)
    expect(cubics(freehandRing('a', most, 1))).toBe(FREEHAND.sides)

    const more = round(FREEHAND.sides + 4, 60)
    const loop = freehandRing('a', more, 1)
    const wanted: number[] = []
    freehandLoop(more, chance(seedOf('a|1')), false, 1, wanted)
    expect(wanted.length).toBeGreaterThan(0)
    expect([...loop]).toEqual(wanted)
    // A loop is one stroke: each cubic begins where the one before ended.
    for (let k = 1; k < cubics(loop); k++) {
      expect(loop[k * CUBIC]).toBe(loop[k * CUBIC - 2])
      expect(loop[k * CUBIC + 1]).toBe(loop[k * CUBIC - 1])
    }
  })

  it('gives the second pass of a loop its own numbers, after the first', () => {
    const ring = round(40, 90)
    const one = freehandRing('shape', ring, 1)
    const two = freehandRing('shape', ring, 2)
    const second: number[] = []
    freehandLoop(ring, chance(seedOf('shape|2')), true, 1, second)
    expect([...two.subarray(0, one.length)]).toEqual([...one])
    expect([...two.subarray(one.length)]).toEqual(second)
  })

  it('reads a ring that names its first point again at its end as the ring without it', () => {
    expect([...freehandRing('a', [...BOX, { ...BOX[0]! }], 2)]).toEqual([...freehandRing('a', BOX, 2)])
    const closed = [...round(FREEHAND.sides, 60)]
    expect(cubics(freehandRing('a', [...closed, { ...closed[0]! }], 1))).toBe(FREEHAND.sides)
  })

  it('is the same line for the same text and another line for another', () => {
    expect([...freehandRing('a', BOX, 2)]).toEqual([...freehandRing('a', BOX, 2)])
    expect([...freehandRing('b', BOX, 2)]).not.toEqual([...freehandRing('a', BOX, 2)])
  })

  it('keeps every point of a side within the push and the bow of the clean ring, and a calm pen nearer', () => {
    const off = (line: Float64Array): number => {
      let most = 0
      for (let k = 0; k < line.length; k += 2) {
        const x = Math.abs(line[k]!)
        const z = Math.abs(line[k + 1]!)
        // How far a point stands from the border of the box, inside or outside it.
        const outside = Math.sqrt(Math.max(0, x - 80) ** 2 + Math.max(0, z - 40) ** 2)
        const inside = x <= 80 && z <= 40 ? Math.min(80 - x, 40 - z) : 0
        most = Math.max(most, outside, inside)
      }
      return most
    }
    let whole = 0
    let calm = 0
    for (let seed = 0; seed < 200; seed++) {
      whole = Math.max(whole, off(freehandRing(`s${seed}`, BOX, 2)))
      calm = Math.max(calm, off(freehandRing(`s${seed}`, BOX, 2, 0.5)))
    }
    // A side wanders by the push and bows by the bow at the most; a calm pen halves the push, not the bow.
    expect(whole).toBeLessThanOrEqual(FREEHAND.amp + FREEHAND.bowMost)
    expect(whole).toBeGreaterThan(0.5)
    expect(calm).toBeLessThanOrEqual(FREEHAND.amp / 2 + FREEHAND.bowMost)
    expect(calm).toBeLessThan(whole)
  })

  it('draws nothing where the ring is no ring or the calm is no number', () => {
    expect(freehandRing('a', BOX.slice(0, 2), 2)).toHaveLength(0)
    expect(freehandRing('a', [...BOX.slice(0, 3), { x: Number.NaN, z: 0 }], 2)).toHaveLength(0)
    expect(freehandRing('a', BOX, 2, Number.NaN)).toHaveLength(0)
    expect(freehandRing('a', BOX, 2, -1)).toHaveLength(0)
    expect([...freehandRing('a', BOX, 2, 7)]).toEqual([...freehandRing('a', BOX, 2, 1)])
  })
})

describe('the outline of a shape', () => {
  const inner: Vec2[] = BOX.map((p) => ({ x: p.x / 2, z: p.z / 2 }))

  it('seeds a side by the shape, its ring and its place, and a loop by the shape, its ring and the pass', () => {
    const sides: number[] = []
    freehandSides('n1|side|0', BOX, 1, 1, sides)
    expect([...freehandOutline('n1', [BOX], 1)]).toEqual(sides)

    const ring = bodyOutlines('ellipse', 160, 80)[0]!
    expect(ring.length).toBeGreaterThan(FREEHAND.sides)
    const first: number[] = []
    const second: number[] = []
    freehandLoop(ring, chance(seedOf('n1|loop|0|1')), false, 1, first)
    freehandLoop(ring, chance(seedOf('n1|loop|0|2')), true, 1, second)
    expect([...freehandOutline('n1', [ring], 2)]).toEqual([...first, ...second])
  })

  it('lays the first pass of every ring before the second pass of any', () => {
    const one = freehandOutline('n1', [BOX, inner], 1)
    const two = freehandOutline('n1', [BOX, inner], 2)
    expect(cubics(one)).toBe(8)
    expect(cubics(two)).toBe(16)
    expect([...two.subarray(0, one.length)]).toEqual([...one])
    // The second ring keeps its line whatever stands before it.
    const alone: number[] = []
    freehandSides('n1|side|1', inner, 1, 1, alone)
    expect([...one.subarray(4 * CUBIC)]).toEqual(alone)
  })

  it('costs a cubic a side and a pass for a box, and a bounded count for every body the app has', () => {
    expect(cubics(freehandOutline('n1', [BOX], 2))).toBe(8)
    for (const kind of ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud'] as const) {
      for (const [width, depth] of [[40, 40], [160, 80], [2000, 900]] as const) {
        const rings = bodyOutlines(kind, width, depth)
        const line = freehandOutline('n1', rings, 2)
        expect(cubics(line), `${kind} ${width} by ${depth}`).toBeGreaterThan(0)
        expect(cubics(line), `${kind} ${width} by ${depth}`).toBeLessThanOrEqual(rings.length * 2 * 50)
        expect(line.every((n) => Number.isFinite(n))).toBe(true)
      }
    }
  })

  it('draws nothing, so that the shape is drawn exact, over its bound of rings or where one ring is no ring', () => {
    const many = Array.from({ length: OUTLINE_RINGS + 1 }, () => BOX)
    expect(freehandOutline('n1', many.slice(0, OUTLINE_RINGS), 1).length).toBeGreaterThan(0)
    expect(freehandOutline('n1', many, 1)).toHaveLength(0)
    expect(freehandOutline('n1', [], 2)).toHaveLength(0)
    expect(freehandOutline('n1', [BOX, BOX.slice(0, 2)], 2)).toHaveLength(0)
  })
})

describe('a free stroke', () => {
  it('is one pass of the line by its own text, and does not run past its ends', () => {
    const wanted: number[] = []
    freehandLine(chance(seedOf('a|3')), 0, 0, 60, 20, { passes: 1, calm: 0.5 }, wanted)
    const stroke = freehandStroke('a|3', 0, 0, 60, 20, 0.5)
    expect([...stroke]).toEqual(wanted)
    expect(cubics(stroke)).toBe(1)
    const past: number[] = []
    freehandLine(chance(seedOf('a|3')), 0, 0, 60, 20, { passes: 1, calm: 0.5, over: true }, past)
    expect(past).not.toEqual(wanted)
  })

  it('draws nothing for a stroke of no length or a number that is no number', () => {
    expect(freehandStroke('a', 5, 5, 5, 5)).toHaveLength(0)
    expect(freehandStroke('a', 0, 0, Number.NaN, 5)).toHaveLength(0)
  })
})
