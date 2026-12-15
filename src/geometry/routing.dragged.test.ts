import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { AnchorSide, ArchDocument, EdgeItem, EdgeRouting, ID, NodeItem, ShapeKind } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { dragOfShapes, exactRoutes, getRoutes, MOVED_ROUTE_NEARNESS, ROUTES_IN_PARTS } from './routing'
import { built } from './testing/builtRoutes'

vi.mock('./path', async (importOriginal) => (await import('./testing/builtRoutes')).pathThatCounts(importOriginal))

/**
 * Routes while shapes are dragged: whatever the router keeps from one step of a drag to the next, the routes
 * of every document on the way are those of the same drawing read afresh from its text.
 */

/** A small generator of numbers that is the same every time (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SEED = 20261214
const DRAWINGS = 200
const KINDS: ShapeKind[] = ['roundedBox', 'box', 'diamond', 'ellipse', 'hexagon', 'person', 'actor']
const ROUTINGS: EdgeRouting[] = ['orthogonal', 'orthogonal', 'straight', 'curved']
const SIDES: AnchorSide[] = ['auto', 'auto', 'n', 's', 'e', 'w']

/** A drawing with shapes on one to three layers, a zone, names, overlaps and connectors of every kind. */
function drawing(random: () => number): ArchDocument {
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
  const doc = createDocument('made')
  const layers = 1 + Math.floor(random() * 3)
  for (let i = 1; i < layers; i++) doc.layers.push(createLayer(`Layer ${i}`, i, `layer${i}`))
  const count = 5 + Math.floor(random() * 8)
  const ids: ID[] = []
  for (let i = 0; i < count; i++) {
    const layerId = pick(doc.layers).id
    // A grid with a throw wide enough that some shapes overlap, and places with decimals.
    const x = (i % 4) * 230 + Math.round(random() * 160000) / 1000 - 80
    const z = Math.floor(i / 4) * 170 + Math.round(random() * 120000) / 1000 - 60
    const node = createNode({ id: `n${i}`, layerId, x, z, kind: pick(KINDS), label: random() < 0.5 ? `Shape ${i}` : '' })
    doc.nodes[node.id] = node
    ids.push(node.id)
  }
  const zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', x: 115, z: 0, size: { width: 520, depth: 300 }, label: 'Zone' })
  doc.nodes[zone.id] = zone
  const bends = (a: NodeItem, b: NodeItem) =>
    Array.from({ length: Math.floor(random() * 3) }, () => ({
      x: Math.round((a.position.x + b.position.x) * 500 + random() * 90000) / 1000 - 45,
      z: Math.round((a.position.z + b.position.z) * 500 + random() * 90000) / 1000 - 45,
    }))
  let made = 0
  const join = (source: ID, target: ID) => {
    const routing = pick(ROUTINGS)
    const sourceSide = pick(SIDES)
    const targetSide = pick(SIDES)
    doc.edges[`e${made}`] = createEdge({
      id: `e${made}`,
      source,
      target,
      routing,
      sourceSide,
      targetSide,
      ...(sourceSide !== 'auto' && random() < 0.3 ? { sourceOffset: Math.round(random() * 1600 - 800) / 1000 } : {}),
      waypoints: source === target ? [] : bends(doc.nodes[source], doc.nodes[target]),
    })
    made++
  }
  for (let i = 0; i + 1 < count; i++) if (random() < 0.8) join(ids[i], ids[i + 1])
  for (let i = 0; i < 3; i++) join(pick(ids), pick(ids))
  // Two and three between the same pair, and one from a shape to itself.
  const [a, b] = [pick(ids), pick(ids)]
  if (a !== b) for (let i = 0; i < 2 + Math.floor(random() * 2); i++) doc.edges[`twin${i}`] = createEdge({ id: `twin${i}`, source: a, target: b })
  join(ids[0], ids[0])
  return doc
}

const third = (value: number) => Math.round(value * 1000) / 1000

/** One step of a drag as the editor writes it: the moved shapes and the bends between two of them at their start plus the step, the rest untouched. */
function stepped(now: ArchDocument, start: ArchDocument, moving: ReadonlySet<ID>, by: { x: number; z: number }): ArchDocument {
  const nodes = { ...now.nodes }
  for (const id of moving) {
    const { x, z } = start.nodes[id].position
    nodes[id] = { ...now.nodes[id], position: { x: third(x + by.x), z: third(z + by.z) } }
  }
  const edges: Record<ID, EdgeItem> = { ...now.edges }
  for (const edge of Object.values(start.edges)) {
    const bends = edge.waypoints ?? []
    if (bends.length === 0 || !moving.has(edge.source.nodeId) || !moving.has(edge.target.nodeId)) continue
    edges[edge.id] = { ...now.edges[edge.id], waypoints: bends.map((w) => ({ x: third(w.x + by.x), z: third(w.z + by.z) })) }
  }
  return { ...now, nodes, edges }
}

/** The same drawing read afresh from its text: it shares no object with any document routed before. */
const afresh = (doc: ArchDocument): ArchDocument => JSON.parse(JSON.stringify(doc)) as ArchDocument

/** The connectors whose route in `doc` is not, to the last digit, the route of the drawing read afresh. */
function differing(doc: ArchDocument): ID[] {
  const kept = getRoutes(doc)
  const fresh = getRoutes(afresh(doc))
  const ids = new Set([...kept.keys(), ...fresh.keys()])
  return [...ids].filter((id) => JSON.stringify(kept.get(id)) !== JSON.stringify(fresh.get(id)))
}

/**
 * True when a route has the sides and the count of points and samples of another, and no number of it lies
 * further off than the nearness. With `back`, the other route is first moved back by that much.
 */
function near(route: RoutedEdge | undefined, fresh: RoutedEdge | undefined, back = { x: 0, z: 0 }): boolean {
  if (!route || !fresh) return route === fresh
  const close = (p: number, q: number) => Math.abs(p - q) <= MOVED_ROUTE_NEARNESS
  const closeAt = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => close(p.x, q.x - back.x) && close(p.y, q.y) && close(p.z, q.z - back.z)
  const sameWay = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => close(p.x, q.x) && close(p.y, q.y) && close(p.z, q.z)
  return (
    route.sourceSide === fresh.sourceSide &&
    route.targetSide === fresh.targetSide &&
    route.points.length === fresh.points.length &&
    route.samples.length === fresh.samples.length &&
    route.points.every((p, i) => closeAt(p, fresh.points[i])) &&
    route.samples.every((p, i) => closeAt(p, fresh.samples[i])) &&
    closeAt(route.labelAt, fresh.labelAt) &&
    close(route.length, fresh.length) &&
    [0, 0.3, 1].every((t) => closeAt(route.pointAt(t), fresh.pointAt(t)) && sameWay(route.tangentAt(t), fresh.tangentAt(t)))
  )
}

/** The connectors whose route in a step of a drag lies further from the route of the drawing read afresh than the nearness. */
function farOff(doc: ArchDocument): ID[] {
  const kept = getRoutes(doc)
  const fresh = getRoutes(afresh(doc))
  const ids = new Set([...kept.keys(), ...fresh.keys()])
  return [...ids].filter((id) => !near(kept.get(id), fresh.get(id)))
}

/**
 * True when the route is the one the router gives for the same drawing, read afresh, at one of these other
 * places. Where two answers are as good as each other the last digit of a sum decides (which of two ends
 * stands left on a side, whether a curve is drawn through one sample more), so the same drawing a step
 * further on may get the other answer; a route that moves keeps the answer it had.
 */
function answeredElsewhere(doc: ArchDocument, id: ID, places: ReadonlyArray<{ x: number; z: number }>, route = getRoutes(doc).get(id)): boolean {
  return places.some((by) => near(route, getRoutes(afresh(stepped(doc, doc, new Set(Object.keys(doc.nodes)), by))).get(id), by))
}

/** The same drawing with every shape a few hundred-thousandths off its place. */
function withFiveDecimals(doc: ArchDocument, random: () => number): ArchDocument {
  const nodes = { ...doc.nodes }
  for (const node of Object.values(doc.nodes)) {
    nodes[node.id] = { ...node, position: { x: node.position.x + Math.round(random() * 99) / 100000, z: node.position.z + Math.round(random() * 99) / 100000 } }
  }
  return { ...doc, nodes }
}

/** `count` shapes in a grid wide enough that no route comes near a shape of another pair, each joined to the next: the three kinds in turn, every other one through two bend points. */
function grid(count: number, columns: number): ArchDocument {
  const doc = createDocument('grid')
  const layerId = doc.layers[0].id
  const routings: EdgeRouting[] = ['orthogonal', 'straight', 'curved']
  for (let i = 0; i < count; i++) {
    doc.nodes[`g${i}`] = createNode({ id: `g${i}`, layerId, x: (i % columns) * 400, z: Math.floor(i / columns) * 300, label: '' })
  }
  for (let i = 0; i + 1 < count; i++) {
    const { x, z } = doc.nodes[`g${i}`].position
    const bends = i % 2 === 0 && (i + 1) % columns !== 0 ? [{ x: x + 150, z: z - 90 }, { x: x + 250, z: z - 90 }] : []
    doc.edges[`c${i}`] = createEdge({ id: `c${i}`, source: `g${i}`, target: `g${i + 1}`, routing: routings[i % 3], waypoints: bends })
  }
  return doc
}

describe('routes while shapes are dragged', () => {
  it('after every step of a drag the routes are those of the same drawing routed afresh', () => {
    const random = seeded(SEED)
    const wrong: string[] = []
    let routed = 0
    for (let made = 0; made < DRAWINGS; made++) {
      const start = drawing(random)
      const ids = Object.keys(start.nodes)
      const drags: Array<[string, ID[]]> = [
        ['all', ids],
        ['a half', ids.filter((_, i) => i % 2 === 0)],
        ['one', [ids[Math.floor(random() * ids.length)]]],
        ['one layer', ids.filter((id) => start.nodes[id].layerId === start.layers[0].id)],
      ]
      getRoutes(start)
      for (const [name, moved] of drags) {
        const moving = new Set(moved)
        let now = start
        for (let step = 1; step <= 3; step++) {
          now = stepped(now, start, moving, { x: third(step * 37.5 + random() * 40 - 20), z: third(step * -23.125 + random() * 40 - 20) })
          const ids = differing(now)
          routed += Object.keys(now.edges).length
          if (ids.length > 0) wrong.push(`seed ${SEED}, drawing ${made}, a drag of ${name}, step ${step}: ${ids.join(' ')}`)
        }
      }
    }
    expect(routed).toBeGreaterThan(20000)
    expect(wrong).toEqual([])
  })

  it('while shapes are dragged a route that moves with its two shapes is within a millionth of the route worked out afresh, and after the drag it is that route', () => {
    const random = seeded(SEED)
    const wrong: string[] = []
    let routed = 0
    let elsewhere = 0
    for (let made = 0; made < DRAWINGS; made++) {
      const drawn = drawing(random)
      const start = made % 5 === 4 ? withFiveDecimals(drawn, random) : drawn
      const ids = Object.keys(start.nodes)
      const drags: Array<[string, ID[], number]> = [
        // One long drag: what is moved at a step must not add up.
        ['all', ids, made === 0 ? 320 : 3],
        ['a half', ids.filter((_, i) => i % 2 === 0), 3],
        ['one', [ids[Math.floor(random() * ids.length)]], 3],
        ['one layer', ids.filter((id) => start.nodes[id].layerId === start.layers[0].id), 3],
      ]
      getRoutes(start)
      for (const [name, moved, steps] of drags) {
        const moving = new Set(moved)
        let now = start
        for (let step = 1; step <= steps; step++) {
          const by = { x: third(step * 37.5 + random() * 40 - 20), z: third(step * -23.125 + random() * 40 - 20) }
          const next = stepped(now, start, moving, by)
          dragOfShapes.step(next, now)
          now = next
          const far = farOff(now)
          routed += Object.keys(now.edges).length
          // Back where the drag began, and a few places more.
          const places = [{ x: -by.x, z: -by.z }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -64.125, z: 32.5 }, { x: 0.001, z: -0.001 }, { x: 1000, z: 1000 }]
          const ids = far.filter((id) => !answeredElsewhere(now, id, places))
          elsewhere += far.length - ids.length
          if (ids.length > 0) wrong.push(`seed ${SEED}, drawing ${made}, a drag of ${name}, step ${step}: ${ids.join(' ')}`)
        }
        dragOfShapes.end()
        const ids = differing(now)
        if (ids.length > 0) wrong.push(`seed ${SEED}, drawing ${made}, after a drag of ${name}: ${ids.join(' ')}`)
      }
    }
    expect(routed).toBeGreaterThan(20000)
    expect(wrong).toEqual([])
    // The routes that are the router's answer at another place: under one in a thousand.
    expect(elsewhere, `${elsewhere} of ${routed}`).toBeLessThan(routed / 1000)
  })

  it('says, for the step that a drag holds, which connectors moved with their two shapes, from which route and by how far', () => {
    const start = grid(60, 10)
    const before = getRoutes(start)
    const ids = Object.keys(start.nodes)
    // The left half of the grid, away from the rest.
    const half = new Set(ids.filter((_, i) => i % 10 < 5))
    const next = stepped(start, start, half, { x: -37.5, z: -23.125 })
    dragOfShapes.step(next, start)
    // Not before the step is routed.
    expect(dragOfShapes.moved(next).size).toBe(0)
    const routes = getRoutes(next)
    const moved = dragOfShapes.moved(next)
    const within = Object.values(start.edges).filter((edge) => half.has(edge.source.nodeId) && half.has(edge.target.nodeId))
    expect([...moved.keys()]).toEqual(within.map((edge) => edge.id))
    for (const [id, { route, from, by }] of moved) {
      expect(route).toBe(routes.get(id))
      expect(from).toBe(before.get(id))
      expect(by).toEqual({ x: -37.5, z: -23.125 })
    }
    expect(dragOfShapes.moved(start).size).toBe(0)
    dragOfShapes.end()
    expect(dragOfShapes.moved(next).size).toBe(0)
  })

  it('in a drag of all shapes no route is built at a step, in a drag of a half only those with one end at rest, and each that moved once when the drag ends', () => {
    const edges = Object.values(grid(300, 20).edges)
    const builtIn = (routing: () => void): number => {
      built.routes = 0
      routing()
      return built.routes
    }
    const drag = (moving: ReadonlySet<ID>): { steps: number[]; end: number } => {
      const start = grid(300, 20)
      getRoutes(start)
      let now = start
      const steps = [1, 2, 3].map((step) => {
        const next = stepped(now, start, moving, { x: step * -37.5, z: step * -23.125 })
        dragOfShapes.step(next, now)
        now = next
        return builtIn(() => getRoutes(now))
      })
      dragOfShapes.end()
      return { steps, end: builtIn(() => getRoutes(now)) }
    }

    const ids = Array.from({ length: 300 }, (_, i) => `g${i}`)
    expect(drag(new Set(ids))).toEqual({ steps: [0, 0, 0], end: edges.length })

    // The left half of the grid, away from the rest.
    const half = new Set(ids.filter((_, i) => i % 20 < 10))
    const between = edges.filter((edge) => half.has(edge.source.nodeId) !== half.has(edge.target.nodeId)).length
    const within = edges.filter((edge) => half.has(edge.source.nodeId) && half.has(edge.target.nodeId)).length
    expect(between).toBeGreaterThan(20)
    expect(drag(half)).toEqual({ steps: [between, between, between], end: within })
  })
})

describe('routes after a drag of many shapes ends', () => {
  const builtIn = (routing: () => void): number => {
    built.routes = 0
    routing()
    return built.routes
  }
  const all = (doc: ArchDocument): ReadonlySet<ID> => new Set(Object.keys(doc.nodes))
  /** Every shape of the drawing dragged by three steps, each routed, and let go: the last document, and how many routes are left to the parts. */
  const dragged = (start: ArchDocument, by = { x: -37.5, z: -23.125 }): { now: ArchDocument; left: number } => {
    getRoutes(start)
    let now = start
    for (let step = 1; step <= 3; step++) {
      const next = stepped(now, start, all(start), { x: step * by.x, z: step * by.z })
      dragOfShapes.step(next, now)
      now = next
      getRoutes(now)
    }
    return { now, left: dragOfShapes.end() }
  }
  const eachPart = (): number[] => {
    const parts: number[] = []
    let left = 1
    while (left > 0) parts.push(builtIn(() => (left = dragOfShapes.part())))
    return parts
  }

  it('the question of the stage builds no route by itself, each part builds its count and no more, and after the last part the routes are those of the drawing read afresh', () => {
    const { now, left } = dragged(grid(300, 20))
    const moved = Object.keys(now.edges).length
    expect(left).toBe(moved)
    let held = dragOfShapes.drawn(now)
    expect(builtIn(() => dragOfShapes.drawn(now))).toBe(0)
    expect(dragOfShapes.moved(now).size).toBe(moved)

    const each = ROUTES_IN_PARTS.each
    expect(builtIn(() => dragOfShapes.part())).toBe(each)
    const first = dragOfShapes.drawn(now)
    // A connector of the part has its route worked out; one that is not keeps the very route it had, still moved.
    expect(first.get('c0')).not.toBe(held.get('c0'))
    expect(first.get(`c${each}`)).toBe(held.get(`c${each}`))
    expect([...dragOfShapes.moved(now).keys()]).toEqual(Object.keys(now.edges).slice(each))
    held = first

    expect([each, ...eachPart()]).toEqual([...Array.from({ length: Math.floor(moved / each) }, () => each), moved % each])
    expect(dragOfShapes.moved(now).size).toBe(0)
    expect(builtIn(() => expect(dragOfShapes.drawn(now)).toBe(getRoutes(now)))).toBe(0)
    expect(differing(now)).toEqual([])
  })

  it('whoever asks the router in the middle gets every route to the last digit with the rest built in that one go, and the parts are over', () => {
    for (const ask of [getRoutes, exactRoutes]) {
      const { now, left } = dragged(grid(300, 20))
      dragOfShapes.part()
      expect(builtIn(() => ask(now))).toBe(left - ROUTES_IN_PARTS.each)
      expect(differing(now)).toEqual([])
      expect(dragOfShapes.moved(now).size).toBe(0)
      expect(builtIn(() => expect(dragOfShapes.part()).toBe(0))).toBe(0)
      expect(dragOfShapes.drawn(now)).toBe(getRoutes(now))
    }
  })

  it('a drag that moved no more routes than the number leaves none to the parts: the first question works them all out', () => {
    const { now, left } = dragged(grid(ROUTES_IN_PARTS.over + 1, 20))
    expect(left).toBe(0)
    expect(dragOfShapes.moved(now).size).toBe(0)
    expect(builtIn(() => dragOfShapes.drawn(now))).toBe(ROUTES_IN_PARTS.over)
    expect(builtIn(() => expect(dragOfShapes.part()).toBe(0))).toBe(0)
  })

  it('a second drag that begins between two parts takes the routes that still stand moved on as they are, and each is built once after it', () => {
    const start = grid(300, 20)
    const { now, left } = dragged(start)
    dragOfShapes.part()
    const next = stepped(now, start, all(start), { x: 200, z: 100 })
    dragOfShapes.step(next, now)
    expect(builtIn(() => getRoutes(next))).toBe(0)
    expect(farOff(next)).toEqual([])
    expect(dragOfShapes.moved(next).size).toBe(left)
    expect(dragOfShapes.end()).toBe(left)
    expect(eachPart().reduce((sum, part) => sum + part, 0)).toBe(left)
    expect(differing(next)).toEqual([])
  })

  it('the parts are forgotten with nothing more worked out, and the next question of the router works the rest out', () => {
    const { now, left } = dragged(grid(300, 20))
    dragOfShapes.part()
    dragOfShapes.forget()
    expect(builtIn(() => expect(dragOfShapes.part()).toBe(0))).toBe(0)
    expect(builtIn(() => dragOfShapes.drawn(now))).toBe(left - ROUTES_IN_PARTS.each)
    expect(differing(now)).toEqual([])
  })

  it('worked out two at a time, the routes of every made drawing are those of the drawing read afresh after the last part; before it a route still to be worked out is the very route of the last step and the others are within a millionth but for one in a thousand', () => {
    const numbers = { ...ROUTES_IN_PARTS }
    Object.assign(ROUTES_IN_PARTS, { over: 0, each: 2 })
    try {
      const random = seeded(SEED)
      const wrong: string[] = []
      let parts = 0
      let checked = 0
      let elsewhere = 0
      for (let made = 0; made < DRAWINGS; made++) {
        const drawn = drawing(random)
        const start = made % 5 === 4 ? withFiveDecimals(drawn, random) : drawn
        const by = { x: third(37.5 + random() * 40 - 20), z: third(-23.125 + random() * 40 - 20) }
        const { now, left } = dragged(start, by)
        const held = new Map(dragOfShapes.drawn(now))
        const fresh = getRoutes(afresh(now))
        // Back where the drag began, and a few places more: a route that still stands moved keeps the answer it had there.
        const places = [{ x: -3 * by.x, z: -3 * by.z }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -64.125, z: 32.5 }, { x: 0.001, z: -0.001 }, { x: 1000, z: 1000 }]
        for (let rest = left; rest > 0; parts++) {
          rest = dragOfShapes.part()
          const drawn = dragOfShapes.drawn(now)
          checked += Object.keys(now.edges).length
          if (rest > 0) elsewhere += Object.keys(now.edges).filter((id) => !near(drawn.get(id), fresh.get(id)) && !answeredElsewhere(now, id, places, drawn.get(id))).length
          // A route that is not yet worked out is the very route of the last step.
          const stirred = [...dragOfShapes.moved(now).keys()].filter((id) => drawn.get(id) !== held.get(id))
          if (dragOfShapes.moved(now).size !== rest || stirred.length > 0) wrong.push(`seed ${SEED}, drawing ${made}, ${rest} left: stirred ${stirred.join(' ')}`)
        }
        const ids = differing(now)
        if (ids.length > 0) wrong.push(`seed ${SEED}, drawing ${made}, after the last part: ${ids.join(' ')}`)
      }
      expect(parts).toBeGreaterThan(500)
      expect(wrong).toEqual([])
      // A route worked out before its neighbours may stand, until their part, at the router's answer beside them as they were moved: under one in a thousand.
      expect(elsewhere, `${elsewhere} of ${checked}`).toBeLessThan(checked / 1000)
    } finally {
      Object.assign(ROUTES_IN_PARTS, numbers)
    }
  })
})
