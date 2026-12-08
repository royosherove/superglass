import type { RoutedEdge } from '../geometry/routeTypes'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import type { ArchDocument, ID, Vec3 } from '../model/types'
import type { FlowPacket } from './engine'

/**
 * Helpers for the simulation's unit tests: small documents and stand-in routes, so the tests do not depend on
 * the real connector router.
 *
 * The tests of the AI factory's runtime and stage build their diagrams with the same helpers (`factory/`,
 * `scene/factory/`): `docOf` and `straightRoute` are read from there (see scene/flow/sharedExports.test.ts).
 */

/** A straight route from `from` to `to` (along X by default), with the length that follows from them. */
export function straightRoute(id: ID, from: Vec3, to: Vec3): RoutedEdge {
  const length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
  const dir: Vec3 = length > 0
    ? { x: (to.x - from.x) / length, y: (to.y - from.y) / length, z: (to.z - from.z) / length }
    : { x: 1, y: 0, z: 0 }
  const pointAt = (t: number): Vec3 => {
    const k = Math.max(0, Math.min(1, t))
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k }
  }
  return {
    id,
    points: [from, to],
    samples: [from, to],
    length,
    pointAt,
    tangentAt: () => dir,
    labelAt: pointAt(0.5),
    sourceSide: 'e',
    targetSide: 'w',
  }
}

/** Straight routes between shape centres for every connector of a document. */
export function straightRoutes(doc: ArchDocument): Map<ID, RoutedEdge> {
  const routes = new Map<ID, RoutedEdge>()
  for (const edge of Object.values(doc.edges)) {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b) continue
    routes.set(
      edge.id,
      straightRoute(edge.id, { x: a.position.x, y: 0, z: a.position.z }, { x: b.position.x, y: 0, z: b.position.z }),
    )
  }
  return routes
}

type NodeInput = Omit<NewNodeInput, 'layerId'> & { id: ID; layerId?: ID }
type EdgeInput = NewEdgeInput & { id: ID }

/** A one-layer document with the given shapes and connectors (ids are required so tests can refer to them). */
export function docOf(nodes: NodeInput[], edges: EdgeInput[] = []): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? layerId })
    doc.nodes[node.id] = node
  }
  for (const input of edges) {
    const edge = createEdge(input)
    doc.edges[edge.id] = edge
  }
  return doc
}

/** A plain copy of the engine's packets (the engine reuses its array and objects between steps). */
export function snapshot(packets: readonly FlowPacket[]): FlowPacket[] {
  return packets.map((p) => ({ id: p.id, edgeId: p.edgeId, t: p.t, color: p.color, size: p.size, reverse: p.reverse }))
}
