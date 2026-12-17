import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeRouting, NodeItem, Vec2, Vec3 } from '../model/types'
import { nameRoom } from '../scene/nodes/labelLayout'
import { kitchen, tiny } from '../samples/testing'
import { itByTheClock, quickestOf } from '../testing/time'
import { nodeFootprint, outlineExit, pointInOutline } from './outline'
import { loopPlaces } from './loops'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, lineToPoint, ROUTE_METRICS, routeToPoint } from './routing'
import { makeDoc } from './testing/drawing'
import type { EdgeSpec, NodeSpec } from './testing/drawing'

/**
 * A connector with one end in the air (`routeToPoint`): the line a person sees while carrying an end over
 * nothing it can attach to (docs/ARCHITECTURE.md §4.14). It ends on the pointer and is in every other respect
 * the connector's own route.
 */

/** Two boxes side by side, 160 by 80 each, 240 apart, and one connector `e` from the left one to the right one. */
function pair(edge: Omit<EdgeSpec, 'id'> = {}): ArchDocument {
  return makeDoc(
    [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 400, z: 0 },
    ],
    [{ id: 'e', ...edge }],
  )
}

/** The picture of the artwork's own tests: an outline that is not its frame. */
const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')

const ROUTINGS: EdgeRouting[] = ['orthogonal', 'straight', 'curved']
const first = (r: RoutedEdge): Vec3 => r.points[0]
const last = (r: RoutedEdge): Vec3 => r.points[r.points.length - 1]
/** The height a connector meets the two boxes at: where an end of theirs is picked up. */
const heightOf = (doc: ArchDocument, id: string): number => last(getRoutes(doc).get(id)!).y

function carried(doc: ArchDocument, id: string, end: 'source' | 'target', x: number, z: number): RoutedEdge {
  const route = routeToPoint(doc, doc.edges[id], end, { x, y: heightOf(doc, id), z })
  if (!route) throw new Error('no route')
  return route
}

function expectAt(p: Vec3, at: Vec3, what = ''): void {
  expect(p.x, what).toBeCloseTo(at.x, 9)
  expect(p.y, what).toBeCloseTo(at.y, 9)
  expect(p.z, what).toBeCloseTo(at.z, 9)
}

function expectFinite(r: RoutedEdge): void {
  const numbers: number[] = [r.length, r.labelAt.x, r.labelAt.y, r.labelAt.z]
  for (const p of [...r.points, ...r.samples]) numbers.push(p.x, p.y, p.z)
  for (const t of [0, 0.5, 1]) numbers.push(r.pointAt(t).x, r.pointAt(t).z, r.tangentAt(t).x, r.tangentAt(t).z)
  for (const n of numbers) expect(Number.isFinite(n)).toBe(true)
}

/** The legs of a route that climb: two corners over one point of the plan. */
function risers(r: RoutedEdge): Array<{ x: number; z: number }> {
  const found: Array<{ x: number; z: number }> = []
  for (let i = 0; i + 1 < r.points.length; i++) {
    const p = r.points[i]
    const q = r.points[i + 1]
    if (Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9 && Math.abs(p.y - q.y) > 1e-6) found.push({ x: p.x, z: p.z })
  }
  return found
}

/** True when the drawn line passes, on the plan, more than a unit inside the box a shape stands in. */
function runsThrough(r: RoutedEdge, node: NodeItem): boolean {
  const halfWidth = node.size.width / 2 - 1
  const halfDepth = node.size.depth / 2 - 1
  for (let i = 0; i + 1 < r.samples.length; i++) {
    const p = r.samples[i]
    const q = r.samples[i + 1]
    const steps = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z)))
    for (let k = 0; k <= steps; k++) {
      const x = p.x + ((q.x - p.x) * k) / steps
      const z = p.z + ((q.z - p.z) * k) / steps
      if (Math.abs(x - node.position.x) < halfWidth && Math.abs(z - node.position.z) < halfDepth) return true
    }
  }
  return false
}

/** How many units of the drawn line lie inside the outline of a shape (one that is not turned), on the plan. */
function insideOutline(r: RoutedEdge, node: NodeItem): number {
  const outline = nodeFootprint(node)
  let inside = 0
  for (let i = 0; i + 1 < r.samples.length; i++) {
    const p = r.samples[i]
    const q = r.samples[i + 1]
    const run = Math.hypot(q.x - p.x, q.z - p.z)
    const pieces = Math.ceil(run * 4)
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces
      const local = { x: p.x + (q.x - p.x) * t - node.position.x, z: p.z + (q.z - p.z) * t - node.position.z }
      if (pointInOutline(outline, local)) inside += run / pieces
    }
  }
  return inside
}

/**
 * The places `off` units beyond the outline of a shape (one that is not turned), in sixteen directions out of
 * its centre: all but those on its name or within the 12 units of it at which a pointer is on the name.
 */
function ringRound(node: NodeItem, off: number): Vec2[] {
  const outline = nodeFootprint(node)
  const name = nameRoom(node)
  const places: Vec2[] = []
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    const exit = outlineExit(outline, Math.cos(angle), Math.sin(angle))
    const far = Math.hypot(exit.x, exit.z) + off
    const local = { x: Math.cos(angle) * far, z: Math.sin(angle) * far }
    if (name && Math.abs(local.x) < name.halfWidth + 12 && local.z > name.top - 12 && local.z < name.bottom + 12) continue
    places.push({ x: node.position.x + local.x, z: node.position.z + local.z })
  }
  return places
}

/** True when a corner-to-corner run of the route passes through the place, on the plan. */
function passes(r: RoutedEdge, place: Vec2): boolean {
  for (let i = 0; i + 1 < r.points.length; i++) {
    const p = r.points[i]
    const q = r.points[i + 1]
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    const along = length > 0 ? ((place.x - p.x) * (q.x - p.x) + (place.z - p.z) * (q.z - p.z)) / (length * length) : 0
    const t = Math.max(0, Math.min(1, along))
    if (Math.hypot(p.x + (q.x - p.x) * t - place.x, p.z + (q.z - p.z) * t - place.z) < 1e-6) return true
  }
  return false
}

describe('a connector with one end in the air', () => {
  const POINTS: Array<[number, number]> = [
    [250, 60],
    [250, 0],
    [-200, 30],
    [0, 300],
    [600, -90],
  ]

  it.each(ROUTINGS)('a %s connector ends on the point, at the height its end was picked up at, and every number is finite', (routing) => {
    const doc = pair({ routing })
    const y = heightOf(doc, 'e')
    for (const [x, z] of POINTS) {
      const route = carried(doc, 'e', 'target', x, z)
      expectAt(last(route), { x, y, z }, `${x}, ${z}`)
      expectAt(route.samples[route.samples.length - 1], { x, y, z }, `the drawn line, ${x}, ${z}`)
      expectAt(route.pointAt(1), { x, y, z })
      expectFinite(route)
    }
  })

  it.each(ROUTINGS)('carries the source end of a %s connector as it does the target end: the line begins on the point', (routing) => {
    const doc = pair({ routing })
    const route = carried(doc, 'e', 'source', 150, 40)
    expectAt(first(route), { x: 150, y: heightOf(doc, 'e'), z: 40 })
    // The end that stays is the document's: on the shape it is on, facing the point.
    expect(route.targetSide).toBe('w')
    expect(last(route).x).toBeCloseTo(320, 6)
    expectFinite(route)
  })

  it('a right-angled connector arrives square: its last leg runs along an axis into the point', () => {
    const doc = pair()
    for (const [x, z] of POINTS) {
      const route = carried(doc, 'e', 'target', x, z)
      const before = route.points[route.points.length - 2]
      expect(Math.min(Math.abs(before.x - x), Math.abs(before.z - z)), `${x}, ${z}`).toBeLessThan(1e-9)
      const arrives = route.tangentAt(1)
      expect(Math.max(Math.abs(arrives.x), Math.abs(arrives.z)), `${x}, ${z}`).toBeCloseTo(1, 9)
    }
  })

  it('an automatic end that stays turns to the side that faces the point, as it will when the end lands', () => {
    const doc = pair()
    expect(getRoutes(doc).get('e')!.sourceSide).toBe('e')
    expect(carried(doc, 'e', 'target', 250, 60).sourceSide).toBe('e')
    expect(carried(doc, 'e', 'target', -200, 30).sourceSide).toBe('w')
    expect(carried(doc, 'e', 'target', 0, 300).sourceSide).toBe('s')
    expect(carried(doc, 'e', 'target', 20, -300).sourceSide).toBe('n')
    // In the middle of the side it turned to: it has no lane there.
    expectAt(first(carried(doc, 'e', 'target', -200, 30)), { x: -80, y: heightOf(doc, 'e'), z: 0 })
  })

  it.each(ROUTINGS)('an end of a %s connector that was put somewhere keeps its place, and one put on a side keeps its side', (routing) => {
    const placed = pair({ routing, sourceSide: 'n', sourceOffset: 0.5 })
    const sided = pair({ routing, sourceSide: 'n' })
    for (const [x, z] of POINTS) {
      const route = carried(placed, 'e', 'target', x, z)
      expect(route.sourceSide).toBe('n')
      expectAt(first(route), first(getRoutes(placed).get('e')!), `${x}, ${z}`)
      expect(carried(sided, 'e', 'target', x, z).sourceSide).toBe('n')
    }
  })

  describe('the end that stays keeps the lane the document gave it (right-angled connectors)', () => {
    it('a request and its reply between the same two shapes: each begins at the very point it has in the document', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 400, z: 0 },
        ],
        [
          { id: 'request', source: 'a', target: 'b' },
          { id: 'reply', source: 'b', target: 'a' },
        ],
      )
      const request = getRoutes(doc).get('request')!
      const reply = getRoutes(doc).get('reply')!
      // They stand a lane apart on the east side of `a`: neither is in its middle.
      expect(Math.abs(first(request).z - last(reply).z)).toBeGreaterThan(10)
      for (const [x, z] of [
        [250, 0],
        [250, 3],
        [250, -150],
        [120, 5],
        [95, 30],
        [300, 200],
      ]) {
        expectAt(first(carried(doc, 'request', 'target', x, z)), first(request), `the request, ${x}, ${z}`)
        expectAt(last(carried(doc, 'reply', 'source', x, z)), last(reply), `the reply, ${x}, ${z}`)
      }
    })

    it('a side that one connector leaves and another arrives on: each stays where it stood', () => {
      const doc = makeDoc(
        [
          { id: 'm', x: 0, z: 0 },
          { id: 'p', x: 400, z: -150 },
          { id: 'q', x: 400, z: 150 },
        ],
        [
          { id: 'out', source: 'm', target: 'p' },
          { id: 'in', source: 'q', target: 'm' },
        ],
      )
      const out = getRoutes(doc).get('out')!
      const into = getRoutes(doc).get('in')!
      expect(first(out).z).not.toBeCloseTo(last(into).z, 3)
      for (const [x, z] of [
        [250, 0],
        [250, -150],
        [250, 200],
        [120, -5],
      ]) {
        expectAt(first(carried(doc, 'out', 'target', x, z)), first(out), `${x}, ${z}`)
        expectAt(last(carried(doc, 'in', 'source', x, z)), last(into), `${x}, ${z}`)
      }
    })

    it('on a turned round shape, and below the name of a shape with its name underneath', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0, kind: 'ellipse', rotation: 20 },
          { id: 'b', x: 400, z: 40, kind: 'person', label: 'Customer' },
          { id: 'c', x: 400, z: 400 },
        ],
        [
          { id: 'request', source: 'a', target: 'b' },
          { id: 'reply', source: 'b', target: 'a' },
          { id: 'down', source: 'b', target: 'c' },
          { id: 'up', source: 'c', target: 'b' },
        ],
      )
      const routes = getRoutes(doc)
      expectAt(first(carried(doc, 'request', 'target', 300, -100)), first(routes.get('request')!))
      expectAt(last(carried(doc, 'reply', 'source', 300, -100)), last(routes.get('reply')!))
      // Straight below the person the end stays on the south side, below the name, in its lane.
      const down = carried(doc, 'down', 'target', 420, 330)
      expect(down.sourceSide).toBe('s')
      expectAt(first(down), first(routes.get('down')!))
    })

    /** Shapes on which a lane beside the middle of one side stands on a slope that the next side reaches too. */
    const TWO_SIDED: Array<{ on: string; shape: Omit<NodeSpec, 'id'>; b: Vec2; points: Array<[number, number]> }> = [
      { on: 'a diamond', shape: { kind: 'diamond' }, b: { x: 460, z: 0 }, points: [[310, -80], [360, 60], [240, 10]] },
      {
        on: 'a flat round shape',
        shape: { kind: 'ellipse', size: { width: 120, depth: 50, height: 20 } },
        b: { x: -460, z: 30 },
        points: [[-400, -120], [-360, 90], [-240, 40]],
      },
    ]

    it.each(TWO_SIDED)('on $on, where a point of one side is a place of the next side too', ({ shape, b, points }) => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0, ...shape },
          { id: 'b', ...b },
        ],
        [
          { id: 'request', source: 'a', target: 'b' },
          { id: 'reply', source: 'b', target: 'a' },
        ],
      )
      const request = getRoutes(doc).get('request')!
      const reply = getRoutes(doc).get('reply')!
      // Each stands a lane off the tip, on a slope that the neighbouring side reaches as well.
      expect(Math.abs(first(request).z - last(reply).z)).toBeGreaterThan(10)
      for (const [px, pz] of points) {
        expectAt(first(carried(doc, 'request', 'target', px, pz)), first(request), `the request, ${px}, ${pz}`)
        expectAt(last(carried(doc, 'reply', 'source', px, pz)), last(reply), `the reply, ${px}, ${pz}`)
      }
    })

    it('once the router turns the end to another side it stands in the middle of that side', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 400, z: 0 },
        ],
        [
          { id: 'request', source: 'a', target: 'b' },
          { id: 'reply', source: 'b', target: 'a' },
        ],
      )
      const route = carried(doc, 'request', 'target', 0, 300)
      expect(route.sourceSide).toBe('s')
      expectAt(first(route), { x: 0, y: heightOf(doc, 'request'), z: 40 })
    })

    it('a straight and a curved connector take no lane in the air: the end that stays is in the middle of its side', () => {
      for (const routing of ['straight', 'curved'] as const) {
        const doc = makeDoc(
          [
            { id: 'a', x: 0, z: 0 },
            { id: 'b', x: 400, z: 0 },
          ],
          [
            { id: 'request', source: 'a', target: 'b', routing, sourceSide: 'e' },
            { id: 'reply', source: 'b', target: 'a', routing, targetSide: 'e' },
          ],
        )
        expect(first(getRoutes(doc).get('request')!).z, routing).not.toBeCloseTo(0, 3)
        expect(first(carried(doc, 'request', 'target', 250, 0)).z, routing).toBeCloseTo(0, 9)
      }
    })
  })

  it('bend points are kept: the line still runs through them', () => {
    const doc = pair({ waypoints: [{ x: 200, z: -150 }] })
    for (const routing of ROUTINGS) {
      const edge = { ...doc.edges.e, routing }
      const route = routeToPoint(doc, edge, 'target', { x: 300, y: heightOf(doc, 'e'), z: 150 })!
      expect(route.points.some((p) => Math.abs(p.x - 200) < 1e-9 && Math.abs(p.z + 150) < 1e-9), routing).toBe(true)
      expectAt(last(route), { x: 300, y: heightOf(doc, 'e'), z: 150 }, routing)
    }
  })

  it('between two layers a right-angled connector keeps one riser, half way along the line, whichever end is carried', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 300, layer: 1 },
      ],
      [{ id: 'e' }],
      2,
    )
    const was = getRoutes(doc).get('e')!
    expect(risers(was)).toHaveLength(1)
    const low = first(was).y
    const high = last(was).y
    expect(high - low).toBeGreaterThan(100)

    // The upper end, carried on its own layer: the line climbs once, to the height the end was picked up at.
    const upper = routeToPoint(doc, doc.edges.e, 'target', { x: 300, y: high, z: 100 })!
    expect(risers(upper)).toHaveLength(1)
    expectAt(first(upper), { ...first(upper), y: low })
    expectAt(last(upper), { x: 300, y: high, z: 100 })
    // Half way along the plan of the line: (80, 0) east to x 190, south to z 100, east to (300, 100).
    expect(risers(upper)[0].x).toBeCloseTo(190, 6)
    expect(risers(upper)[0].z).toBeCloseTo(50, 6)

    // The lower end, carried on its own layer.
    const lower = routeToPoint(doc, doc.edges.e, 'source', { x: 100, y: low, z: 300 })!
    expect(risers(lower)).toHaveLength(1)
    expectAt(first(lower), { x: 100, y: low, z: 300 })
    expect(last(lower).y).toBeCloseTo(high, 9)
    expectFinite(lower)
  })

  it('answers null where a shape is missing, and where the point stands in the shape at the other end', () => {
    const doc = pair()
    const y = heightOf(doc, 'e')
    // In `a`, the shape the connector comes from: a connector does not run from a shape to itself.
    expect(routeToPoint(doc, doc.edges.e, 'target', { x: 60, y, z: 20 })).toBeNull()
    expect(routeToPoint(doc, doc.edges.e, 'source', { x: 400, y, z: -30 })).toBeNull()
    // In the shape the end left it is routed: that shape is no obstacle to a point that stands in it.
    expectAt(last(routeToPoint(doc, doc.edges.e, 'target', { x: 400, y, z: 0 })!), { x: 400, y, z: 0 })
    const gone = { ...doc, nodes: { a: doc.nodes.a } }
    expect(routeToPoint(gone, doc.edges.e, 'target', { x: 250, y, z: 60 })).toBeNull()
    expect(routeToPoint(gone, doc.edges.e, 'source', { x: 250, y, z: 60 })).toBeNull()
  })

  it.each(ROUTINGS)('the plain line of a %s connector runs straight from the end that stays, where the document has it, to the point', (routing) => {
    const doc = pair({ routing })
    const was = getRoutes(doc).get('e')!
    // In `a`, where no route leads: the target end is carried over the shape the connector comes from.
    const inA = { x: 60, y: heightOf(doc, 'e'), z: 20 }
    const toTarget = lineToPoint(doc, doc.edges.e, 'target', inA)!
    expect(toTarget.points).toEqual([first(was), inA])
    expect(toTarget.samples).toEqual(toTarget.points)
    expectFinite(toTarget)
    // Off the sheet altogether (a sheet seen edge-on): the line climbs to the point.
    const above = { x: 250, y: 140, z: -30 }
    const toSource = lineToPoint(doc, doc.edges.e, 'source', above)!
    expect(toSource.points).toEqual([above, last(was)])
    expect(toSource.id).toBe('e')
    expectFinite(toSource)
    // Nothing was laid into the document.
    expect(getRoutes(doc).get('e')).toBe(was)
  })

  it('the plain line has every number finite on the very place of the end that stays, and there is none for a connector the document does not route', () => {
    const doc = pair()
    const was = getRoutes(doc).get('e')!
    expectFinite(lineToPoint(doc, doc.edges.e, 'target', first(was))!)
    expect(lineToPoint(doc, { ...doc.edges.e, id: 'nobody' }, 'target', { x: 60, y: 0, z: 20 })).toBeNull()
  })

  it('just off the shape the end left the line is as short as it can be, and behind that shape it goes round it', () => {
    const doc = pair()
    // 10 units off the west side of `b`, where the end was: one straight run, no bend.
    const near = carried(doc, 'e', 'target', 310, 0)
    expect(near.points).toHaveLength(2)
    expectFinite(near)
    // 10 units above it: two bends, and the line stays off the shape.
    const above = carried(doc, 'e', 'target', 400, -50)
    expect(above.points).toHaveLength(4)
    expectFinite(above)
    // Behind it: `a` turns to its south side and the line passes under `b`, two bends, through no shape.
    const behind = carried(doc, 'e', 'target', 520, 10)
    expect(behind.sourceSide).toBe('s')
    expect(behind.points).toHaveLength(4)
    for (const p of behind.samples.slice(0, -1)) expect(p.x > 320 && p.x < 480 && p.z > -40 && p.z < 40).toBe(false)
    expectFinite(behind)
  })

  describe('the shape the end left is gone round, between two layers as on one', () => {
    /** `a` and, 400 units south of it, `b`, on one layer or with `a` on the layer above; the connector `e` runs from `a` to `b`. */
    function stacked(layers: 1 | 2, edge: Omit<EdgeSpec, 'id'> = {}): ArchDocument {
      return makeDoc(
        [
          { id: 'a', x: 0, z: -400, layer: layers - 1 },
          { id: 'b', x: 0, z: 0 },
        ],
        [{ id: 'e', ...edge }],
        layers,
      )
    }
    /** Off `b` on the side away from `a`, and beside it. */
    const BEYOND: Array<[number, number]> = [
      [0, 110],
      [60, 110],
      [-60, 120],
      [150, 0],
      [-150, 30],
    ]

    it.each([
      [1, 'orthogonal'],
      [2, 'orthogonal'],
      [1, 'curved'],
      [2, 'curved'],
    ] as const)('with %i layer(s) a %s connector reaches a point beyond that shape without passing through it', (layers, routing) => {
      const doc = stacked(layers, { routing })
      const y = last(getRoutes(doc).get('e')!).y
      for (const [x, z] of BEYOND) {
        const route = routeToPoint(doc, doc.edges.e, 'target', { x, y, z })!
        expect(runsThrough(route, doc.nodes.b), `${x}, ${z}`).toBe(false)
        expectAt(last(route), { x, y, z }, `${x}, ${z}`)
        expectFinite(route)
      }
    })

    it.each([1, 2] as const)('with %i layer(s) a connector whose bend points led it into that shape turns away before it, with the bend points it will have when it lands', (layers) => {
      // East out of `a`, south, and west to a corner above the middle of `b`: from there the line ran into `b`.
      const waypoints = [
        { x: 200, z: -400 },
        { x: 200, z: -150 },
        { x: 0, z: -150 },
      ]
      const doc = stacked(layers, { sourceSide: 'e', targetSide: 'n', waypoints })
      const was = getRoutes(doc).get('e')!
      expectAt(last(was), { x: 0, y: last(was).y, z: -40 })
      for (const [x, z] of BEYOND) {
        const route = routeToPoint(doc, doc.edges.e, 'target', { x, y: last(was).y, z })!
        expect(runsThrough(route, doc.nodes.b), `${x}, ${z}`).toBe(false)
        // The bend points that stay are the first the route passes: the one beside the carried end goes first,
        // and only where the line would turn back on itself more often than the line as it was.
        const stay = waypoints.map((bend) => passes(route, bend))
        expect(stay.slice(0, 2), `${x}, ${z}: the two bend points beside the end that stays`).toEqual([true, true])
        expect(loopPlaces(route.points, ROUTE_METRICS.stub).length, `${x}, ${z}`).toBeLessThanOrEqual(loopPlaces(was.points, ROUTE_METRICS.stub).length)
        expectAt(last(route), { x, y: last(was).y, z }, `${x}, ${z}`)
      }
    })

    it('a zone the end left is crossed, as every line crosses a zone to what is inside it', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: -400, layer: 1 },
          { id: 'b', x: 0, z: 0, kind: 'zone' },
        ],
        [{ id: 'e' }],
        2,
      )
      const y = last(getRoutes(doc).get('e')!).y
      const route = routeToPoint(doc, doc.edges.e, 'target', { x: 0, y, z: doc.nodes.b.size.depth / 2 + 60 })!
      expect(runsThrough(route, doc.nodes.b)).toBe(true)
    })
  })

  describe('close to the shape the end left the line keeps out of its outline', () => {
    /** Shapes whose outline is not their box: beside a tip, in a corner or beside the name a point is in the box and over nothing. */
    const LEFT: Array<{ on: string; shape: Omit<NodeSpec, 'id' | 'x' | 'z'> }> = [
      { on: 'a diamond', shape: { kind: 'diamond', size: { width: 150, depth: 110 } } },
      { on: 'a round shape', shape: { kind: 'ellipse', size: { width: 160, depth: 100 } } },
      { on: 'a picture with its name underneath', shape: { artSvg: ROBOT, label: 'Robot' } },
      { on: 'a person with a long name underneath', shape: { kind: 'person', label: 'Customer of the month' } },
    ]
    /** Bend points that lead the line into the shape from above, as in the tests of the two layers. */
    const INTO: Omit<EdgeSpec, 'id'> = {
      sourceSide: 'e',
      targetSide: 'n',
      waypoints: [
        { x: 200, z: -400 },
        { x: 200, z: -150 },
        { x: 0, z: -150 },
      ],
    }
    const LINES: Array<{ line: string; edge: Omit<EdgeSpec, 'id'> }> = [
      { line: 'a right-angled connector', edge: {} },
      { line: 'a right-angled connector with bend points', edge: INTO },
      { line: 'a curved connector', edge: { routing: 'curved' } },
    ]
    const CASES = LEFT.flatMap((left) => LINES.flatMap((line) => ([1, 2] as const).map((layers) => ({ ...left, ...line, layers }))))

    it.each(CASES)('$line, $layers layer(s): 14 to 45 units round $on', ({ shape, edge, layers }) => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: -400, layer: layers - 1 },
          { id: 'b', x: 0, z: 0, ...shape },
        ],
        [{ id: 'e', ...edge }],
        layers,
      )
      const y = last(getRoutes(doc).get('e')!).y
      for (const off of [14, 20, 30, 45]) {
        for (const { x, z } of ringRound(doc.nodes.b, off)) {
          const route = routeToPoint(doc, doc.edges.e, 'target', { x, y, z })!
          expect(insideOutline(route, doc.nodes.b), `${off} units off, at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(0)
          expectAt(last(route), { x, y, z }, `${off} units off, at ${x.toFixed(0)}, ${z.toFixed(0)}`)
          expectFinite(route)
        }
      }
    })

    it('a place in the corner of a diamond\'s box is reached round the diamond: the line comes up to it from below', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: -200, z: 0 },
          { id: 'b', x: 40, z: 0, kind: 'diamond', size: { width: 150, depth: 110 } },
        ],
        [{ id: 'e' }],
      )
      // Level with the place the diamond reaches to x = 77; its box to x = 115 and down to z = 55.
      const route = carried(doc, 'e', 'target', 106, 28)
      expect(insideOutline(route, doc.nodes.b)).toBe(0)
      expect(route.targetSide).toBe('s')
      const before = route.points[route.points.length - 2]
      expect(before.x).toBeCloseTo(106, 6)
      expect(before.z).toBeGreaterThan(55)
    })

    it('where the side the router chose leads through that shape, the side that keeps out of it with the fewest bends has the end', () => {
      // East out of `a` to a bend point above `b`, and down into its north side.
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 300, z: 200 },
        ],
        [{ id: 'e', sourceSide: 'e', targetSide: 'n', waypoints: [{ x: 300, z: 0 }] }],
      )
      // 10 units below `b`, straight under the bend point: arriving from above, the line would come down through `b`.
      const route = carried(doc, 'e', 'target', 300, 250)
      expect(runsThrough(route, doc.nodes.b)).toBe(false)
      expect(passes(route, { x: 300, z: 0 })).toBe(true)
      // On past the bend point, down beside `b` and back under it: two bends, where any other side takes more.
      expect(route.targetSide).toBe('e')
      expect(route.points).toHaveLength(4)
    })

    it('a zone the end left turns the end to no other side: the line comes down through it, as every line crosses a zone', () => {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 300, z: 300, kind: 'zone', size: { width: 300, depth: 200 } },
        ],
        [{ id: 'e', sourceSide: 'e', targetSide: 'n', waypoints: [{ x: 300, z: 0 }] }],
      )
      // 10 units below the zone, straight under the bend point.
      const route = carried(doc, 'e', 'target', 300, 410)
      expect(route.targetSide).toBe('n')
      expect(route.points).toHaveLength(3)
      expect(runsThrough(route, doc.nodes.b)).toBe(true)
    })
  })

  it('a point that is no number is read as the origin at the height the end left: the numbers stay finite', () => {
    const doc = pair()
    const nowhere = { x: Number.NaN, y: Number.NaN, z: Infinity }
    for (const routing of ROUTINGS) {
      const route = routeToPoint(doc, { ...doc.edges.e, routing }, 'source', nowhere)!
      expectAt(first(route), { x: 0, y: heightOf(doc, 'e'), z: 0 }, routing)
      expectFinite(route)
    }
    // The origin lies in `a`, the shape at the other end of the target.
    expect(routeToPoint(doc, doc.edges.e, 'target', nowhere)).toBeNull()
  })

  it('lays nothing into the document: every route of the document is the same object before and after', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 0 },
        { id: 'c', x: 200, z: 200 },
      ],
      [
        { id: 'e' },
        { id: 'back', source: 'b', target: 'a' },
        { id: 'other', source: 'c', target: 'a' },
      ],
    )
    const routes = getRoutes(doc)
    const before = new Map(routes)
    const y = heightOf(doc, 'e')
    for (const [x, z] of [...POINTS, [200, 150] as [number, number]]) {
      routeToPoint(doc, doc.edges.e, 'target', { x, y, z })
      routeToPoint(doc, doc.edges.back, 'source', { x, y, z })
    }
    expect(getRoutes(doc)).toBe(routes)
    expect(routes.size).toBe(before.size)
    for (const [id, route] of before) expect(routes.get(id), id).toBe(route)
  })

  itByTheClock('is cheap enough to ask at every move of a drag', () => {
    const nodes: NodeSpec[] = [
      { id: 'a', x: 0, z: 0, kind: 'cloud', rotation: 15 },
      { id: 'b', x: 420, z: 260, artSvg: ROBOT },
    ]
    // A dozen shapes for the line to go round.
    for (let i = 0; i < 12; i++) nodes.push({ id: `n${i}`, x: -300 + (i % 4) * 300, z: -400 + Math.floor(i / 4) * 350 })
    const doc = makeDoc(nodes, [{ id: 'e' }])
    const y = heightOf(doc, 'e')
    const ms = quickestOf(3, () => {
      for (let i = 0; i < 400; i++) {
        const route = routeToPoint(doc, doc.edges.e, i % 2 ? 'source' : 'target', { x: 200 + 500 * Math.cos(i / 30), y, z: 100 + 400 * Math.sin(i / 30) })
        if (route) expectFinite(route)
      }
    })
    // 400 askings, checks included, take about 0.2 s on a quiet machine: the bound of `routeEdge` in routing.ends.test.ts.
    expect(ms).toBeLessThan(5000)
  })
})

describe('a carried connector with bend points is drawn with the bend points it will have when it lands', () => {
  /** How often a line turns back on itself, as rule D counts it. */
  const turns = (r: RoutedEdge): number => loopPlaces(r.points, ROUTE_METRICS.stub).length
  const through = (r: RoutedEdge, bend: Vec2): boolean => passes(r, bend)
  /** The kitchen example's elbowed connector (south out of the parallelogram, west into the pipe) with its long leg slid 54 units down: two bend points. */
  const NEAR: Vec2 = { x: -400, z: 154 }
  const FAR: Vec2 = { x: 77, z: 154 }
  function slid(routing: EdgeRouting = 'orthogonal'): ArchDocument {
    const doc = kitchen()
    doc.edges.e_7 = { ...doc.edges.e_7, routing, waypoints: [NEAR, FAR] }
    return doc
  }

  it('behind its bend points the line does not run out to them and back: those that would make it turn back are given back, as the release gives them back', () => {
    const doc = slid()
    expect(turns(getRoutes(doc).get('e_7')!)).toBe(0)
    // Left of the far bend point: with both, the line ran out to it and came back a lane beside itself.
    for (const [x, z] of [[-300, 300], [-400, 230], [-200, 120], [0, 300]]) {
      const route = carried(doc, 'e_7', 'target', x, z)
      expect(turns(route), `${x}, ${z}`).toBe(0)
      expect(through(route, FAR), `${x}, ${z}: the far bend point`).toBe(false)
      expect(Math.max(...route.points.map((p) => p.x)), `${x}, ${z}: how far east the line runs`).toBeLessThanOrEqual(Math.max(x, NEAR.x) + 1e-6)
      expectFinite(route)
    }
    // Nothing was laid into the document: it keeps both bend points, and its own route.
    expect(doc.edges.e_7.waypoints).toEqual([NEAR, FAR])
    expect(through(getRoutes(doc).get('e_7')!, FAR)).toBe(true)
  })

  it('where the line through them does not turn back they all stay', () => {
    const route = carried(slid(), 'e_7', 'target', 300, 300)
    expect(turns(route)).toBe(0)
    expect(through(route, NEAR)).toBe(true)
    expect(through(route, FAR)).toBe(true)
  })

  it('the carried source end gives back the bend point beside IT, and keeps the one beside the end that stays', () => {
    const route = carried(slid(), 'e_7', 'source', 300, 300)
    expect(turns(route)).toBe(0)
    expect(through(route, NEAR)).toBe(false)
    expect(through(route, FAR)).toBe(true)
  })

  it.each(['straight', 'curved'] as const)('a %s connector keeps every bend point: the rule is the right-angled connectors\'', (routing) => {
    const route = carried(slid(routing), 'e_7', 'target', -300, 300)
    for (const bend of [NEAR, FAR]) expect(route.samples.some((p) => Math.hypot(p.x - bend.x, p.z - bend.z) < 1), `${bend.x}, ${bend.z}`).toBe(true)
  })

  it("behind its bend points the line runs out to none of them and back, however wide the turn: the look's own case, the end at the pipe carried beside the note", () => {
    // The long leg dragged 45 px down lies 5 units inside the note's box: the line as it was lifts over the
    // note and dips 11 units beside the pipe, one turn back by rule D's count. In the air beside the note
    // that dip is gone, and the count let the turn at the far bend point stand in its place.
    const far: Vec2 = { x: 77, z: 160 }
    const doc = kitchen()
    doc.edges.e_7 = { ...doc.edges.e_7, waypoints: [{ x: -400, z: 160 }, far] }
    expect(turns(getRoutes(doc).get('e_7')!)).toBe(1)
    for (const [x, z] of [[-363.8, 184.8], [-324, 230.6]]) {
      const route = carried(doc, 'e_7', 'target', x, z)
      expect(through(route, far), `${x}, ${z}: the far bend point`).toBe(false)
      // The place lies south-east of where the line leaves the parallelogram: it has no need to run west.
      expect(route.points.some((p, i) => i > 0 && p.x < route.points[i - 1].x - 1e-6), `${x}, ${z}: a leg that runs west`).toBe(false)
    }
  })

  it('a line that turned back before its end was picked up keeps what it had', () => {
    // The smallest example's one leg with a bend point 40 units beside its middle: the document's own line turns back once.
    const doc = tiny()
    const bend = { x: -80, z: 40 }
    doc.edges.e_ab = { ...doc.edges.e_ab, waypoints: [bend] }
    expect(turns(getRoutes(doc).get('e_ab')!)).toBe(1)
    const route = carried(doc, 'e_ab', 'target', -30, 10)
    expect(turns(route)).toBe(1)
    expect(through(route, bend)).toBe(true)
  })
})
