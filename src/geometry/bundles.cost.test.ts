import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { cableDrawing } from '../testing/cableDrawing'
import { CABLE, withCables } from './bundles'
import type { CableHands } from './bundles'
import { getRoutes, laysCable } from './routing'

/** Hands that count and lay nothing of their own: the cost is held in looks, never by a clock. */
function counting(): CableHands & { tally: NonNullable<CableHands['tally']> } {
  return { blocks: () => false, along: (_edge, was, samples) => ({ ...was, samples }), tally: { looks: 0, candidates: 0, zones: 0 } }
}

/** A drawing of two shapes with `count` connectors between them, each made by `routing`, that says bundles. */
function many(count: number, routing: 'orthogonal' | 'curved'): ArchDocument {
  const doc = createDocument('Many')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: '' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 600, z: 0, label: '' })
  for (let i = 0; i < count; i++) doc.edges[`c${i}`] = createEdge({ id: `c${i}`, source: 'a', target: 'b', routing })
  doc.settings.bundles = true
  return doc
}

describe('the cost of laying cables', () => {
  it('40,000 connectors of which none is curved cost one look each: no zone and no route is asked about', () => {
    const hands = counting()
    const routes = new Map()
    expect(withCables(many(40_000, 'orthogonal'), routes, hands)).toBe(routes)
    expect(hands.tally).toEqual({ looks: 40_000, candidates: 0, zones: 0 })
  })

  it('of 40,000 curved connectors the first 2,000 alone are looked at', () => {
    const hands = counting()
    const routes = new Map()
    expect(withCables(many(40_000, 'curved'), routes, hands)).toBe(routes)
    expect(hands.tally.candidates).toBe(CABLE.candidates)
    expect(hands.tally.looks).toBe(CABLE.candidates + 1)
  })

  it('the zones over a shape are asked about once a shape, each time over the zones of its layer alone', () => {
    const doc = cableDrawing(true)
    const hands = counting()
    const laid = withCables(doc, getRoutes({ ...doc, settings: { ...doc.settings, bundles: undefined } }), hands)
    expect(laid.size).toBe(5)
    // Six shapes carry the ends of the five connectors; each is asked for its zone and for the zone over that one: twice over two zones.
    expect(hands.tally.zones).toBe(6 * 2 * 2)
    expect(hands.tally.candidates).toBe(4)
  })

  it('a layer with more zones than are looked at lays no cable, and none of its zones is asked about', () => {
    const crowded = (zones: number): ArchDocument => {
      const doc = cableDrawing(true)
      for (let i = 0; i < zones - 2; i++) doc.nodes[`far${i}`] = createNode({ id: `far${i}`, layerId: doc.layers[0].id, kind: 'zone', x: 5000 + i * 40, z: 5000, label: '', size: { width: 20, depth: 20 } })
      return doc
    }
    expect(laysCable(crowded(CABLE.zonesOfLayer))).toBe(true)
    const over = crowded(CABLE.zonesOfLayer + 1)
    expect(laysCable(over)).toBe(false)
    const hands = counting()
    const routes = getRoutes(over)
    expect(withCables(over, routes, hands)).toBe(routes)
    expect(hands.tally.zones).toBe(0)
  })

  it('zones deeper inside each other than are looked at lay no cable', () => {
    const nested = (deep: number): ArchDocument => {
      const doc = cableDrawing(true)
      // Zones round the west zone alone, each a little larger than the one inside it: all of them are over the west shapes and none over the east.
      for (let i = 0; i < deep - 1; i++) doc.nodes[`ring${i}`] = createNode({ id: `ring${i}`, layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: '', size: { width: 282 + i * 2, depth: 562 + i * 2 } })
      return doc
    }
    expect(laysCable(nested(CABLE.deep))).toBe(true)
    expect(laysCable(nested(CABLE.deep + 1))).toBe(false)
  })

  it('a width that is no number lays no cable and nothing that is not a number', () => {
    const doc = cableDrawing(true)
    for (const id of ['like1', 'like2', 'like3']) doc.edges[id].style.width = Number.NaN
    expect(laysCable(doc)).toBe(false)
  })
})
