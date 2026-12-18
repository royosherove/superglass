import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { chain, settledInto } from '../../geometry/testing/sankeys'
import { nodeBaseY } from '../../model/geometry'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { BAND_ROOM, bandArrays, bandsDrawn, paintOrder, type BandDrawn } from './bandArrays'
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
    expect(Object.values(doc.nodes).map((bar) => bar.lift)).toEqual([80, 40, 0])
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
