import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { Rect2 } from '../model/geometry'
import type { Vec3 } from '../model/types'
import { freePlaces } from './labelPlaces'
import { exactRoutes } from './routing'

/** Where a label may stand along its line. The bakery is made up. */

const doc = createDocument('Bakery')
const layerId = doc.layers[0].id
const size = { width: 100, depth: 60, height: 20 }
doc.nodes.mill = createNode({ id: 'mill', kind: 'box', layerId, x: 0, z: 0, size })
doc.nodes.shop = createNode({ id: 'shop', kind: 'box', layerId, x: 1100, z: 0, size })
doc.edges.flour = createEdge({ id: 'flour', source: 'mill', target: 'shop', routing: 'straight' })
/** The line runs from 50 to 1050, so a share of its way is ten units a hundredth. */
const route = exactRoutes(doc).get('flour')!
const boxAt = ({ x, z }: Vec3): Rect2 => ({ minX: x - 60, maxX: x + 60, minZ: z - 8, maxZ: z + 8 })
const over = (from: number, to: number): Rect2 => ({ minX: from, maxX: to, minZ: -30, maxZ: 30 })

describe('the free places of a label along its line', () => {
  it('begin at the middle where nothing lies there', () => {
    const places = freePlaces(route, boxAt, [], [])
    expect(places.slice(0, 5)).toEqual([0.5, 0.45, 0.55, 0.4, 0.6])
    expect(places).toHaveLength(17)
  })

  it('leave out those where it would lie on a shape', () => {
    // From 400 to 700 stands a shape: the label is clear of it up to 340 and from 760 on.
    expect(freePlaces(route, boxAt, [over(400, 700)], []).slice(0, 3)).toEqual([0.25, 0.75, 0.2])
    expect(freePlaces(route, boxAt, [over(0, 1100)], [])).toEqual([])
  })

  it('begin with those that are clear of the other labels, and hold the others behind them', () => {
    const places = freePlaces(route, boxAt, [over(400, 700)], [over(200, 320)])
    expect(places[0]).toBe(0.75)
    expect(places).toContain(0.2)
    expect(places.indexOf(0.2)).toBeGreaterThan(places.indexOf(0.9))
  })

  it('leave out every place of a line whose label has no words', () => {
    expect(freePlaces(route, () => null, [], [])).toEqual([])
  })
})
