import { Color as Paint } from 'three'
import { describe, expect, it } from 'vitest'
import { routeEdge } from '../../geometry/routing'
import { bandBetween, bandCuts } from '../../geometry/sankeyBand'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { settledInto } from '../../geometry/testing/sankeys'
import { createDocument } from '../../model/defaults'
import { withSankey } from '../../model/sankey'
import { sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import { BUDGET, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Sankey } from '../../model/types'
import { BAND_ROOM, EDGE_ROOM, bandArrays, bandsDrawn, bandsLit, type BandDrawn } from './bandArrays'
import { bandAt, bandEdges, bandsStanding } from './bandAt'
import { barWords } from './labelPlace'
import { thinBands, thinLine } from './thinBands'

/** A settled Sankey of these links in the style Paper, with what else its record says. */
const paper = (links: readonly Link[] = BUDGET, more: Partial<Sankey> = {}): ArchDocument => settledInto(withSankey(withSankeyOf(createDocument('Paper'), links), { ...sankeyRecord(), style: 'paper', ...more }))

const roomOf = (bands: readonly BandDrawn[], id: ID): number => bands.findIndex((band) => band.id === id)

/** The colours of a bar of the drawing as its Sankey draws them. */
function coloursOf(doc: ArchDocument, bar: ID) {
  return sankeyColours({ theme: 'drawing', style: 'paper', fill: doc.nodes[bar].style.fill, canvas: doc.settings.background })
}

/** A point of the mesh by its number. */
const pointAt = (points: Float32Array, point: number): number[] => [...points.subarray(point * 3, point * 3 + 3)]

describe('a Sankey in the style Paper', () => {
  it('is a style that this build draws, with thin bars and bands that hide what is under them', () => {
    expect(sankeyStyleOf('paper')).toMatchObject({ built: true, barThickness: 6, bandStrength: 1, edge: 'hairline', course: 'slant', bandFrom: 'lesser' })
    expect(sankeyLaid(paper(), 'sk1')).toMatchObject({ thickness: 6, course: 'slant' })
  })

  it('draws each band in one colour: that of the bar through which less flows, and of the bar it leaves where both are alike', () => {
    const doc = paper([...BUDGET, ['Rent', 'Landlord', 30]])
    const bands = bandsDrawn(doc, 'sk1')
    const worn = (id: ID) => bands[roomOf(bands, id)].colour
    // 80 through Salary, 100 through Budget; 100 through Budget, 30 through Rent; 30 through both Rent and Landlord.
    expect(worn('e-Salary-Budget')).toEqual({ from: coloursOf(doc, 'Salary').band, to: coloursOf(doc, 'Salary').band })
    expect(worn('e-Budget-Rent')).toEqual({ from: coloursOf(doc, 'Rent').band, to: coloursOf(doc, 'Rent').band })
    expect(worn('e-Rent-Landlord')).toEqual({ from: coloursOf(doc, 'Rent').band, to: coloursOf(doc, 'Rent').band })
    expect(bands[roomOf(bands, 'e-Budget-Rent')]).toMatchObject({ course: 'slant', edge: coloursOf(doc, 'Rent').edge })
  })

  it('has a room for the two hairlines of each band after the rooms of all fills', () => {
    const bands = bandsDrawn(paper(), 'sk1')
    const { arrays } = bandArrays(bands)
    expect(EDGE_ROOM).toEqual({ points: 196, corners: 576 })
    expect(arrays.edged).toBe(true)
    expect(arrays.points).toHaveLength(8 * (BAND_ROOM.points + EDGE_ROOM.points) * 3)
    expect(arrays.colours).toHaveLength(8 * (BAND_ROOM.points + EDGE_ROOM.points) * 4)
    expect(arrays.corners).toHaveLength(8 * (BAND_ROOM.corners + EDGE_ROOM.corners))
  })

  it('draws each hairline from the side of its band inward, as thick as the picture says, in the colour of the edge', () => {
    const doc = paper()
    const bands = bandsDrawn(doc, 'sk1')
    const { arrays } = bandArrays(bands)
    const room = roomOf(bands, 'e-Salary-Budget')
    const fill = room * BAND_ROOM.points
    const line = bands.length * BAND_ROOM.points + room * EDGE_ROOM.points
    // At the start the band is level: the lines lie across the flow.
    const [minus, plus] = [pointAt(arrays.points, fill), pointAt(arrays.points, fill + 1)]
    expect(pointAt(arrays.points, line)).toEqual(minus)
    expect(pointAt(arrays.points, line + 3)).toEqual(plus)
    expect(pointAt(arrays.points, line + 1)[2] - minus[2]).toBeCloseTo(SANKEY_PICTURE.hairline, 4)
    expect(plus[2] - pointAt(arrays.points, line + 2)[2]).toBeCloseTo(SANKEY_PICTURE.hairline, 4)
    const edge = new Paint(coloursOf(doc, 'Salary').edge).toArray()
    for (const point of [0, 1, 2, 3, EDGE_ROOM.points - 1]) expect([...arrays.colours.subarray((line + point) * 4, (line + point) * 4 + 4)]).toEqual([...new Float32Array(edge), 1])
  })

  it('a band thinner than two hairlines is all line', () => {
    const band: BandDrawn = { id: 'e', width: 1.5, colour: { from: '#ff0000', to: '#ff0000' }, edge: '#800000', course: 'slant', ends: { from: { x: 0, y: 3, z: 0 }, to: { x: 200, y: 3, z: 0 } } }
    const { arrays } = bandArrays([band])
    expect(pointAt(arrays.points, BAND_ROOM.points + 1)).toEqual(pointAt(arrays.points, BAND_ROOM.points + 2))
  })

  it('paints band by band, the widest first, each fill and then its own two lines: a band hides the lines of the wider one under it', () => {
    const bands = bandsDrawn(paper(), 'sk1')
    const { arrays } = bandArrays(bands)
    const each = BAND_ROOM.corners + EDGE_ROOM.corners
    const painted = bands.map((_, nth) => {
      const fill = arrays.corners[nth * each] / BAND_ROOM.points
      const lines = (arrays.corners[nth * each + BAND_ROOM.corners] - bands.length * BAND_ROOM.points) / EDGE_ROOM.points
      const last = (arrays.corners[(nth + 1) * each - 1] - bands.length * BAND_ROOM.points) / EDGE_ROOM.points
      expect([lines, Math.floor(last)]).toEqual([fill, fill])
      return bands[fill].width
    })
    expect(painted).toEqual(painted.toSorted((a, b) => b - a))
    expect(new Set(painted).size).toBeGreaterThan(1)
  })

  it('stands on its two corners: a cut of the room at each, and the band between them as wide as at its ends', () => {
    const bands = bandsDrawn(paper(), 'sk1')
    const drawn = bands[roomOf(bands, 'e-Budget-Rent')]
    const whole = bandBetween(drawn.ends!.from, drawn.ends!.to, drawn.width, 0, 'slant')
    expect(whole.simple).toBe(false)
    const corner = bandCuts(whole).find((cut) => whole.middle.headingAt(cut + 1e-6).z !== 0)!
    const { arrays } = bandArrays(bands)
    const cut = bandCuts(whole).indexOf(corner)
    const at = pointAt(arrays.points, roomOf(bands, 'e-Budget-Rent') * BAND_ROOM.points + cut * 2)
    // The side toward -z at the corner lies as far across as at the start: level until there.
    expect(at[2]).toBeCloseTo(pointAt(arrays.points, roomOf(bands, 'e-Budget-Rent') * BAND_ROOM.points)[2], 3)
  })

  it('fades the lines of a band with the band while something else is pointed at', () => {
    const bands = bandsDrawn(paper(), 'sk1')
    const { arrays } = bandArrays(bands)
    expect(bandsLit(arrays, bands, new Set(['e-Salary-Budget']))).toBe(7)
    const strong = (room: number) => arrays.colours[(bands.length * BAND_ROOM.points + room * EDGE_ROOM.points) * 4 + 3]
    expect(strong(roomOf(bands, 'e-Salary-Budget'))).toBe(1)
    expect(strong(roomOf(bands, 'e-Other-Budget'))).toBeCloseTo(SANKEY_PICTURE.fade.rest, 6)
  })

  it('takes new arrays when a Sankey of as many bands changes its style, and keeps them while it stays', () => {
    const ribbons = bandArrays(bandsDrawn(settledInto(withSankeyOf(createDocument('Ribbons'), BUDGET)), 'sk1'))
    expect(ribbons.arrays.edged).toBe(false)
    const bands = bandsDrawn(paper(), 'sk1')
    const first = bandArrays(bands, ribbons.arrays)
    expect(first.arrays).not.toBe(ribbons.arrays)
    expect(bandArrays(bands, first.arrays)).toMatchObject({ arrays: first.arrays, rooms: 0, points: false, colours: false, corners: false })
  })

  it('is picked along its strip, and the outline of a picked band runs along the sides of the strip', () => {
    const doc = paper()
    const bands = bandsDrawn(doc, 'sk1')
    const drawn = bands[roomOf(bands, 'e-Budget-Spending')]
    const whole = bandBetween(drawn.ends!.from, drawn.ends!.to, drawn.width, 0, 'slant')
    for (const share of [0.1, 0.5, 0.9]) {
      const { x, z } = whole.middle.pointAt(share)
      expect(bandAt(bandsStanding(doc), { ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => 7 })?.id, `${share}`).toBe('e-Budget-Spending')
    }
    const { minus } = bandEdges(bandsStanding(doc), 'e-Budget-Spending')!
    // Its first stretch is level: the side stays where it starts.
    expect(minus[1].z).toBeCloseTo(minus[0].z, 4)
    expect(minus[minus.length - 1].z).not.toBeCloseTo(minus[0].z, 0)
  })

  it('draws a band that is thinner than a line as a line on the same course', () => {
    const doc = paper([...BUDGET, ['Budget', 'Coins', 0.2]])
    const [thin] = thinBands(doc, 'sk1')
    expect(thin).toMatchObject({ id: 'e-Budget-Coins', course: 'slant' })
    const { middle } = thinLine(thin)
    expect(middle.headingAt(0.01)).toEqual({ x: 1, z: 0 })
    expect(middle.turn).toBe(Infinity)
  })

  it('routes a band along its strip: the dots of a run and its label follow level, slant, level', () => {
    const doc = paper()
    const route = routeEdge(doc, doc.edges['e-Budget-Rent'])!
    expect(route.course).toBe('slant')
    const [first, second] = route.samples
    expect(second.z).toBe(first.z)
    expect(route.tangentAt(0)).toEqual({ x: 1, y: 0, z: 0 })
    const ribbons = settledInto(withSankeyOf(createDocument('Ribbons'), BUDGET))
    expect(routeEdge(ribbons, ribbons.edges['e-Budget-Rent'])!.course).toBeUndefined()
  })
})

describe('the words beside the bars of a Sankey in the style Paper', () => {
  /** The budget with a gift that comes in at the second column: a bar there that no band comes to. */
  const doc = paper([...BUDGET, ['Gift', 'Rent', 5]], { columns: { Gift: 1 } })
  const words = new Map(barWords(doc, 'sk1').map((one) => [one.id, one]))

  it('lie just past an open end: left of a bar that no band comes to, in whatever column it stands', () => {
    expect(sankeyLaid(doc, 'sk1')!.layout.bars.get('Gift')!.column).toBe(1)
    expect(words.get('Gift')).toMatchObject({ side: 'left', plate: false })
    expect(words.get('Salary')).toMatchObject({ side: 'left', plate: false })
    const place = sankeyLaid(doc, 'sk1')!.layout.bars.get('Gift')!
    expect(words.get('Gift')!.box.max.x).toBeCloseTo(place.x - 6 / 2 - SANKEY_PICTURE.wordsAway, 6)
  })

  it('lie right of every other bar, on a plate only where bands of the bar go on under them', () => {
    expect(words.get('Budget')).toMatchObject({ side: 'right', plate: true })
    expect(words.get('Rent')).toMatchObject({ side: 'right', plate: false })
  })
})

describe('the hairline of a band in the style Paper', () => {
  it('is a tone of the bar toward the ink of the canvas, so it reads on it: darker on a light canvas, lighter on a dark one', () => {
    const tone = (canvas: string): number => new Paint(sankeyColours({ theme: 'drawing', style: 'paper', fill: '#ff6b5e', canvas }).edge).getHSL({ h: 0, s: 0, l: 0 }).l
    const fill = new Paint('#ff6b5e').getHSL({ h: 0, s: 0, l: 0 }).l
    expect(tone('#f3f5f9')).toBeLessThan(fill)
    expect(tone('#0f2440')).toBeGreaterThan(fill)
  })
})
