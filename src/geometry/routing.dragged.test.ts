import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { AnchorSide, ArchDocument, EdgeItem, EdgeRouting, ID, NodeItem, ShapeKind } from '../model/types'
import { getRoutes } from './routing'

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
})
