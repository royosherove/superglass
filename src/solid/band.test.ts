import { describe, expect, it } from 'vitest'
import { pointInRing, ringArea } from '../art/flatten'
import type { Point, Ring } from '../art/flatten'
import { bandOf } from './band'
import type { Pen } from './band'

/** The band that a line with a width paints: its ends, its corners, its holes, and what a line that crosses itself comes to. */

const line = (...points: Array<[number, number]>): Ring => ({ points: points.map(([x, y]) => ({ x, y })), closed: false })
const loop = (...points: Array<[number, number]>): Ring => ({ ...line(...points), closed: true })
const pen = (more: Partial<Pen> = {}): Pen => ({ width: 4, cap: 'butt', join: 'miter', tolerance: 0.02, ...more })

function band(lines: Ring[], more: Partial<Pen> = {}): Point[][] {
  const rings = bandOf(lines, pen(more), { left: 1e7 })
  if (!rings) throw new Error('no band')
  return rings
}
const area = (rings: Point[][]): number => rings.reduce((sum, ring) => sum + ringArea(ring), 0)
const reach = (rings: Point[][]): number[] => {
  const [x, y] = [rings.flat().map((p) => p.x), rings.flat().map((p) => p.y)]
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map((n) => Math.round(n * 100) / 100)
}
const has = (rings: Point[][], x: number, y: number): boolean => rings.filter((ring) => pointInRing(ring, { x, y })).length % 2 === 1

describe('the ends of a line', () => {
  const straight = line([10, 20], [30, 20])

  it.each([
    ['cut off', 'butt', [10, 18, 30, 22], 80],
    ['a square', 'square', [8, 18, 32, 22], 96],
    ['round', 'round', [8, 18, 32, 22], 80 + Math.PI * 4],
  ] as const)('are %s', (_what, cap, box, size) => {
    const rings = band([straight], { cap })
    expect(rings).toHaveLength(1)
    expect(reach(rings)).toEqual(box)
    expect(area(rings)).toBeCloseTo(size, 0)
  })

  it.each([['round', Math.PI * 4], ['square', 16]] as const)('of a line of no length are a %s spot, and nothing where they are cut off', (cap, size) => {
    expect(area(band([line([5, 5], [5, 5])], { cap }))).toBeCloseTo(size, 0)
    expect(band([line([5, 5], [5, 5])])).toEqual([])
  })
})

describe('the corners of a line', () => {
  const bend = line([0, 0], [20, 0], [20, 20])
  // Both arms reach to the corner itself; the square outside it is what the corner adds.
  const arms = 2 * 80 - 4

  it.each([
    ['pointed', 'miter', 4],
    ['cut off', 'bevel', 2],
    ['round', 'round', Math.PI],
  ] as const)('are %s', (_what, join, size) => {
    expect(area(band([bend], { join }))).toBeCloseTo(arms + size, 1)
  })

  it('are cut off where a point would reach further than four half widths, as SVG does', () => {
    const sharp = line([0, 0], [40, 0], [0, 6])
    expect(reach(band([sharp]))[2]).toBeLessThan(43)
    expect(reach(band([sharp], { join: 'round' }))[2]).toBeCloseTo(42, 1)
  })

  it('go round the end of a line that turns right back', () => {
    expect(reach(band([line([0, 0], [20, 0], [5, 0])], { join: 'round' }))).toEqual([0, -2, 22, 2])
  })
})

describe('a line that closes', () => {
  it('has the hole that it runs round', () => {
    const rings = band([loop([0, 0], [20, 0], [20, 20], [0, 20])])
    expect(rings.map((ring) => Math.round(ringArea(ring))).sort((a, b) => a - b)).toEqual([-256, 576])
  })

  it('is full where it is no wider than its own width, whichever way it runs', () => {
    const round = Array.from({ length: 48 }, (_, i): [number, number] => [9 + 1.5 * Math.cos((i / 24) * Math.PI), 9 + 1.5 * Math.sin((i / 24) * Math.PI)])
    for (const ring of [round, [...round].reverse()]) {
      const rings = band([loop(...ring)])
      expect(rings).toHaveLength(1)
      expect(area(rings)).toBeCloseTo(Math.PI * 3.5 ** 2, 0)
    }
  })
})

describe('lines that cross', () => {
  it('are one outline, painted once where they meet', () => {
    const rings = band([line([0, 10], [20, 10]), line([10, 0], [10, 20])])
    expect(rings).toHaveLength(1)
    expect(area(rings)).toBeCloseTo(80 + 80 - 16, 1)
  })

  it('leave the holes that they shut in', () => {
    const rings = band([line([0, 0], [40, 40], [40, 0], [0, 40])], { width: 2 })
    expect([has(rings, 20, 20), has(rings, 35, 20), has(rings, 5, 20)]).toEqual([true, false, false])
    expect(rings.filter((ring) => ringArea(ring) < 0)).toHaveLength(1)
  })

  it('paint every place that is nearer to them than half their width, and no other', () => {
    let seed = 11
    const next = (most: number): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * most
    const from = (p: Point, a: Point, b: Point): number => {
      const [dx, dy] = [b.x - a.x, b.y - a.y]
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y)
    }
    let asked = 0
    for (let round = 0; round < 120; round++) {
      // Every other line has its corners on a coarse grid, so that stretches lie on one another and corners meet.
      const at = (): number => (round % 2 ? next(100) : Math.round(next(10)) * 10)
      const points = Array.from({ length: 3 + (round % 7) }, () => ({ x: at(), y: at() }))
      const closed = round % 3 === 0
      const width = [2, 9, 24][round % 3]
      const rings = band([{ points, closed }], { width, cap: 'round', join: 'round' })
      const walked = closed ? [...points, points[0]] : points
      for (let i = 0; i < 40; i++) {
        const p = { x: next(120) - 10, y: next(120) - 10 }
        const near = Math.min(...walked.slice(1).map((b, k) => from(p, walked[k], b)))
        if (Math.abs(near - width / 2) < 0.1) continue
        asked++
        expect([round, p, has(rings, p.x, p.y)]).toEqual([round, p, near < width / 2])
      }
    }
    expect(asked).toBeGreaterThan(4000)
  })
})

describe('what a line may take', () => {
  const scribble = (count: number): Ring => line(...Array.from({ length: count }, (_, i): [number, number] => [(i * 37) % 101, (i * 53) % 97]))

  it('draws on the work by the square of its edges', () => {
    const drawn = (count: number): number => {
      const work = { left: 1e7 }
      bandOf([line(...Array.from({ length: count }, (_, i): [number, number] => [i * 9, i % 2 ? 9 : 0]))], pen({ width: 1 }), work)
      return 1e7 - work.left
    }
    expect(drawn(200)).toBeGreaterThan(3 * drawn(100))
  })

  it('has no band where it crosses itself thousands of times, or where the work is drawn', () => {
    const work = { left: 1e7 }
    expect(bandOf([scribble(400)], pen({ width: 1 }), work)).toBeNull()
    expect(1e7 - work.left).toBeLessThan(200_000)
    expect(bandOf([scribble(20)], pen(), { left: 5 })).toBeNull()
  })
})
