import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import type { ArchDocument, EdgeRouting, Vec3 } from '../model/types'
import { captionBlock } from '../scene/nodes/labelLayout'
import { searchSteps } from './path'
import type { RoutedEdge } from './routeTypes'
import { dragOfShapes, getRoutes, ROUTE_METRICS, routeEdge } from './routing'
import { lengthInside } from './testing/insideShape'
import { withTheWalkFirst } from './testing/theWalkFirst'
import { itByTheClock } from '../testing/time'

/**
 * Routes and the shapes around them: a connector goes round a shape that stands in its way, and an automatic
 * end keeps off a side where a connector that was put there runs the other way.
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

/** The same document with some shapes moved (new node objects, as an edit makes them; the rest keep their identity). */
function moved(doc: ArchDocument, to: Record<string, { x: number; z: number }>): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const [id, position] of Object.entries(to)) nodes[id] = { ...nodes[id], position }
  return { ...doc, nodes }
}

/** How much of route `r` runs on top of route `other` (same line, within a unit), in world units. */
function lengthOnTopOf(r: RoutedEdge, other: RoutedEdge): number {
  let shared = 0
  for (let i = 0; i + 1 < r.samples.length; i++) {
    const a = r.samples[i]
    const b = r.samples[i + 1]
    const piece = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(1, Math.ceil(piece / 2))
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      const near = other.samples.some((q, j) => {
        if (j + 1 >= other.samples.length) return false
        const n = other.samples[j + 1]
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

const plan = (points: readonly Vec3[]) => points.map((p) => ({ x: p.x, z: p.z }))

function expectFinite(r: RoutedEdge): void {
  for (const p of [...r.points, ...r.samples]) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true)
  }
  expect(Number.isFinite(r.length)).toBe(true)
}

/** The row of the "tiny" example: a client, a route and a database, joined left to right. */
function row(extra: EdgeSpec[] = [], routing: EdgeRouting = 'orthogonal'): ArchDocument {
  return makeDoc(
    [
      { id: 'client', x: -200, z: 0 },
      { id: 'route', x: 40, z: 0, kind: 'diamond' },
      { id: 'database', x: 280, z: 0, kind: 'cylinder' },
    ],
    [
      { id: 'in', source: 'client', target: 'route', routing },
      { id: 'out', source: 'route', target: 'database', routing },
      ...extra,
    ],
  )
}

describe('a shape that stands in the way', () => {
  it('is gone round by a connector that closes a loop along a row, which no longer lies on the others', () => {
    const doc = row([{ id: 'back', source: 'database', target: 'client' }])
    const routes = getRoutes(doc)
    const back = routes.get('back')!
    expect(lengthInside(back, doc.nodes.route)).toBe(0)
    expect(lengthInside(back, doc.nodes.client)).toBe(0)
    expect(lengthInside(back, doc.nodes.database)).toBe(0)
    // A loop under (or over) the row: two bends, not a bracket over the shape in the middle.
    expect(back.points).toHaveLength(4)
    expect(back.sourceSide).toBe(back.targetSide)
    expect(['n', 's']).toContain(back.sourceSide)
    expect(lengthOnTopOf(back, routes.get('in')!)).toBe(0)
    expect(lengthOnTopOf(back, routes.get('out')!)).toBe(0)
    // The two that were fine are what they were.
    const before = getRoutes(row())
    expect(plan(routes.get('in')!.points)).toEqual(plan(before.get('in')!.points))
    expect(plan(routes.get('out')!.points)).toEqual(plan(before.get('out')!.points))
  })

  it('is gone round by a curved connector too, and a straight one stays the straight line it was asked to be', () => {
    const curved = row([{ id: 'back', source: 'database', target: 'client', routing: 'curved' }])
    expect(lengthInside(getRoutes(curved).get('back')!, curved.nodes.route)).toBe(0)
    const straight = row([{ id: 'back', source: 'database', target: 'client', routing: 'straight' }])
    const line = getRoutes(straight).get('back')!
    expect(line.points).toHaveLength(2)
    expect(lengthInside(line, straight.nodes.route)).toBeGreaterThan(100)
  })

  it('is gone round between sides that were put by hand, without changing them', () => {
    for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
      const doc = row([{ id: 'back', source: 'database', target: 'client', sourceSide: 'w', targetSide: 'e', routing }])
      const back = getRoutes(doc).get('back')!
      expect(back.sourceSide).toBe('w')
      expect(back.targetSide).toBe('e')
      expect(lengthInside(back, doc.nodes.route), routing).toBe(0)
      // It leaves and arrives square to the two sides all the same.
      expect(back.tangentAt(0).x, routing).toBeLessThan(-0.9)
      expect(back.tangentAt(1).x, routing).toBeLessThan(-0.9)
      expectFinite(back)
    }
  })

  it('is gone round by a connector pulled from a dot: the free end takes a side that needs no way through', () => {
    // Route's east dot, a new shape below the database: straight on and down would run through the database.
    const doc = row([{ id: 'new', source: 'route', target: 'decision', sourceSide: 'e' }])
    const decision = createNode({ id: 'decision', x: 280, z: 160, kind: 'diamond', label: '', layerId: doc.layers[0].id })
    const withDecision: ArchDocument = { ...doc, nodes: { ...doc.nodes, decision } }
    const r = getRoutes(withDecision).get('new')!
    expect(r.sourceSide).toBe('e')
    expect(lengthInside(r, withDecision.nodes.database)).toBe(0)
    // The two leave by the same dot, so they share its first stretch and no more: the rest of each is its own.
    const out = getRoutes(withDecision).get('out')!
    expect(lengthOnTopOf(r, out)).toBeLessThan(out.length / 2)
    expect(r.targetSide).not.toBe('n')
  })

  it('changes nothing for a connector it does not stand in the way of', () => {
    const alone = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 300 },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    const crowded = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 300 },
        { id: 'near', x: 0, z: 200 },
        { id: 'far', x: 900, z: -300 },
        { id: 'beside', x: 420, z: 60, size: { width: 60, depth: 40 } },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    expect(getRoutes(crowded).get('e')!.points).toEqual(getRoutes(alone).get('e')!.points)
    expect(getRoutes(crowded).get('e')!.samples).toEqual(getRoutes(alone).get('e')!.samples)
  })

  it('is not a zone, and not a shape one of the two ends stands on', () => {
    const plain = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 500, z: 0 },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    const zoned = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 500, z: 0 },
        { id: 'zone', x: 260, z: 0, kind: 'zone', size: { width: 200, depth: 300 } },
        { id: 'tray', x: 500, z: 0, size: { width: 260, depth: 180 } },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    expect(getRoutes(zoned).get('e')!.points).toEqual(getRoutes(plain).get('e')!.points)
  })

  it('takes its name with it: a connector goes round the name written under a shape as well', () => {
    const person: NodeSpec = { id: 'person', x: 0, z: 0, kind: 'person', label: 'Customer' }
    const measured = makeDoc([person]).nodes.person
    const block = captionBlock(measured)!
    const top = measured.size.depth / 2 + block.gap
    // Two small shapes level with the name: the straight line between them would strike it out.
    const level = top + block.depth / 2
    const small = { size: { width: 60, depth: 10 } }
    const doc = makeDoc(
      [{ id: 'a', x: -300, z: level, ...small }, person, { id: 'b', x: 300, z: level, ...small }],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    const inName = (p: Vec3) => Math.abs(p.x) < block.width / 2 && p.z > top && p.z < top + block.depth
    const r = getRoutes(doc).get('e')!
    expect(r.points.length).toBeGreaterThan(2)
    expect(r.samples.some(inName)).toBe(false)
    // Without the name there is nothing in the way, and the line is straight.
    const unnamed = makeDoc(
      [{ id: 'a', x: -300, z: level, ...small }, { ...person, label: '' }, { id: 'b', x: 300, z: level, ...small }],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    expect(getRoutes(unnamed).get('e')!.points).toHaveLength(2)
  })

  it('is gone round however long it is, on a layer of few shapes too', () => {
    // The long shape reaches into more squares than a layer of three shapes is looked up by.
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: -300 },
        { id: 'b', x: 0, z: 300 },
        { id: 'long', x: 0, z: 0, size: { width: 3400, depth: 100 } },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    expect(lengthInside(getRoutes(doc).get('e')!, doc.nodes.long)).toBe(0)
  })

  it('is given up on, quietly, when shapes are packed so close that there is no way round', () => {
    const nodes: NodeSpec[] = [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 600, z: 0 },
    ]
    // A wall of boxes between the two, touching, far taller than the search looks.
    for (let i = -12; i <= 12; i++) nodes.push({ id: `wall${i}`, x: 300, z: i * 80 })
    const doc = makeDoc(nodes, [{ id: 'e', source: 'a', target: 'b' }])
    const r = getRoutes(doc).get('e')!
    expectFinite(r)
    expect(r.points.length).toBeGreaterThanOrEqual(2)
  })

  it('gives the same routes for the same document, whichever order they are asked for in', () => {
    const one = getRoutes(row([{ id: 'back', source: 'database', target: 'client' }]))
    const again = row([{ id: 'back', source: 'database', target: 'client' }])
    const preview = routeEdge(again, { ...again.edges.back })!
    const two = getRoutes(again)
    expect(two.get('back')!.points).toEqual(one.get('back')!.points)
    // A connector being previewed (not part of the document yet) is routed the way it will be.
    expect(preview.points).toEqual(one.get('back')!.points)
  })

  it('re-routes a connector when a shape is moved into its way or out of it, and only then', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 600, z: 0 },
        { id: 'c', x: 300, z: 400 },
        { id: 'far', x: 300, z: 2000 },
      ],
      [{ id: 'e', source: 'a', target: 'b' }],
    )
    const clear = getRoutes(doc).get('e')!
    expect(clear.points).toHaveLength(2)

    // Something far away moves: the very same route object.
    expect(getRoutes(moved(doc, { far: { x: 900, z: 2400 } })).get('e')).toBe(clear)

    // The third shape is dragged onto the line: round it.
    const blocked = moved(doc, { c: { x: 300, z: 0 } })
    const round = getRoutes(blocked).get('e')!
    expect(round).not.toBe(clear)
    expect(lengthInside(round, blocked.nodes.c)).toBe(0)
    expect(round.points.length).toBeGreaterThan(2)

    // And dragged off again: the straight line is back.
    const freed = moved(blocked, { c: { x: 300, z: 400 } })
    expect(getRoutes(freed).get('e')!.points).toEqual(clear.points)
  })

  /** Three rows of nine, every shape joined to the next in its row, to the one below, and each row looped back. */
  function someThirtyShapes(): ArchDocument {
    const nodes: NodeSpec[] = []
    const edges: EdgeSpec[] = []
    for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
      for (let column = 0; column < 9; column++) {
        const id = `n${rowIndex}_${column}`
        nodes.push({ id, x: column * 260, z: rowIndex * 220 })
        if (column > 0) edges.push({ id: `r${rowIndex}_${column}`, source: `n${rowIndex}_${column - 1}`, target: id })
        if (rowIndex > 0) edges.push({ id: `d${rowIndex}_${column}`, source: `n${rowIndex - 1}_${column}`, target: id })
      }
      edges.push({ id: `loop${rowIndex}`, source: `n${rowIndex}_8`, target: `n${rowIndex}_0` })
      edges.push({ id: `skip${rowIndex}`, source: `n${rowIndex}_2`, target: `n${rowIndex}_5` })
    }
    edges.push({ id: 'corner', source: 'n0_0', target: 'n2_8' })
    edges.push({ id: 'column', source: 'n0_4', target: 'n2_4' })
    return makeDoc(nodes, edges)
  }

  /** The same drawing after one of its shapes moved a little. */
  const oneShapeMoved = (doc: ArchDocument): ArchDocument => moved(doc, { n1_4: { x: 4 * 260 + 6, z: 220 } })

  it('keeps a drawing of some thirty shapes free of connectors through shapes, in the search steps of a router that has not gone wrong', () => {
    const doc = someThirtyShapes()
    const before = searchSteps()
    const routes = getRoutes(doc)
    const first = searchSteps() - before
    expect(routes.size).toBe(Object.keys(doc.edges).length)
    for (const edge of Object.values(doc.edges)) {
      const r = routes.get(edge.id)!
      expectFinite(r)
      for (const node of Object.values(doc.nodes)) {
        if (node.id === edge.source.nodeId || node.id === edge.target.nodeId) continue
        expect(lengthInside(r, node), `${edge.id} through ${node.id}`).toBe(0)
      }
    }
    // What the searches of this drawing take as it is routed now: a change lowers the number or leaves it.
    expect(first).toBeLessThanOrEqual(17_918)
    // Asked again after one shape moved a little, nearly everything is kept, and what is routed anew takes fewer steps.
    const rerouted = getRoutes(oneShapeMoved(doc))
    expect(searchSteps() - before - first).toBeLessThanOrEqual(11_838)
    expect(rerouted.get('r0_1')).toBe(routes.get('r0_1'))
  })

  itByTheClock('routes a drawing of some thirty shapes quickly, and again after one shape moved a little', () => {
    const doc = someThirtyShapes()
    const started = performance.now()
    getRoutes(doc)
    // About a tenth of a second on a quiet machine; the bound only has to catch a router that has gone wrong.
    expect(performance.now() - started).toBeLessThan(5000)
    const next = oneShapeMoved(doc)
    const again = performance.now()
    getRoutes(next)
    expect(performance.now() - again).toBeLessThan(2500)
  })
})

describe('a layer of many shapes', () => {
  /** A sheet of named pictures a little off a grid, each joined to its neighbour, some to the one below, a few far across. */
  function sheet(columns: number, rows: number): ArchDocument {
    let seed = columns * 100 + rows
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    const nodes: NodeSpec[] = []
    const edges: EdgeSpec[] = []
    const id = (row: number, column: number) => `n${row}_${column}`
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        nodes.push({
          id: id(row, column),
          art: 'tiles/custom-agent',
          label: `Shape ${row}.${column}`,
          x: column * 260 + Math.round(random() * 40),
          z: row * 240 + Math.round(random() * 40),
        })
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const from = id(row, column)
        if (column + 1 < columns) edges.push({ id: `e${edges.length}`, source: from, target: id(row, column + 1) })
        if (row + 1 < rows && random() < 0.5) edges.push({ id: `e${edges.length}`, source: from, target: id(row + 1, column) })
        if (random() < 0.15) {
          const to = id(Math.floor(random() * rows), Math.floor(random() * columns))
          if (to !== from) edges.push({ id: `e${edges.length}`, source: from, target: to })
        }
      }
    }
    return makeDoc(nodes, edges)
  }

  function sameRoute(p: RoutedEdge, q: RoutedEdge): boolean {
    const near = (u: Vec3, v: Vec3) => Math.abs(u.x - v.x) < 1e-6 && Math.abs(u.y - v.y) < 1e-6 && Math.abs(u.z - v.z) < 1e-6
    return (
      p.sourceSide === q.sourceSide &&
      p.targetSide === q.targetSide &&
      p.points.length === q.points.length &&
      p.samples.length === q.samples.length &&
      p.points.every((u, i) => near(u, q.points[i])) &&
      p.samples.every((u, i) => near(u, q.samples[i]))
    )
  }

  it('keeps a connector right across it while shapes the connector never came near are moved', () => {
    // Twelve by eight boxes and one connector from corner to corner.
    const nodes: NodeSpec[] = []
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 12; column++) nodes.push({ id: `n${row}_${column}`, x: column * 240, z: row * 160 })
    }
    // And a small shape off to one side, for later.
    nodes.push({ id: 'plug', x: 4000, z: 3000, size: { width: 60, depth: 60 } })
    const doc = makeDoc(nodes, [{ id: 'long', source: 'n0_0', target: 'n7_11' }])
    const long = getRoutes(doc).get('long')!
    for (const node of Object.values(doc.nodes)) {
      if (node.id !== 'n0_0' && node.id !== 'n7_11') expect(lengthInside(long, node), node.id).toBe(0)
    }
    // It runs down the gap beside the first column and along the gap above the last row.
    expect(plan(long.points)).toEqual([
      { x: 80, z: 0 },
      { x: 108, z: 0 },
      { x: 108, z: 1052 },
      { x: 2640, z: 1052 },
      { x: 2640, z: 1080 },
    ])
    // Shapes out in the sheet are nothing to it, wherever they are dragged: the very same route.
    let next = doc
    for (const [id, to] of [
      ['n2_3', { x: 3 * 240 + 25, z: 2 * 160 - 35 }],
      ['n5_8', { x: 8 * 240 - 40, z: 5 * 160 + 20 }],
      ['n1_2', { x: 2 * 240 + 40, z: 160 + 30 }],
      ['n2_3', { x: 3 * 240 + 50, z: 2 * 160 - 20 }],
    ] as Array<[string, { x: number; z: number }]>) {
      next = moved(next, { [id]: to })
      expect(getRoutes(next).get('long'), id).toBe(long)
    }
    // A shape pushed into the gap it runs down is another matter: round it, and the same as routing the drawing afresh.
    const blocked = moved(next, { plug: { x: 120, z: 560 } })
    const round = getRoutes(blocked).get('long')!
    expect(round).not.toBe(long)
    for (const node of Object.values(blocked.nodes)) {
      if (node.id !== 'n0_0' && node.id !== 'n7_11') expect(lengthInside(round, node), node.id).toBe(0)
    }
    expect(sameRoute(round, getRoutes(structuredClone(blocked)).get('long')!)).toBe(true)
    // And taken out of it again, the route is what it was.
    const freed = moved(blocked, { plug: { x: 4000, z: 3000 } })
    expect(getRoutes(freed).get('long')!.points).toEqual(long.points)
  })

  /** One shape of the sheet dragged over forty frames: the drawing it ends as, how many routes each frame kept, the ms a frame took, and the search steps of them all. */
  const draggedOverFortyFrames = (doc: ArchDocument) => {
    let next = doc
    const id = 'n5_7'
    const dragStarted = performance.now()
    const stepsBefore = searchSteps()
    let kept = 0
    for (let frame = 0; frame < 40; frame++) {
      const { x, z } = next.nodes[id].position
      const before = getRoutes(next)
      next = moved(next, { [id]: { x: x + 7, z: z + 5 } })
      const after = getRoutes(next)
      for (const [edgeId, r] of after) if (before.get(edgeId) === r) kept++
    }
    return { next, kept, perFrame: (performance.now() - dragStarted) / 40, steps: searchSteps() - stepsBefore }
  }

  it('is re-routed while one of its shapes is dragged: nearly every connector is kept, as a fresh routing gives it', () => {
    const doc = sheet(15, 10)
    expect(Object.keys(doc.edges).length).toBeGreaterThan(200)
    const routes = getRoutes(doc)
    for (const r of routes.values()) expectFinite(r)
    const { next, kept } = draggedOverFortyFrames(doc)
    // Nearly every connector is kept from one frame to the next,
    expect(kept / (40 * routes.size)).toBeGreaterThan(0.9)
    // and what is kept is what a fresh routing of the same drawing gives.
    const fresh = getRoutes(structuredClone(next))
    for (const [edgeId, r] of getRoutes(next)) expect(sameRoute(r, fresh.get(edgeId)!), edgeId).toBe(true)
  })

  it('is re-routed while one of its shapes is dragged and every connector past the gate asks the walk: nearly every connector is kept, as a fresh routing gives it', () => {
    withTheWalkFirst(() => {
      const doc = sheet(15, 10)
      const routes = getRoutes(doc)
      const { next, kept, steps } = draggedOverFortyFrames(doc)
      expect(kept / (40 * routes.size)).toBeGreaterThan(0.9)
      const fresh = getRoutes(structuredClone(next))
      for (const [edgeId, r] of getRoutes(next)) expect(sameRoute(r, fresh.get(edgeId)!), edgeId).toBe(true)
      // What the forty frames take now: the walks of the connectors of the dragged shape, and those asked again.
      expect(steps).toBeLessThanOrEqual(5_652_449)
    })
  })

  it('keeps what a fresh routing gives through 60 seeded edits and drags while every connector past the gate asks the walk', () => {
    let seed = 17
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const whole = (most: number): number => Math.floor(random() * most)
    const at = (doc: ArchDocument, id: string, x: number, z: number): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position: { ...doc.nodes[id].position, x, z } } } })
    const textOf = (doc: ArchDocument): string => JSON.stringify([...getRoutes(doc)])
    withTheWalkFirst(() => {
      let doc = sheet(8, 6)
      getRoutes(doc)
      const earlier = [doc]
      for (let edit = 1; edit <= 60; edit++) {
        const ids = Object.keys(doc.nodes)
        const id = ids[whole(ids.length)]
        const node = doc.nodes[id]
        const pick = random()
        const places = Object.values(doc.nodes).map((other) => other.position)
        const [x0, x1] = [Math.min(...places.map((p) => p.x)), Math.max(...places.map((p) => p.x))]
        const [z0, z1] = [Math.min(...places.map((p) => p.z)), Math.max(...places.map((p) => p.z))]
        if (pick < 0.25) {
          // A small step, then a jump to anywhere on the sheet or a little off it.
          const x = node.position.x + (whole(9) - 4) * 7
          doc = at(doc, id, x, node.position.z + (whole(9) - 4) * 5)
        } else if (pick < 0.4) {
          const x = x0 + whole(x1 - x0 + 400) - 200
          doc = at(doc, id, x, z0 + whole(z1 - z0 + 400) - 200)
        } else if (pick < 0.5) {
          doc = { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([other]) => other !== id)) }
        } else if (pick < 0.62) {
          // A shape comes: on the sheet, far to the east in line with another, or far to the south-east.
          const far = whole(3) === 0
          const x = far ? x1 + 3000 + whole(500) : x0 + whole(x1 - x0)
          const z = far ? (whole(2) ? node.position.z : z1 + 2000) : z0 + whole(z1 - z0)
          doc = { ...doc, nodes: { ...doc.nodes, [`come${edit}`]: { ...node, id: `come${edit}`, label: `come${edit}`, position: { ...node.position, x, z } } } }
        } else if (pick < 0.72) {
          const width = 50 + whole(9) * 25
          doc = { ...doc, nodes: { ...doc.nodes, [id]: { ...node, size: { ...node.size, width, depth: 40 + whole(7) * 25 } } } }
        } else if (pick < 0.8) {
          doc = earlier[whole(earlier.length)]
        } else {
          // A drag of one to six steps: what stands while it holds is not held against a fresh routing, what stands after its end is.
          const byX = (whole(9) - 4) * 9
          const byZ = (whole(9) - 4) * 6
          const steps = 1 + whole(6)
          for (let step = 1; step <= steps; step++) {
            const next = at(doc, id, doc.nodes[id].position.x + byX, doc.nodes[id].position.z + byZ)
            dragOfShapes.step(next, doc)
            getRoutes(next)
            doc = next
          }
          dragOfShapes.end()
        }
        expect(textOf(doc) === textOf(structuredClone(doc)), `edit ${edit}`).toBe(true)
        earlier.push(doc)
      }
    })
  })

  itByTheClock('is routed in a moment, and re-routed in less while one of its shapes is dragged', () => {
    const doc = sheet(15, 10)
    const started = performance.now()
    getRoutes(doc)
    // A few hundredths of a second on a quiet machine. Looking at every shape for every connector took seconds.
    expect(performance.now() - started).toBeLessThan(1500)
    // A millisecond or two; it was a second.
    expect(draggedOverFortyFrames(doc).perFrame).toBeLessThan(60)
  })

  it('is routed in the search steps that it takes now, and re-routed in fewer a frame while one of its shapes is dragged', () => {
    const doc = sheet(15, 10)
    const before = searchSteps()
    getRoutes(doc)
    const whole = searchSteps() - before
    // What the searches take now, first for the whole sheet and then for all forty frames of the drag: a change lowers a number or leaves it.
    expect(whole).toBeLessThanOrEqual(329_051)
    const { steps } = draggedOverFortyFrames(doc)
    expect(steps).toBeLessThanOrEqual(4_433_731)
    expect(steps / 40).toBeLessThan(whole)
  })

  it('keeps every route when a shape only changes its looks', () => {
    const doc = sheet(6, 4)
    const routes = getRoutes(doc)
    const node = doc.nodes.n2_3
    const recoloured: ArchDocument = { ...doc, nodes: { ...doc.nodes, n2_3: { ...node, style: { ...node.style, fill: '#123456' } } } }
    const again = getRoutes(recoloured)
    let rerouted = 0
    for (const [id, r] of again) {
      const edge = doc.edges[id]
      if (edge.source.nodeId === 'n2_3' || edge.target.nodeId === 'n2_3') continue
      if (routes.get(id) !== r) rerouted++
    }
    expect(rerouted).toBe(0)
  })
})

describe('a side on which a connector was put that runs the other way', () => {
  /** The first-run diagram's own arrangement: a need, a decision and an agent. */
  function decision(edges: EdgeSpec[]): ArchDocument {
    return makeDoc(
      [
        { id: 'need', x: -300, z: 80 },
        { id: 'decision', x: -40, z: 0, kind: 'diamond' },
        { id: 'agent', x: 200, z: 220, kind: 'cloud' },
      ],
      edges,
    )
  }
  const INTO: EdgeSpec = { id: 'into', source: 'need', target: 'decision', sourceSide: 'e' }
  const OUT: EdgeSpec = { id: 'out', source: 'decision', target: 'agent', sourceSide: 's' }

  it('is left to that connector: one pulled from a dot arrives on the side that faces it instead', () => {
    const doc = decision([INTO, OUT])
    const routes = getRoutes(doc)
    const into = routes.get('into')!
    expect(into.targetSide).toBe('w')
    expect(lengthOnTopOf(into, routes.get('out')!)).toBe(0)
    // Drawn in the other order it comes to the same.
    expect(getRoutes(decision([OUT, INTO])).get('into')!.targetSide).toBe('w')
  })

  it('is taken as before while nothing leaves by it: the fewest bends', () => {
    expect(getRoutes(decision([INTO])).get('into')!.targetSide).toBe('s')
  })

  it('moves a connector that was there first out of the way when the other is drawn', () => {
    const before = decision([INTO])
    const first = getRoutes(before).get('into')!
    expect(first.targetSide).toBe('s')
    // The same edge object in the next document, as an edit that adds a connector leaves it.
    const after: ArchDocument = { ...before, edges: { ...before.edges, out: createEdge(OUT) } }
    const second = getRoutes(after).get('into')!
    expect(second).not.toBe(first)
    expect(second.targetSide).toBe('w')
    // Taking the other connector away again puts it back.
    const { out: _out, ...rest } = after.edges
    expect(getRoutes({ ...after, edges: rest }).get('into')!.targetSide).toBe('s')
  })

  it('does the same from above, and for a connector that arrives where one was put to leave from a box', () => {
    const above = makeDoc(
      [
        { id: 'need', x: -300, z: -80 },
        { id: 'decision', x: -40, z: 0, kind: 'diamond' },
        { id: 'agent', x: 200, z: -220, kind: 'cloud' },
      ],
      [
        { id: 'into', source: 'need', target: 'decision', sourceSide: 'e' },
        { id: 'out', source: 'decision', target: 'agent', sourceSide: 'n' },
      ],
    )
    expect(getRoutes(above).get('into')!.targetSide).toBe('w')
    const boxes = makeDoc(
      [
        { id: 'need', x: -300, z: 80 },
        { id: 'decision', x: -40, z: 0 },
        { id: 'agent', x: 200, z: 220 },
      ],
      [INTO, OUT],
    )
    expect(getRoutes(boxes).get('into')!.targetSide).toBe('w')
  })

  it('is still taken when every other side is much worse, and when the connector there runs the same way', () => {
    // Straight below, pulled from the north dot: one straight line into the south side beats two bends more.
    const below = makeDoc(
      [
        { id: 'a', x: 0, z: 300 },
        { id: 'b', x: 0, z: 0 },
        { id: 'c', x: 0, z: 600 },
      ],
      [
        { id: 'up', source: 'a', target: 'b', sourceSide: 'n' },
        { id: 'other', source: 'b', target: 'c', sourceSide: 's', targetSide: 'e' },
      ],
    )
    expect(getRoutes(below).get('up')!.targetSide).toBe('s')
    // Two connectors arriving on the same side are a fan-in, which reads perfectly well.
    const fanIn = decision([INTO, { id: 'also', source: 'agent', target: 'decision', targetSide: 's' }])
    expect(getRoutes(fanIn).get('into')!.targetSide).toBe('s')
  })
})

describe('connectors that have nothing to do with each other', () => {
  /** Two pairs of shapes whose connectors both bend in the middle of the same gap. */
  const CROSSED: NodeSpec[] = [
    { id: 'a1', x: 0, z: 0 },
    { id: 'b1', x: 400, z: 200 },
    { id: 'a2', x: 0, z: 400 },
    { id: 'b2', x: 400, z: 100, size: { width: 160, depth: 40 } },
  ]
  const ONE: EdgeSpec = { id: 'one', source: 'a1', target: 'b1', sourceSide: 'e', targetSide: 'w' }
  const TWO: EdgeSpec = { id: 'two', source: 'a2', target: 'b2', sourceSide: 'e', targetSide: 'w' }

  it('do not run along one line: the later one is moved a lane aside, in the middle only', () => {
    const alone = getRoutes(makeDoc(CROSSED, [TWO])).get('two')!
    const routes = getRoutes(makeDoc(CROSSED, [ONE, TWO]))
    const one = routes.get('one')!
    const two = routes.get('two')!
    // On their own both bend at x = 200 and would share the line from z = 100 to z = 200.
    expect(alone.points[1].x).toBe(200)
    expect(one.points[1].x).toBe(200)
    expect(Math.abs(two.points[1].x - 200)).toBe(ROUTE_METRICS.laneSpacing)
    expect(two.points[2].x).toBe(two.points[1].x)
    expect(lengthOnTopOf(two, one)).toBeLessThan(4)
    // Its two ends are where they were, and the first connector is untouched.
    expect(two.points[0]).toEqual(alone.points[0])
    expect(two.points[two.points.length - 1]).toEqual(alone.points[alone.points.length - 1])
    expect(one.points).toEqual(getRoutes(makeDoc(CROSSED, [ONE])).get('one')!.points)
    expectFinite(two)
  })

  it('nest when one loops over the other: the inner one runs nearer the shapes', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 300, z: 0 },
        { id: 'c', x: 600, z: 0 },
        { id: 'd', x: 900, z: 0 },
      ],
      [
        { id: 'outer', source: 'a', target: 'd', sourceSide: 'n', targetSide: 'n' },
        { id: 'inner', source: 'b', target: 'c', sourceSide: 'n', targetSide: 'n' },
      ],
    )
    const routes = getRoutes(doc)
    const outer = routes.get('outer')!
    const inner = routes.get('inner')!
    expect(lengthOnTopOf(inner, outer)).toBeLessThan(4)
    expect(inner.points[1].z).toBeGreaterThan(outer.points[1].z)
    expect(inner.points[1].z).toBeLessThan(-40)
    for (const node of Object.values(doc.nodes)) expect(lengthInside(inner, node)).toBe(0)
  })

  it('may share a line on the way into a shape they both join: a bracket stays a bracket', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 0, z: 200 },
        { id: 'c', x: 400, z: 100 },
      ],
      [
        { id: 'one', source: 'a', target: 'c' },
        { id: 'two', source: 'b', target: 'c' },
      ],
    )
    const routes = getRoutes(doc)
    const solo = makeDoc(
      [
        { id: 'b', x: 0, z: 200 },
        { id: 'c', x: 400, z: 100 },
      ],
      [{ id: 'two', source: 'b', target: 'c' }],
    )
    expect(routes.get('two')!.points).toEqual(getRoutes(solo).get('two')!.points)
  })

  it('go back to their own line when the other connector is gone, and keep their route while nothing changes', () => {
    const both = makeDoc(CROSSED, [ONE, TWO])
    const moved2 = getRoutes(both).get('two')!
    // An edit elsewhere: the very same route objects.
    const elsewhere: ArchDocument = { ...both, name: 'renamed' }
    expect(getRoutes(elsewhere).get('two')).toBe(moved2)
    expect(getRoutes(elsewhere).get('one')).toBe(getRoutes(both).get('one'))
    const { one: _one, ...rest } = both.edges
    const without: ArchDocument = { ...both, edges: rest }
    expect(getRoutes(without).get('two')!.points[1].x).toBe(200)
  })

  it('leave a connector with bend points of its own where it was put, and keep off it', () => {
    const pinned: EdgeSpec = { ...ONE, waypoints: [{ x: 200, z: 100 }] }
    const first = getRoutes(makeDoc(CROSSED, [TWO, pinned]))
    // Laid second, with its own bend points: it is not moved, though it lies on the first one's line.
    expect(first.get('one')!.points.some((p) => p.x === 200)).toBe(true)
    expect(first.get('two')!.points[1].x).toBe(200)
    // Laid first, the other keeps off it.
    const second = getRoutes(makeDoc(CROSSED, [pinned, TWO]))
    expect(second.get('two')!.points[1].x).not.toBe(200)
  })
})
