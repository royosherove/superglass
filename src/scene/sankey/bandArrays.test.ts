import { describe, expect, it } from 'vitest'
import { bandBetween, bandMiddle, bandOutline } from '../../geometry/sankeyBand'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { chain, settledInto } from '../../geometry/testing/sankeys'
import { nodeBaseY } from '../../model/geometry'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { createDocument } from '../../model/defaults'
import { budget, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { BAND_ROOM, bandArrays, bandsDrawn, gapsDrawn, paintOrder, type BandDrawn, type GapDrawn } from './bandArrays'
import { uneven } from './testing/thin'

/** The budget that the layout was checked against by hand, its bars and bands where the layout puts them. */
const settledBudget = (): ArchDocument => settledInto(budget())

/** The two points of a band's room at a piece: the edge toward -z, then the edge toward +z. */
function pairAt(points: Float32Array, room: number, piece: number): { minus: number[]; plus: number[] } {
  const first = (room * BAND_ROOM.points + piece * 2) * 3
  return { minus: [...points.subarray(first, first + 3)], plus: [...points.subarray(first + 3, first + 6)] }
}

const roomOf = (bands: readonly BandDrawn[], id: ID): number => bands.findIndex((band) => band.id === id)

/** The rooms that the corners name, in the order in which they are painted. */
const painted = (corners: Uint32Array): number[] => Array.from({ length: corners.length / BAND_ROOM.corners }, (_, nth) => Math.floor(corners[nth * BAND_ROOM.corners] / BAND_ROOM.points))

const near = (said: number[], wanted: number[]) => said.forEach((value, at) => expect(value).toBeCloseTo(wanted[at], 2))

describe('the room of a band in the mesh', () => {
  it('is 48 pieces for every band: 98 points and 288 corners', () => {
    expect(BAND_ROOM).toEqual({ pieces: SANKEY_PICTURE.mesh.most, points: 98, corners: 288 })
  })

  it('holds a band in the order made, so a band that changes moves no other', () => {
    const doc = settledBudget()
    const bands = bandsDrawn(doc, 'sk1')
    expect(bands.map((band) => band.id)).toEqual(Object.keys(doc.edges))
    const { arrays } = bandArrays(bands)
    expect(arrays.points).toHaveLength(8 * BAND_ROOM.points * 3)
    expect(arrays.colours).toHaveLength(8 * BAND_ROOM.points * 3)
    expect(arrays.corners).toHaveLength(8 * BAND_ROOM.corners)
  })

  it('a band of fewer pieces fills its room from the start and ends it with its last two points', () => {
    // 600 along, three columns: a band runs under 300, so it has fewer than 48 pieces of 8.
    const bands = bandsDrawn(settledBudget(), 'sk1')
    const { arrays } = bandArrays(bands)
    const room = roomOf(bands, 'e-Salary-Budget')
    const last = pairAt(arrays.points, room, BAND_ROOM.pieces)
    const before = pairAt(arrays.points, room, BAND_ROOM.pieces - 1)
    expect(before).toEqual(last)
    expect(pairAt(arrays.points, room, 0)).not.toEqual(last)
  })
})

describe("a band's ends are its slots", () => {
  it('on both bars, as wide as the layout says, 3 above the base of each bar', () => {
    const doc = settledBudget()
    const laid = sankeyLaid(doc, 'sk1')!
    const bands = bandsDrawn(doc, 'sk1')
    const { arrays } = bandArrays(bands)
    for (const band of laid.bands) {
      const place = laid.layout.bands.get(band.id)!
      const room = roomOf(bands, band.id)
      const from = nodeBaseY(doc, doc.nodes[band.source.nodeId]) + SANKEY_PICTURE.bandAbove
      const to = nodeBaseY(doc, doc.nodes[band.target.nodeId]) + SANKEY_PICTURE.bandAbove
      const start = pairAt(arrays.points, room, 0)
      const end = pairAt(arrays.points, room, BAND_ROOM.pieces)
      near(start.minus, [place.from.x, from, place.from.z - place.width / 2])
      near(start.plus, [place.from.x, from, place.from.z + place.width / 2])
      near(end.minus, [place.to.x, to, place.to.z - place.width / 2])
      near(end.plus, [place.to.x, to, place.to.z + place.width / 2])
    }
  })

  it('at the height of each bar on a staircase, and where the frame stands', () => {
    const doc = settledInto(chain(3, 40))
    expect(Object.values(doc.nodes).map((bar) => [bar.size.height, bar.lift])).toEqual([
      [108, 0],
      [68, 0],
      [28, 0],
    ])
    const bands = bandsDrawn(doc, 'sk1')
    const { arrays } = bandArrays(bands)
    const base = nodeBaseY(doc, doc.nodes.n2) + SANKEY_PICTURE.bandAbove
    expect(pairAt(arrays.points, 0, 0).minus[1]).toBeCloseTo(base + 80, 2)
    expect(pairAt(arrays.points, 0, BAND_ROOM.pieces).minus[1]).toBeCloseTo(base + 40, 2)
    expect(pairAt(arrays.points, 1, BAND_ROOM.pieces).plus[1]).toBeCloseTo(base, 2)
  })

  it('a band whose bar is on a layer that is not shown keeps its room and has no area', () => {
    const doc = settledBudget()
    const hidden = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    const bands = bandsDrawn(hidden, 'sk1')
    expect(bands).toHaveLength(8)
    expect(bandArrays(bands).arrays.points.every((value) => value === 0)).toBe(true)
  })

  it('a band thinner than a line, and a band of nought, keeps its room empty: it is drawn as a line', () => {
    const bands = bandsDrawn(uneven(), 'sk1')
    const { arrays } = bandArrays(bands)
    const filled = bands.map((_, room) => arrays.points.subarray(room * BAND_ROOM.points * 3, (room + 1) * BAND_ROOM.points * 3).some((value) => value !== 0))
    expect(Object.fromEntries(bands.map((band, room) => [band.id, filled[room]]))).toEqual({ 'e-Big-Hub': true, 'e-Small-Hub': false, 'e-None-Hub': false, 'e-Hub-Out': true, 'e-Hub-Drip': false })
  })
})

describe('the bands are painted widest first', () => {
  it('the budget: by their amounts, two of one amount in the order made', () => {
    const bands = bandsDrawn(settledBudget(), 'sk1')
    const order = painted(paintOrder(bands)).map((room) => bands[room].id)
    expect(order).toEqual(['e-Salary-Budget', 'e-Budget-Rent', 'e-Budget-Savings', 'e-Other-Budget', 'e-Budget-Travel', 'e-Budget-Fun', 'e-Budget-Food', 'e-Budget-Spending'])
  })
})

describe('what is written', () => {
  it('asked again with the same drawing the very same bands come back, and no room is written', () => {
    const doc = settledBudget()
    const bands = bandsDrawn(doc, 'sk1')
    expect(bandsDrawn({ ...doc, name: 'Another name' }, 'sk1')).toBe(bands)
    const first = bandArrays(bands)
    expect(first.rooms).toBe(8)
    const again = bandArrays(bandsDrawn({ ...doc }, 'sk1'), first.arrays)
    expect(again.arrays).toBe(first.arrays)
    expect(again).toMatchObject({ rooms: 0, points: false, colours: false, corners: false })
  })

  it('a bar that changes its fill writes the colours of the bands that leave it and nothing else', () => {
    const doc = settledBudget()
    const first = bandArrays(bandsDrawn(doc, 'sk1'))
    const other = doc.nodes.Other
    const recoloured = { ...doc, nodes: { ...doc.nodes, Other: { ...other, style: { ...other.style, fill: '#22aa66' } } } }
    const again = bandArrays(bandsDrawn(recoloured, 'sk1'), first.arrays)
    expect(again).toMatchObject({ rooms: 1, points: false, colours: true, corners: false })
  })

  it('a bar that stands higher writes the points of its bands and nothing else', () => {
    const doc = settledBudget()
    const first = bandArrays(bandsDrawn(doc, 'sk1'))
    const raised = { ...doc, nodes: { ...doc.nodes, Rent: { ...doc.nodes.Rent, lift: 20 } } }
    const again = bandArrays(bandsDrawn(raised, 'sk1'), first.arrays)
    expect(again).toMatchObject({ rooms: 1, points: true, colours: false, corners: false })
  })

  it('a band more makes the arrays anew', () => {
    const first = bandArrays(bandsDrawn(settledInto(chain(3, 0)), 'sk1'))
    const again = bandArrays(bandsDrawn(settledInto(chain(4, 0)), 'sk1'), first.arrays)
    expect(again.arrays).not.toBe(first.arrays)
    expect(again.rooms).toBe(3)
  })

  it('a drawing with no such Sankey has no band', () => {
    expect(bandsDrawn(settledBudget(), 'sk9')).toEqual([])
  })
})

/** A Sankey of these links, settled, each column `fall` lower than the one before it. */
function stairs(links: readonly Link[], fall = 40): ArchDocument {
  const doc = withSankeyOf(createDocument('Stairs'), links)
  doc.sankeys = { sk1: { ...sankeyRecord(), fall } }
  return settledInto(doc)
}

/** Two bars that each feed two others: of the four wide bands two cross. */
const CROSSING: readonly Link[] = [
  ['a', 'x', 10],
  ['b', 'y', 10],
  ['a', 'y', 10],
  ['b', 'x', 10],
]
/** Three columns and a slim band from the first to the last, over the middle one. */
const PASSING: readonly Link[] = [
  ['a', 'b', 100],
  ['b', 'c', 100],
  ['a', 'c', 2],
]
/** A ring of three: its smallest band goes back from the last column to the first. */
const RING: readonly Link[] = [
  ['a', 'b', 10],
  ['b', 'c', 10],
  ['c', 'a', 4],
]

interface Point {
  x: number
  y: number
  z: number
}

/** The points of a band's room in a gap, in the drawing: the two of each cut, from the first cut to the last. */
function pointsIn(gap: GapDrawn, id: ID): Point[] {
  const room = roomOf(gap.bands, id)
  const { points } = bandArrays(gap.bands, undefined, gap.at).arrays
  return Array.from({ length: BAND_ROOM.points }, (_, nth) => {
    const at = (room * BAND_ROOM.points + nth) * 3
    return { x: points[at] + gap.at.x, y: points[at + 1] + gap.at.y, z: points[at + 2] + gap.at.z }
  })
}

/** How high a band hangs at a bar: 25 under its top, which on a bar of the usual height is 3 above its base. */
const hangsAt = (doc: ArchDocument, id: ID): number => nodeBaseY(doc, doc.nodes[id]) + doc.nodes[id].size.height - 25

/** How high a band that runs straight along the flow lies at `x` in a gap: from the face of one column, where a band hangs at its bars, to the face of the next. */
function surfaceOf(doc: ArchDocument, gap: number): (x: number) => number {
  const laid = sankeyLaid(doc, 'sk1')!
  const face = (column: number, side: -1 | 1) => {
    const bar = laid.bars.find((one) => laid.layout.bars.get(one.id)!.column === column)!
    return { x: laid.sankey.at.x + laid.layout.bars.get(bar.id)!.x + (side * laid.thickness) / 2, y: hangsAt(doc, bar.id), z: 0 }
  }
  const [from, to] = [face(gap, 1), face(gap + 1, -1)]
  const slope = bandMiddle(from, to)
  return (x) => slope.pointAt((x - from.x) / (to.x - from.x)).y
}

/** Holds that every point of every band of every gap is as high as the one surface of its gap is where the point stands. */
function expectOnTheStairs(doc: ArchDocument) {
  gapsDrawn(doc, 'sk1').forEach((gap, nth) => {
    const height = surfaceOf(doc, nth)
    for (const band of gap.bands) for (const point of pointsIn(gap, band.id)) expect(point.y).toBeCloseTo(height(point.x), 2)
  })
}

describe('a Sankey that steps down', () => {
  it('is a gap for each two columns, each in the middle between them and across the middle of the frame', () => {
    const doc = stairs([...CROSSING, ['x', 'z', 20], ['y', 'z', 20]])
    const laid = sankeyLaid(doc, 'sk1')!
    const gaps = gapsDrawn(doc, 'sk1')
    expect(gaps.map((gap) => gap.bands.map((band) => band.id))).toEqual([['e-a-x', 'e-b-y', 'e-a-y', 'e-b-x'], ['e-x-z', 'e-y-z']])
    const along = (id: ID) => laid.sankey.at.x + laid.layout.bars.get(id)!.x
    expect(gaps[0].at.x).toBeCloseTo((along('a') + along('x')) / 2, 6)
    expect(gaps[1].at.x).toBeCloseTo((along('x') + along('z')) / 2, 6)
    expect(gaps[0].at.z).toBe(laid.sankey.at.z + laid.sankey.across / 2)
    expect(gaps[0].at.y).toBeGreaterThan(gaps[1].at.y)
  })

  it('all bands of one gap lie in one sloped surface, so none cuts through another', () => {
    const doc = stairs(CROSSING)
    expectOnTheStairs(doc)
    // The surface does slope: the two bands that cross are as high as each other wherever they stand at one x, and lower at the far face than at the near.
    const [gap] = gapsDrawn(doc, 'sk1')
    const crossing = pointsIn(gap, 'e-a-y')
    expect(crossing[0].y - crossing[BAND_ROOM.points - 1].y).toBeCloseTo(40, 2)
    expect(new Set(crossing.map((point) => point.x.toFixed(1))).size).toBeGreaterThan(BAND_ROOM.points / 2)
  })

  it('seen from above no point moves: every band lies where it lies on the same Sankey laid flat', () => {
    const [flat] = gapsDrawn(stairs(CROSSING, 0), 'sk1')
    const [stepped] = gapsDrawn(stairs(CROSSING), 'sk1')
    for (const band of flat.bands) {
      const level = pointsIn(flat, band.id)
      pointsIn(stepped, band.id).forEach((point, nth) => near([point.x, point.z], [level[nth].x, level[nth].z]))
    }
  })

  it('a band that passes over a column is cut at its middle: each gap holds its part, on the surface of that gap, and the parts meet', () => {
    const doc = stairs(PASSING)
    const [first, second] = gapsDrawn(doc, 'sk1')
    expect(first.bands.map((band) => band.id)).toEqual(['e-a-b', 'e-a-c'])
    expect(second.bands.map((band) => band.id)).toEqual(['e-b-c', 'e-a-c'])
    const [before, after] = [first.bands[1].part!, second.bands[1].part!]
    expect(before.from).toBe(0)
    expect(after.to).toBe(1)
    expect(before.to).toBeCloseTo(after.from, 9)
    expectOnTheStairs(doc)
    const [left, right] = [pointsIn(first, 'e-a-c'), pointsIn(second, 'e-a-c')]
    for (const edge of [0, 1]) {
      const [ends, begins] = [left[BAND_ROOM.points - 2 + edge], right[edge]]
      near([ends.x, ends.y, ends.z], [begins.x, begins.y, begins.z])
    }
    const laid = sankeyLaid(doc, 'sk1')!
    expect((left[BAND_ROOM.points - 2].x + left[BAND_ROOM.points - 1].x) / 2).toBeCloseTo(laid.sankey.at.x + laid.layout.bars.get('b')!.x, 1)
    expect(left[BAND_ROOM.points - 1].y).toBeCloseTo(hangsAt(doc, 'b'), 2)
  })

  it('a band that goes back climbs the stairs it came down', () => {
    const doc = stairs(RING)
    expect(doc.edges['e-c-a'].back).toBe(true)
    expectOnTheStairs(doc)
    const [first, second] = gapsDrawn(doc, 'sk1')
    // Its way begins at the last column, in the second gap, and ends at the first column, in the first.
    const leaves = pointsIn(second, 'e-c-a').reduce((far, point) => (point.x > far.x ? point : far))
    const reaches = pointsIn(first, 'e-c-a').reduce((far, point) => (point.x < far.x ? point : far))
    expect(leaves.y).toBeCloseTo(hangsAt(doc, 'c'), 2)
    expect(reaches.y).toBeCloseTo(hangsAt(doc, 'a'), 2)
    expect(reaches.y - leaves.y).toBeCloseTo(80, 2)
  })

  it('answers the very same gaps while nothing changed, and new ones once a bar stands elsewhere', () => {
    const doc = stairs(PASSING)
    const gaps = gapsDrawn(doc, 'sk1')
    expect(gapsDrawn({ ...doc, name: 'Renamed' }, 'sk1')).toBe(gaps)
    expect(gapsDrawn({ ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, lift: 100 } } }, 'sk1')).not.toBe(gaps)
  })
})

describe('a Sankey that lies level is the flat glass', () => {
  it('is one gap at the origin of the drawing that holds every band whole, with the points of its outline to the letter', () => {
    for (const doc of [stairs(PASSING, 0), settledBudget()]) {
      const bands = bandsDrawn(doc, 'sk1')
      const gaps = gapsDrawn(doc, 'sk1')
      expect(gaps).toEqual([{ at: { x: 0, y: 0, z: 0 }, bands }])
      expect(gaps[0].bands).toBe(bands)
      expect(bands.some((band) => band.falls || band.part)).toBe(false)
      const { points } = bandArrays(gaps[0].bands, undefined, gaps[0].at).arrays
      bands.forEach((band, room) => {
        const { minus, plus } = bandOutline(bandBetween(band.ends!.from, band.ends!.to, band.width))
        minus.forEach((point, piece) => {
          expect(pairAt(points, room, piece)).toEqual({ minus: [...new Float32Array([point.x, point.y, point.z])], plus: [...new Float32Array([plus[piece].x, plus[piece].y, plus[piece].z])] })
        })
      })
    }
  })

  it('has no gap where the drawing has no such Sankey', () => {
    expect(gapsDrawn(settledBudget(), 'sk9')).toEqual([])
  })
})
