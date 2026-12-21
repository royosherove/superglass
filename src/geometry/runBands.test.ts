import { ShapeUtils, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'
import { RUN_LIMITS, colourAt, runAcross } from '../art/run'
import type { Run } from '../art/run'
import type { Vec2 } from '../model/types'
import { runBands } from './runBands'
import type { RunTop } from './runBands'

interface Top {
  points: Vec2[]
  faces: number[][]
}

/** The triangles of regions (an outer ring and its holes each) as the stage's triangulator gives them, in one top. */
function topOf(regions: Array<{ outer: Vec2[]; holes: Vec2[][] }>): Top {
  const top: Top = { points: [], faces: [] }
  for (const { outer, holes } of regions) {
    const first = top.points.length
    const ring = (points: Vec2[]) => points.map((p) => new Vector2(p.x, p.z))
    for (const face of ShapeUtils.triangulateShape(ring(outer), holes.map(ring))) top.faces.push(face.map((corner) => first + corner))
    top.points.push(...outer, ...holes.flat())
  }
  return top
}

const corner = (x: number, z: number): Vec2 => ({ x, z })
/** A plate 90 by 40 with a hole that is no square. */
const PLATE = { outer: [corner(-45, -20), corner(45, -20), corner(45, 20), corner(-45, 20)], holes: [[corner(-10, -8), corner(6, -8), corner(6, 9), corner(-10, 9)]] }
/** A small island beside the plate. */
const ISLAND = { outer: [corner(60, -5), corner(75, 0), corner(62, 12)], holes: [] }

/** A slanted run that the plate reaches past at both ends, with two stops that stand on no band line. */
const SLANTED: Run = {
  kind: 'linear',
  x1: -30,
  y1: -6,
  x2: 27,
  y2: 10,
  stops: [
    { offset: 0, color: '#113355' },
    { offset: 0.23, color: '#e8a317' },
    { offset: 0.61, color: '#2e8b57' },
    { offset: 1, color: '#f4f1de' },
  ],
}
/** As many stops as a run may hold, all inside the run and none on a band line. */
const EIGHT: Run = {
  ...SLANTED,
  stops: [0.05, 0.13, 0.21, 0.29, 0.37, 0.55, 0.71, 0.93].map((offset, k) => ({ offset, color: k % 2 ? '#c0392b' : '#f7dc6f' })),
}
/** Two stops on one place: the colour changes at once. */
const SHARP: Run = {
  ...SLANTED,
  stops: [
    { offset: 0, color: '#0b3d91' },
    { offset: 0.4, color: '#0b3d91' },
    { offset: 0.4, color: '#ffb000' },
    { offset: 1, color: '#ffb000' },
  ],
}

function placeIn(run: Run): (p: Vec2) => number {
  const across = runAcross(run)
  if (!across) throw new Error('the run is one colour')
  return (p) => across.along(p.x, p.z)
}

function cutTop(top: Top, run: Run): RunTop {
  const cut = runBands(top.points, top.faces, run, Infinity)
  if (!cut) throw new Error('the top was not cut')
  return cut
}

/** The places along the run of the corners that the cuts made, each once, first to last. */
function cutsMade(top: Top, cut: RunTop, run: Run): number[] {
  const places = cut.points.slice(top.points.length).map(placeIn(run))
  return [...new Set(places.map((place) => Math.round(place * 1e7) / 1e7))].sort((a, b) => a - b)
}

function area(points: readonly Vec2[], faces: ReadonlyArray<readonly number[]>): number {
  return faces.reduce((sum, [a, b, c]) => sum + Math.abs(turn(points[a], points[b], points[c])) / 2, 0)
}

function turn(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
}

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))

describe('the top of a slab whose colour runs, cut along lines of one colour', () => {
  const top = topOf([PLATE, ISLAND])
  const cut = cutTop(top, SLANTED)
  const place = placeIn(SLANTED)

  it('is cut at both ends of the run, at every stop and between the bands', () => {
    const bandLines = Array.from({ length: RUN_LIMITS.bands - 1 }, (_, k) => (k + 1) / RUN_LIMITS.bands)
    const wanted = [0, 0.23, 0.61, 1, ...bandLines].sort((a, b) => a - b)
    const made = cutsMade(top, cut, SLANTED)
    expect(made).toHaveLength(wanted.length)
    made.forEach((at, k) => expect(at).toBeCloseTo(wanted[k], 6))
  })

  it('leaves no triangle across a cut: its three corners lie between two cuts that are neighbours', () => {
    const made = cutsMade(top, cut, SLANTED)
    expect(cut.faces.length).toBeGreaterThan(top.faces.length)
    for (const face of cut.faces) {
      const places = face.map((k) => place(cut.points[k]))
      const from = Math.min(...places)
      const to = Math.max(...places)
      expect(made.filter((at) => at > from + 1e-6 && at < to - 1e-6)).toEqual([])
      // Within the run a triangle is no wider than a band.
      if (from > -1e-6 && to < 1 + 1e-6) expect(to - from).toBeLessThanOrEqual(1 / RUN_LIMITS.bands + 1e-6)
    }
  })

  it('gives each corner the colour of the run at its place', () => {
    cut.points.forEach((p, k) => {
      const wanted = channels(colourAt(SLANTED, p.x, p.z))
      // A corner of the top bears that colour to the digit; one that a cut made may differ by the rounding of its place.
      if (k < top.points.length) expect(cut.colors[k]).toBe(colourAt(SLANTED, p.x, p.z))
      else channels(cut.colors[k]).forEach((channel, at) => expect(Math.abs(channel - wanted[at])).toBeLessThanOrEqual(1))
    })
    expect(new Set(cut.colors).size).toBeGreaterThan(RUN_LIMITS.bands)
  })

  it('keeps the corners of the top under their numbers, the way each triangle turns, and the area to a millionth', () => {
    expect(cut.points.slice(0, top.points.length)).toEqual(top.points)
    const way = Math.sign(turn(top.points[top.faces[0][0]], top.points[top.faces[0][1]], top.points[top.faces[0][2]]))
    for (const [a, b, c] of top.faces) expect(Math.sign(turn(top.points[a], top.points[b], top.points[c]))).toBe(way)
    for (const [a, b, c] of cut.faces) expect(turn(cut.points[a], cut.points[b], cut.points[c]) * way).toBeGreaterThanOrEqual(0)
    const before = area(top.points, top.faces)
    expect(before).toBeCloseTo(90 * 40 - 16 * 17 + area(ISLAND.outer, [[0, 1, 2]]), 9)
    expect(Math.abs(area(cut.points, cut.faces) - before)).toBeLessThan(before / 1e6)
    // The other way round, a triangle keeps its way too.
    const flipped = cutTop({ points: top.points, faces: top.faces.map(([a, b, c]) => [a, c, b]) }, SLANTED)
    for (const [a, b, c] of flipped.faces) expect(turn(flipped.points[a], flipped.points[b], flipped.points[c]) * way).toBeLessThanOrEqual(0)
    expect(Math.abs(area(flipped.points, flipped.faces) - before)).toBeLessThan(before / 1e6)
  })

  it('cuts a side that two triangles share once for both: no corner stands twice', () => {
    const spots = cut.points.map((p) => `${p.x.toFixed(7)} ${p.z.toFixed(7)}`)
    expect(new Set(spots).size).toBe(spots.length)
  })

  it('makes no more triangles of one than twice the cuts and one', () => {
    for (const run of [SLANTED, EIGHT, SHARP]) {
      expect(cutTop(top, run).faces.length).toBeLessThanOrEqual((2 * RUN_LIMITS.cuts + 1) * top.faces.length)
    }
  })
})

describe('the cuts of a top at the most', () => {
  const top = topOf([PLATE])

  it('are as many as a top may have where eight stops stand off the band lines, and every stop is among them', () => {
    const made = cutsMade(top, cutTop(top, EIGHT), EIGHT)
    expect(made).toHaveLength(RUN_LIMITS.cuts)
    for (const at of [0, 1, ...EIGHT.stops.map((stop) => stop.offset)]) expect(made.some((cut) => Math.abs(cut - at) < 1e-6)).toBe(true)
  })

  it('count two stops on one place once, and every corner on that cut bears one colour', () => {
    const cut = cutTop(top, SHARP)
    const made = cutsMade(top, cut, SHARP)
    expect(made).toHaveLength(RUN_LIMITS.bands + 2)
    const place = placeIn(SHARP)
    const there = cut.colors.filter((_, k) => Math.abs(place(cut.points[k]) - 0.4) < 1e-6)
    expect(there.length).toBeGreaterThan(2)
    expect(new Set(there).size).toBe(1)
    expect(['#0b3d91', '#ffb000']).toContain(there[0])
  })
})

describe('a top that is not cut', () => {
  it('is handed on triangle for triangle where no cut crosses it', () => {
    // A top that lies within one band of the run.
    const small = topOf([{ outer: [corner(-28, -6), corner(-27, -6), corner(-27, -5)], holes: [] }])
    const cut = cutTop(small, SLANTED)
    expect(cut.points).toEqual(small.points)
    expect(cut.faces).toEqual(small.faces)
    expect(cut.colors).toEqual(small.points.map((p) => colourAt(SLANTED, p.x, p.z)))
  })

  it('is one colour where the run is no line with a length, or a number is none', () => {
    const top = topOf([PLATE])
    expect(runBands(top.points, top.faces, { ...SLANTED, x2: SLANTED.x1, y2: SLANTED.y1 }, Infinity)).toBeNull()
    expect(runBands(top.points, top.faces, { kind: 'radial', cx: 0, cy: 0, r: 30, stops: SLANTED.stops }, Infinity)).toBeNull()
    expect(runBands([corner(Number.NaN, 0), ...top.points.slice(1)], top.faces, SLANTED, Infinity)).toBeNull()
  })
})

describe('a top that may have so many triangles and no more', () => {
  /** A run whose band lines stand on whole numbers, under a top whose corners stand on whole numbers too. */
  const ON_LINES: Run = { ...SLANTED, x1: 0, y1: 0, x2: 12, y2: 0 }
  const onLines = topOf([{ outer: [corner(-3, 0), corner(15, 0), corner(15, 6), corner(6, 9), corner(-3, 6)], holes: [] }])

  it.each([
    ['a slanted run', topOf([PLATE, ISLAND]), SLANTED],
    ['eight stops', topOf([PLATE, ISLAND]), EIGHT],
    ['two stops on one place', topOf([PLATE, ISLAND]), SHARP],
    ['corners on the cuts', onLines, ON_LINES],
  ])('is cut where its triangles after the cut are as many, and is one colour where they are one more: %s', (_, top, run) => {
    const made = cutTop(top, run).faces.length
    expect(made).toBeGreaterThan(top.faces.length)
    expect(runBands(top.points, top.faces, run, made)?.faces).toHaveLength(made)
    expect(runBands(top.points, top.faces, run, made - 1)).toBeNull()
  })
})

describe('a run far shorter than its top', () => {
  const top = topOf([PLATE])
  /** Along the plate, which is 90 long: a twentieth of a unit, under a thousandth of the plate. */
  const HAIR: Run = { ...SLANTED, x1: 3, y1: 0, x2: 3.05, y2: 0 }
  /** A tenth of a unit: over a thousandth of the plate. */
  const SHORT: Run = { ...HAIR, x2: 3.1 }

  it('is cut at its two ends alone where it is under a thousandth of the reach of the top along it', () => {
    const cut = cutTop(top, HAIR)
    const made = cutsMade(top, cut, HAIR)
    expect(made).toHaveLength(2)
    expect(made[0]).toBeCloseTo(0, 6)
    expect(made[1]).toBeCloseTo(1, 6)
    expect(area(cut.points, cut.faces)).toBeCloseTo(area(top.points, top.faces), 6)
    const place = placeIn(HAIR)
    const [first, last] = [SLANTED.stops[0].color, SLANTED.stops[3].color]
    expect(cut.colors.filter((_, k) => place(cut.points[k]) < -1e-6).every((colour) => colour === first)).toBe(true)
    expect(cut.colors.filter((_, k) => place(cut.points[k]) > 1 + 1e-6).every((colour) => colour === last)).toBe(true)
  })

  it('is cut at its ends, its stops and between its bands where it is over a thousandth of that reach', () => {
    expect(cutsMade(top, cutTop(top, SHORT), SHORT)).toHaveLength(SLANTED.stops.length + RUN_LIMITS.bands - 1)
  })
})
