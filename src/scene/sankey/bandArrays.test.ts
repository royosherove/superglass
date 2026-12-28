import { Color as Paint } from 'three'
import { describe, expect, it } from 'vitest'
import { bandBetween, bandMiddle, bandOutline, bandPieces } from '../../geometry/sankeyBand'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { chain, settledInto } from '../../geometry/testing/sankeys'
import { applyLook } from '../../look/palette'
import { nodeBaseY } from '../../model/geometry'
import { sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { createDocument, swatch } from '../../model/defaults'
import { SANKEY_LIMITS, withSankey } from '../../model/sankey'
import { BUDGET, budget, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Sankey, SankeyHand } from '../../model/types'
import { Rng } from '../../sim/rng'
import { BAND_ROOM, bandArrays, bandsDrawn, bandsLit, drawnThin, gapsDrawn, paintOrder, type BandArrays, type BandDrawn, type GapDrawn } from './bandArrays'
import { quarry } from './testing/quarry'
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

/** A drawing with these fills in its bars. */
function filled(doc: ArchDocument, fills: Record<ID, string>): ArchDocument {
  const bars = Object.entries(fills).map(([id, fill]) => [id, { ...doc.nodes[id], style: { ...doc.nodes[id].style, fill } }])
  return { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(bars) } }
}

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
    expect(arrays.colours).toHaveLength(8 * BAND_ROOM.points * 4)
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

  it('a bar that changes its fill writes the colours of the bands that leave it or reach it and nothing else', () => {
    const doc = settledBudget()
    const first = bandArrays(bandsDrawn(doc, 'sk1'))
    const again = bandArrays(bandsDrawn(filled(doc, { Other: '#22aa66' }), 'sk1'), first.arrays)
    expect(again).toMatchObject({ rooms: 1, points: false, colours: true, corners: false })
    const reached = bandArrays(bandsDrawn(filled(doc, { Other: '#22aa66', Rent: '#aa2266' }), 'sk1'), first.arrays)
    expect(reached).toMatchObject({ rooms: 1, points: false, colours: true, corners: false })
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

/** A settled drawing with these bars of its Sankey by hand: each stands that far from where it lay, and the record says so. */
function byHand(doc: ArchDocument, hand: Record<ID, SankeyHand>): ArchDocument {
  const bars = Object.entries(hand).map(([id, { x = 0, z = 0 }]) => [id, { ...doc.nodes[id], position: { x: doc.nodes[id].position.x + x, z: doc.nodes[id].position.z + z } }])
  return settledInto(withSankey({ ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(bars) } }, { ...sankeyLaid(doc, 'sk1')!.sankey, hand }))
}

/** A Sankey of these links, settled, each column `fall` lower than the one before it; its record says `more` beside, and the bars of its `hand` stand by hand. */
function stairs(links: readonly Link[], fall = 40, { hand, ...more }: Partial<Sankey> = {}): ArchDocument {
  const doc = withSankeyOf(createDocument('Stairs'), links)
  doc.sankeys = { sk1: { ...sankeyRecord(), fall, ...more } }
  return hand ? byHand(settledInto(doc), hand) : settledInto(doc)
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
/** Three columns, and a band from a second bar of the first column to the last, over the middle one. */
const OVER: readonly Link[] = [
  ['a', 'b', 100],
  ['b', 'c', 100],
  ['d', 'c', 20],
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

/** Where the face of a bar stands along the flow, as its Sankey is laid: the one toward the last column (1) or toward the first (-1). */
function faceOf(doc: ArchDocument, id: ID, side: -1 | 1): number {
  const laid = sankeyLaid(doc, 'sk1')!
  return laid.sankey.at.x + laid.layout.bars.get(id)!.x + (side * laid.thickness) / 2
}

/** Holds that every band of a drawing but one lies where it lies in another drawing, gap by gap. */
function expectTheOthersAsIn(plain: ArchDocument, doc: ArchDocument, but: ID) {
  const others = (of: ArchDocument) => gapsDrawn(of, 'sk1').flatMap((gap) => gap.bands.filter((band) => band.id !== but).map((band): [ID, Point[]] => [band.id, pointsIn(gap, band.id)]))
  const [were, are] = [others(plain), others(doc)]
  expect(are.map(([id]) => id)).toEqual(were.map(([id]) => id))
  are.forEach(([, points], band) => points.forEach((point, nth) => near([point.x, point.y, point.z], [were[band][1][nth].x, were[band][1][nth].y, were[band][1][nth].z])))
}

/** Holds that these points of a band run from the face of the bar it leaves to the face of the bar it reaches, at each as high as a band hangs there, and never against that fall between. */
function expectBetweenItsBars(doc: ArchDocument, points: readonly Point[], [from, to]: [ID, ID]) {
  const along = [...points].sort((a, b) => a.x - b.x)
  const [leaves, reaches] = [along[0], along[along.length - 1]]
  near([leaves.x, leaves.y], [faceOf(doc, from, 1), hangsAt(doc, from)])
  near([reaches.x, reaches.y], [faceOf(doc, to, -1), hangsAt(doc, to)])
  const down = Math.sign(leaves.y - reaches.y)
  along.slice(1).forEach((point, nth) => expect((along[nth].y - point.y) * down).toBeGreaterThan(-1e-3))
}

describe('a bar that stands by hand on a staircase', () => {
  it.each<[string, Record<ID, SankeyHand>, [ID, ID]]>([
    ['a bar that is not the last of its column', { Rent: { x: -220, z: -60 } }, ['Budget', 'Rent']],
    ['the last bar of the last column', { Spending: { x: -120 } }, ['Budget', 'Spending']],
    ['the last bar of the first column', { Other: { x: 80, z: 30 } }, ['Other', 'Budget']],
    ['a height by hand', { Rent: { height: 150 } }, ['Budget', 'Rent']],
    ['a place and a height by hand', { Rent: { x: -220, z: -60, height: 150 } }, ['Budget', 'Rent']],
  ])('%s: every band leaves and reaches the faces of its own two bars as high as a band hangs there, and each gap draws the bands that it drew', (_, hand, [from, to]) => {
    const [plain, doc] = [stairs(BUDGET, 70), stairs(BUDGET, 70, { hand })]
    expect([...sankeyLaid(doc, 'sk1')!.hand.values()].every((bar) => bar.followed)).toBe(true)
    const band = `e-${from}-${to}`
    const gap = gapsDrawn(doc, 'sk1')[from === 'Budget' ? 1 : 0]
    expectBetweenItsBars(doc, pointsIn(gap, band), [from, to])
    // The other bars are pulled about the bar by hand, and each of their bands runs between its own two bars as well.
    for (const other of gapsDrawn(doc, 'sk1')) for (const { id } of other.bands) expectBetweenItsBars(doc, pointsIn(other, id), [id.split('-')[1], id.split('-')[2]])
    expect(gapsDrawn(doc, 'sk1').map(({ bands }) => bands.map(({ id }) => id))).toEqual(gapsDrawn(plain, 'sk1').map(({ bands }) => bands.map(({ id }) => id)))
    expect(gapsDrawn(doc, 'sk1').map(({ at }) => [at.x, at.z])).toEqual(gapsDrawn(plain, 'sk1').map(({ at }) => [at.x, at.z]))
  })

  it('a band whose first bar stands short of the middle column still lies level over that column, on its step', () => {
    const [plain, doc] = [stairs(OVER), stairs(OVER, 40, { hand: { d: { x: 60 } } })]
    const [first, second] = gapsDrawn(doc, 'sk1')
    const [before, after] = [pointsIn(first, 'e-d-c'), pointsIn(second, 'e-d-c')]
    expectBetweenItsBars(doc, [...before, ...after], ['d', 'c'])
    expect(before[BAND_ROOM.points - 1].y).toBeCloseTo(hangsAt(doc, 'b'), 2)
    expect(after[0].y).toBeCloseTo(hangsAt(doc, 'b'), 2)
    expectTheOthersAsIn(plain, doc, 'e-d-c')
  })

  it('a band over three columns whose first bar stands past the middle one falls once, from that bar to the last', () => {
    const plain = stairs(OVER)
    const lines = sankeyLaid(plain, 'sk1')!.columnLines
    const doc = stairs(OVER, 40, { hand: { d: { x: lines.get(1)! - lines.get(0)! + 40 } } })
    expect(sankeyLaid(doc, 'sk1')!.hand.get('d')).toMatchObject({ followed: true })
    expect(faceOf(doc, 'd', -1)).toBeGreaterThan(faceOf(doc, 'b', 1))
    const [first, second] = gapsDrawn(doc, 'sk1')
    // Nothing of it lies before the middle column: its room in the first gap has no area.
    expect(new Set(pointsIn(first, 'e-d-c').map((point) => [point.x, point.y, point.z].map((value) => value.toFixed(3)).join())).size).toBeLessThanOrEqual(2)
    expectBetweenItsBars(doc, pointsIn(second, 'e-d-c'), ['d', 'c'])
    expect(hangsAt(doc, 'd') - hangsAt(doc, 'c')).toBe(80)
    expectTheOthersAsIn(plain, doc, 'e-d-c')
  })

  it('a band over a column in which no bar stands runs between its own two bars, and falls there as over any other', () => {
    const doc = stairs([['a', 'b', 100], ['b', 'c', 100]], 40, { columns: { c: 3 } })
    const lines = sankeyLaid(doc, 'sk1')!.columnLines
    expect([...lines.keys()].sort()).toEqual([0, 1, 3])
    const gaps = gapsDrawn(doc, 'sk1')
    for (const { at } of gaps) expect(Object.values(at).every(Number.isFinite)).toBe(true)
    const [before, after] = [pointsIn(gaps[1], 'e-b-c'), pointsIn(gaps[2], 'e-b-c')]
    expectBetweenItsBars(doc, [...before, ...after], ['b', 'c'])
    const middle = (lines.get(1)! + lines.get(3)!) / 2
    expect(before[BAND_ROOM.points - 1].x).toBeCloseTo(middle, 1)
    expect(after[0].x).toBeCloseTo(middle, 1)
    expect(after[0].y).toBeCloseTo((hangsAt(doc, 'b') + hangsAt(doc, 'c')) / 2, 2)
  })

  it('a Sankey whose first column is empty is drawn with every band between its bars', () => {
    const doc = stairs([['a', 'b', 100], ['b', 'c', 100]], 40, { columns: { a: 1, b: 2, c: 3 } })
    const gaps = gapsDrawn(doc, 'sk1')
    for (const { at } of gaps) expect(Object.values(at).every(Number.isFinite)).toBe(true)
    for (const gap of gaps) for (const { id } of gap.bands) expectBetweenItsBars(doc, pointsIn(gap, id), [id.split('-')[1], id.split('-')[2]])
    expect(gaps.flatMap(({ bands }) => bands.map(({ id }) => id)).sort()).toEqual(['e-a-b', 'e-b-c'])
  })

  /** A bar more in the first column and one more in the last, made after the others. */
  const MORE: readonly Link[] = [
    ['e', 'b', 50],
    ['b', 'f', 50],
  ]

  it('a band whose two bars both stand by hand, over a column: it and the bands beside it each run between the faces of their own two bars', () => {
    const doc = stairs([...PASSING, ...MORE], 40, { hand: { a: { x: 40, z: 20 }, c: { x: -40 } } })
    const [first, second] = gapsDrawn(doc, 'sk1')
    expectBetweenItsBars(doc, [...pointsIn(first, 'e-a-c'), ...pointsIn(second, 'e-a-c')], ['a', 'c'])
    expect(pointsIn(second, 'e-a-c')[0].y).toBeCloseTo(hangsAt(doc, 'b'), 2)
    expectBetweenItsBars(doc, pointsIn(first, 'e-a-b'), ['a', 'b'])
    expectBetweenItsBars(doc, pointsIn(second, 'e-b-c'), ['b', 'c'])
  })

  it('a band that goes back to a bar by hand climbs to it between the faces of its own two bars that look at each other', () => {
    const doc = stairs([...RING, ...MORE], 40, { hand: { a: { x: 60 } } })
    expect(doc.edges['e-c-a'].back).toBe(true)
    const [high, low] = [hangsAt(doc, 'a'), hangsAt(doc, 'c')]
    const points = gapsDrawn(doc, 'sk1').flatMap((gap) => pointsIn(gap, 'e-c-a'))
    for (const point of points) {
      if (point.x <= faceOf(doc, 'a', 1)) expect(point.y).toBeCloseTo(high, 2)
      if (point.x >= faceOf(doc, 'c', -1)) expect(point.y).toBeCloseTo(low, 2)
      expect(point.y).toBeGreaterThan(low - 0.01)
      expect(point.y).toBeLessThan(high + 0.01)
    }
    // Half way between those two faces it is half way up.
    const middle = (faceOf(doc, 'a', 1) + faceOf(doc, 'c', -1)) / 2
    const nearest = points.reduce((best, point) => (Math.abs(point.x - middle) < Math.abs(best.x - middle) ? point : best))
    expect(Math.abs(nearest.y - (high + low) / 2)).toBeLessThan(Math.abs(nearest.x - middle) + 1)
  })

  it('2,000 bands, the last bar of the middle column by hand: two falls are new, for its two bands, and only their two rooms are written', () => {
    const links = Array.from({ length: 1_000 }, (_, at): Link[] => [
      ['from', `m${at}`, 1],
      [`m${at}`, 'to', 1],
    ]).flat()
    const [plain, doc] = [stairs(links, 40, { across: 40_000 }), stairs(links, 40, { across: 40_000, hand: { m999: { x: 60 } } })]
    expect(bandsDrawn(doc, 'sk1').some(drawnThin)).toBe(false)
    const falls = (of: ArchDocument): number => new Set(bandsDrawn(of, 'sk1').flatMap((band) => band.falls ?? [])).size
    expect([falls(plain), falls(doc)]).toEqual([2, 4])
    const held = gapsDrawn(plain, 'sk1').map((gap) => bandArrays(gap.bands, undefined, gap.at))
    expect(held.map(({ rooms }) => rooms)).toEqual([1_000, 1_000])
    const written = gapsDrawn(doc, 'sk1').map((gap, nth) => bandArrays(gap.bands, held[nth].arrays, gap.at))
    expect(written.map(({ rooms, corners }) => [rooms, corners])).toEqual([
      [1, false],
      [1, false],
    ])
  })
})

/** A Sankey of a seed: three to nine bars and up to fourteen bands between them, some against the way of the others, on a staircase or flat. */
function seeded(seed: number): ArchDocument {
  const rng = new Rng(seed)
  const upTo = (most: number): number => Math.floor(rng.range(0, most + 1))
  const bars = 3 + upTo(6)
  const links = new Map<string, Link>([['0 1', ['b0', 'b1', 5]]])
  for (let more = upTo(13); more > 0; more--) {
    const [from, to] = [upTo(bars - 1), upTo(bars - 1)]
    if (from !== to && !links.has(`${to} ${from}`)) links.set(`${from} ${to}`, [`b${from}`, `b${to}`, upTo(60)])
  }
  return stairs([...links.values()], [0, 25, 40, 70][upTo(3)])
}

/** Every number of the meshes of these drawings as one word: where each gap stands, and its points, colours and corners. */
function numbersOf(docs: readonly ArchDocument[]): string {
  let [one, other] = [0x811c9dc5, 0x9e3779b9]
  const take = (numbers: Float64Array | Float32Array | Uint32Array) => {
    for (const byte of new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength)) {
      one = Math.imul(one ^ byte, 0x01000193)
      other = Math.imul((other << 5) ^ (other >>> 27) ^ byte, 0x85ebca6b)
    }
  }
  for (const doc of docs) {
    for (const gap of gapsDrawn(doc, 'sk1')) {
      const { points, colours, corners } = bandArrays(gap.bands, undefined, gap.at).arrays
      for (const numbers of [new Float64Array([gap.at.x, gap.at.y, gap.at.z]), points, colours, corners]) take(numbers)
    }
  }
  return [one, other].map((half) => (half >>> 0).toString(16).padStart(8, '0')).join('')
}

describe('a Sankey with no bar by hand', () => {
  it('is drawn to the last digit as before a bar could stand by hand: the Sankeys of these rows and 300 of a seed', () => {
    // The last three lie in the shortest frame there is: their columns stand face to face, and nearer.
    const short = (columns: number): ArchDocument => settledInto(withSankey(chain(columns, 40), { ...sankeyRecord(), along: SANKEY_LIMITS.frameLeast, fall: 40 }))
    const rows = [settledBudget(), uneven(), stairs(BUDGET, 70), stairs(CROSSING), stairs(CROSSING, 0), stairs(PASSING), stairs(PASSING, 0), stairs(RING), stairs(OVER), stairs(PASSING, 40, { along: SANKEY_LIMITS.frameLeast }), short(5), short(10)]
    const seeds = Array.from({ length: 300 }, (_, seed) => seeded(seed + 1))
    // The seeds are no easy ones: this many step down, have a band that passes over a column, and have one that goes back.
    const having = (holds: (doc: ArchDocument) => boolean): number => seeds.filter(holds).length
    expect([having((doc) => gapsDrawn(doc, 'sk1').length > 1), having((doc) => gapsDrawn(doc, 'sk1').some((gap) => gap.bands.some((band) => band.part))), having((doc) => Object.values(doc.edges).some((band) => band.back))]).toEqual([171, 157, 57])
    expect([numbersOf(rows), numbersOf(seeds)]).toEqual(['374975e95ae16987', '7e287ce17ec84f39'])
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

describe('the colour of a band turns along its way', () => {
  const RED = '#d6453d'
  const BLUE = '#3d6fd6'

  /** The colour that a band wears at a bar, as the card counts it. */
  const wornAt = (doc: ArchDocument, bar: ID): number[] =>
    new Paint(sankeyColours({ theme: 'drawing', style: 'ribbons', fill: doc.nodes[bar].style.fill, canvas: doc.settings.background }).band).toArray()

  /** The colour between those of two bars, at a share of the way from the first to the second. */
  const between = (from: number[], to: number[], share: number): number[] => from.map((value, at) => value + (to[at] - value) * share)

  /** The colours of the two points of each cut of a band's room in a gap. */
  function coloursIn(gap: GapDrawn, id: ID): number[][] {
    const room = roomOf(gap.bands, id)
    const { colours } = bandArrays(gap.bands, undefined, gap.at).arrays
    return Array.from({ length: BAND_ROOM.points }, (_, nth) => [...colours.subarray((room * BAND_ROOM.points + nth) * 4, (room * BAND_ROOM.points + nth) * 4 + 3)])
  }

  const nearColour = (said: number[], wanted: number[]) => said.forEach((value, at) => expect(value).toBeCloseTo(wanted[at], 5))

  it('starts in the colour of the bar it leaves and ends in the colour of the bar it reaches, even between, the same on both edges', () => {
    const doc = filled(settledBudget(), { Salary: RED, Budget: BLUE })
    const [gap] = gapsDrawn(doc, 'sk1')
    const band = gap.bands[roomOf(gap.bands, 'e-Salary-Budget')]
    const pieces = bandPieces(bandBetween(band.ends!.from, band.ends!.to, band.width).middle.length)
    const [leaves, reaches] = [wornAt(doc, 'Salary'), wornAt(doc, 'Budget')]
    expect(leaves).not.toEqual(reaches)
    const worn = coloursIn(gap, 'e-Salary-Budget')
    for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
      const wanted = between(leaves, reaches, Math.min(cut, pieces) / pieces)
      nearColour(worn[cut * 2], wanted)
      nearColour(worn[cut * 2 + 1], wanted)
    }
  })

  it('a band over a column of a staircase turns by the share of its way, so its parts meet in one colour', () => {
    const doc = filled(stairs(PASSING), { a: RED, c: BLUE })
    const [first, second] = gapsDrawn(doc, 'sk1')
    const [before, after] = [coloursIn(first, 'e-a-c'), coloursIn(second, 'e-a-c')]
    const [leaves, reaches] = [wornAt(doc, 'a'), wornAt(doc, 'c')]
    nearColour(before[0], leaves)
    nearColour(after[BAND_ROOM.points - 1], reaches)
    const meets = between(leaves, reaches, first.bands[1].part!.to)
    nearColour(before[BAND_ROOM.points - 1], meets)
    nearColour(after[0], meets)
    expect(first.bands[1].part!.to).toBeGreaterThan(0.2)
    expect(first.bands[1].part!.to).toBeLessThan(0.8)
  })

  it('a band that goes back turns along its own length: from the bar it leaves, in the last column, to the bar it reaches, in the first', () => {
    const doc = filled(stairs(RING), { c: RED, a: BLUE })
    const [first, second] = gapsDrawn(doc, 'sk1')
    nearColour(coloursIn(second, 'e-c-a')[0], wornAt(doc, 'c'))
    nearColour(coloursIn(first, 'e-c-a')[BAND_ROOM.points - 1], wornAt(doc, 'a'))
    const level = filled(settledInto(withSankeyOf(createDocument('Ring'), RING)), { c: RED, a: BLUE })
    const [whole] = gapsDrawn(level, 'sk1')
    const band = whole.bands[roomOf(whole.bands, 'e-c-a')]
    const pieces = bandPieces(bandBetween(band.ends!.from, band.ends!.to, band.width).middle.length)
    const half = Math.floor(pieces / 2)
    nearColour(coloursIn(whole, 'e-c-a')[half * 2], between(wornAt(level, 'c'), wornAt(level, 'a'), half / pieces))
  })
})

describe('a band under a look of the whole drawing', () => {
  /** Two colours of the app's own: a look stores another fill in a bar that wears one. */
  const RED = swatch('red')
  const BLUE = swatch('blue')

  /** A drawing turned to Neon, with the record of the look in its settings as the store keeps it. */
  function underNeon(doc: ArchDocument): ArchDocument {
    const turned = applyLook(doc, 'neon').doc
    return { ...turned, settings: { ...turned.settings, palette: 'neon' } }
  }

  it('wears the hues of its bars as they were drawn, not the fills that the look stores in them', () => {
    const neon = underNeon(filled(settledBudget(), { Salary: RED, Budget: BLUE }))
    expect(neon.nodes.Salary.style.fill).not.toBe(RED)
    const canvas = neon.settings.background
    const worn = (fill: string) => sankeyColours({ theme: 'drawing', style: 'ribbons', fill, canvas }).band
    const band = bandsDrawn(neon, 'sk1').find((one) => one.id === 'e-Salary-Budget')!
    expect(band.colour).toEqual({ from: worn(RED), to: worn(BLUE) })
    expect(worn(RED)).not.toBe(worn(neon.nodes.Salary.style.fill))
  })

  it('is drawn anew when a bar under the look is given another hue', () => {
    const first = bandArrays(bandsDrawn(underNeon(filled(settledBudget(), { Salary: RED })), 'sk1'))
    const again = bandArrays(bandsDrawn(underNeon(filled(settledBudget(), { Salary: BLUE })), 'sk1'), first.arrays)
    expect(again).toMatchObject({ rooms: 1, points: false, colours: true, corners: false })
  })
})

describe('how strongly a band is drawn while something is pointed at', () => {
  /** The fourth number of the colour of each point of a room. */
  const strengths = (arrays: BandArrays, room: number): number[] => Array.from({ length: BAND_ROOM.points }, (_, nth) => arrays.colours[(room * BAND_ROOM.points + nth) * 4 + 3])
  /** The three numbers of the hue of every point. */
  const hues = (arrays: BandArrays): number[] => [...arrays.colours].filter((_, at) => at % 4 !== 3)
  const all = (strength: number) => Array.from({ length: BAND_ROOM.points }, () => expect.closeTo(strength, 6))

  it('is whole for every band that is written first', () => {
    const { arrays } = bandArrays(bandsDrawn(settledBudget(), 'sk1'))
    for (let room = 0; room < 8; room++) expect(strengths(arrays, room)).toEqual(all(1))
  })

  it('stays whole for the bands of the reach and is the faded share for every other; no hue is touched', () => {
    const bands = bandsDrawn(settledBudget(), 'sk1')
    const { arrays } = bandArrays(bands)
    const before = hues(arrays)
    expect(bandsLit(arrays, bands, new Set(['e-Salary-Budget', 'e-Budget-Rent']))).toBe(6)
    bands.forEach((band, room) => expect(strengths(arrays, room)).toEqual(all(['e-Salary-Budget', 'e-Budget-Rent'].includes(band.id) ? 1 : SANKEY_PICTURE.fade.rest)))
    expect(hues(arrays)).toEqual(before)
  })

  it('writes only the bands whose strength differs, and nothing where nothing is pointed at', () => {
    const bands = bandsDrawn(settledBudget(), 'sk1')
    const { arrays } = bandArrays(bands)
    expect(bandsLit(arrays, bands, null)).toBe(0)
    expect(bandsLit(arrays, bands, new Set(['e-Salary-Budget']))).toBe(7)
    expect(bandsLit(arrays, bands, new Set(['e-Salary-Budget']))).toBe(0)
    expect(bandsLit(arrays, bands, new Set(['e-Salary-Budget', 'e-Other-Budget']))).toBe(1)
    const left = [...arrays.colours]
    expect(bandsLit(arrays, bands, null)).toBe(0)
    expect([...arrays.colours]).toEqual(left)
  })

  it('is kept by a band whose colours are written anew', () => {
    const doc = settledBudget()
    const bands = bandsDrawn(doc, 'sk1')
    const { arrays } = bandArrays(bands)
    bandsLit(arrays, bands, new Set(['e-Salary-Budget']))
    const again = bandArrays(bandsDrawn(filled(doc, { Other: '#22aa66' }), 'sk1'), arrays)
    expect(again).toMatchObject({ rooms: 1, colours: true })
    expect(strengths(arrays, roomOf(bands, 'e-Other-Budget'))).toEqual(all(SANKEY_PICTURE.fade.rest))
    expect(strengths(arrays, roomOf(bands, 'e-Salary-Budget'))).toEqual(all(1))
  })
})

describe('the bands of a Sankey without those that a view says are not on the stage', () => {
  const OFF = ['e-Quarry-Yard', 'e-Kiln-Dust']

  it('are not seen where the set names them, and every other band is as it is with none left out', () => {
    const doc = quarry()
    const all = bandsDrawn(doc, 'sk1')
    const left = bandsDrawn(doc, 'sk1', new Set(OFF))
    expect(left.map((band) => band.id)).toEqual(all.map((band) => band.id))
    expect(left.filter((band) => !band.ends).map((band) => band.id)).toEqual(OFF)
    left.forEach((band, nth) => {
      if (!OFF.includes(band.id)) expect(band).toEqual(all[nth])
      else expect([band.width, band.colour]).toEqual([all[nth].width, all[nth].colour])
    })
  })

  it('come back as the very same bands and gaps to who asks with a set and to who asks with none, in turn', () => {
    const doc = quarry(40)
    const off = new Set(OFF)
    const [left, all] = [bandsDrawn(doc, 'sk1', off), bandsDrawn(doc, 'sk1')]
    const [gapsLeft, gapsAll] = [gapsDrawn(doc, 'sk1', off), gapsDrawn(doc, 'sk1')]
    expect(left).not.toBe(all)
    expect(bandsDrawn(doc, 'sk1', off)).toBe(left)
    expect(bandsDrawn(doc, 'sk1')).toBe(all)
    expect(gapsDrawn(doc, 'sk1', off)).toBe(gapsLeft)
    expect(gapsDrawn(doc, 'sk1')).toBe(gapsAll)
    const other = bandsDrawn(doc, 'sk1', new Set(['e-Quarry-Kiln']))
    expect(other.find((band) => band.id === 'e-Quarry-Yard')?.ends).toBeDefined()
    expect(bandsDrawn(doc, 'sk1', off)).toBe(left)
  })

  it('keep every room of every gap: a band that is left out moves no other band to another room', () => {
    const doc = quarry(40)
    const rooms = (gaps: readonly GapDrawn[]) => gaps.map((gap) => ({ at: gap.at, bands: gap.bands.map((band) => band.id) }))
    expect(rooms(gapsDrawn(doc, 'sk1', new Set(OFF)))).toEqual(rooms(gapsDrawn(doc, 'sk1')))
    const written = bandArrays(gapsDrawn(doc, 'sk1', new Set(OFF))[0].bands, undefined, gapsDrawn(doc, 'sk1')[0].at).arrays
    expect(written.points).toHaveLength(bandArrays(gapsDrawn(doc, 'sk1')[0].bands, undefined, gapsDrawn(doc, 'sk1')[0].at).arrays.points.length)
  })
})
