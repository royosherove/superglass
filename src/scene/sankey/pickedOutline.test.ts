import { describe, expect, it } from 'vitest'
import { settledInto } from '../../geometry/testing/sankeys'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, Vec3 } from '../../model/types'
import { bandEdges, bandsStanding, type BandEdges } from './bandAt'
import { edgesBeside, outlineArrays, PICKED_DASHES, platePlace } from './pickedOutline'
import { uneven } from './testing/thin'
import { thinBands } from './thinBands'

/** A band 40 wide that runs straight along the flow for 160, four over the ground. */
const STRAIGHT: BandEdges = {
  minus: [0, 40, 80, 120, 160].map((x) => ({ x, y: 4, z: -20 })),
  plus: [0, 40, 80, 120, 160].map((x) => ({ x, y: 4, z: 20 })),
}

/** The same band with its edges in one piece each. */
const IN_ONE: BandEdges = { minus: [STRAIGHT.minus[0], STRAIGHT.minus[4]], plus: [STRAIGHT.plus[0], STRAIGHT.plus[4]] }

/** The pieces of dashes of an outline, each by its four points. */
function piecesOf(points: Float32Array): Vec3[][] {
  const all = Array.from({ length: points.length / 3 }, (_, at) => ({ x: points[at * 3], y: points[at * 3 + 1], z: points[at * 3 + 2] }))
  return Array.from({ length: all.length / 4 }, (_, piece) => all.slice(piece * 4, piece * 4 + 4))
}

const steppedBudget = (): ArchDocument => {
  const doc = budget()
  doc.sankeys = { sk1: { ...sankeyRecord(), fall: 70 } }
  return settledInto(doc)
}

describe('the dashed outline of a picked band', () => {
  it('is dashes along both edges: ten of 10 with gaps of 6 on an edge of 160, the first at the start of the edge', () => {
    const { points, corners } = outlineArrays(IN_ONE)
    const pieces = piecesOf(points)
    expect(160 / (PICKED_DASHES.long + PICKED_DASHES.apart)).toBe(10)
    expect(pieces).toHaveLength(20)
    expect(corners).toHaveLength(20 * 6)
    const starts = pieces.slice(0, 10).map((piece) => piece[0].x)
    starts.forEach((start, nth) => expect(start).toBeCloseTo(nth * 16, 4))
    pieces.slice(0, 10).forEach((piece) => expect(piece[2].x - piece[0].x).toBeCloseTo(10, 4))
    // The first ten lie on the edge toward -z, the next ten on the edge toward +z.
    expect(pieces.slice(0, 10).every((piece) => piece.every((point) => Math.abs(point.z + 20) <= SANKEY_PICTURE.pickedOutline / 2 + 1e-6))).toBe(true)
    expect(pieces.slice(10).every((piece) => piece.every((point) => Math.abs(point.z - 20) <= SANKEY_PICTURE.pickedOutline / 2 + 1e-6))).toBe(true)
  })

  it('lays a dash that passes a point of its edge in two pieces that meet there', () => {
    // The third dash runs from 32 to 42 and the edge has a point at 40.
    const pieces = piecesOf(outlineArrays(STRAIGHT).points)
    expect(pieces).toHaveLength(24)
    expect([pieces[2][0].x, pieces[2][2].x, pieces[3][0].x, pieces[3][2].x].map((x) => Math.round(x * 1000) / 1000)).toEqual([32, 40, 40, 42])
  })

  it('is as thick as the picture says, square to its edge as seen from above', () => {
    const [first] = piecesOf(outlineArrays(IN_ONE).points)
    expect(first[1].z - first[0].z).toBeCloseTo(SANKEY_PICTURE.pickedOutline, 6)
    expect(first[1].x).toBeCloseTo(first[0].x, 6)
  })

  it('fits a whole number of dashes to an edge of any length', () => {
    const edge = (long: number): BandEdges => ({ minus: [{ x: 0, y: 0, z: 0 }, { x: long, y: 0, z: 0 }], plus: [{ x: 0, y: 0, z: 9 }, { x: long, y: 0, z: 9 }] })
    for (const long of [5, 23, 100, 333]) {
      const pieces = piecesOf(outlineArrays(edge(long)).points).slice(0, Math.max(1, Math.round(long / 16)))
      const last = pieces.at(-1)!
      // After the last dash comes one gap, in the measure of the dashes, and then the end of the edge.
      expect(long - last[2].x).toBeCloseTo(((last[2].x - last[0].x) * PICKED_DASHES.apart) / PICKED_DASHES.long, 4)
    }
  })

  it('runs down the slide of a band on a staircase: every point of a dash is as high as the edge there', () => {
    const edges = bandEdges(bandsStanding(steppedBudget()), 'e-Salary-Budget')!
    const heights = edges.minus.map((point) => point.y)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(60)
    const pieces = piecesOf(outlineArrays(edges).points)
    const ys = pieces.flat().map((point) => point.y)
    expect(Math.max(...ys)).toBeCloseTo(Math.max(...heights, ...edges.plus.map((point) => point.y)), 3)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(Math.min(...heights, ...edges.plus.map((point) => point.y)) - 1e-3)
  })

  it('runs beside a band that is drawn as a line, clear of the line', () => {
    const line = thinBands(uneven(), 'sk1').find((thin) => thin.id === 'e-Small-Hub')!
    const { minus, plus } = edgesBeside(line)
    expect(plus[0].z - minus[0].z).toBeCloseTo(SANKEY_PICTURE.thinBand + SANKEY_PICTURE.pickedOutline * 3, 4)
    expect(outlineArrays({ minus, plus }).points.length).toBeGreaterThan(0)
  })

  it('is nothing for an edge of no length', () => {
    const point = { x: 3, y: 0, z: 3 }
    expect(outlineArrays({ minus: [point, point], plus: [point, point] }).points).toHaveLength(0)
  })
})

describe('the plate with the amount of a picked band', () => {
  it('lies between the edges of a level band a third of the way along them, at the height of the band', () => {
    // Of five points of an edge the second: the middle of the way is left to the handle of the connector.
    expect(platePlace(STRAIGHT, 40)).toEqual({ x: 40, y: 4, z: 0 })
  })

  it('lies level over the highest point of the slide under it on a staircase', () => {
    const edges = bandEdges(bandsStanding(steppedBudget()), 'e-Salary-Budget')!
    const short = platePlace(edges, 10)
    const long = platePlace(edges, 120)
    expect(long.y).toBeGreaterThan(short.y)
    expect([long.x, long.z]).toEqual([short.x, short.z])
    const highest = Math.max(...[...edges.minus, ...edges.plus].filter((point) => Math.abs(point.x - long.x) <= 60).map((point) => point.y))
    expect(long.y).toBe(highest)
  })
})
