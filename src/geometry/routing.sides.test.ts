import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import { unrotateLocal } from '../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../model/types'
import { nodeFootprint } from './outline'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, ROUTE_METRICS } from './routing'

/**
 * A side of a shape on which one connector arrives and another leaves: an arrowhead on the line another
 * connector leaves by reads as one connector with a branch, so the two stand a lane apart on that side, clear
 * of the lanes two connectors between the same two shapes have there already, and a connector does not run
 * along the line of one that shares a shape with it the other way round.
 */

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string }
type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'> & { id: string; source: string; target: string }

function makeDoc(nodes: NodeSpec[], edges: EdgeSpec[] = []): ArchDocument {
  const doc = createDocument('test')
  for (const spec of nodes) {
    const node = createNode({ label: '', ...spec, layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
  }
  for (const spec of edges) doc.edges[spec.id] = createEdge(spec)
  return doc
}

const LANE = ROUTE_METRICS.laneSpacing

/** How much of route `r` runs on top of route `other` (same line, within a unit), in world units. */
function lengthOnTopOf(r: RoutedEdge, other: RoutedEdge): number {
  let shared = 0
  for (let i = 0; i + 1 < r.points.length; i++) {
    const a = r.points[i]
    const b = r.points[i + 1]
    const piece = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(1, Math.ceil(piece / 2))
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      const near = other.points.some((q, j) => {
        if (j + 1 >= other.points.length) return false
        const n = other.points[j + 1]
        const dx = n.x - q.x
        const dz = n.z - q.z
        const len2 = dx * dx + dz * dz
        const u = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / len2)) : 0
        return Math.hypot(p.x - (q.x + dx * u), p.z - (q.z + dz * u)) < 1
      })
      if (near) shared += piece / steps
    }
  }
  return shared
}

/** How far two routes run on one line (within a unit) in opposite directions, in world units: axis-aligned legs only. */
function opposedOnOneLine(p: RoutedEdge, q: RoutedEdge): number {
  let shared = 0
  for (let i = 0; i + 1 < p.points.length; i++) {
    for (let j = 0; j + 1 < q.points.length; j++) {
      const [a, b, c, d] = [p.points[i], p.points[i + 1], q.points[j], q.points[j + 1]]
      for (const [on, along] of [
        ['x', 'z'],
        ['z', 'x'],
      ] as const) {
        if (Math.abs(a[on] - b[on]) > 1e-6 || Math.abs(c[on] - d[on]) > 1e-6 || Math.abs(a[on] - c[on]) >= 1) continue
        if (Math.sign(b[along] - a[along]) * Math.sign(d[along] - c[along]) >= 0) continue
        shared += Math.max(0, Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along])) - Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along])))
      }
    }
  }
  return shared
}

/** True when two corner-to-corner routes cross each other properly somewhere. */
function cross(p: RoutedEdge, q: RoutedEdge): boolean {
  const side = (a: Vec3, b: Vec3, c: Vec3) => Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x))
  for (let i = 0; i + 1 < p.points.length; i++) {
    for (let j = 0; j + 1 < q.points.length; j++) {
      const [a, b, c, d] = [p.points[i], p.points[i + 1], q.points[j], q.points[j + 1]]
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true
    }
  }
  return false
}

/** How far a point is from the outline of a shape, on the plan. */
function offOutline(node: NodeItem, p: Vec3): number {
  const local = unrotateLocal(node, p.x - node.position.x, p.z - node.position.z)
  const outline = nodeFootprint(node)
  let best = Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const u = len2 > 0 ? Math.max(0, Math.min(1, ((local.x - a.x) * dx + (local.z - a.z) * dz) / len2)) : 0
    best = Math.min(best, Math.hypot(local.x - (a.x + dx * u), local.z - (a.z + dz * u)))
  }
  return best
}

const first = (r: RoutedEdge) => r.points[0]
const last = (r: RoutedEdge) => r.points[r.points.length - 1]

/** A hub with a shape up and to the left of it and one up and to the right. */
const FORK: NodeSpec[] = [
  { id: 'hub', x: 0, z: 0 },
  { id: 'left', x: -320, z: -260 },
  { id: 'right', x: 320, z: -260 },
]
const IN: EdgeSpec = { id: 'in', source: 'left', target: 'hub', sourceSide: 's', targetSide: 'n' }
const OUT: EdgeSpec = { id: 'out', source: 'hub', target: 'right', sourceSide: 'n', targetSide: 's' }

describe('a side where one connector arrives and another leaves', () => {
  it('gives them a lane each, the arriving one on the side it comes from', () => {
    const alone = getRoutes(makeDoc(FORK, [IN])).get('in')!
    const routes = getRoutes(makeDoc(FORK, [IN, OUT]))
    const into = routes.get('in')!
    const out = routes.get('out')!
    // Alone, the connector arrives in the middle of the side; together, they stand a lane apart round it.
    expect(last(alone).x).toBeCloseTo(0, 6)
    expect(last(into).x).toBeCloseTo(-LANE / 2, 6)
    expect(first(out).x).toBeCloseTo(LANE / 2, 6)
    expect(last(into).z).toBeCloseTo(last(alone).z, 6)
    expect(lengthOnTopOf(out, into)).toBeLessThan(2)
    expect(cross(into, out)).toBe(false)
    // Each keeps its shape: the same number of corners, the other end where it was.
    expect(into.points.length).toBe(alone.points.length)
    expect(first(into)).toEqual(first(alone))
    expect(into.sourceSide + into.targetSide).toBe('sn')
  })

  it('does the same whichever of the two was drawn first, and for automatic ends', () => {
    const swapped = getRoutes(makeDoc(FORK, [OUT, IN]))
    expect(last(swapped.get('in')!).x).toBeCloseTo(-LANE / 2, 6)
    expect(first(swapped.get('out')!).x).toBeCloseTo(LANE / 2, 6)
    // Every side automatic: a decision with one way in from the left and one way out to the right, both above it.
    const auto = makeDoc(
      [
        { id: 'hub', x: 0, z: 0, kind: 'diamond' },
        { id: 'left', x: -200, z: -300 },
        { id: 'right', x: 200, z: -300 },
      ],
      [
        { id: 'in', source: 'left', target: 'hub' },
        { id: 'out', source: 'hub', target: 'right' },
      ],
    )
    const routes = getRoutes(auto)
    const into = routes.get('in')!
    const out = routes.get('out')!
    expect(into.targetSide).toBe(out.sourceSide)
    expect(lengthOnTopOf(out, into)).toBeLessThan(2)
    expect(cross(into, out)).toBe(false)
    // On a diamond both ends are on the outline still, either side of the tip.
    expect(offOutline(auto.nodes.hub, last(into))).toBeLessThan(1e-6)
    expect(offOutline(auto.nodes.hub, first(out))).toBeLessThan(1e-6)
    expect(Math.abs(last(into).x - first(out).x)).toBeCloseTo(LANE, 6)
  })

  it('leaves a connector that runs straight on in the middle and moves only the one that bends', () => {
    const doc = makeDoc(
      [
        { id: 'hub', x: 0, z: 0 },
        { id: 'above', x: 0, z: -300 },
        { id: 'right', x: 320, z: -260 },
      ],
      [{ id: 'in', source: 'above', target: 'hub', sourceSide: 's', targetSide: 'n' }, OUT],
    )
    const routes = getRoutes(doc)
    const into = routes.get('in')!
    const out = routes.get('out')!
    expect(into.points.length).toBe(2)
    expect(first(into).x).toBeCloseTo(0, 6)
    expect(last(into).x).toBeCloseTo(0, 6)
    expect(first(out).x).toBeCloseTo(LANE, 6)
    expect(lengthOnTopOf(out, into)).toBeLessThan(2)
  })

  it('puts the one that bends sooner outside when both bend the same way, so they do not cross', () => {
    const nodes: NodeSpec[] = [
      { id: 'hub', x: 0, z: 0 },
      { id: 'far', x: -520, z: -400 },
      { id: 'near', x: -260, z: -200 },
    ]
    for (const edges of [
      [
        { id: 'in', source: 'far', target: 'hub', sourceSide: 's', targetSide: 'n' },
        { id: 'out', source: 'hub', target: 'near', sourceSide: 'n', targetSide: 's' },
      ],
      [
        { id: 'in', source: 'near', target: 'hub', sourceSide: 's', targetSide: 'n' },
        { id: 'out', source: 'hub', target: 'far', sourceSide: 'n', targetSide: 's' },
      ],
    ] as EdgeSpec[][]) {
      const routes = getRoutes(makeDoc(nodes, edges))
      const into = routes.get('in')!
      const out = routes.get('out')!
      expect(Math.abs(last(into).x - first(out).x)).toBeCloseTo(LANE, 6)
      expect(lengthOnTopOf(out, into)).toBeLessThan(2)
      expect(cross(into, out)).toBe(false)
    }
  })

  it('leaves connectors that all leave, or all arrive, on the one line they fan out of', () => {
    const fan = makeDoc(FORK, [
      { id: 'one', source: 'hub', target: 'left', sourceSide: 'n', targetSide: 's' },
      { id: 'two', source: 'hub', target: 'right', sourceSide: 'n', targetSide: 's' },
    ])
    const routes = getRoutes(fan)
    expect(first(routes.get('one')!).x).toBeCloseTo(0, 6)
    expect(first(routes.get('two')!).x).toBeCloseTo(0, 6)
    // A third that arrives between them: the two that leave to either side move out, the lanes a lane apart.
    const mixed = makeDoc(
      [...FORK, { id: 'above', x: 0, z: -300 }],
      [...Object.values(fan.edges).map((e) => ({ id: e.id, source: e.source.nodeId, target: e.target.nodeId, sourceSide: 'n' as const, targetSide: 's' as const })), { id: 'in', source: 'above', target: 'hub', sourceSide: 's', targetSide: 'n' }],
    )
    const all = getRoutes(mixed)
    expect(first(all.get('one')!).x).toBeCloseTo(-LANE, 6)
    expect(last(all.get('in')!).x).toBeCloseTo(0, 6)
    expect(first(all.get('two')!).x).toBeCloseTo(LANE, 6)
  })

  it('leaves an end where it was put, a route through bend points and a curved connector as they were', () => {
    const put = getRoutes(makeDoc(FORK, [IN, { ...OUT, sourceOffset: 0.5 }]))
    expect(last(put.get('in')!).x).toBeCloseTo(0, 6)
    expect(first(put.get('out')!).x).toBeGreaterThan(LANE)
    const bent: EdgeSpec = { ...OUT, waypoints: [{ x: 0, z: -130 }] }
    const through = getRoutes(makeDoc(FORK, [IN, bent]))
    expect(through.get('out')!.points).toEqual(getRoutes(makeDoc(FORK, [bent])).get('out')!.points)
    expect(last(through.get('in')!).x).toBeCloseTo(0, 6)
    const curved: EdgeSpec = { ...OUT, routing: 'curved' }
    const round = getRoutes(makeDoc(FORK, [IN, curved]))
    expect(round.get('out')!.samples).toEqual(getRoutes(makeDoc(FORK, [curved])).get('out')!.samples)
    expect(last(round.get('in')!).x).toBeCloseTo(0, 6)
  })

  it('starts both below the name of a shape with its name under it', () => {
    const doc = makeDoc(
      [
        { id: 'hub', x: 0, z: 0, art: 'tiles/custom-agent', label: 'Order agent' },
        { id: 'left', x: -320, z: 300 },
        { id: 'right', x: 320, z: 300 },
      ],
      [
        { id: 'in', source: 'left', target: 'hub', sourceSide: 'n', targetSide: 's' },
        { id: 'out', source: 'hub', target: 'right', sourceSide: 's', targetSide: 'n' },
      ],
    )
    const alone = getRoutes(makeDoc([{ id: 'hub', x: 0, z: 0, art: 'tiles/custom-agent', label: 'Order agent' }, { id: 'right', x: 320, z: 300 }], [{ id: 'out', source: 'hub', target: 'right', sourceSide: 's', targetSide: 'n' }])).get('out')!
    const routes = getRoutes(doc)
    const into = routes.get('in')!
    const out = routes.get('out')!
    expect(Math.abs(last(into).x - first(out).x)).toBeCloseTo(LANE, 6)
    expect(last(into).z).toBeCloseTo(first(alone).z, 6)
    expect(first(out).z).toBeCloseTo(first(alone).z, 6)
    expect(lengthOnTopOf(out, into)).toBeLessThan(2)
  })

  it('gives the same routes for a fresh copy of the document, and keeps them while nothing changes', () => {
    const doc = makeDoc(FORK, [IN, OUT])
    const routes = getRoutes(doc)
    const copy = getRoutes(structuredClone(doc))
    for (const id of ['in', 'out']) expect(copy.get(id)!.points).toEqual(routes.get(id)!.points)
    const renamed: ArchDocument = { ...doc, name: 'renamed' }
    expect(getRoutes(renamed).get('in')).toBe(routes.get('in'))
    expect(getRoutes(renamed).get('out')).toBe(routes.get('out'))
    // With the other connector gone, the one that is left goes back to the middle of the side.
    const { out: _out, ...rest } = doc.edges
    expect(last(getRoutes({ ...doc, edges: rest }).get('in')!).x).toBeCloseTo(0, 6)
  })
})

describe('a side that also carries the lanes of a two-way pair', () => {
  /** Orders with Database straight above it, both ways, and a shape up to the left and one up to the right. */
  const NODES: NodeSpec[] = [
    { id: 'A', x: 0, z: 0 },
    { id: 'B', x: 0, z: -320 },
    { id: 'C', x: -320, z: -260 },
    { id: 'D', x: 320, z: -260 },
  ]
  const drawn = (order: Array<[string, string]>): EdgeSpec[] => order.map(([source, target]) => ({ id: source + target, source, target }))
  const everyPair = (routes: Map<string, RoutedEdge>) => {
    const all = [...routes.values()]
    return all.flatMap((p, i) => all.slice(i + 1).map((q) => [p, q] as const))
  }

  it('keeps the connector that arrives and the one that leaves off the lanes that run the other way, in whatever order they were drawn', () => {
    const orders: Array<Array<[string, string]>> = [
      [['A', 'B'], ['B', 'A'], ['C', 'A'], ['A', 'D']],
      [['B', 'A'], ['A', 'B'], ['C', 'A'], ['A', 'D']],
      [['C', 'A'], ['A', 'D'], ['A', 'B'], ['B', 'A']],
      [['C', 'A'], ['A', 'D'], ['B', 'A'], ['A', 'B']],
    ]
    for (const order of orders) {
      const routes = getRoutes(makeDoc(NODES, drawn(order)))
      const pair = getRoutes(makeDoc(NODES, drawn(order.filter(([s, t]) => s + t === 'AB' || s + t === 'BA'))))
      // Every end automatic: all four on the north side of A, and the pair in its two lanes as if it were alone.
      expect([routes.get('AB')!.sourceSide, routes.get('BA')!.targetSide, routes.get('CA')!.targetSide, routes.get('AD')!.sourceSide].join('')).toBe('nnnn')
      expect(routes.get('AB')!.points).toEqual(pair.get('AB')!.points)
      expect(routes.get('BA')!.points).toEqual(pair.get('BA')!.points)
      for (const [p, q] of everyPair(routes)) {
        expect(opposedOnOneLine(p, q)).toBeLessThan(2)
        expect(cross(p, q)).toBe(false)
      }
      const leaves = first(routes.get('AB')!).x
      const arrives = last(routes.get('BA')!).x
      const into = last(routes.get('CA')!).x
      const out = first(routes.get('AD')!).x
      expect(Math.abs(leaves - arrives)).toBeCloseTo(LANE, 6)
      if (arrives < leaves) {
        // The pair's lanes run the way the two others come and go: each shares the line that runs its way, as a fan does.
        expect(into).toBeCloseTo(arrives, 6)
        expect(out).toBeCloseTo(leaves, 6)
      } else {
        // They run the other way round: the two others step outside them, a whole lane clear.
        expect(into).toBeCloseTo(leaves - LANE, 6)
        expect(out).toBeCloseTo(arrives + LANE, 6)
      }
    }
    // Both arrangements are met: which one depends on which of the pair was drawn first.
    const xs = (order: Array<[string, string]>) => last(getRoutes(makeDoc(NODES, drawn(order))).get('CA')!).x
    expect(xs(orders[0])).toBeCloseTo(-1.5 * LANE, 6)
    expect(xs(orders[1])).toBeCloseTo(-0.5 * LANE, 6)
  })

  it('leaves a connector on its own between the two lanes of a pair in the middle of the side', () => {
    const routes = getRoutes(makeDoc(NODES, drawn([['A', 'B'], ['B', 'A'], ['C', 'A']])))
    expect(last(routes.get('CA')!).x).toBeCloseTo(0, 6)
    expect(Math.abs(first(routes.get('AB')!).x)).toBeCloseTo(LANE / 2, 6)
  })

  it('steps to the side of a pair that keeps it from crossing the pair: inside one that bends off sooner', () => {
    // The pair bends off to the left close to the hub; the connector from far left bends later, so it belongs to the right of the pair.
    const nodes: NodeSpec[] = [
      { id: 'A', x: 0, z: 0 },
      { id: 'B', x: -320, z: -200 },
      { id: 'C', x: -640, z: -420 },
      { id: 'D', x: 320, z: -260 },
    ]
    const edges: EdgeSpec[] = [
      { id: 'AB', source: 'A', target: 'B', sourceSide: 'n', targetSide: 's' },
      { id: 'BA', source: 'B', target: 'A', sourceSide: 's', targetSide: 'n' },
      { id: 'CA', source: 'C', target: 'A', sourceSide: 's', targetSide: 'n' },
      { id: 'AD', source: 'A', target: 'D', sourceSide: 'n', targetSide: 's' },
    ]
    const routes = getRoutes(makeDoc(nodes, edges))
    const leaves = first(routes.get('AB')!).x
    const arrives = last(routes.get('BA')!).x
    // Drawn in this order the pair leaves on the left and arrives on the right.
    expect(leaves).toBeCloseTo(-LANE / 2, 6)
    expect(arrives).toBeCloseTo(LANE / 2, 6)
    // The connector from far left joins the lane that arrives, and the one that leaves stands a lane beyond it.
    expect(last(routes.get('CA')!).x).toBeCloseTo(arrives, 6)
    expect(first(routes.get('AD')!).x).toBeCloseTo(arrives + LANE, 6)
    for (const [p, q] of everyPair(routes)) expect(opposedOnOneLine(p, q)).toBeLessThan(2)
    // Outside the pair on the left it would have crossed both of the pair's lanes on their way to the left.
    expect(cross(routes.get('CA')!, routes.get('AB')!)).toBe(false)
    expect(cross(routes.get('CA')!, routes.get('BA')!)).toBe(false)
  })

  it('goes back to the plain lanes when the pair goes, and gives the same routes for a fresh copy of the document', () => {
    const doc = makeDoc(NODES, drawn([['A', 'B'], ['B', 'A'], ['C', 'A'], ['A', 'D']]))
    const routes = getRoutes(doc)
    const copy = getRoutes(structuredClone(doc))
    for (const id of Object.keys(doc.edges)) expect(copy.get(id)!.points).toEqual(routes.get(id)!.points)
    expect(last(routes.get('CA')!).x).toBeCloseTo(-1.5 * LANE, 6)
    // One of the pair removed: the other runs up the middle, straight, and the two that bend stand a lane either side of it.
    const { BA: _reply, ...oneWay } = doc.edges
    const without = getRoutes({ ...doc, edges: oneWay })
    expect(first(without.get('AB')!).x).toBeCloseTo(0, 6)
    expect(last(without.get('CA')!).x).toBeCloseTo(-LANE, 6)
    expect(first(without.get('AD')!).x).toBeCloseTo(0, 6)
    // Both removed: the fork as it is on its own.
    const { AB: _request, ...fork } = oneWay
    const plain = getRoutes({ ...doc, edges: fork })
    expect(last(plain.get('CA')!).x).toBeCloseTo(-LANE / 2, 6)
    expect(first(plain.get('AD')!).x).toBeCloseTo(LANE / 2, 6)
  })

  it('steps as far as a short side goes, and stands where it would without the pair on one too short for that', () => {
    const northOf = (width: number) => {
      const nodes = NODES.map((spec) => (spec.id === 'A' ? { ...spec, size: { width, depth: 60, height: 30 } } : spec))
      const edges = drawn([['A', 'B'], ['B', 'A'], ['C', 'A'], ['A', 'D']]).map((spec) => ({
        ...spec,
        sourceSide: spec.source === 'A' ? ('n' as const) : ('s' as const),
        targetSide: spec.target === 'A' ? ('n' as const) : ('s' as const),
      }))
      const doc = makeDoc(nodes, edges)
      const routes = getRoutes(doc)
      for (const edge of Object.values(doc.edges)) {
        const route = routes.get(edge.id)!
        expect(route.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true)
        expect(offOutline(doc.nodes[edge.source.nodeId], first(route))).toBeLessThan(1e-6)
        expect(offOutline(doc.nodes[edge.target.nodeId], last(route))).toBeLessThan(1e-6)
      }
      return routes
    }
    // A connector slides 0.3 of the side's length from its middle at most: 18 on a side of 60, which is clear of the lanes at 7.
    const short = northOf(60)
    expect(last(short.get('CA')!).x).toBeCloseTo(-18, 6)
    expect(first(short.get('AD')!).x).toBeCloseTo(18, 6)
    for (const [p, q] of everyPair(short)) expect(opposedOnOneLine(p, q)).toBeLessThan(2)
    // 12 on a side of 40 is not: the two stand where they would without the pair.
    const shorter = northOf(40)
    expect(last(shorter.get('CA')!).x).toBeCloseTo(-LANE / 2, 6)
    expect(first(shorter.get('AD')!).x).toBeCloseTo(LANE / 2, 6)
  })
})

describe('an end that cannot go where its lane is', () => {
  /** A hub with a neighbour 6 units off its axis to the west: that connector jogs 6 units on its way in, too little to give a lane's width. */
  const nodes: NodeSpec[] = [
    { id: 'hub', x: 0, z: 0 },
    { id: 'near', x: -300, z: -6 },
    { id: 'below', x: -300, z: 620 },
    { id: 'up', x: -560, z: -400 },
    { id: 'down', x: -560, z: 420 },
  ]
  const into: EdgeSpec = { id: 'in', source: 'near', target: 'hub', sourceSide: 'e', targetSide: 'w' }
  const edges: EdgeSpec[] = [
    into,
    { id: 'in2', source: 'below', target: 'hub', sourceSide: 'e', targetSide: 'w' },
    { id: 'out', source: 'hub', target: 'up', sourceSide: 'w', targetSide: 'e' },
    { id: 'out2', source: 'hub', target: 'down', sourceSide: 'w', targetSide: 'e' },
  ]

  it('stays in the middle like one that runs straight on, and the others stand round it', () => {
    const alone = getRoutes(makeDoc(nodes, [into])).get('in')!
    expect(alone.points.length).toBe(4)
    expect(Math.abs(alone.points[2].z - alone.points[1].z)).toBeCloseTo(6, 6)
    const routes = getRoutes(makeDoc(nodes, edges))
    expect(routes.get('in')!.points).toEqual(alone.points)
    // The two that leave stand either side of it, each on the side it bends off to, and the other one that
    // arrives stands beyond the one that leaves on its side. The side is 80 long: four lanes fit 12 apart.
    expect(first(routes.get('out')!).z).toBeCloseTo(-12, 6)
    expect(first(routes.get('out2')!).z).toBeCloseTo(12, 6)
    expect(last(routes.get('in2')!).z).toBeCloseTo(24, 6)
    const all = [...routes.values()]
    for (const p of all) {
      for (const q of all) {
        if (p === q) continue
        expect(opposedOnOneLine(p, q)).toBeLessThan(2)
        expect(cross(p, q)).toBe(false)
      }
    }
  })

  it('lets a single connector that leaves take a whole lane beside it', () => {
    // Half a lane each would do for two that can both move; this one cannot, so the other moves the whole lane.
    const alone = getRoutes(makeDoc(nodes, [into])).get('in')!
    const routes = getRoutes(makeDoc(nodes, [into, edges[2]]))
    expect(routes.get('in')!.points).toEqual(alone.points)
    expect(first(routes.get('out')!).z).toBeCloseTo(-LANE, 6)
    expect(opposedOnOneLine(routes.get('in')!, routes.get('out')!)).toBeLessThan(2)
    expect(cross(routes.get('in')!, routes.get('out')!)).toBe(false)
  })
})

describe('connectors that share a shape', () => {
  /** One connector leaves a hub by its east side and runs down a gap; another comes up the same gap to the hub's north side. */
  const up: EdgeSpec = { id: 'up', source: 'low', target: 'hub', sourceSide: 'e', targetSide: 'n' }
  const down: EdgeSpec = { id: 'down', source: 'hub', target: 'near', sourceSide: 'e', targetSide: 'w' }
  const HUB: NodeSpec[] = [
    { id: 'hub', x: 0, z: 0 },
    { id: 'low', x: 0, z: 300 },
  ]
  /** The gap the second connector climbs alone, and the shapes with a third placed so that the first runs down the very same line. */
  const gap = getRoutes(makeDoc(HUB, [up])).get('up')!.points[1].x
  const GAP: NodeSpec[] = [...HUB, { id: 'near', x: 2 * gap, z: 240 }]

  it('do not run along one line in opposite ways: the later one is moved a lane aside', () => {
    const alone = getRoutes(makeDoc(GAP, [down])).get('down')!
    expect(alone.points[1].x).toBeCloseTo(gap, 6)
    const routes = getRoutes(makeDoc(GAP, [down, up]))
    const first = routes.get('down')!
    const second = routes.get('up')!
    // The first runs where it would run alone; the second keeps its ends and stands a lane aside in the gap.
    expect(first.points).toEqual(alone.points)
    expect(Math.abs(second.points[1].x - gap)).toBeCloseTo(LANE, 6)
    expect(second.points[2].x).toBe(second.points[1].x)
    expect(lengthOnTopOf(second, first)).toBeLessThan(2)
    expect(second.sourceSide + second.targetSide).toBe('en')
    // Drawn the other way round, it is the other one that moves.
    const swapped = getRoutes(makeDoc(GAP, [up, down]))
    expect(swapped.get('up')!.points[1].x).toBeCloseTo(gap, 6)
    expect(Math.abs(swapped.get('down')!.points[1].x - gap)).toBeCloseTo(LANE, 6)
  })

  it('still share a line when they run the same way: a fan stays a fan', () => {
    const doc = makeDoc(
      [
        { id: 'hub', x: 0, z: 0 },
        { id: 'near', x: 400, z: 240 },
        { id: 'far', x: 400, z: 480 },
      ],
      [
        { id: 'one', source: 'hub', target: 'near', sourceSide: 'e', targetSide: 'w' },
        { id: 'two', source: 'hub', target: 'far', sourceSide: 'e', targetSide: 'w' },
      ],
    )
    const routes = getRoutes(doc)
    expect(routes.get('one')!.points[1].x).toBe(routes.get('two')!.points[1].x)
    expect(first(routes.get('one')!)).toEqual(first(routes.get('two')!))
  })
})
