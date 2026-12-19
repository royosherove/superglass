import { describe, expect, it } from 'vitest'
import { createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { dataFlows } from '../samples/bikeShare/dataFlows'
import { cableDrawing, cableRows as rows } from '../testing/cableDrawing'
import { cableWhy, noCableCause, withCables } from './bundles'
import type { CableHands, NoCable } from './bundles'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, laysCable, whyNoCable } from './routing'

/** The same drawing without the setting: what the router alone draws. */
function alone(doc: ArchDocument): ArchDocument {
  const { bundles: _, ...settings } = doc.settings
  return { ...doc, settings }
}

/** Hands that lay nothing of their own. */
const plain = (): CableHands => ({ blocks: () => false, along: (_edge, was, samples) => ({ ...was, samples }), around: {} })

/** Each connector of the rows, changed. */
const each = (change: (edge: EdgeItem, doc: ArchDocument) => void) => (doc: ArchDocument): void => {
  for (const edge of Object.values(doc.edges)) change(edge, doc)
}

/** Every connector of the rows runs between the two middle shapes: three lines side by side. */
const sideBySide = each((edge) => {
  edge.source.nodeId = 'w1'
  edge.target.nodeId = 'e1'
})

/** The rows side by side between two shapes in no zone that stand 110 apart. */
const twoShapes = (doc: ArchDocument): void => {
  sideBySide(doc)
  delete doc.nodes.west
  delete doc.nodes.east
  doc.nodes.e1.position.x = 230
}

/** The rows side by side between a zone and a shape in no zone, 100 from the zone. */
const zoneAndShape = (doc: ArchDocument): void => {
  sideBySide(doc)
  delete doc.nodes.east
  doc.nodes.e1.position.x = 300
}

/** A second pair of zones far below the rows, `count` like connectors between them, `way` apart. */
const second = (count: number, way: number, change?: (edge: EdgeItem) => void) => (doc: ArchDocument): void => {
  const layerId = doc.layers[0].id
  doc.nodes.south = createNode({ id: 'south', layerId, kind: 'zone', x: 0, z: 3000, label: '', size: { width: 280, depth: count * 100 + 60 } })
  doc.nodes.north = createNode({ id: 'north', layerId, kind: 'zone', x: way + 280, z: 3000, label: '', size: { width: 280, depth: count * 100 + 60 } })
  for (let i = 0; i < count; i++) {
    const z = 3000 + (i - (count - 1) / 2) * 100
    doc.nodes[`s${i}`] = createNode({ id: `s${i}`, layerId, kind: 'box', x: 0, z, label: '', size: { width: 120, depth: 60 } })
    doc.nodes[`n${i}`] = createNode({ id: `n${i}`, layerId, kind: 'box', x: way + 280, z, label: '', size: { width: 120, depth: 60 } })
    doc.edges[`d${i}`] = createEdge({ id: `d${i}`, source: `s${i}`, target: `n${i}`, routing: 'curved' })
    change?.(doc.edges[`d${i}`])
  }
}

describe('why a drawing that says bundles lays no cable', () => {
  it.each<[NoCable, string, () => ArchDocument]>([
    ['noneCurved', 'no connector is curved', () => rows(3, 600, each((edge) => void (edge.routing = 'orthogonal')))],
    ['noThree', 'two like curved connectors join the two zones', () => rows(2, 600)],
    ['noThree', 'three curved connectors of three colours join the two zones', () => rows(3, 600, each((edge) => void (edge.style.color = `#11223${edge.id.slice(1)}`)))],
    [
      'layers',
      'the three join shapes on two layers',
      () =>
        rows(3, 600, (doc) => {
          doc.layers.push(createLayer('Above', 1, 'above'))
          for (const id of ['east', 'e0', 'e1', 'e2']) doc.nodes[id].layerId = 'above'
        }),
    ],
    ['bends', 'one of the three keeps a bend point', () => rows(3, 600, (doc) => void (doc.edges.c0.waypoints = [{ x: 300, z: -150 }]))],
    ['inside', 'one of the three ends inside its shape', () => rows(3, 600, (doc) => void (doc.edges.c0.target.inside = 'part'))],
    ['short', 'the two zones touch: no line has room for a gate at each end', () => rows(3, 0)],
    ['spreadZones', 'the zones stand 60 apart and the ends lie spread wide', () => rows(3, 60)],
    ['nearZones', 'the zones stand 60 apart and the lines lie side by side', () => rows(3, 60, sideBySide)],
    ['near', 'two shapes in no zone stand close', () => rows(3, 60, twoShapes)],
    [
      'blocked',
      'a shape stands where a strand would bend to the trunk',
      () => {
        const first = getRoutes(rows(3, 600)).get('c0')!.samples
        const bend = first.find((p) => p.z > first[0].z + 40)!
        return rows(3, 600, (doc) => void (doc.nodes.post = createNode({ id: 'post', layerId: doc.layers[0].id, kind: 'box', x: bend.x, z: bend.z, label: '', size: { width: 16, depth: 16 } })))
      },
    ],
  ])('says %s where %s', (cause, _, drawing) => {
    const doc = drawing()
    expect(laysCable(doc)).toBe(false)
    expect(whyNoCable(doc)).toBe(cause)
    // Asked again, and after the stage asked for the routes, the same.
    getRoutes(doc)
    expect(whyNoCable(doc)).toBe(cause)
  })

  it('says round where the router led one of the three round a shape, and nothing of the band of a Sankey', () => {
    const doc = rows(3, 600)
    const own = getRoutes(alone(doc))
    const c0 = own.get('c0')!
    const asked = (routes: typeof own): NoCable | null => {
      const why = cableWhy()
      expect(withCables(doc, routes, { ...plain(), why })).toBe(routes)
      return noCableCause(why)
    }
    expect(asked(new Map(own).set('c0', { ...c0, points: [c0.points[0], { x: 300, y: 0, z: -200 }, c0.points[1]] }))).toBe('round')
    expect(asked(new Map(own).set('c0', { ...c0, reach: 6 }))).toBe('noThree')
  })

  it('says upDown where one of the three leaves its shape by a side that points up', () => {
    const doc = rows(3, 600)
    const own = getRoutes(alone(doc))
    const why = cableWhy()
    withCables(doc, new Map(own).set('c0', { ...own.get('c0')!, sourceSide: 'up' }), { ...plain(), why })
    expect(noCableCause(why)).toBe('upDown')
  })

  it('the threat model as it ships says that its three like flows join shapes on two layers', () => {
    const shipped = dataFlows()
    expect(shipped.settings.bundles).toBeUndefined()
    expect(whyNoCable({ ...shipped, settings: { ...shipped.settings, bundles: true } })).toBe('layers')
  })

  it('spread is asked before near: zones moved further apart that would still lay nothing are not called too close', () => {
    // 60 apart both rules refuse; 150 apart the least way is met and the ends still lie spread wider.
    expect(whyNoCable(rows(3, 60))).toBe('spreadZones')
    expect(whyNoCable(rows(3, 150))).toBe('spreadZones')
    expect(whyNoCable(rows(3, 150, sideBySide))).toBeNull()
  })

  it('says zones of two zones only: a zone and a shape, and two shapes, are told by the sentence without the word', () => {
    expect(whyNoCable(rows(3, 60, zoneAndShape))).toBe('near')
    expect(whyNoCable(rows(3, 60, twoShapes))).toBe('near')
    expect(whyNoCable(rows(3, 60, sideBySide))).toBe('nearZones')
  })

  it('the group that came furthest speaks: one that was refused as a whole before one that fell under three, then the one of the most connectors, then the first in the document', () => {
    const bent = (edge: EdgeItem): void => void (edge.waypoints = [{ x: 200, z: 2800 }])
    // The rows keep bend points and fall under three; the second group is whole and refused: it speaks, though it has fewer connectors.
    expect(whyNoCable(rows(4, 600, (doc) => (each(bent)(doc), second(3, 60)(doc))))).toBe('spreadZones')
    // Both refused as a whole: the four side by side speak before the three spread wide, whichever stands first in the document.
    expect(whyNoCable(rows(3, 60, second(4, 60, (edge) => ((edge.source.nodeId = 's1'), (edge.target.nodeId = 'n1')))))).toBe('nearZones')
    expect(whyNoCable(rows(4, 60, (doc) => (sideBySide(doc), second(3, 60)(doc))))).toBe('nearZones')
    // As many in each: the first in the document.
    expect(whyNoCable(rows(3, 60, second(3, 60, (edge) => ((edge.source.nodeId = 's1'), (edge.target.nodeId = 'n1')))))).toBe('spreadZones')
    expect(whyNoCable(rows(3, 60, (doc) => (sideBySide(doc), second(3, 60)(doc))))).toBe('nearZones')
  })

  it('says nothing where a cable is laid, and nothing where the drawing does not say bundles', () => {
    expect(whyNoCable(cableDrawing(true))).toBeNull()
    expect(whyNoCable(cableDrawing(false))).toBeNull()
    expect(whyNoCable(alone(rows(2, 600)))).toBeNull()
    // A group that is refused beside a cable that is laid: the drawing is drawn differently, and nothing is said.
    const both = rows(3, 600, second(3, 60))
    expect(laysCable(both)).toBe(true)
    expect(whyNoCable(both)).toBeNull()
    expect(whyNoCable(rows(3, 600, second(3, 60)))).toBeNull()
  })

  it('the same strand objects come out with a cause asked for and without, whichever is asked first', () => {
    for (const first of ['asked', 'plain'] as const) {
      const doc = rows(4, 600)
      const own = getRoutes(alone(doc))
      const hands = plain()
      const lay = (asked: boolean): ReturnType<typeof getRoutes> => withCables(doc, own, asked ? { ...hands, why: cableWhy() } : hands)
      const one = lay(first === 'asked')
      const other = lay(first !== 'asked')
      expect([...one.keys()]).toEqual([...other.keys()])
      for (const [id, route] of one) expect(other.get(id)).toBe(route)
      expect([...one].filter(([id, route]) => route !== own.get(id)).map(([id]) => id)).toEqual(['c0', 'c1', 'c2', 'c3'])
    }
  })

  it('the routes that the stage draws are the same Map before and after the cause is asked', () => {
    const laid = cableDrawing(true)
    const before = getRoutes(laid)
    expect(whyNoCable(laid)).toBeNull()
    expect(getRoutes(laid)).toBe(before)
    const none = rows(3, 60)
    const own = getRoutes(none)
    expect(whyNoCable(none)).toBe('spreadZones')
    expect(getRoutes(none)).toBe(own)
    // Asked first, the routes are worked out once and the stage is handed the same.
    const fresh = rows(3, 60)
    expect(whyNoCable(fresh)).toBe('spreadZones')
    expect(laysCable(fresh)).toBe(false)
  })
})

describe('a connector that fell out for more than one cause', () => {
  const bent = (edge: EdgeItem): void => void (edge.waypoints = [{ x: 300, z: -150 }])
  const endsInside = (edge: EdgeItem): void => void (edge.target.inside = 'part')
  const twoLayers = (doc: ArchDocument): void => {
    doc.layers.push(createLayer('Above', 1, 'above'))
    for (const id of ['east', 'e0', 'e1', 'e2']) doc.nodes[id].layerId = 'above'
  }
  const ledRound = (route: RoutedEdge): RoutedEdge => ({ ...route, points: [route.points[0], { x: 300, y: 0, z: -200 }, route.points[route.points.length - 1]] })
  const leavesUp = (route: RoutedEdge): RoutedEdge => ({ ...route, sourceSide: 'up' })

  /** What is said of three rows changed by `change`, each laid by the router alone and then led as `led` says. */
  const said = (change: (doc: ArchDocument) => void, led: (route: RoutedEdge) => RoutedEdge = (route) => route): NoCable | null => {
    const doc = rows(3, 600, change)
    const routes = new Map([...getRoutes(alone(doc))].map(([id, route]) => [id, led(route)]))
    const why = cableWhy()
    expect(withCables(doc, routes, { ...plain(), why })).toBe(routes)
    return noCableCause(why)
  }

  it.each<[NoCable, string, (doc: ArchDocument) => void, ((route: RoutedEdge) => RoutedEdge)?]>([
    ['layers', 'joins shapes on two layers and keeps a bend point', (doc) => (twoLayers(doc), each(bent)(doc))],
    ['bends', 'keeps a bend point and is led round a shape', each(bent), ledRound],
    ['round', 'is led round a shape and ends inside its shape', each(endsInside), ledRound],
    ['inside', 'ends inside its shape and leaves by a side that points up', each(endsInside), leavesUp],
  ])('says %s where each of the three %s', (cause, _, change, led) => {
    expect(said(change, led)).toBe(cause)
  })

  it('a group whose connectors fell out for different causes says the earliest of them, wherever its connector stands in the document', () => {
    expect(said((doc) => (bent(doc.edges.c0), endsInside(doc.edges.c1)))).toBe('bends')
    expect(said((doc) => (endsInside(doc.edges.c0), bent(doc.edges.c1)))).toBe('bends')
  })
})
