import type { DiagramContent, EdgeEnd, EdgeItem, ID, Vec2 } from '../model/types'
import type { LanesPlan } from './plan'

/**
 * Carrying a plan of lanes out, and the way back. `applyLanes` and `putBack` write in place (inside ONE step of
 * the store, or on an agent's copy); the rest reads. What the way back needs is `Places`: of every shape an
 * arrangement moved, where it stood and where it was put, and the route of every connector it changed. Plain
 * data: it is kept in the browser by the page (src/ui/lanes) and never in a file.
 */

/** Moves the shapes of a plan and drops the bend points it gives up. Nothing else of the diagram changes. */
export function applyLanes(content: DiagramContent, plan: LanesPlan): void {
  for (const [id, place] of Object.entries(plan.places)) content.nodes[id].position = { x: place.x, z: place.z }
  for (const id of plan.gaveUp) delete content.edges[id].waypoints
}

/** Where a shape stood before the lanes, and where the lanes put it. */
export interface Place {
  was: Vec2
  put: Vec2
}

type Side = Pick<EdgeEnd, 'side' | 'offset'>

/** All that an arrangement changes of a connector: its bend points and the sides its two ends attach to. */
export interface Route {
  waypoints?: Vec2[]
  source: Side
  target: Side
}

export interface Places {
  shapes: Record<ID, Place>
  connectors: Record<ID, Route>
}

const sideOf = (end: EdgeEnd): Side => (end.offset === undefined ? { side: end.side } : { side: end.side, offset: end.offset })

function routeOf(edge: EdgeItem): Route {
  const route: Route = { source: sideOf(edge.source), target: sideOf(edge.target) }
  if (edge.waypoints) route.waypoints = edge.waypoints.map((p) => ({ x: p.x, z: p.z }))
  return route
}

const sameRoute = (a: Route, b: Route): boolean => JSON.stringify(a) === JSON.stringify(b)

/** What one arrangement changed, read from the diagram before it and after it. */
export function placesOf(before: DiagramContent, after: DiagramContent): Places {
  const places: Places = { shapes: {}, connectors: {} }
  for (const [id, node] of Object.entries(before.nodes)) {
    const now = after.nodes[id]
    if (now && (now.position.x !== node.position.x || now.position.z !== node.position.z)) {
      places.shapes[id] = { was: { x: node.position.x, z: node.position.z }, put: { x: now.position.x, z: now.position.z } }
    }
  }
  for (const [id, edge] of Object.entries(before.edges)) {
    const now = after.edges[id]
    if (now && !sameRoute(routeOf(edge), routeOf(now))) places.connectors[id] = routeOf(edge)
  }
  return places
}

/**
 * The places after one more arrangement of a drawing that still stood in lanes: every shape and connector
 * keeps the FIRST "before" that is held for it, a shape that was not held is taken from where it stood, and
 * every shape's `put` is where it stands now.
 */
export function keepFirst(held: Places, fresh: Places, now: DiagramContent): Places {
  const shapes: Record<ID, Place> = {}
  for (const id of new Set([...Object.keys(held.shapes), ...Object.keys(fresh.shapes)])) {
    const first = held.shapes[id] ?? fresh.shapes[id]
    const stands = now.nodes[id]?.position
    shapes[id] = { was: first.was, put: stands ? { x: stands.x, z: stands.z } : first.put }
  }
  return { shapes, connectors: { ...fresh.connectors, ...held.connectors } }
}

/** True while the drawing still stands as the lanes left it: at least half of the held shapes that still exist stand where they were put. */
export function standsAsPut(content: DiagramContent, places: Places): boolean {
  const held = Object.entries(places.shapes).filter(([id]) => content.nodes[id])
  const there = held.filter(([id, place]) => content.nodes[id].position.x === place.put.x && content.nodes[id].position.z === place.put.z)
  return held.length > 0 && there.length * 2 >= held.length
}

/**
 * Puts every shape and connector that still exists back as it was before the lanes: THE ONE WRITER of the way
 * back. A shape made since is not held and stays. Answers how many shapes it put back, zones aside.
 */
export function putBack(content: DiagramContent, places: Places): number {
  let shapes = 0
  for (const [id, place] of Object.entries(places.shapes)) {
    const node = content.nodes[id]
    if (!node) continue
    node.position = { x: place.was.x, z: place.was.z }
    if (node.kind !== 'zone') shapes++
  }
  for (const [id, route] of Object.entries(places.connectors)) {
    const edge = content.edges[id]
    if (!edge) continue
    if (route.waypoints) edge.waypoints = route.waypoints.map((p) => ({ x: p.x, z: p.z }))
    else delete edge.waypoints
    for (const end of ['source', 'target'] as const) {
      edge[end].side = route[end].side
      if (route[end].offset === undefined) delete edge[end].offset
      else edge[end].offset = route[end].offset
    }
  }
  return shapes
}
