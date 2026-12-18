import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { renderSvg } from '../export/svg'
import { createLayer, createNode } from '../model/defaults'
import { reversedEdge, reversedInPlace } from '../model/reverse'
import type { ArchDocument, EdgeItem } from '../model/types'
import { CABLE_STRANDS, cableDrawing, cableRows as rows } from '../testing/cableDrawing'
import { CABLE, cableOf, withCables } from './bundles'
import type { CableHands } from './bundles'
import { dragOfShapes, getRoutes, laysCable } from './routing'

/** The same drawing without the setting: what the router alone draws. */
function alone(doc: ArchDocument): ArchDocument {
  const { bundles: _, ...settings } = doc.settings
  return { ...doc, settings }
}

/** The ids of the connectors that the drawing draws as strands: those whose route is not the router's own. */
function strandsOf(doc: ArchDocument): string[] {
  const own = getRoutes(alone(doc))
  return [...getRoutes(doc)].filter(([id, route]) => route !== own.get(id)).map(([id]) => id)
}

describe('a drawing that says bundles draws its cables', () => {
  it('lays three like curved connectors between two zones on one trunk, side by side, and says that it lays a cable', () => {
    const doc = cableDrawing(true)
    const routes = getRoutes(doc)
    expect(laysCable(doc)).toBe(true)
    expect(strandsOf(doc)).toEqual([...CABLE_STRANDS])
    // On the trunk the three run level, a lane apart: the trunk of this drawing lies between 300 and 460.
    const across = CABLE_STRANDS.map((id) => routes.get(id)!.samples.filter((p) => p.x > 299 && p.x < 461).map((p) => p.z))
    for (const lane of across) {
      expect(lane).toHaveLength(2)
      expect(Math.abs(lane[1] - lane[0])).toBeLessThan(1e-6)
    }
    const lanes = across.map((lane) => lane[0]).sort((p, q) => p - q)
    expect(lanes[1] - lanes[0]).toBeCloseTo(CABLE.lane, 6)
    expect(lanes[2] - lanes[1]).toBeCloseTo(CABLE.lane, 6)
  })

  it('answers the same Map for the same drawing, to the stage as well, and the same strands for a drawing changed elsewhere', () => {
    const doc = cableDrawing(true)
    const routes = getRoutes(doc)
    expect(getRoutes(doc)).toBe(routes)
    expect(dragOfShapes.drawn(doc)).toBe(routes)
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, square: { ...doc.edges.square, label: 'Said' } } }
    const after = getRoutes(said)
    expect(after).not.toBe(routes)
    expect(after.get('square')).not.toBe(routes.get('square'))
    for (const id of CABLE_STRANDS) expect(after.get(id)).toBe(routes.get(id))
  })

  it('a strand keeps the id, the sides, the two corner points and the two end samples of its route, and every other connector its very route', () => {
    const doc = cableDrawing(true)
    const own = getRoutes(alone(doc))
    const routes = getRoutes(doc)
    expect([...routes.keys()]).toEqual([...own.keys()])
    for (const id of CABLE_STRANDS) {
      const strand = routes.get(id)!
      const was = own.get(id)!
      expect(strand).not.toBe(was)
      expect(strand.id).toBe(id)
      expect([strand.sourceSide, strand.targetSide]).toEqual([was.sourceSide, was.targetSide])
      expect(strand.points).toBe(was.points)
      expect(strand.samples[0]).toEqual(was.samples[0])
      expect(strand.samples.at(-1)).toEqual(was.samples.at(-1))
      expect(Object.keys(strand).sort()).toEqual(Object.keys(was).sort())
    }
    for (const id of ['unlike', 'square']) expect(routes.get(id)).toBe(own.get(id))
  })

  it('no number of a strand is NaN, and its length is that of its samples', () => {
    const routes = getRoutes(cableDrawing(true))
    for (const id of CABLE_STRANDS) {
      const strand = routes.get(id)!
      const numbers = [strand.length, ...[...strand.samples, ...strand.points, strand.labelAt, strand.pointAt(0.3), strand.tangentAt(0.3)].flatMap((p) => [p.x, p.y, p.z])]
      expect(numbers.every(Number.isFinite)).toBe(true)
      const walked = strand.samples.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - strand.samples[i].x, p.y - strand.samples[i].y, p.z - strand.samples[i].z), 0)
      expect(strand.length).toBeCloseTo(walked, 6)
    }
  })

  it('the text of a strand stands off the trunk, on its own stretch, and where a person put it once they did', () => {
    const doc = cableDrawing(true)
    const routes = getRoutes(doc)
    // The trunk of the made-up drawing runs level, between the two zones.
    for (const id of ['like1', 'like3']) expect(Math.abs(routes.get(id)!.labelAt.z)).toBeGreaterThan(CABLE.lane * 2)
    const put: ArchDocument = { ...doc, edges: { ...doc.edges, like1: { ...doc.edges.like1, labelAlong: 0.5 } } }
    const strand = getRoutes(put).get('like1')!
    expect(strand.labelAt).toEqual(strand.pointAt(0.5))
  })

  it('Reverse of a strand with a text is the plain turn of the connector: it writes no place for the text', () => {
    const doc = cableDrawing(true)
    for (const id of CABLE_STRANDS) doc.edges[id].label = `text of ${id}`
    expect(strandsOf(doc)).toEqual([...CABLE_STRANDS])
    for (const id of CABLE_STRANDS) {
      const turned = reversedInPlace(doc, [id], getRoutes).get(id)
      expect(turned).toEqual(reversedEdge(doc.edges[id]))
      expect(turned).not.toHaveProperty('labelAlong')
    }
  })

  it('what leaves the page draws the strands: the SVG of the made-up drawing is another text with the setting on, and the same text each time', () => {
    const doc = cableDrawing(true)
    const on = renderSvg(doc).svg
    expect(on).not.toBe(renderSvg(alone(doc)).svg)
    expect(renderSvg({ ...doc }).svg).toBe(on)
    // With no cable to lay the setting changes no letter of it.
    const two = rows(2, 600)
    expect(renderSvg(two).svg).toBe(renderSvg(alone(two)).svg)
  })

  it('the check says of the made-up drawing what it says with the setting off', () => {
    expect(checkDocument(cableDrawing(true))).toEqual(checkDocument(cableDrawing(false)))
  })
})

describe('what is a strand and what is not', () => {
  /** Four connectors of which the first is turned by `change`: the other three make the cable. */
  const withFirst = (change: (edge: EdgeItem, doc: ArchDocument) => void): string[] => strandsOf(rows(4, 600, (doc) => change(doc.edges.c0, doc)))

  it('four like curved connectors are four strands', () => {
    expect(strandsOf(rows(4, 600))).toEqual(['c0', 'c1', 'c2', 'c3'])
  })

  it.each<[string, (edge: EdgeItem, doc: ArchDocument) => void]>([
    ['a right-angled connector', (edge) => void (edge.routing = 'orthogonal')],
    ['a straight connector', (edge) => void (edge.routing = 'straight')],
    ['a connector with a bend point', (edge) => void (edge.waypoints = [{ x: 300, z: -150 }])],
    ['a connector whose end goes inside its shape', (edge) => void (edge.target.inside = 'part')],
    ['a connector of another colour', (edge) => void (edge.style.color = '#c2410c')],
    ['a connector of another width', (edge) => void (edge.style.width = 4)],
    ['a dashed connector among solid ones', (edge) => void (edge.style.dash = 'dashed')],
    [
      'a connector to another layer',
      (_edge, doc) => {
        doc.layers.push(createLayer('Above', 1, 'above'))
        doc.nodes.e0.layerId = 'above'
      },
    ],
    ['a connector from a shape to itself', (edge) => void (edge.target.nodeId = edge.source.nodeId)],
    ['a connector to a shape of its own zone', (edge) => void (edge.target.nodeId = 'w1')],
  ])('%s is never a strand, and the other three still make their cable', (_, change) => {
    expect(withFirst(change)).toEqual(['c1', 'c2', 'c3'])
  })

  it('a curve that the router led round a shape, and the band of a Sankey, stay as they are', () => {
    const doc = rows(4, 600)
    const own = getRoutes(alone(doc))
    const hands: CableHands = { blocks: () => false, along: (_edge, was, samples) => ({ ...was, samples }), around: {} }
    const round = new Map(own).set('c0', { ...own.get('c0')!, points: [own.get('c0')!.points[0], { x: 300, y: 0, z: -200 }, own.get('c0')!.points[1]] })
    const band = new Map(own).set('c0', { ...own.get('c0')!, reach: 6 })
    for (const routes of [round, band]) {
      const laid = withCables(doc, routes, hands)
      expect(laid.get('c0')).toBe(routes.get('c0'))
      expect([...laid].filter(([id, route]) => route !== routes.get(id)).map(([id]) => id)).toEqual(['c1', 'c2', 'c3'])
    }
  })

  it('an end that says its height and an end that a person placed along its side do join', () => {
    expect(withFirst((edge) => void (edge.source.rise = 0.5))).toEqual(['c0', 'c1', 'c2', 'c3'])
    expect(
      withFirst((edge) => {
        edge.source = { nodeId: 'w0', side: 'e', offset: 0.5 }
      }),
    ).toEqual(['c0', 'c1', 'c2', 'c3'])
  })

  it('a strand that runs the other way lies in the cable, and the lanes are the same whichever way it runs', () => {
    const turn = (doc: ArchDocument): void => void (doc.edges.c1 = { ...doc.edges.c1, source: doc.edges.c1.target, target: doc.edges.c1.source })
    expect(strandsOf(rows(4, 600, turn))).toEqual(['c0', 'c1', 'c2', 'c3'])
    const one = getRoutes(rows(4, 600)).get('c1')!
    const other = getRoutes(rows(4, 600, turn)).get('c1')!
    const back = other.samples.toReversed()
    expect(back.length).toBe(one.samples.length)
    back.forEach((p, i) => {
      expect(p.x).toBeCloseTo(one.samples[i].x, 6)
      expect(p.z).toBeCloseTo(one.samples[i].z, 6)
    })
  })

  it('a cable holds twelve strands: the thirteenth in the order of the document stays as it is', () => {
    const laid = strandsOf(rows(13, 2000))
    expect(laid).toHaveLength(CABLE.most)
    expect(laid).not.toContain('c12')
  })

  it('two like curved connectors make no cable: the answer is the router’s own Map', () => {
    const doc = rows(2, 600)
    expect(laysCable(doc)).toBe(false)
    expect(strandsOf(doc)).toEqual([])
  })

  it('between two areas one cable is laid: the look with the most strands, the first in the document where two have as many', () => {
    const red = (...ids: string[]) => (doc: ArchDocument): void => ids.forEach((id) => void (doc.edges[id].style.color = '#c2410c'))
    expect(strandsOf(rows(6, 900, red('c0', 'c2', 'c4')))).toEqual(['c0', 'c2', 'c4'])
    expect(strandsOf(rows(7, 1000, red('c0', 'c2', 'c4')))).toEqual(['c1', 'c3', 'c5', 'c6'])
  })

  it('shapes that stand in no zone are their own areas: three connectors between the same two shapes make a cable, three between different shapes none', () => {
    const bare = (doc: ArchDocument): void => {
      delete doc.nodes.west
      delete doc.nodes.east
    }
    expect(strandsOf(rows(3, 600, bare))).toEqual([])
    const same = (doc: ArchDocument): void => {
      bare(doc)
      for (const id of ['c0', 'c1', 'c2']) doc.edges[id] = { ...doc.edges[id], source: { nodeId: 'w1', side: 'auto' }, target: { nodeId: 'e1', side: 'auto' } }
    }
    expect(strandsOf(rows(3, 600, same))).toEqual(['c0', 'c1', 'c2'])
  })

  it('the area is the outermost zone that is not over the other end: shapes in two zones inside one zone make a cable between the two', () => {
    const wrapped = (doc: ArchDocument): void => {
      doc.nodes.all = createNode({ id: 'all', layerId: doc.layers[0].id, kind: 'zone', x: 440, z: 0, label: '', size: { width: 1400, depth: 500 } })
    }
    expect(strandsOf(rows(3, 600, wrapped))).toEqual(['c0', 'c1', 'c2'])
  })
})

describe('where no cable is laid', () => {
  it('none where the middles of the gates are nearer than the least way, or nearer than the gates lie apart across the trunk', () => {
    expect(strandsOf(rows(3, 100))).toEqual([])
    // Four rows lie 300 apart across the trunk: a way of 200 between the zones is too short, 400 is enough.
    expect(strandsOf(rows(4, 200))).toEqual([])
    expect(strandsOf(rows(4, 400))).toHaveLength(4)
  })

  it('the knot is never laid: the made-up drawing with its zones 130 apart draws no cable, at 345 against the 340 of its gates one, at 335 none', () => {
    /** The made-up drawing with its east zone that much nearer: the gates then lie 480 less that much apart, and 340 across. */
    const nearer = (by: number): ArchDocument => {
      const doc = cableDrawing(true)
      for (const id of ['east', 'e1', 'e2', 'e3']) doc.nodes[id].position.x -= by
      return doc
    }
    expect(CABLE.apart).toBeLessThan(130)
    expect(strandsOf(nearer(350))).toEqual([])
    expect(strandsOf(nearer(145))).toEqual([])
    expect(strandsOf(nearer(135))).toEqual([...CABLE_STRANDS])
  })

  it('a strand whose new stretch would pass through a shape stays the router’s route and leaves its lane empty; under three left, no cable', () => {
    /** A small shape where the first strand of that many bends to the trunk: off every line that the router draws. */
    const inTheWay = (count: number) => {
      const first = getRoutes(rows(count, 600)).get('c0')!.samples
      const bend = first.find((p) => p.z > first[0].z + 40)!
      return (doc: ArchDocument): void => {
        doc.nodes.post = createNode({ id: 'post', layerId: doc.layers[0].id, kind: 'box', x: bend.x, z: bend.z, label: '', size: { width: 16, depth: 16 } })
      }
    }
    const free = rows(4, 600)
    const doc = rows(4, 600, inTheWay(4))
    expect(getRoutes(alone(doc)).get('c0')!.samples).toEqual(getRoutes(alone(free)).get('c0')!.samples)
    expect(strandsOf(doc)).toEqual(['c1', 'c2', 'c3'])
    // The three that are laid keep the lanes they have among four.
    for (const id of ['c1', 'c2', 'c3']) expect(getRoutes(doc).get(id)!.samples).toEqual(getRoutes(free).get(id)!.samples)
    expect(strandsOf(rows(3, 600))).toHaveLength(3)
    expect(strandsOf(rows(3, 600, inTheWay(3)))).toEqual([])
  })
})

describe('what a strand says of its cable', () => {
  /** How far along a line, as seen from above, its sample of a number lies. */
  const aboveAt = (samples: readonly { x: number; z: number }[], sample: number): number => samples.slice(1, sample + 1).reduce((sum, p, i) => sum + Math.hypot(p.x - samples[i].x, p.z - samples[i].z), 0)

  it('names the cable by the least id of its connectors, the lane of the strand, whether it runs against the trunk, and where the trunk lies along it', () => {
    const routes = getRoutes(cableDrawing(true))
    const said = CABLE_STRANDS.map((id) => cableOf(routes.get(id)!))
    expect(said.map((cable) => cable?.seed)).toEqual(['like1', 'like1', 'like1'])
    // The first area is the one with the lesser id, East: the trunk runs from it, and the lanes are counted across it.
    expect(said.map((cable) => cable?.lane)).toEqual([2, 1, 0])
    expect(said.map((cable) => cable?.turned)).toEqual([true, true, false])
    // The trunk of this drawing lies between 300 and 460: there a strand has the two samples of its lane.
    CABLE_STRANDS.forEach((id, i) => {
      const { samples } = routes.get(id)!
      const first = samples.findIndex((p) => p.x > 299 && p.x < 461)
      expect(said[i]?.from).toBeCloseTo(aboveAt(samples, first), 6)
      expect(said[i]?.to).toBeCloseTo(aboveAt(samples, first + 1), 6)
      // Every strand has the whole trunk: about the 160 between the two fans.
      expect(said[i]!.to - said[i]!.from).toBeCloseTo(said[0]!.to - said[0]!.from, 6)
      expect(Math.abs(said[i]!.to - said[i]!.from - 160)).toBeLessThan(1)
    })
  })

  it('says one seed and the lanes 11 to 0 of a cable of twelve, in the order of the gates across the trunk', () => {
    const routes = getRoutes(rows(12, 2000))
    const said = Array.from({ length: 12 }, (_, i) => cableOf(routes.get(`c${i}`)!))
    expect(new Set(said.map((cable) => cable?.seed))).toEqual(new Set(['c0']))
    expect(said.map((cable) => cable?.lane)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
  })

  it('says nothing of a connector in no cable, of the route that the router led for a strand, or of a drawing without the setting', () => {
    const doc = cableDrawing(true)
    const routes = getRoutes(doc)
    expect(cableOf(routes.get('unlike')!)).toBeUndefined()
    expect(cableOf(routes.get('square')!)).toBeUndefined()
    for (const route of getRoutes(alone(doc)).values()) expect(cableOf(route)).toBeUndefined()
  })

  it('says the same of the same strand again, and anew where a strand with a lesser id joins the cable', () => {
    const routes = getRoutes(rows(4, 600))
    expect(cableOf(getRoutes(rows(4, 600)).get('c1')!)).toEqual(cableOf(routes.get('c1')!))
    const lesser = (doc: ArchDocument): void => {
      const { c3, ...rest } = doc.edges
      doc.edges = { ...rest, a3: { ...c3, id: 'a3' } }
    }
    const renamed = getRoutes(rows(4, 600, lesser))
    expect(cableOf(renamed.get('c1')!)?.seed).toBe('a3')
    expect(cableOf(routes.get('c1')!)?.seed).toBe('c0')
  })
})
