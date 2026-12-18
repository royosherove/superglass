import { describe, expect, it, vi } from 'vitest'
import { SANKEY_LIMITS } from '../model/sankey'
import type { Vec3 } from '../model/types'
import { THIN_ROOM, bandBetween, bandBowHeld, bandMiddle, bandOutline, bandPieces, bandPoint, thinBandBow } from './sankeyBand'
import type { Band, BandMiddle } from './sankeyBand'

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

/** A small generator of numbers that is the same every time (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Many numbers as one figure of sixteen letters: every bit of every number counts, and -0 is not 0. */
function figureOf(numbers: number[]): string {
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (const byte of new Uint8Array(new Float64Array(numbers).buffer)) {
    first = Math.imul(first ^ byte, 0x01000193)
    second = Math.imul(second + byte, 0x85ebca6b) ^ (second >>> 13)
  }
  return [first, second].map((half) => (half >>> 0).toString(16).padStart(8, '0')).join('')
}

/** What a straight band answers at five places of its way: its measures, its line and its two edges. */
function answersOf(band: Band): number[] {
  const answers = [band.middle.length, band.middle.turn, band.width, band.simple ? 1 : 0]
  for (const share of [0, 0.13, 0.5, 0.77, 1]) {
    const on = band.middle.pointAt(share)
    const tangent = band.middle.tangentAt(share)
    const heading = band.middle.headingAt(share)
    const minus = bandPoint(band, share, -1)
    const plus = bandPoint(band, share, 1)
    answers.push(on.x, on.y, on.z, tangent.x, tangent.y, tangent.z, heading.x, heading.z, minus.x, minus.y, minus.z, plus.x, plus.y, plus.z)
  }
  return answers
}

/** Bands as drawings hold them and past that: with the flow and against it, level and between two heights, with no fall, no run and no width. */
function sampledEnds(count: number): { from: Vec3; to: Vec3; width: number }[] {
  const random = seeded(20261218)
  const within = (least: number, most: number) => least + (most - least) * random()
  const seldom = (share: number) => random() < share
  return Array.from({ length: count }, () => {
    const from = at(Math.round(within(-2000, 2000)), within(-800, 800), seldom(0.5) ? 0 : within(0, 300))
    const run = seldom(0.02) ? 0 : within(8, 600) * (seldom(0.15) ? -1 : 1)
    const fall = seldom(0.1) ? 0 : within(-600, 600)
    const to = at(from.x + run, from.z + fall, seldom(0.5) ? from.y : within(0, 300))
    return { from, to, width: seldom(0.03) ? 0 : within(0.5, 300) }
  })
}

/** The figure of the 2,000 sampled bands, straight. */
const STRAIGHT = '084f30710550fb78'

describe('a straight band, to the last bit', () => {
  it('answers 2,000 sampled bands with the same numbers, as one figure', () => {
    const answers = sampledEnds(2000).flatMap(({ from, to, width }) => answersOf(bandBetween(from, to, width)))
    expect(answers).toHaveLength(2000 * 74)
    expect(answers.every((answer) => !Number.isNaN(answer))).toBe(true)
    expect(figureOf(answers)).toBe(STRAIGHT)
  })

  it.each([
    ['nought', 0],
    ['nought below nought', -0],
    ['no number', NaN],
    ['a number without end', Infinity],
    ['a number without end below nought', -Infinity],
  ])('is what a band with a bend of %s is, to the same figure', (_, bow) => {
    const bands = sampledEnds(2000).map(({ from, to, width }) => bandBetween(from, to, width, bow))
    expect(bands.every((band) => Object.is(band.bow, 0))).toBe(true)
    expect(figureOf(bands.flatMap(answersOf))).toBe(STRAIGHT)
  })
})

/** The share of its way at which a line stands at `x` along the flow: a line goes one way along the flow, bent or not. */
function shareAlong(middle: BandMiddle, x: number): number {
  const ahead = middle.to.x < middle.from.x ? -1 : 1
  let low = 0
  let high = 1
  for (let round = 0; round < 60; round++) {
    const half = (low + high) / 2
    if ((middle.pointAt(half).x - x) * ahead < 0) low = half
    else high = half
  }
  return (low + high) / 2
}

/** Pairs of ends as a drawing has them: level and with a fall, with the flow and back against it, on one height and between two. */
const ENDS: [string, Vec3, Vec3][] = [
  ['level', at(40, 100), at(340, 100)],
  ['with a fall', at(40, 100), at(340, 260)],
  ['with a steep fall', at(0, 0), at(140, -240)],
  ['back in its ring', at(400, 80), at(120, 200)],
  ['between two layers', at(0, 10, 120), at(260, 170, 0)],
]

/** Far past any bend that a band takes: asking for it answers the largest. */
const FAR = 1e9

/** The largest bend of a band 100 wide, and of one 10 wide, over a level run of 204. */
const SHORT_AND_WIDE = 29.2612
const SHORT_AND_THIN = 292.6125

/** How far apart the places lie at which an edge is laid to measure the width against it: a hair against the thinnest band. */
const FINE = 0.1

/** How often `work` has a length measured: the line of a band has it measured a fixed number of times when it is made, and once for each heading. */
function measuresOf(work: () => unknown): number {
  const measured = vi.spyOn(Math, 'hypot')
  work()
  const times = measured.mock.calls.length
  measured.mockRestore()
  return times
}

describe('the line of a bent band', () => {
  it.each(ENDS)('%s: halfway along its run it lies the bend across from the straight line, at the same height', (_, from, to) => {
    const straight = bandMiddle(from, to)
    const halfway = (from.x + to.x) / 2
    const was = straight.pointAt(shareAlong(straight, halfway))
    for (const bow of [40, -40, 7.5, -130]) {
      const bent = bandMiddle(from, to, bow)
      const now = bent.pointAt(shareAlong(bent, halfway))
      expect(now.z - was.z).toBeCloseTo(bow, 6)
      expect(now.y).toBeCloseTo(was.y, 6)
    }
  })

  it('between two ends at one place across, the middle of its way lies the bend from the straight line', () => {
    for (const bow of [25, -25]) expect(bandMiddle(at(40, 100), at(340, 100), bow).pointAt(0.5)).toEqual({ x: 190, y: 0, z: 100 + bow })
  })

  it.each(ENDS)('%s: begins and ends on its two points to the last digit, and leaves and lands level', (_, from, to) => {
    const ahead = to.x < from.x ? -1 : 1
    for (const bow of [60, -60]) {
      const bent = bandMiddle(from, to, bow)
      expect(bent.pointAt(0)).toEqual(from)
      expect(bent.pointAt(1)).toEqual(to)
      for (const end of [0, 1]) {
        expect(bent.headingAt(end).x).toBe(ahead)
        expect(bent.headingAt(end).z).toBeCloseTo(0, 12)
        expect(bent.tangentAt(end).y).toBeCloseTo(0, 12)
      }
    }
  })

  it.each(ENDS)('%s: goes one way along the flow, and has at every place along it the height of the straight line there', (_, from, to) => {
    const straight = bandMiddle(from, to)
    const bent = bandMiddle(from, to, 90)
    const ahead = to.x < from.x ? -1 : 1
    const line = shares(200).map((share) => bent.pointAt(share))
    for (let i = 1; i < line.length; i++) expect((line[i].x - line[i - 1].x) * ahead).toBeGreaterThan(0)
    for (const on of line) expect(on.y).toBeCloseTo(straight.pointAt(shareAlong(straight, on.x)).y, 6)
  })

  it('answers as a route does: even shares are even steps of its way, and the tangent has the length 1', () => {
    const bent = bandMiddle(at(0, 10, 120), at(260, 170, 0), 70)
    const line = shares(200).map((share) => bent.pointAt(share))
    const steps = line.slice(1).map((on, i) => Math.hypot(on.x - line[i].x, on.z - line[i].z))
    const whole = steps.reduce((sum, step) => sum + step, 0)
    expect(whole / bent.length).toBeGreaterThan(0.999)
    expect(whole / bent.length).toBeLessThan(1.001)
    for (const step of steps) {
      expect(step / (bent.length / 200)).toBeGreaterThan(0.99)
      expect(step / (bent.length / 200)).toBeLessThan(1.01)
    }
    for (const share of shares(20)) {
      const tangent = bent.tangentAt(share)
      const heading = bent.headingAt(share)
      expect(Math.hypot(tangent.x, tangent.y, tangent.z)).toBeCloseTo(1, 12)
      expect(Math.hypot(heading.x, heading.z)).toBeCloseTo(1, 12)
    }
  })

  it('says its tightest turn as the line itself shows it', () => {
    for (const [, from, to] of ENDS) {
      for (const bow of [30, -80]) {
        const band = bandBetween(from, to, 0, bow)
        expect(1 / band.middle.turn).toBeLessThanOrEqual(tightestRadius(band) * 1.001)
        expect(1 / band.middle.turn).toBeGreaterThan(tightestRadius(band) * 0.97)
      }
    }
  })
})

describe('a bent band', () => {
  it('keeps its width along its whole way with every bend up to the largest, measured across the line at 50 places', () => {
    let bent = 0
    for (const [, from, to] of ENDS) {
      for (const width of [6, 30, 80]) {
        for (const side of [1, -1]) {
          const largest = bandBowHeld(from, to, width, side * FAR)
          if (largest === 0) continue
          for (const part of [0.25, 0.5, 0.75, 1]) {
            const band = bandBetween(from, to, width, largest * part)
            expect(band).toMatchObject({ bow: largest * part, simple: false, width })
            const other = edge(band, 1, Math.ceil(band.middle.length / FINE))
            for (const share of shares(50)) {
              const minus = bandPoint(band, share, -1)
              const plus = bandPoint(band, share, 1)
              expect(Math.hypot(plus.x - minus.x, plus.z - minus.z)).toBeCloseTo(width, 9)
              expect(Math.abs(awayFrom(other, minus) - width)).toBeLessThan(width / 500)
            }
            bent++
          }
        }
      }
    }
    expect(bent).toBeGreaterThanOrEqual(80)
  })

  it('never folds with the largest bend: each side goes on the way the line goes', () => {
    for (const [, from, to] of ENDS) {
      for (const side of [1, -1]) {
        const band = bandBetween(from, to, 60, bandBowHeld(from, to, 60, side * FAR))
        for (const across of [-1, 1]) {
          const points = edge(band, across, 4000)
          for (let i = 1; i < points.length; i++) {
            const heading = band.middle.headingAt((i - 0.5) / 4000)
            expect((points[i].x - points[i - 1].x) * heading.x + (points[i].z - points[i - 1].z) * heading.z).toBeGreaterThanOrEqual(-1e-9)
          }
        }
      }
    }
  })

  it('takes every bend from nought to the largest as it is set', () => {
    for (const [, from, to] of ENDS) {
      for (const width of [6, 30, 80, 150]) {
        for (const side of [1, -1]) {
          const largest = bandBowHeld(from, to, width, side * FAR)
          for (const part of shares(40)) expect(bandBetween(from, to, width, largest * part).bow).toBe(largest * part || 0)
        }
      }
    }
  })

  it.each(ENDS)('%s: past the largest bend the answer is the largest, and the band of that is bent; a hair past it the band is the straight one', (_, from, to) => {
    const largest = bandBowHeld(from, to, 40, FAR)
    expect(largest).toBeGreaterThan(1)
    expect(bandBowHeld(from, to, 40, largest / 2)).toBe(largest / 2)
    expect(bandBowHeld(from, to, 40, largest * 3)).toBeCloseTo(largest, 5)
    expect(bandBetween(from, to, 40, largest).bow).toBe(largest)
    const past = bandBetween(from, to, 40, largest + 0.001)
    expect(past.bow).toBe(0)
    expect(answersOf(past)).toEqual(answersOf(bandBetween(from, to, 40)))
  })

  it('bends toward +z above nought and toward -z below, whichever way it runs, and keeps its sides', () => {
    const [from, to] = [at(400, 80), at(120, 200)]
    for (const bow of [30, -30]) {
      const band = bandBetween(from, to, 20, bow)
      expect(band.bow).toBe(bow)
      expect(Math.sign(band.middle.pointAt(0.5).z - bandMiddle(from, to).pointAt(0.5).z)).toBe(Math.sign(bow))
      expect(bandPoint(band, 0, 1)).toEqual({ x: 400, y: 0, z: 90 })
      expect(bandPoint(band, 1, -1)).toEqual({ x: 120, y: 0, z: 190 })
    }
  })

  it('from above, a bent band between two layers is the same outline as a level one with that bend', () => {
    const level = bandOutline(bandBetween(at(0, 10, 0), at(260, 170, 0), 30, 45))
    const stepped = bandOutline(bandBetween(at(0, 10, 120), at(260, 170, 0), 30, 45))
    const fromAbove = (points: Vec3[]) => points.map(({ x, z }) => ({ x, z }))
    expect(fromAbove(stepped.minus)).toEqual(fromAbove(level.minus))
    expect(fromAbove(stepped.plus)).toEqual(fromAbove(level.plus))
    expect(stepped.minus[0].y).toBe(120)
    expect(stepped.minus[stepped.minus.length - 1].y).toBe(0)
  })

  it('a wide band on a short run bends little, a thin one on the same run far', () => {
    expect(bandBowHeld(at(0, 0), at(204, 0), 100, FAR)).toBeCloseTo(SHORT_AND_WIDE, 3)
    expect(bandBowHeld(at(0, 0), at(204, 0), 100, -FAR)).toBeCloseTo(-SHORT_AND_WIDE, 3)
    expect(bandBowHeld(at(0, 0), at(204, 0), 10, FAR)).toBeCloseTo(SHORT_AND_THIN, 3)
  })

  it('a band that is drawn the simple way takes no bend', () => {
    expect(bandBowHeld(at(0, 0, 50), at(100, 200, 10), 120, 50)).toBe(0)
    expect(bandBetween(at(0, 0, 50), at(100, 200, 10), 120, 50)).toMatchObject({ bow: 0, simple: true })
  })

  it('a bend that is no number, or without end, is nought; one far past the largest is not taken, and asking answers the largest', () => {
    const [from, to] = [at(40, 100), at(340, 260)]
    for (const bow of [NaN, Infinity, -Infinity]) {
      expect(bandBowHeld(from, to, 30, bow)).toBe(0)
      expect(answersOf(bandBetween(from, to, 30, bow))).toEqual(answersOf(bandBetween(from, to, 30)))
    }
    expect(answersOf(bandBetween(from, to, 30, FAR))).toEqual(answersOf(bandBetween(from, to, 30)))
    const largest = bandBowHeld(from, to, 30, FAR)
    expect(largest).toBeGreaterThan(1)
    expect(largest).toBeLessThan(340)
    expect(everyNumber(edge(bandBetween(from, to, 30, largest), 1, 200))).toBe(true)
  })

  it('a band of no width bends as far as the longest frame reaches and no farther, every point a number', () => {
    const band = bandBetween(at(40, 100), at(340, 260), 0, FAR)
    expect(band.bow).toBe(SANKEY_LIMITS.frameMost)
    expect(bandBowHeld(at(40, 100), at(340, 260), 0, -FAR)).toBe(-SANKEY_LIMITS.frameMost)
    expect(everyNumber([...edge(band, -1, 200), ...edge(band, 1, 200)])).toBe(true)
    expect(Number.isFinite(band.middle.length)).toBe(true)
  })

  it('a bend smaller than a hundredth is none: the band is the straight one to the last bit, measured once', () => {
    const [from, to] = [at(40, 100), at(340, 260)]
    const least = SANKEY_LIMITS.bowLeast
    const straight = bandBetween(from, to, 30)
    for (const bow of [Number.MIN_VALUE, -Number.MIN_VALUE, 1e-9, least / 2, -least / 2]) {
      const band = bandBetween(from, to, 30, bow)
      expect(band.bow).toBe(0)
      expect(answersOf(band)).toEqual(answersOf(straight))
      expect(bandMiddle(from, to, bow).pointAt(0.5)).toEqual(straight.middle.pointAt(0.5))
      expect(bandBowHeld(from, to, 30, bow)).toBe(0)
    }
    expect(measuresOf(() => bandBetween(from, to, 30, least / 2))).toBe(measuresOf(() => bandBetween(from, to, 30)))
    expect([bandBetween(from, to, 30, least).bow, bandBetween(from, to, 30, -least).bow]).toEqual([least, -least])
  })

  it('where the largest bend that keeps the width is smaller than a hundredth, asking answers nought', () => {
    const [from, to] = [at(0, 0), at(140, 240)]
    const hair = (2 / bandMiddle(from, to).turn) * (1 - 1e-7)
    expect(bandBetween(from, to, hair).simple).toBe(false)
    expect(bandBetween(from, to, hair, 5).bow).toBe(0)
    expect([bandBowHeld(from, to, hair, 5), bandBowHeld(from, to, hair, -5)]).toEqual([0, 0])
  })

  it('a band drawn as a line takes a bend where a band as wide as the line with its outline keeps its width with it, else none', () => {
    const [from, to] = [at(40, 100), at(340, 260)]
    const most = bandBowHeld(from, to, THIN_ROOM, FAR)
    expect(most).toBeGreaterThan(1)
    expect([most, -most, most * 1.001, -most * 1.001, NaN, 0.005].map((bow) => thinBandBow(from, to, bow))).toEqual([most, -most, 0, 0, 0, 0])
    expect(thinBandBow(from, to)).toBe(0)
    expect(bandBetween(from, to, THIN_ROOM / 7, most).bow).toBe(most)
    expect(measuresOf(() => thinBandBow(from, to, 0.005))).toBe(0)
    expect(measuresOf(() => thinBandBow(from, to, most))).toBe(measuresOf(() => bandBetween(from, to, 30)))
  })

  it('is measured once when it is made, as a straight band is; the largest bend is looked for only where it is asked', () => {
    const [from, to] = [at(40, 100), at(340, 260)]
    const straight = measuresOf(() => bandBetween(from, to, 30))
    expect(straight).toBeGreaterThan(0)
    expect(measuresOf(() => bandBetween(from, to, 30, 25))).toBe(straight)
    expect(measuresOf(() => bandBetween(from, to, 30, FAR))).toBe(straight * 2)
    const band = bandBetween(from, to, 30, 25)
    expect(band.bow).toBe(25)
    expect(measuresOf(() => bandOutline(band))).toBe((bandPieces(band.middle.length) + 1) * 2)
    expect(measuresOf(() => bandBowHeld(from, to, 30, FAR))).toBeGreaterThan(straight * 10)
  })
})
