import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { cableDrawing } from '../testing/cableDrawing'
import { CABLE, cableOf, cableWhy, noCableCause, withCables } from './bundles'
import type { CableHands } from './bundles'
import { dragOfShapes, getRoutes, laysCable, whyNoCable } from './routing'

/** How often a path was held against the bounds of a shape: one for every shape that a route or a strand is asked about. */
const held = vi.hoisted(() => ({ shapes: 0 }))

vi.mock('./path', async (importOriginal) => {
  const real = await importOriginal<typeof import('./path')>()
  const planPathNear: typeof real.planPathNear = (...asked) => {
    held.shapes++
    return real.planPathNear(...asked)
  }
  return { ...real, planPathNear }
})

/** Hands that count and lay nothing of their own: the cost is held in looks, never by a clock. */
function counting(): CableHands & { tally: NonNullable<CableHands['tally']> } {
  return { blocks: () => false, along: (_edge, was, samples) => ({ ...was, samples }), around: {}, tally: { looks: 0, candidates: 0, zones: 0 } }
}

/** The router's own routes of a drawing that says bundles: what the laying is handed. */
function ownRoutes(doc: ArchDocument): ReturnType<typeof getRoutes> {
  return getRoutes({ ...doc, settings: { ...doc.settings, bundles: undefined } })
}

/** The drawing with one of its shapes moved by `by` along x: a new record of shapes in which every other shape is the object it was, as a step of a drag leaves it. */
function moved(doc: ArchDocument, id: string, by: number): ArchDocument {
  const node = doc.nodes[id]
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...node, position: { ...node.position, x: node.position.x + by } } } }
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

/**
 * Twelve curved connectors between two shapes that stand 3,000 apart on a diagonal, with `count` small shapes
 * of a second layer at `at`: (300, 2700) lies inside the box of every strand and far from every line.
 */
function diagonal(count: number, at = { x: 300, z: 2700 }): ArchDocument {
  const doc = many(12, 'curved')
  doc.nodes.b.position = { ...doc.nodes.b.position, x: 3000, z: 3000 }
  doc.layers.push(createLayer('Layer 2', 1, 'l2'))
  for (let i = 0; i < count; i++) doc.nodes[`far${i}`] = createNode({ id: `far${i}`, layerId: 'l2', kind: 'box', x: at.x, z: at.z, label: '', size: { width: 4, depth: 4 } })
  return doc
}

describe('the cost of laying cables', () => {
  it('a shape of another layer that lies far from a strand is never held against it, however many lie inside the box of the strand', () => {
    const heldWith = (count: number): number => {
      const doc = diagonal(count)
      held.shapes = 0
      getRoutes(doc)
      expect(whyNoCable(doc)).toBeNull()
      return held.shapes
    }
    const none = heldWith(0)
    expect(heldWith(200)).toBe(none)
    expect(heldWith(400)).toBe(none)
  })

  it('a shape of another layer under the far end of a long strand still keeps that strand out of the bundle', () => {
    const laid = getRoutes(diagonal(0)).get('c0')!
    expect(cableOf(laid)).toBeDefined()
    const routes = getRoutes(diagonal(1, laid.samples[Math.floor(laid.samples.length * 0.8)]))
    expect(cableOf(routes.get('c0')!)).toBeUndefined()
    expect(cableOf(routes.get('c1')!)).toBeDefined()
  })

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

  it('a cause that is asked for costs no look more: none curved is said after one look each, and no zone and no route is asked about', () => {
    const hands = { ...counting(), why: cableWhy() }
    const routes = new Map()
    expect(withCables(many(40_000, 'orthogonal'), routes, hands)).toBe(routes)
    expect(hands.tally).toEqual({ looks: 40_000, candidates: 0, zones: 0 })
    expect(noCableCause(hands.why)).toBe('noneCurved')
  })

  it('of 40,000 curved connectors the cause looks at the first 2,000 alone, and says that the drawing has more than is looked at', () => {
    const hands = { ...counting(), why: cableWhy() }
    const routes = new Map()
    expect(withCables(many(40_000, 'curved'), routes, hands)).toBe(routes)
    expect(hands.tally).toEqual({ looks: CABLE.candidates + 1, candidates: CABLE.candidates, zones: 0 })
    expect(hands.why.curved).toBe(CABLE.candidates)
    expect(noCableCause(hands.why)).toBe('past')
  })

  it('a connector that fell out is asked for its zones only where a cause is asked for, and then once a shape', () => {
    const bent = (): ArchDocument => {
      const doc = cableDrawing(true)
      for (const id of ['like1', 'like2', 'like3', 'unlike']) doc.edges[id].waypoints = [{ x: 380, z: 250 }]
      return doc
    }
    const without = counting()
    const doc = bent()
    withCables(doc, ownRoutes(doc), without)
    expect(without.tally.zones).toBe(0)
    const asked = { ...counting(), why: cableWhy() }
    const again = bent()
    withCables(again, ownRoutes(again), asked)
    // Six shapes, each asked twice over the two zones of the layer: for its zone, and for a zone over that.
    expect(asked.tally.zones).toBe(6 * 2 * 2)
    expect(noCableCause(asked.why)).toBe('bends')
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
    expect(whyNoCable(over)).toBe('past')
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
    expect(whyNoCable(nested(CABLE.deep + 1))).toBe('past')
  })

  it('a width that is no number lays no cable and nothing that is not a number', () => {
    const doc = cableDrawing(true)
    for (const id of ['like1', 'like2', 'like3']) doc.edges[id].style.width = Number.NaN
    expect(laysCable(doc)).toBe(false)
  })

  it('the numbers of the lay cannot be turned', () => {
    expect(Object.isFrozen(CABLE)).toBe(true)
    expect(Object.isFrozen(CABLE.fan)).toBe(true)
  })

  it('an asker with a bound is asked before each connector looked at and before each strand laid, and a stop keeps no half cable', () => {
    const asked = (bundles: boolean): number => {
      let calls = 0
      getRoutes(cableDrawing(bundles), () => void calls++)
      return calls
    }
    const routing = asked(false)
    // Five connectors are looked at and three strands are laid.
    expect(asked(true) - routing).toBe(5 + 3)
    const doc = cableDrawing(true)
    let calls = 0
    const stop = new Error('stop')
    expect(() =>
      getRoutes(doc, () => {
        if (++calls === routing + 5 + 3) throw stop
      }),
    ).toThrow(stop)
    expect(laysCable(doc)).toBe(true)
  })

  it('a shape that stands still is asked for its zones once a drag, and a shape that moved once a step', () => {
    const doc = cableDrawing(true)
    const hands = counting()
    withCables(doc, ownRoutes(doc), hands)
    expect(hands.tally.zones).toBe(6 * 2 * 2)
    const step = moved(doc, 'w1', 2)
    withCables(step, ownRoutes(step), hands)
    expect(hands.tally.zones).toBe(6 * 2 * 2 + 2 * 2)
    // A zone that moved is another zone: every shape of its layer is asked again.
    const zone = moved(step, 'east', 2)
    withCables(zone, ownRoutes(zone), hands)
    expect(hands.tally.zones).toBe(6 * 2 * 2 + 2 * 2 + 6 * 2 * 2)
  })

  it('whether a strand passes through a shape is asked once for the same surroundings, however often the cable is laid', () => {
    const doc = cableDrawing(true)
    const routes = ownRoutes(doc)
    let blocks = 0
    const hands: CableHands = { ...counting(), blocks: () => (blocks++, false) }
    expect(withCables(doc, routes, hands)).not.toBe(routes)
    expect(blocks).toBe(3)
    // As a part after a large drag: a new Map of the same routes in the same surroundings.
    expect(withCables(doc, new Map(routes), hands)).not.toBe(routes)
    expect(blocks).toBe(3)
    withCables(doc, new Map(routes), { ...hands, around: {} })
    expect(blocks).toBe(6)
  })

  it('a step of a held drag lays its cables once, whoever asks', () => {
    const doc = cableDrawing(true)
    getRoutes(doc)
    const step = moved(doc, 'w1', 2)
    dragOfShapes.step(step, doc)
    const drawn = dragOfShapes.drawn(step)
    expect(dragOfShapes.drawn(step)).toBe(drawn)
    expect(getRoutes(step)).toBe(drawn)
    expect(drawn).not.toBe(ownRoutes(step))
    dragOfShapes.end()
  })
})
