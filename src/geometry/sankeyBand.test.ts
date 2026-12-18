import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { bandBetween, bandMiddle, bandOutline, bandPieces, bandPoint } from './sankeyBand'
import type { Band } from './sankeyBand'

/** A point in space by its place along the flow, its place across it and its height. */
const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z })

const shares = (count: number): number[] => Array.from({ length: count + 1 }, (_, i) => i / count)

/** How far `point` is, seen from above, from the nearest place on the line through `line`. */
function awayFrom(line: Vec3[], point: Vec3): number {
  let least = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const span = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
    const share = span > 0 ? Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.z - a.z) * (b.z - a.z)) / span)) : 0
    least = Math.min(least, Math.hypot(point.x - a.x - share * (b.x - a.x), point.z - a.z - share * (b.z - a.z)))
  }
  return least
}

/** One edge of a band at many more places than its mesh has: the edge as it is, not as its pieces draw it. */
const edge = (band: Band, across: number, count = 2000): Vec3[] => shares(count).map((share) => bandPoint(band, share, across))

/** How thick the band is at the middle of its way: from one edge straight to the other edge. */
const thickAtTheMiddle = (band: Band): number => awayFrom(edge(band, 1), bandPoint(band, 0.5, -1))

/** The radius of the circle through three places, seen from above; without bound where they lie in a line. */
function radiusThrough(a: Vec3, b: Vec3, c: Vec3): number {
  const ab = Math.hypot(b.x - a.x, b.z - a.z)
  const bc = Math.hypot(c.x - b.x, c.z - b.z)
  const ca = Math.hypot(a.x - c.x, a.z - c.z)
  const twiceArea = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x))
  return twiceArea > 1e-12 ? (ab * bc * ca) / (2 * twiceArea) : Infinity
}

/** At how many even places a line is measured for its turn. */
const MEASURED = 600

/** The tightest turn of a band's middle line, measured on the line itself. */
function tightestRadius(band: Band): number {
  const line = shares(MEASURED).map((share) => band.middle.pointAt(share))
  let least = Infinity
  for (let i = 2; i < line.length; i++) least = Math.min(least, radiusThrough(line[i - 2], line[i - 1], line[i]))
  return least
}

const everyNumber = (points: Vec3[]): boolean => points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))

/** Runs, falls across and widths from slight to far past what a drawing holds. */
const RUNS = [20, 60, 140, 220, 400]
const FALLS = [0, 15, 90, 240, 600, -180]
const WIDTHS = [1, 12, 60, 150, 400]

function everyBand(): Band[] {
  const bands: Band[] = []
  for (const run of RUNS) for (const fall of FALLS) for (const width of WIDTHS) bands.push(bandBetween(at(40, 100), at(40 + run, 100 + fall), width))
  return bands
}

describe('the middle line of a band', () => {
  it('begins and ends on the two points it was given, to the last digit', () => {
    const from = at(0.1 + 0.2, 17.3, 1 / 3)
    const to = at(219.7, -44.9, 80.1)
    const middle = bandMiddle(from, to)
    expect(middle.pointAt(0)).toEqual(from)
    expect(middle.pointAt(1)).toEqual(to)
    expect(middle.from).toEqual(from)
    expect(middle.to).toEqual(to)
  })

  it('leaves its bar level and lands level, whatever the two heights', () => {
    const middle = bandMiddle(at(0, 0, 120), at(220, 90, 80))
    for (const share of [0, 1]) {
      const tangent = middle.tangentAt(share)
      expect(tangent.x).toBeCloseTo(1, 12)
      expect(tangent.y).toBeCloseTo(0, 12)
      expect(tangent.z).toBeCloseTo(0, 12)
    }
  })

  it('answers as a route does: even shares are even steps of its way, and the tangent has the length 1', () => {
    const middle = bandMiddle(at(0, 0, 40), at(220, 160, 0))
    const points = shares(200).map((share) => middle.pointAt(share))
    const steps = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z))
    const whole = steps.reduce((sum, step) => sum + step, 0)
    expect(whole / middle.length).toBeGreaterThan(0.999)
    expect(whole / middle.length).toBeLessThan(1.001)
    for (const step of steps) {
      expect(step / (middle.length / 200)).toBeGreaterThan(0.99)
      expect(step / (middle.length / 200)).toBeLessThan(1.01)
    }
    for (const share of shares(40)) {
      const tangent = middle.tangentAt(share)
      expect(Math.hypot(tangent.x, tangent.y, tangent.z)).toBeCloseTo(1, 12)
    }
  })

  it('heads where its next point lies', () => {
    const middle = bandMiddle(at(0, 0, 40), at(220, 160, 0))
    for (const share of [0.1, 0.35, 0.5, 0.8]) {
      const here = middle.pointAt(share)
      const next = middle.pointAt(share + 1e-4)
      const step = Math.hypot(next.x - here.x, next.y - here.y, next.z - here.z)
      const tangent = middle.tangentAt(share)
      expect((next.x - here.x) / step).toBeCloseTo(tangent.x, 3)
      expect((next.y - here.y) / step).toBeCloseTo(tangent.y, 3)
      expect((next.z - here.z) / step).toBeCloseTo(tangent.z, 3)
      const heading = middle.headingAt(share)
      expect(Math.hypot(heading.x, heading.z)).toBeCloseTo(1, 12)
      expect(heading.x * tangent.z - heading.z * tangent.x).toBeCloseTo(0, 12)
    }
  })

  it('is halfway along, halfway across and halfway up at the middle of its way', () => {
    const middle = bandMiddle(at(10, 30, 120), at(230, 190, 80)).pointAt(0.5)
    expect(middle.x).toBeCloseTo(120, 6)
    expect(middle.z).toBeCloseTo(110, 6)
    expect(middle.y).toBeCloseTo(100, 6)
  })

  it('is twice as steep at the middle of its way as a straight line between its ends: its control points stand halfway along the run', () => {
    const tangent = bandMiddle(at(0, 0), at(220, 90)).tangentAt(0.5)
    expect(tangent.z / tangent.x).toBeCloseTo((2 * 90) / 220, 9)
  })

  it('takes its height from one end to the other by the same S as its place across', () => {
    const middle = bandMiddle(at(0, 20, 120), at(220, 180, 40))
    for (const share of shares(50)) {
      const point = middle.pointAt(share)
      expect((point.y - 120) / (40 - 120)).toBeCloseTo((point.z - 20) / (180 - 20), 12)
    }
  })

  it('is a straight level line between two ends at one place across, as long as its run', () => {
    const middle = bandMiddle(at(0, 55, 7), at(220, 55, 7))
    expect(middle.length).toBeCloseTo(220, 9)
    expect(middle.turn).toBe(0)
    for (const share of shares(20)) {
      const point = middle.pointAt(share)
      expect(point.z).toBe(55)
      expect(point.y).toBe(7)
      expect(point.x).toBeCloseTo(220 * share, 1)
    }
  })

  it('runs against the flow, level at both ends, where its end lies before its start', () => {
    const middle = bandMiddle(at(300, 0), at(0, 100))
    expect(middle.tangentAt(0).x).toBeCloseTo(-1, 12)
    expect(middle.tangentAt(1).x).toBeCloseTo(-1, 12)
    expect(middle.tangentAt(0).z).toBeCloseTo(0, 12)
    expect(middle.pointAt(0.5).x).toBeCloseTo(150, 6)
  })

  it('says its tightest turn as the line itself shows it, wherever the measure is fine enough to see the turn', () => {
    let seen = 0
    for (const band of everyBand()) {
      const { turn, length } = band.middle
      const measured = tightestRadius(band)
      if (turn === 0) expect(measured).toBe(Infinity)
      if (turn === 0 || 1 / turn < (8 * length) / MEASURED) continue
      seen++
      expect(measured * turn).toBeGreaterThan(0.97)
      expect(measured * turn).toBeLessThan(1.03)
    }
    expect(seen).toBeGreaterThan(90)
  })
})

describe('the pieces of a band', () => {
  it.each([
    [0, 16],
    [100, 16],
    [128, 16],
    [129, 17],
    [220, 28],
    [384, 48],
    [385, 48],
    [10_000, 48],
    [Infinity, 48],
    [-5, 16],
    [NaN, 16],
  ])('a band %d long has %d: one for every 8 units, 16 at the least, 48 at the most', (length, pieces) => {
    expect(bandPieces(length)).toBe(pieces)
  })
})

describe('the outline of a band', () => {
  it('ends exactly on the two slots', () => {
    const from = at(0.1 + 0.2, 17.3, 28)
    const to = at(219.7, 144.9, 3)
    const outline = bandOutline(bandBetween(from, to, 37.4))
    expect(outline.minus[0]).toEqual({ x: from.x, y: 28, z: 17.3 - 37.4 / 2 })
    expect(outline.plus[0]).toEqual({ x: from.x, y: 28, z: 17.3 + 37.4 / 2 })
    expect(outline.minus.at(-1)).toEqual({ x: 219.7, y: 3, z: 144.9 - 37.4 / 2 })
    expect(outline.plus.at(-1)).toEqual({ x: 219.7, y: 3, z: 144.9 + 37.4 / 2 })
  })

  it('has a point on each side at every piece of the mesh, each the point of the band at that share', () => {
    const band = bandBetween(at(0, 0, 40), at(220, 90, 0), 30)
    const outline = bandOutline(band)
    const pieces = bandPieces(band.middle.length)
    expect(outline.minus).toHaveLength(pieces + 1)
    expect(outline.plus).toHaveLength(pieces + 1)
    for (let i = 0; i <= pieces; i++) {
      expect(outline.minus[i]).toEqual(bandPoint(band, i / pieces, -1))
      expect(outline.plus[i]).toEqual(bandPoint(band, i / pieces, 1))
    }
  })

  it.each([
    ['half as far as it runs', 300, 150],
    ['as far as it runs', 300, 300],
    ['twice as far as it runs', 300, 600],
  ])('keeps its width at the steepest point, within 1 percent, where it falls %s', (_, run, fall) => {
    const band = bandBetween(at(0, 0), at(run, fall), 40)
    expect(band.simple).toBe(false)
    const thick = thickAtTheMiddle(band)
    expect(thick / 40).toBeGreaterThan(0.99)
    expect(thick / 40).toBeLessThan(1.01)
  })

  it('is as wide as the band at every place, each side square to the line as seen from above', () => {
    const band = bandBetween(at(0, 0, 60), at(300, 200, 0), 50)
    expect(band.simple).toBe(false)
    for (const share of shares(40)) {
      const minus = bandPoint(band, share, -1)
      const plus = bandPoint(band, share, 1)
      const heading = band.middle.headingAt(share)
      expect(Math.hypot(plus.x - minus.x, plus.z - minus.z)).toBeCloseTo(50, 9)
      expect((plus.x - minus.x) * heading.x + (plus.z - minus.z) * heading.z).toBeCloseTo(0, 9)
    }
  })

  it('is drawn the simple way where the line turns tighter than half the width, and not before', () => {
    expect(bandBetween(at(0, 0), at(300, 300), 60).simple).toBe(false)
    expect(bandBetween(at(0, 0), at(300, 300), 300).simple).toBe(true)
    for (const band of everyBand()) expect(band.simple).toBe(1 / band.middle.turn < band.width / 2)
  })

  it('the simple way is the middle line moved across by half the width', () => {
    const band = bandBetween(at(0, 0, 50), at(100, 200, 10), 120)
    expect(band.simple).toBe(true)
    for (const share of shares(30)) {
      const on = band.middle.pointAt(share)
      expect(bandPoint(band, share, -1)).toEqual({ x: on.x, y: on.y, z: on.z - 60 })
      expect(bandPoint(band, share, 1)).toEqual({ x: on.x, y: on.y, z: on.z + 60 })
    }
  })

  it('never folds: each side goes on the way the line goes, in either way of drawing', () => {
    const bands = everyBand()
    expect(bands.some((band) => band.simple)).toBe(true)
    expect(bands.some((band) => !band.simple)).toBe(true)
    for (const band of bands) {
      for (const across of [-1, 1]) {
        const side = edge(band, across, 400)
        for (let i = 1; i < side.length; i++) {
          const heading = band.middle.headingAt((i - 0.5) / 400)
          const onward = (side[i].x - side[i - 1].x) * heading.x + (side[i].z - side[i - 1].z) * heading.z
          expect(onward).toBeGreaterThanOrEqual(-1e-9)
        }
      }
    }
  })

  it('goes on along its whole inner edge where its width is a hair under twice the radius of its tightest turn', () => {
    for (const run of [20, 60, 140, 220, 400]) {
      for (const fall of [15, 90, 240, 600]) {
        const hair = (2 / bandMiddle(at(0, 0), at(run, fall)).turn) * 0.9999
        const band = bandBetween(at(0, 0), at(run, fall), hair)
        expect(band.simple).toBe(false)
        for (const across of [-1, 1]) {
          const side = edge(band, across, 4000)
          for (let i = 1; i < side.length; i++) {
            const heading = band.middle.headingAt((i - 0.5) / 4000)
            expect((side[i].x - side[i - 1].x) * heading.x + (side[i].z - side[i - 1].z) * heading.z).toBeGreaterThanOrEqual(-1e-9)
          }
        }
      }
    }
  })

  it.each([
    ['of true width', 30],
    ['drawn the simple way', 260],
  ])('from above, a band %s between two heights is the same outline as a level one', (_, width) => {
    const level = bandOutline(bandBetween(at(0, 10, 0), at(180, 170, 0), width))
    const stepped = bandOutline(bandBetween(at(0, 10, 120), at(180, 170, 80), width))
    const fromAbove = (points: Vec3[]) => points.map(({ x, z }) => ({ x, z }))
    expect(fromAbove(stepped.minus)).toEqual(fromAbove(level.minus))
    expect(fromAbove(stepped.plus)).toEqual(fromAbove(level.plus))
  })

  it('a level band has every point at one height', () => {
    for (const width of [30, 260]) {
      const outline = bandOutline(bandBetween(at(0, 10, 12.7), at(180, 170, 12.7), width))
      for (const point of [...outline.minus, ...outline.plus]) expect(point.y).toBe(12.7)
    }
  })

  it('has each point at the height of the middle line there', () => {
    const band = bandBetween(at(0, 10, 120), at(180, 170, 80), 30)
    const outline = bandOutline(band)
    const pieces = outline.minus.length - 1
    for (let i = 0; i <= pieces; i++) {
      const height = band.middle.pointAt(i / pieces).y
      expect(outline.minus[i].y).toBe(height)
      expect(outline.plus[i].y).toBe(height)
    }
    expect(outline.minus[0].y).toBe(120)
    expect(outline.minus[pieces].y).toBe(80)
  })
})

describe('a point of a band', () => {
  it('at the start and at the end, at the two edges, is a corner of the slot', () => {
    for (const width of [24, 500]) {
      const band = bandBetween(at(5, 40, 9), at(205, 300, 1), width)
      expect(bandPoint(band, 0, -1)).toEqual({ x: 5, y: 9, z: 40 - width / 2 })
      expect(bandPoint(band, 0, 1)).toEqual({ x: 5, y: 9, z: 40 + width / 2 })
      expect(bandPoint(band, 1, -1)).toEqual({ x: 205, y: 1, z: 300 - width / 2 })
      expect(bandPoint(band, 1, 1)).toEqual({ x: 205, y: 1, z: 300 + width / 2 })
    }
  })

  it('in the middle of the width is the middle line, and a share of the width lies between', () => {
    const band = bandBetween(at(0, 0, 30), at(220, 90, 0), 30)
    for (const share of shares(10)) {
      expect(bandPoint(band, share, 0)).toEqual(band.middle.pointAt(share))
      const minus = bandPoint(band, share, -1)
      const quarter = bandPoint(band, share, -0.5)
      const on = bandPoint(band, share, 0)
      expect(quarter.x).toBeCloseTo((minus.x + on.x) / 2, 9)
      expect(quarter.z).toBeCloseTo((minus.z + on.z) / 2, 9)
    }
  })

  it('past the end or past an edge is the end or the edge, and a share that is no number is the start or the middle', () => {
    const band = bandBetween(at(0, 0, 30), at(220, 90, 0), 30)
    expect(bandPoint(band, -3, 9)).toEqual(bandPoint(band, 0, 1))
    expect(bandPoint(band, 1.5, -9)).toEqual(bandPoint(band, 1, -1))
    expect(bandPoint(band, NaN, NaN)).toEqual(bandPoint(band, 0, 0))
  })

  it.each([
    ['of true width', 20],
    ['drawn the simple way', 400],
  ])('keeps its side on a band %s that goes back: -1 is toward -z at both ends', (_, width) => {
    const band = bandBetween(at(300, 0), at(0, 300), width)
    expect(band.simple).toBe(width === 400)
    expect(bandPoint(band, 0, -1)).toEqual({ x: 300, y: 0, z: -width / 2 })
    expect(bandPoint(band, 1, -1)).toEqual({ x: 0, y: 0, z: 300 - width / 2 })
    expect(bandPoint(band, 0.5, -1).z).toBeLessThan(bandPoint(band, 0.5, 1).z)
  })
})

describe('a band of nought', () => {
  const noughts: [string, Vec3, Vec3, number][] = [
    ['no width', at(0, 0), at(220, 90), 0],
    ['no run', at(50, 0), at(50, 90), 30],
    ['no run and no width', at(50, 0), at(50, 90), 0],
    ['both ends at one place', at(50, 70, 4), at(50, 70, 4), 30],
    ['both ends at one place and no width', at(50, 70), at(50, 70), 0],
    ['both ends at one place, at two heights', at(50, 70, 0), at(50, 70, 80), 30],
    ['a width under nought', at(0, 0), at(220, 90), -12],
    ['a width that is no number', at(0, 0), at(220, 90), NaN],
    ['a width without bound', at(0, 0), at(220, 90), Infinity],
  ]

  it.each(noughts)('gives no not-a-number: %s', (_, from, to, width) => {
    const band = bandBetween(from, to, width)
    const outline = bandOutline(band)
    expect(Number.isFinite(band.middle.length)).toBe(true)
    expect(Number.isNaN(band.middle.turn)).toBe(false)
    expect(Number.isFinite(band.width)).toBe(true)
    expect(everyNumber([...outline.minus, ...outline.plus])).toBe(true)
    for (const share of [0, 0.3, 0.5, 1]) {
      const tangent = band.middle.tangentAt(share)
      const heading = band.middle.headingAt(share)
      expect(everyNumber([band.middle.pointAt(share), tangent, bandPoint(band, share, 0.4)])).toBe(true)
      expect(Math.hypot(tangent.x, tangent.y, tangent.z)).toBeCloseTo(1, 12)
      expect(Math.hypot(heading.x, heading.z)).toBeCloseTo(1, 12)
    }
    expect(bandPoint(band, 0, -1)).toEqual({ x: from.x, y: from.y, z: from.z - band.width / 2 })
    expect(bandPoint(band, 1, 1)).toEqual({ x: to.x, y: to.y, z: to.z + band.width / 2 })
  })

  it('a width that is no number above nought is nought, and both sides lie on the middle line', () => {
    for (const width of [0, -12, NaN, Infinity]) {
      const band = bandBetween(at(0, 0), at(220, 90), width)
      expect(band.width).toBe(0)
      expect(band.simple).toBe(false)
      const outline = bandOutline(band)
      expect(outline.minus).toEqual(outline.plus)
    }
  })

  it('a band with no run whose ends stand apart is drawn the simple way; one with both ends at one place is its slot', () => {
    expect(bandBetween(at(50, 0), at(50, 90), 30).simple).toBe(true)
    const spot = bandBetween(at(50, 70, 4), at(50, 70, 4), 30)
    expect(spot.simple).toBe(false)
    expect(spot.middle.length).toBe(0)
    expect(spot.middle.tangentAt(0.5)).toEqual({ x: 1, y: 0, z: 0 })
    const outline = bandOutline(spot)
    for (const point of outline.minus) expect(point).toEqual({ x: 50, y: 4, z: 55 })
    for (const point of outline.plus) expect(point).toEqual({ x: 50, y: 4, z: 85 })
  })
})
