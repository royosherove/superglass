import { resolveEdgeFlow, resolveNodeSim } from '../model/defaults'
import { diagramAsDocument, flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { footprintBounds, rotateLocal } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem, Vec2 } from '../model/types'
import { captionBlock, footprintSouth } from '../scene/nodes/labelLayout'

/**
 * What "tidy" means for an example diagram, as checks the tests run: nothing overlaps, connectors keep clear
 * of shapes, and the data flow has somewhere to start and to end. Nothing here is used by the app itself.
 *
 * The checks need only the document; the two about connector routes can also be given the routes the router
 * actually drew. They work in plan view (x, z) and deliberately ignore which layer a shape is on unless
 * stated: the 2D view overlays every layer, so two shapes on different layers must still not share a spot.
 *
 * Each check looks at one diagram: the one that is open in the document it is given. `everyDiagram` hands out
 * the root and every sub-diagram of a document in that form, and `explodingProblems` checks what ties them
 * together.
 */

/** One diagram of a document, as a stand-alone document the checks in this file can be run on. */
export interface DiagramView {
  /** null for the root diagram. */
  diagramId: ID | null
  name: string
  doc: ArchDocument
}

/** The root diagram and every sub-diagram of a document, the root first. */
export function everyDiagram(doc: ArchDocument): DiagramView[] {
  const flat = flattenToRoot(doc)
  const out: DiagramView[] = [{ diagramId: null, name: flat.name, doc: flat }]
  for (const sub of Object.values(subDiagramsOf(flat))) {
    const alone = diagramAsDocument(flat, sub.id)
    if (alone) out.push({ diagramId: sub.id, name: sub.name, doc: alone })
  }
  return out
}

/**
 * What is wrong with the way a document's shapes explode into its sub-diagrams, one sentence per problem
 * (empty when all is well):
 * - a shape explodes into a diagram that does not exist, or into the diagram it is in;
 * - a sub-diagram cannot be reached from the root, so nobody could ever open it;
 * - a diagram leads back to itself (the app refuses to open a diagram inside itself, so the shape that
 *   closes the circle could never be exploded);
 * - a sub-diagram is filed under a different id than its own, has no name, or has no layer on the ground;
 * - an id is used twice, in one diagram or in two.
 */
export function explodingProblems(doc: ArchDocument): string[] {
  const flat = flattenToRoot(doc)
  const subs = subDiagramsOf(flat)
  const problems: string[] = []
  const contents: Array<[ID | null, DiagramContent]> = [[null, flat], ...Object.values(subs).map((sub): [ID, DiagramContent] => [sub.id, sub])]
  const nameOf = (id: ID | null) => (id === null ? 'the root diagram' : `"${id}"`)

  /** Diagrams the shapes of each diagram explode into. */
  const leadsTo = new Map<ID | null, Set<ID>>()
  for (const [id, content] of contents) {
    const targets = new Set<ID>()
    for (const node of Object.values(content.nodes)) {
      if (!node.explodesTo) continue
      if (!Object.hasOwn(subs, node.explodesTo)) problems.push(`"${node.id}" explodes into "${node.explodesTo}", which does not exist`)
      else if (node.explodesTo === id) problems.push(`"${node.id}" explodes into the diagram it is in, ${nameOf(id)}`)
      else targets.add(node.explodesTo)
    }
    leadsTo.set(id, targets)
  }

  const reachableFrom = (start: ID | null): Set<ID> => {
    const seen = new Set<ID>()
    const queue: Array<ID | null> = [start]
    while (queue.length > 0) {
      for (const next of leadsTo.get(queue.pop()!) ?? []) {
        if (seen.has(next)) continue
        seen.add(next)
        queue.push(next)
      }
    }
    return seen
  }
  const fromRoot = reachableFrom(null)
  for (const [key, sub] of Object.entries(subs)) {
    if (sub.id !== key) problems.push(`the diagram filed under "${key}" calls itself "${sub.id}"`)
    if (!sub.name.trim()) problems.push(`the diagram "${key}" has no name`)
    if (!sub.layers.some((layer) => layer.id === sub.groundLayerId)) problems.push(`the diagram "${key}" has no layer on the ground`)
    if (!fromRoot.has(key)) problems.push(`no shape leads to the diagram "${key}"`)
    if (reachableFrom(key).has(key)) problems.push(`the diagram "${key}" leads back to itself`)
  }

  const seen = new Map<string, ID | null>()
  const claim = (id: string, diagramId: ID | null) => {
    if (seen.has(id)) problems.push(`the id "${id}" is used twice (in ${nameOf(seen.get(id) ?? null)} and in ${nameOf(diagramId)})`)
    else seen.set(id, diagramId)
  }
  for (const [id, content] of contents) {
    if (id !== null) claim(id, id)
    for (const layer of content.layers) claim(layer.id, id)
    for (const node of Object.values(content.nodes)) claim(node.id, id)
    for (const edge of Object.values(content.edges)) claim(edge.id, id)
    for (const view of content.views) claim(view.id, id)
  }
  return problems
}

/**
 * The space the caption under a shape (person, standing figure, image, artwork) takes up in plan view, or
 * null for a shape that has none: one whose name is lettered on it, or that has no name.
 *
 * This is the stage's own answer, `captionBlock` in scene/nodes/labelLayout.ts: the same words, wrapped at the
 * same width and measured in the same font as the caption that is drawn, so the checks here cannot drift from
 * what is on the stage. The block is centred under the shape and turns with it; for a shape that has been
 * turned this is the box around the turned block.
 */
export function captionRect(node: NodeItem): Rect2 | null {
  const block = captionBlock(node)
  if (!block) return null
  const top = footprintSouth(node) + block.gap
  const half = block.width / 2
  const corners = [
    rotateLocal(node, -half, top),
    rotateLocal(node, half, top),
    rotateLocal(node, half, top + block.depth),
    rotateLocal(node, -half, top + block.depth),
  ]
  return {
    minX: node.position.x + Math.min(...corners.map((c) => c.x)),
    maxX: node.position.x + Math.max(...corners.map((c) => c.x)),
    minZ: node.position.z + Math.min(...corners.map((c) => c.z)),
    maxZ: node.position.z + Math.max(...corners.map((c) => c.z)),
  }
}

/** The footprint of a shape plus, for captioned shapes, the space under it that the caption takes up. */
export function occupiedRect(node: NodeItem): Rect2 {
  const r = footprintBounds(node)
  const caption = captionRect(node)
  if (!caption) return r
  return {
    minX: Math.min(r.minX, caption.minX),
    maxX: Math.max(r.maxX, caption.maxX),
    minZ: r.minZ,
    maxZ: caption.maxZ,
  }
}

function grow(r: Rect2, by: number): Rect2 {
  return { minX: r.minX - by, maxX: r.maxX + by, minZ: r.minZ - by, maxZ: r.maxZ + by }
}

function overlaps(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

function contains(outer: Rect2, inner: Rect2): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

export interface Overlap {
  a: ID
  b: ID
}

/**
 * Pairs of shapes that sit closer than `clearance` to each other in plan view.
 * A zone may hold shapes of its own layer, as long as it holds them completely.
 */
export function overlappingShapes(doc: ArchDocument, opts: { clearance?: number; sameLayerOnly?: boolean } = {}): Overlap[] {
  const { clearance = 10, sameLayerOnly = false } = opts
  const nodes = Object.values(doc.nodes)
  const out: Overlap[] = []
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]
      const b = nodes[j]
      const sameLayer = a.layerId === b.layerId
      if (sameLayerOnly && !sameLayer) continue
      const ra = occupiedRect(a)
      const rb = occupiedRect(b)
      if (!overlaps(grow(ra, clearance / 2), grow(rb, clearance / 2))) continue
      if (sameLayer && a.kind === 'zone' && contains(footprintBounds(a), rb)) continue
      if (sameLayer && b.kind === 'zone' && contains(footprintBounds(b), ra)) continue
      out.push({ a: a.id, b: b.id })
    }
  }
  return out
}

type CompassSide = 'n' | 's' | 'e' | 'w'

function isCompass(side: string): side is CompassSide {
  return side === 'n' || side === 's' || side === 'e' || side === 'w'
}

/**
 * A point on one side of a shape's footprint bounds: its middle, or the place an end was put along it
 * (`EdgeEnd.offset`, -1 … 1: -1 is the west end of a north or south side and the north end of an east or west one).
 */
export function sideAnchor(node: NodeItem, side: CompassSide, offset = 0): Vec2 {
  const r = footprintBounds(node)
  const along = Math.max(-1, Math.min(1, offset))
  const cx = (r.minX + r.maxX) / 2 + (side === 'n' || side === 's' ? (along * (r.maxX - r.minX)) / 2 : 0)
  const cz = (r.minZ + r.maxZ) / 2 + (side === 'e' || side === 'w' ? (along * (r.maxZ - r.minZ)) / 2 : 0)
  if (side === 'n') return { x: cx, z: r.minZ }
  if (side === 's') return { x: cx, z: r.maxZ }
  if (side === 'w') return { x: r.minX, z: cz }
  return { x: r.maxX, z: cz }
}

/** The direction a connector leaves a side in (and the opposite of the one it arrives in). */
const OUTWARD: Record<CompassSide, Vec2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }

/**
 * The one corner of a connector that leaves by one side and arrives by a side at right angles to it: where the
 * line out of the first meets the line into the second. Null when the sides are not at right angles, or when
 * that point is not out in front of both of them (the router then has to go round).
 */
function elbow(from: Vec2, sourceSide: CompassSide, to: Vec2, targetSide: CompassSide): Vec2 | null {
  const out = OUTWARD[sourceSide]
  const back = OUTWARD[targetSide]
  if (out.x * back.x + out.z * back.z !== 0) return null
  const corner = out.x === 0 ? { x: from.x, z: to.z } : { x: to.x, z: from.z }
  const ahead = (p: Vec2, dir: Vec2) => (corner.x - p.x) * dir.x + (corner.z - p.z) * dir.z > 0
  return ahead(from, out) && ahead(to, back) ? corner : null
}

/**
 * The corner between an end that was put along its side and the bend point next to it: straight out of the
 * side until level with the bend point, then along to it. Null when the two are in line already, and when the
 * bend point is not out in front of the side (the router then has to go round, and the data does not say how).
 */
function cornerAtEnd(end: Vec2, side: CompassSide, bend: Vec2): Vec2 | null {
  if (end.x === bend.x || end.z === bend.z) return null
  const out = OUTWARD[side]
  const corner = out.x === 0 ? { x: end.x, z: bend.z } : { x: bend.x, z: end.z }
  return (corner.x - end.x) * out.x + (corner.z - end.z) * out.z > 0 ? corner : null
}

/**
 * The route a connector is meant to take in plan view: out of its source side, through its bend points, into
 * its target side. Null when a side is left to the router, because then the data does not say where it runs.
 *
 * A connector with an end put somewhere along its side (an offset) and no bend points turns one corner, and
 * that corner is not in the data: where the end attaches depends on the size the theme draws the shape at, so
 * the router finds the corner (under the end) and so does this. For the same reason an orthogonal connector
 * with such an end AND bend points turns a corner between that end and the bend point next to it, which no
 * bend point can say: straight out of the side, then along to the bend point. Without an offset a missing bend
 * is a mistake in the sample, and the route comes back slanted for `slantedConnectors` to report.
 */
export function plannedRoute(doc: ArchDocument, edge: EdgeItem): Vec2[] | null {
  const source = doc.nodes[edge.source.nodeId]
  const target = doc.nodes[edge.target.nodeId]
  if (!source || !target) return null
  if (!isCompass(edge.source.side) || !isCompass(edge.target.side)) return null
  const from = sideAnchor(source, edge.source.side, edge.source.offset)
  const to = sideAnchor(target, edge.target.side, edge.target.offset)
  const via = edge.waypoints ?? []
  if (via.length === 0) {
    const placed = typeof edge.source.offset === 'number' || typeof edge.target.offset === 'number'
    const corner = placed ? elbow(from, edge.source.side, to, edge.target.side) : null
    return corner ? [from, corner, to] : [from, to]
  }
  const turns = edge.routing === 'orthogonal'
  const first = turns && typeof edge.source.offset === 'number' ? cornerAtEnd(from, edge.source.side, via[0]) : null
  const last = turns && typeof edge.target.offset === 'number' ? cornerAtEnd(to, edge.target.side, via[via.length - 1]) : null
  return [from, ...(first ? [first] : []), ...via, ...(last ? [last] : []), to]
}

/** Orthogonal connectors whose planned route has a slanted segment (a bend point is missing or misplaced). */
export function slantedConnectors(doc: ArchDocument): ID[] {
  const out: ID[] = []
  for (const edge of Object.values(doc.edges)) {
    if (edge.routing !== 'orthogonal') continue
    const route = plannedRoute(doc, edge)
    if (!route) continue
    const slanted = route.some((p, i) => i > 0 && p.x !== route[i - 1].x && p.z !== route[i - 1].z)
    if (slanted) out.push(edge.id)
  }
  return out
}

/** True when the segment a→b passes through the inside of the rectangle (Liang–Barsky clipping). */
function segmentCrossesRect(a: Vec2, b: Vec2, r: Rect2): boolean {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dz = b.z - a.z
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q > 0
    const t = q / p
    if (p < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
    return true
  }
  return clip(-dx, a.x - r.minX) && clip(dx, r.maxX - a.x) && clip(-dz, a.z - r.minZ) && clip(dz, r.maxZ - a.z) && t0 < t1
}

export interface Obstruction {
  edge: ID
  through: ID
}

/** The path of a connector in plan view, or null when there is none to check. */
export type PlanRoute = (doc: ArchDocument, edge: EdgeItem) => readonly Vec2[] | null | undefined

/**
 * Connectors whose route passes through a shape other than the two it joins.
 * Zones are not obstacles: a connector has to cross a zone's border to reach what is inside.
 *
 * `routeOf` says where a connector runs: by default where the data means it to (`plannedRoute`); pass the
 * router's answer to check where it is actually drawn.
 */
export function obstructedConnectors(doc: ArchDocument, routeOf: PlanRoute = plannedRoute): Obstruction[] {
  const obstacles = Object.values(doc.nodes).filter((n) => n.kind !== 'zone')
  const out: Obstruction[] = []
  for (const edge of Object.values(doc.edges)) {
    const route = routeOf(doc, edge)
    if (!route) continue
    for (const node of obstacles) {
      if (node.id === edge.source.nodeId || node.id === edge.target.nodeId) continue
      const rect = occupiedRect(node)
      const hit = route.some((p, i) => i > 0 && segmentCrossesRect(route[i - 1], p, rect))
      if (hit) out.push({ edge: edge.id, through: node.id })
    }
  }
  return out
}

export interface CaptionCrossing {
  edge: ID
  /** The shape whose caption the connector runs through. */
  caption: ID
}

/**
 * Connectors that run through the caption under a shape, striking its name out. Unlike `obstructedConnectors`
 * this includes the two shapes a connector joins: leaving or reaching a captioned shape by its south side
 * takes the line straight through that shape's own name. Any concept shape may be captioned artwork in some
 * shape theme, so an example keeps connectors off the south side of concept shapes altogether.
 */
export function captionCrossings(doc: ArchDocument, routeOf: PlanRoute = plannedRoute): CaptionCrossing[] {
  const captions: Array<[ID, Rect2]> = []
  for (const node of Object.values(doc.nodes)) {
    const rect = captionRect(node)
    if (rect) captions.push([node.id, rect])
  }
  const out: CaptionCrossing[] = []
  if (captions.length === 0) return out
  for (const edge of Object.values(doc.edges)) {
    const route = routeOf(doc, edge)
    if (!route) continue
    for (const [id, rect] of captions) {
      if (route.some((p, i) => i > 0 && segmentCrossesRect(route[i - 1], p, rect))) out.push({ edge: edge.id, caption: id })
    }
  }
  return out
}

/** Distance from a point to the segment a→b, in plan view. */
function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSquared = dx * dx + dz * dz
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSquared))
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t))
}

export interface MissedBend {
  edge: ID
  bend: Vec2
  /** How far the route stays from the bend point. */
  by: number
}

/**
 * Bend points a connector's route does not pass through (within `tolerance`): the router took another way
 * than the data asked for. The route's corners are expected, not its rounded samples, so a rounded corner
 * does not count as a miss.
 */
export function missedBends(doc: ArchDocument, cornersOf: PlanRoute, tolerance = 0.5): MissedBend[] {
  const out: MissedBend[] = []
  for (const edge of Object.values(doc.edges)) {
    const corners = cornersOf(doc, edge)
    if (!corners || corners.length < 2) continue
    for (const bend of edge.waypoints ?? []) {
      let by = Infinity
      for (let i = 1; i < corners.length; i++) by = Math.min(by, distanceToSegment(bend, corners[i - 1], corners[i]))
      if (by > tolerance) out.push({ edge: edge.id, bend, by })
    }
  }
  return out
}

export interface FlowShape {
  /** Nodes that emit packets. */
  sources: NodeItem[]
  /** Nodes where packets end. */
  sinks: NodeItem[]
  /** Flow-enabled edges leaving each node. */
  outgoing: Map<ID, EdgeItem[]>
  /** Nodes a packet can reach from some source (sources included). */
  reachable: Set<ID>
}

/**
 * The shape of the data flow, resolved the way the simulation does it (ARCHITECTURE.md 4.5): only flow-enabled
 * connectors count; a node with role 'auto' is a source when nothing flows into it and a sink when nothing
 * flows out of it. Shapes that no flow connector touches take no part.
 */
export function flowShape(doc: ArchDocument): FlowShape {
  const outgoing = new Map<ID, EdgeItem[]>()
  const incoming = new Map<ID, number>()
  for (const edge of Object.values(doc.edges)) {
    if (!resolveEdgeFlow(edge).enabled) continue
    if (!doc.nodes[edge.source.nodeId] || !doc.nodes[edge.target.nodeId]) continue
    const list = outgoing.get(edge.source.nodeId)
    if (list) list.push(edge)
    else outgoing.set(edge.source.nodeId, [edge])
    incoming.set(edge.target.nodeId, (incoming.get(edge.target.nodeId) ?? 0) + 1)
  }

  const sources: NodeItem[] = []
  const sinks: NodeItem[] = []
  for (const node of Object.values(doc.nodes)) {
    const outs = outgoing.get(node.id)?.length ?? 0
    const ins = incoming.get(node.id) ?? 0
    const role = resolveNodeSim(node).role
    if (role === 'source' || (role === 'auto' && ins === 0 && outs > 0)) sources.push(node)
    else if (role === 'sink' || (role === 'auto' && outs === 0 && ins > 0)) sinks.push(node)
  }

  const reachable = new Set<ID>(sources.map((n) => n.id))
  const queue = [...reachable]
  while (queue.length > 0) {
    const id = queue.pop()!
    // Packets stop at a sink even if a connector leaves it.
    if (sinks.some((n) => n.id === id)) continue
    for (const edge of outgoing.get(id) ?? []) {
      if (!reachable.has(edge.target.nodeId)) {
        reachable.add(edge.target.nodeId)
        queue.push(edge.target.nodeId)
      }
    }
  }
  return { sources, sinks, outgoing, reachable }
}

/** The chance that a packet leaving `nodeId` by weighted-random routing takes the connector `edgeId`. */
export function routingShare(doc: ArchDocument, nodeId: ID, edgeId: ID): number {
  const outs = flowShape(doc).outgoing.get(nodeId) ?? []
  const total = outs.reduce((sum, e) => sum + resolveEdgeFlow(e).weight, 0)
  const edge = outs.find((e) => e.id === edgeId)
  return edge && total > 0 ? resolveEdgeFlow(edge).weight / total : 0
}
