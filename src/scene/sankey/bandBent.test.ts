import { describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { THIN_ROOM, bandBetween, bandBowHeld, bandOutline, type Band } from '../../geometry/sankeyBand'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { settledInto } from '../../geometry/testing/sankeys'
import { createDocument } from '../../model/defaults'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget, sankeyRecord, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import type { LineOfSight } from '../homeLoops/homeLoopAt'
import { BAND_ROOM, bandArrays, bandsDrawn, gapsDrawn, type BandDrawn } from './bandArrays'
import { bandAt, bandEdges, bandsStanding } from './bandAt'
import { edgesBeside, outlineArrays } from './pickedOutline'
import { uneven } from './testing/thin'
import { thinArrays, thinBands, thinLine, type ThinBand } from './thinBands'

/**
 * A band whose connector says a bend, as it is drawn: the mesh that both views show, the line of a band that
 * is too thin for a face, what the pointer finds and the outline of a picked band.
 */

vi.mock('../../geometry/sankeyBand', async (original) => {
  const real = await original<typeof import('../../geometry/sankeyBand')>()
  return { ...real, bandBetween: vi.fn(real.bandBetween), bandBowHeld: vi.fn(real.bandBowHeld) }
})

/** The mesh of the budget with no bend, as it was drawn before a bend was: its points and colours flat, and the points of each of its gaps on a staircase. */
const FIGURES = [42830424, 21692116, -47481161, -94043033]

/** The band from the budget to the rent: 30 of the 100. */
const RENT = 'e-Budget-Rent'
/** Farther than any band bends. */
const FAR = 1e9

/** The drawing with this bend said by one of its connectors. */
const bentBy = (doc: ArchDocument, id: ID, bow: number): ArchDocument => ({ ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], bow } } })

const drawnOf = (doc: ArchDocument, id: ID): BandDrawn => bandsDrawn(doc, 'sk1').find((band) => band.id === id)!

/** The largest bend that a band of a drawing keeps its width with. */
function largestOf(doc: ArchDocument, id: ID): number {
  const { ends, width } = drawnOf(doc, id)
  return bandBowHeld(ends!.from, ends!.to, width, FAR)
}

/** The points of the room of a band in the mesh of its Sankey: at each cut the edge toward -z, then the edge toward +z. */
function roomOf(doc: ArchDocument, id: ID): Vec3[][] {
  const bands = bandsDrawn(doc, 'sk1')
  const { points } = bandArrays(bands).arrays
  const first = bands.findIndex((band) => band.id === id) * BAND_ROOM.points * 3
  return Array.from({ length: BAND_ROOM.pieces + 1 }, (_, cut) => [0, 3].map((edge) => ({ x: points[first + cut * 6 + edge], y: points[first + cut * 6 + edge + 1], z: points[first + cut * 6 + edge + 2] })))
}

/** One number for all the numbers of a mesh: it differs where one of them does. */
function figureOf(numbers: Float32Array): number {
  let figure = 0
  numbers.forEach((value, at) => {
    figure = (figure * 31 + value * ((at % 97) + 1)) % 99_991
  })
  return Math.round(figure * 1000)
}

const apart = (one: Vec3, other: Vec3): number => Math.hypot(one.x - other.x, one.z - other.z)

/** How far a point lies, seen from above, from the nearest of many places on a line. */
function awayFrom({ middle }: Band, point: Vec3): number {
  let least = Infinity
  for (let step = 0; step <= 4000; step++) least = Math.min(least, apart(middle.pointAt(step / 4000), point))
  return least
}

/** The pointer straight over a place, as the flat view looks. */
const over = ({ x, z }: Vec3): LineOfSight => ({ ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => 7 })

describe('a band whose connector says a bend, in the mesh that both views draw', () => {
  const straight = settledInto(budget())
  const { ends, width } = drawnOf(straight, RENT)
  const largest = largestOf(straight, RENT)
  const bow = Math.floor(largest / 2)

  it('lies on the two edges of the bent band at every cut of its room, both ends on its slots, and no other band moves', () => {
    expect(bow).toBeGreaterThan(5)
    const doc = bentBy(straight, RENT, bow)
    const outline = bandOutline(bandBetween(ends!.from, ends!.to, width, bow))
    const room = roomOf(doc, RENT)
    const pieces = outline.minus.length - 1
    for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
      const [minus, plus] = [outline.minus[Math.min(cut, pieces)], outline.plus[Math.min(cut, pieces)]]
      expect(apart(room[cut][0], minus)).toBeLessThan(1e-3)
      expect(apart(room[cut][1], plus)).toBeLessThan(1e-3)
    }
    const before = roomOf(straight, RENT)
    expect([room[0], room[BAND_ROOM.pieces]]).toEqual([before[0], before[BAND_ROOM.pieces]])
    // Halfway along its run the band lies the bend across from where the straight one lies.
    const half = (ends!.from.x + ends!.to.x) / 2
    const middleAt = (cuts: Vec3[][]): number => {
      const cut = cuts.reduce((best, one) => (Math.abs((one[0].x + one[1].x) / 2 - half) < Math.abs((best[0].x + best[1].x) / 2 - half) ? one : best))
      return (cut[0].z + cut[1].z) / 2
    }
    expect(Math.abs(middleAt(room) - middleAt(before) - bow)).toBeLessThan(bow / 10)
    for (const other of Object.keys(straight.edges).filter((id) => id !== RENT)) expect(roomOf(doc, other)).toEqual(roomOf(straight, other))
  })

  it.each([1, -1, 1 / 3])('is as wide as its amount at every cut with %s of the largest bend that keeps its width', (share) => {
    const room = roomOf(bentBy(straight, RENT, largest * share), RENT)
    const line = bandBetween(ends!.from, ends!.to, width, largest * share)
    expect(line.bow).toBe(largest * share)
    for (const [minus, plus] of room) {
      expect(apart(minus, plus)).toBeCloseTo(width, 2)
      expect(awayFrom(line, minus)).toBeCloseTo(width / 2, 1)
      expect(awayFrom(line, plus)).toBeCloseTo(width / 2, 1)
    }
  })

  it.each([
    ['a hair past the largest', (most: number) => most * 1.001],
    ['a hair past the largest the other way', (most: number) => -most * 1.001],
    ['as far as a bend goes', () => 40_000],
    ['smaller than a hundredth', () => 0.005],
    ['smaller than a hundredth the other way', () => -0.005],
  ])('with a bend %s it is drawn straight, with the numbers of the band that says none: never thinner', (_what, bend) => {
    const doc = bentBy(straight, RENT, bend(largest))
    expect(bandArrays(bandsDrawn(doc, 'sk1')).arrays.points).toEqual(bandArrays(bandsDrawn(straight, 'sk1')).arrays.points)
    expect(bandEdges(bandsStanding(doc), RENT)).toEqual(bandEdges(bandsStanding(straight), RENT))
  })

  it('a drawing in which no band says a bend draws the numbers it drew before bends were drawn: flat and on a staircase', () => {
    const stairs = budget()
    stairs.sankeys = { sk1: { ...sankeyRecord(), fall: 40 } }
    const flat = bandArrays(bandsDrawn(straight, 'sk1')).arrays
    const stepped = gapsDrawn(settledInto(stairs), 'sk1').map((gap) => figureOf(bandArrays(gap.bands, undefined, gap.at).arrays.points))
    expect([figureOf(flat.points), figureOf(flat.colours), ...stepped]).toEqual(FIGURES)
  })

  it('is drawn without a search: one line is asked for the room of each band, none for a room that is drawn as it was, and the largest bend is never asked', () => {
    const doc = bentBy(bentBy(straight, RENT, bow), 'e-Salary-Budget', FAR)
    const bands = bandsDrawn(doc, 'sk1')
    vi.mocked(bandBetween).mockClear()
    vi.mocked(bandBowHeld).mockClear()
    const { arrays } = bandArrays(bands)
    expect(bandBetween).toHaveBeenCalledTimes(bands.length)
    bandArrays(bands, arrays)
    expect(bandBetween).toHaveBeenCalledTimes(bands.length)
    const standing = bandsStanding(doc)
    bandAt(standing, over(ends!.from))
    outlineArrays(bandEdges(standing, RENT)!)
    getRoutes(doc)
    const thin = bentBy(uneven(), 'e-Small-Hub', 30)
    thinArrays(thinBands(thin, 'sk1'))
    thinBands(thin, 'sk1').forEach(edgesBeside)
    bandAt(bandsStanding(thin), over(ends!.from))
    expect(bandBowHeld).not.toHaveBeenCalled()
  })

  it('is found by the pointer where it is drawn: where the bent band reaches past the straight one, and no longer where it has left', () => {
    const up = bentBy(straight, RENT, -largest)
    const halfOf = (doc: ArchDocument): Vec3[] => {
      const edges = bandEdges(bandsStanding(doc), RENT)!
      const half = Math.floor(edges.minus.length / 2)
      return [edges.minus[half], edges.plus[half]]
    }
    const [stoodTop, stoodEnd] = halfOf(straight)
    const [top, end] = halfOf(up)
    const reached = { ...top, z: top.z + 5 }
    const left = { ...stoodEnd, z: stoodEnd.z - 5 }
    expect(reached.z).toBeLessThan(stoodTop.z)
    expect(left.z).toBeGreaterThan(end.z)
    const found = (doc: ArchDocument, place: Vec3): ID | undefined => bandAt(bandsStanding(doc), over(place))?.id
    expect([found(up, reached), found(straight, reached)]).toEqual([RENT, undefined])
    expect(found(straight, left)).toBe(RENT)
    expect(found(up, left)).not.toBe(RENT)
  })

  it('the outline of a picked band runs along its bent edges', () => {
    const doc = bentBy(straight, RENT, bow)
    const line = bandBetween(ends!.from, ends!.to, width, bow)
    const { points } = outlineArrays(bandEdges(bandsStanding(doc), RENT)!)
    expect(points.length).toBeGreaterThan(0)
    for (let at = 0; at < points.length; at += 3) {
      const away = awayFrom(line, { x: points[at], y: 0, z: points[at + 2] })
      // A dash is a straight piece between two cuts of the edge and as thick as the outline: so near the edge it lies.
      expect(Math.abs(away - width / 2)).toBeLessThanOrEqual(SANKEY_PICTURE.pickedOutline / 2 + 0.5)
    }
  })
})

describe('a bent band on a staircase', () => {
  /** Three bars in three columns, each 40 lower than the one before, and a band from the first to the last over the middle one. */
  function long(): ArchDocument {
    const doc = withSankeyOf(createDocument('Long'), [['a', 'b', 10], ['b', 'c', 10], ['a', 'c', 10]])
    doc.sankeys = { sk1: { ...sankeyRecord(), fall: 40 } }
    return settledInto(doc)
  }
  const OVER = 'e-a-c'

  it('is cut where its bent line passes the column between its two bars, and its two parts meet there', () => {
    const straight = long()
    const bow = Math.floor(largestOf(straight, OVER) / 2)
    expect(bow).toBeGreaterThan(5)
    const doc = bentBy(straight, OVER, bow)
    const laid = sankeyLaid(doc, 'sk1')!
    const column = laid.sankey.at.x + laid.layout.bars.get('b')!.x
    const { ends, width } = drawnOf(doc, OVER)
    const line = bandBetween(ends!.from, ends!.to, width, bow)
    const parts = gapsDrawn(doc, 'sk1').map((gap) => ({ gap, room: gap.bands.findIndex((band) => band.id === OVER) }))
    expect(parts.map(({ room }) => room >= 0)).toEqual([true, true])
    const [first, second] = parts.map(({ gap, room }) => gap.bands[room].part!)
    expect(first.to).toBe(second.from)
    expect(line.middle.pointAt(first.to).x).toBeCloseTo(column, 3)
    const cutsOf = ({ gap, room }: (typeof parts)[number]): Vec3[] => {
      const { points } = bandArrays(gap.bands, undefined, gap.at).arrays
      return Array.from({ length: (BAND_ROOM.pieces + 1) * 2 }, (_, nth) => ({ x: points[(room * BAND_ROOM.points + nth) * 3] + gap.at.x, y: points[(room * BAND_ROOM.points + nth) * 3 + 1] + gap.at.y, z: points[(room * BAND_ROOM.points + nth) * 3 + 2] + gap.at.z }))
    }
    const [before, after] = parts.map(cutsOf)
    for (const edge of [0, 1]) {
      const [last, next] = [before[BAND_ROOM.pieces * 2 + edge], after[edge]]
      expect(Math.hypot(last.x - next.x, last.y - next.y, last.z - next.z)).toBeLessThan(1e-2)
    }
    // Every point of both parts lies half the width from the bent line, and no higher or lower than the two ends.
    for (const point of [...before, ...after]) {
      expect(awayFrom(line, point)).toBeCloseTo(width / 2, 1)
      expect(point.y).toBeLessThanOrEqual(ends!.from.y + 1e-3)
      expect(point.y).toBeGreaterThanOrEqual(ends!.to.y - 1e-3)
    }
  })
})

describe('a band drawn as a line whose connector says a bend', () => {
  const SMALL = 'e-Small-Hub'
  const straight = uneven()
  const lineOf = (doc: ArchDocument, id: ID = SMALL): ThinBand => thinBands(doc, 'sk1').find((line) => line.id === id)!
  const plain = lineOf(straight)
  const most = bandBowHeld(plain.from, plain.to, THIN_ROOM, FAR)

  it('is a bent strip as thick as a line; the pointer finds it on its bent line, and the outline of a picked one runs beside it', () => {
    const bow = Math.floor(most / 2)
    expect(bow).toBeGreaterThan(10)
    const doc = bentBy(straight, SMALL, bow)
    const line = lineOf(doc)
    const band = thinLine(line)
    expect([line.bow, band.bow, band.width]).toEqual([bow, bow, SANKEY_PICTURE.thinBand])
    expect(thinLine(line)).toBe(band)
    const others = thinBands(doc, 'sk1').filter((one) => one.id !== SMALL)
    const { points } = thinArrays([line])
    expect(points.length).toBeGreaterThan(0)
    for (let at = 0; at < points.length; at += 3) expect(awayFrom(band, { x: points[at], y: 0, z: points[at + 2] })).toBeCloseTo(SANKEY_PICTURE.thinBand / 2, 1)
    expect(thinArrays(others).points).toEqual(thinArrays(thinBands(straight, 'sk1').filter((one) => one.id !== SMALL)).points)
    const on = band.middle.pointAt(0.5)
    const was = thinLine(plain).middle.pointAt(0.5)
    expect(apart(on, was)).toBeGreaterThan(10)
    expect(bandAt(bandsStanding(doc), over(on))?.id).toBe(SMALL)
    expect(bandAt(bandsStanding(doc), over(was))?.id).not.toBe(SMALL)
    const beside = edgesBeside(line)
    for (const point of [...beside.minus, ...beside.plus]) expect(awayFrom(band, point)).toBeCloseTo(THIN_ROOM / 2, 1)
  })

  it('with a bend that a band as wide as the line with its outline cannot keep its width with, line, pointer and outline are those of the straight line', () => {
    for (const bow of [most * 1.001, -40_000, 0.005]) {
      const line = lineOf(bentBy(straight, SMALL, bow))
      expect([line.bow, thinLine(line).bow]).toEqual([bow, 0])
      expect(thinArrays([line]).points).toEqual(thinArrays([plain]).points)
      expect(edgesBeside(line)).toEqual(edgesBeside(plain))
    }
  })

  it('a band of nought is bent as a row of dots along its bent line', () => {
    const NONE = 'e-None-Hub'
    const dots = lineOf(straight, NONE)
    const bow = Math.floor(bandBowHeld(dots.from, dots.to, THIN_ROOM, FAR) / 2)
    const line = lineOf(bentBy(straight, NONE, bow), NONE)
    const { points } = thinArrays([line])
    expect([line.kind, thinLine(line).bow]).toEqual(['nought', bow])
    expect(points.length).toBeGreaterThan(0)
    for (let at = 0; at < points.length; at += 3) expect(awayFrom(thinLine(line), { x: points[at], y: 0, z: points[at + 2] })).toBeCloseTo(SANKEY_PICTURE.thinBand / 2, 1)
  })
})
