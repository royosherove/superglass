import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { nodeBaseY } from '../model/geometry'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { budget, sankeyRecord, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem, ID, Vec2, Vec3 } from '../model/types'
import { getRoutes, routeEdge } from './routing'
import { THIN_ROOM, bandBetween, bandBowHeld, bandPieces, type Band } from './sankeyBand'
import { sankeyLaid } from './sankeyLaid'
import { chain, counted, settledInto } from './testing/sankeys'

/**
 * The route of a band of a Sankey is the middle line of the band: the router goes round nothing for it, gives
 * it no straight piece at an end and no lane, and reads no bend points of it.
 */

/** The band from Salary into the budget: 80 of the 100 that come in. */
const SALARY = 'e-Salary-Budget'
const OTHER = 'e-Other-Budget'

const SHARES = [0, 0.1, 0.25, 0.5, 0.8, 1]

/** The budget as it lies once it is settled, its frame at a corner that is not the middle of the page. */
function settledBudget(): ArchDocument {
  const doc = budget()
  doc.sankeys = { sk1: { ...doc.sankeys!.sk1, at: { x: 120, z: -60 } } }
  return settledInto(doc)
}

/** A band of a drawing in space, from the layout: slot to slot, each end as far above the base of its bar as a band lies. */
function bandIn(doc: ArchDocument, id: ID): Band {
  const laid = sankeyLaid(doc, id)!
  const place = laid.layout.bands.get(id)!
  const end = (slot: Vec2, bar: ID): Vec3 => ({ x: laid.sankey.at.x + slot.x, y: nodeBaseY(doc, doc.nodes[bar]) + SANKEY_PICTURE.bandAbove, z: laid.sankey.at.z + slot.z })
  return bandBetween(end(place.from, doc.edges[id].source.nodeId), end(place.to, doc.edges[id].target.nodeId), place.width)
}

/** The drawing with one connector put in the place of its own or added. */
const withEdge = (doc: ArchDocument, edge: EdgeItem): ArchDocument => ({ ...doc, edges: { ...doc.edges, [edge.id]: edge } })

const numbersOf = (points: readonly Vec3[]): number[] => points.flatMap((p) => [p.x, p.y, p.z])

describe('the route of a band of a Sankey', () => {
  it('is the middle line of the band from slot to slot, and says how far the band reaches to each side', () => {
    const doc = settledBudget()
    const { middle } = bandIn(doc, SALARY)
    const route = getRoutes(doc).get(SALARY)!
    expect(route.points).toEqual([middle.from, middle.to])
    for (const share of SHARES) {
      expect(route.pointAt(share)).toEqual(middle.pointAt(share))
      expect(route.tangentAt(share)).toEqual(middle.tangentAt(share))
    }
    expect(route.length).toBe(middle.length)
    // 80 by the scale of the budget, 3.4, is 272 wide.
    expect(route.reach).toBeCloseTo(136, 10)
    expect([route.sourceSide, route.targetSide]).toEqual(['e', 'w'])
  })

  it('is drawn through one point of the middle line for every piece of the band, with no straight piece at an end', () => {
    const doc = settledBudget()
    // The band of Salary runs level: the one of Other arrives 12 farther up than it leaves.
    const { middle } = bandIn(doc, OTHER)
    const { samples } = getRoutes(doc).get(OTHER)!
    const pieces = bandPieces(middle.length)
    expect(samples).toEqual(Array.from({ length: pieces + 1 }, (_, piece) => middle.pointAt(piece / pieces)))
    expect(middle.from.z).not.toBe(middle.to.z)
    expect(samples[1].z).not.toBe(samples[0].z)
    expect(samples[pieces - 1].z).not.toBe(samples[pieces].z)
  })

  it('goes round nothing: a shape that stands on its way leaves it the very route it was', () => {
    const doc = settledBudget()
    const route = getRoutes(doc).get(SALARY)!
    const on = route.pointAt(0.5)
    const wall = createNode({ id: 'wall', layerId: doc.layers[0].id, x: on.x, z: on.z, label: 'Wall' })
    expect(getRoutes({ ...doc, nodes: { ...doc.nodes, wall } }).get(SALARY)).toBe(route)
  })

  it('takes no lane: a plain connector between its two bars keeps the middle of the sides it names', () => {
    const doc = settledBudget()
    const band = doc.edges[SALARY]
    const flush: EdgeItem = { ...band, source: { nodeId: band.source.nodeId, side: 'e' }, target: { nodeId: band.target.nodeId, side: 'w' } }
    const plain = (): EdgeItem => createEdge({ id: 'plain', source: 'Salary', target: 'Budget', sourceSide: 'e', targetSide: 'w' })
    const beside = getRoutes(withEdge(withEdge(doc, flush), plain())).get('plain')!
    const alone = getRoutes({ ...doc, edges: { plain: plain() }, sankeys: undefined }).get('plain')!
    expect(beside.points).toEqual(alone.points)
  })

  it('has no bend points: the ones that a connector holds are not read', () => {
    const doc = settledBudget()
    const bent: EdgeItem = { ...doc.edges[SALARY], waypoints: [{ x: 900, z: 900 }] }
    const route = getRoutes(withEdge(doc, bent)).get(SALARY)!
    expect(route.points).toHaveLength(2)
    expect(route.samples).toEqual(getRoutes(doc).get(SALARY)!.samples)
  })

  it('is the same for a copy with other sides, another kind of line and no place along a side, as a tidy tries them', () => {
    const doc = settledBudget()
    const band = doc.edges[SALARY]
    const tried: EdgeItem = { ...band, routing: 'orthogonal', source: { nodeId: band.source.nodeId, side: 'n' }, target: { nodeId: band.target.nodeId, side: 'auto' } }
    expect(routeEdge(doc, tried)!.samples).toEqual(getRoutes(doc).get(SALARY)!.samples)
  })

  it('is a plain route again for a copy that names no Sankey or joins other shapes', () => {
    const doc = settledBudget()
    const { sankey: _sankey, ...plain } = doc.edges[SALARY]
    expect(routeEdge(doc, plain)!.reach).toBeUndefined()
    const elsewhere: EdgeItem = { ...doc.edges[SALARY], target: { ...doc.edges[SALARY].target, nodeId: 'Rent' } }
    expect(routeEdge(doc, elsewhere)!.reach).toBeUndefined()
  })

  it('steps down with its bars, and measures its way as seen from above', () => {
    const stepped = settledInto(chain(3, 40))
    const flat = settledInto(chain(3, 0))
    const route = getRoutes(stepped).get('e-n0-n1')!
    expect(route.points[0].y - route.points[1].y).toBeCloseTo(40, 10)
    expect(route.pointAt(0.5).y).toBeCloseTo((route.points[0].y + route.points[1].y) / 2, 10)
    expect(route.length).toBe(getRoutes(flat).get('e-n0-n1')!.length)
  })

  it('puts the label at the share of its way that the connector says, else at its middle', () => {
    const doc = settledBudget()
    const { middle } = bandIn(doc, SALARY)
    expect(getRoutes(doc).get(SALARY)!.labelAt).toEqual(middle.pointAt(0.5))
    const said: EdgeItem = { ...doc.edges[SALARY], labelAlong: 0.25 }
    expect(getRoutes(withEdge(doc, said)).get(SALARY)!.labelAt).toEqual(middle.pointAt(0.25))
  })

  it('is worked out anew where an amount changes the slots', () => {
    const doc = settledBudget()
    const route = getRoutes(doc).get(SALARY)!
    const more = withEdge(doc, { ...doc.edges['e-Other-Budget'], value: 60 })
    const then = getRoutes(more).get(SALARY)!
    expect(then).not.toBe(route)
    expect(then.reach).toBeLessThan(route.reach!)
  })

  it('holds no number that is none, whatever a bar says of its lift', () => {
    const doc = settledBudget()
    const broken = { ...doc, nodes: { ...doc.nodes, Salary: { ...doc.nodes.Salary, lift: Number.NaN } } }
    const route = getRoutes(broken).get(SALARY)!
    expect(numbersOf([...route.points, ...route.samples, route.labelAt, route.pointAt(0.3), route.tangentAt(0.3)]).every(Number.isFinite)).toBe(true)
  })
})

describe('what the routes cost with Sankeys about', () => {
  /** Twelve shapes in a row with a plain connector from each to the next. */
  function plainDrawing(): ArchDocument {
    const doc = createDocument('Plain')
    for (let at = 0; at < 12; at++) doc.nodes[`n${at}`] = createNode({ id: `n${at}`, layerId: doc.layers[0].id, x: at * 300, z: 0, label: `S${at}` })
    for (let at = 0; at < 11; at++) doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `n${at}`, target: `n${at + 1}` })
    return doc
  }

  /** How often the table of Sankeys of a drawing is read while all its routes are worked out. */
  function readsOfSankeys(doc: ArchDocument): number {
    const { table, reads } = counted(doc.sankeys!)
    getRoutes({ ...doc, sankeys: table })
    return reads()
  }

  it('reads nothing of the Sankeys of a drawing whose connectors name none', () => {
    expect(readsOfSankeys({ ...plainDrawing(), sankeys: { sk1: sankeyRecord() } })).toBe(0)
  })

  it('reads the Sankeys of a drawing once for all its bands: as often for forty bands as for two', () => {
    const few = readsOfSankeys(settledInto(chain(3, 0)))
    expect(few).toBeGreaterThan(0)
    expect(readsOfSankeys(settledInto(chain(41, 0)))).toBe(few)
  })
})

describe('the route of a band whose connector says a bend', () => {
  const straight = settledBudget()
  const { middle, width } = bandIn(straight, SALARY)
  const largest = bandBowHeld(middle.from, middle.to, width, 1e9)
  const bentBy = (doc: ArchDocument, id: ID, bow: number): ArchDocument => withEdge(doc, { ...doc.edges[id], bow })

  it.each([1, -1, 0.5])('is the bent middle line of the band with %s of the largest bend that keeps its width, and says the bend', (share) => {
    const bow = largest * share
    expect(Math.abs(bow)).toBeGreaterThan(1)
    const bent = bandBetween(middle.from, middle.to, width, bow)
    const route = getRoutes(bentBy(straight, SALARY, bow)).get(SALARY)!
    expect([route.bow, route.reach, route.length]).toEqual([bow, width / 2, bent.middle.length])
    expect(route.points).toEqual([middle.from, middle.to])
    for (const share of SHARES) {
      expect(route.pointAt(share)).toEqual(bent.middle.pointAt(share))
      expect(route.tangentAt(share)).toEqual(bent.middle.tangentAt(share))
    }
    const pieces = bandPieces(bent.middle.length)
    expect(numbersOf(route.samples)).toEqual(numbersOf(Array.from({ length: pieces + 1 }, (_, piece) => bent.middle.pointAt(piece / pieces))))
    expect(route.labelAt).toEqual(bent.middle.pointAt(0.5))
  })

  it.each([
    ['a hair past the largest that keeps its width', largest * 1.001],
    ['as far as a bend goes, the other way', -40_000],
    ['smaller than a hundredth', 0.005],
  ])('with a bend %s it is the route of the straight band and says no bend', (_what, bow) => {
    const before = getRoutes(straight).get(SALARY)!
    const route = getRoutes(bentBy(straight, SALARY, bow)).get(SALARY)!
    expect(['bow' in before, 'bow' in route]).toEqual([false, false])
    expect([route.length, ...numbersOf(route.samples)]).toEqual([before.length, ...numbersOf(before.samples)])
  })

  it('a band that is drawn as a line bends where a band as wide as that line with its outline keeps its width, and no farther', () => {
    const SMALL = 'e-Small-Hub'
    const thin = settledInto(withSankeyOf(createDocument('Uneven'), [['Big', 'Hub', 1_000_000], ['Small', 'Hub', 3], ['Hub', 'Out', 500_000]]))
    const line = bandIn(thin, SMALL)
    expect(line.width).toBeLessThan(SANKEY_PICTURE.thinBand)
    const most = bandBowHeld(line.middle.from, line.middle.to, THIN_ROOM, 1e9)
    const own = bandBowHeld(line.middle.from, line.middle.to, line.width, 1e9)
    expect(own).toBeGreaterThan(most * 1.01)
    expect(getRoutes(bentBy(thin, SMALL, most)).get(SMALL)!.bow).toBe(most)
    expect(getRoutes(bentBy(thin, SMALL, most)).get(SMALL)!.pointAt(0.5)).toEqual(bandBetween(line.middle.from, line.middle.to, line.width, most).middle.pointAt(0.5))
    const past = getRoutes(bentBy(thin, SMALL, most * 1.01)).get(SMALL)!
    expect('bow' in past).toBe(false)
    expect(numbersOf(past.samples)).toEqual(numbersOf(getRoutes(thin).get(SMALL)!.samples))
  })
})
