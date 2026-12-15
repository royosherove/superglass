import type { Rect2 } from '../model/geometry'
import { searchSteps } from '../geometry/path'
import { exactRoutes, routeEdge } from '../geometry/routing'
import { connectorTextSize } from '../model/textSize'
import type { AnchorSide, ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { bodyOf, hasCaption, labelBox, legsOf, SHARED_MIN, sharedLength, segmentHits, shrink, SIDE_STEP_WORK, SLACK } from './check'
import type { Leg } from './check'
import type { Count } from './layoutShapes'

/**
 * Choosing sides for connectors after a layout.
 *
 * The router (geometry/routing.ts) goes round the shapes of a layer and gives unrelated connectors lanes of
 * their own, so most connectors need nothing from here. What it leaves (a connector label lying on a shape, a
 * run it could not clear with both ends automatic) can often be cured by leaving or arriving on another side:
 * for every connector whose automatic route still crosses a shape, shares a line with a connector it has
 * nothing to do with, or comes round a corner into a shape along the line on which another connector leaves
 * it, the other combinations of sides are tried with the app's own router and the cleanest one is kept. Connectors that are fine keep their automatic sides, and only orthogonal connectors without
 * bend points are touched.
 *
 * A preference, not a guarantee: connectors are settled one after another, in the document's order, each
 * against the routes the others have at that moment, so one settled later can still come to meet one settled
 * before it, and a connector that changes sides can cross one it did not cross before. Measured on thirty
 * diagrams when the rule was added: no check findings more, the meetings gone from all but the two densest
 * examples, a few more crossings in about a third of them. Going over the connectors a second time was tried
 * and not kept: it left meetings in the same two examples and added crossings in the densest.
 */

const SIDES: readonly AnchorSide[] = ['auto', 'n', 's', 'e', 'w']

interface Rated {
  cost: number
  legs: Leg[]
  /** How many connectors this one meets head to tail: see `rate`. */
  opposed: number
}

/** What a head-to-tail meeting costs: more than any detour of one more bend, less than a line shared with a stranger. */
const OPPOSED_COST = 40

/** A view of a diagram that is being worked on, on objects of its own (routes are remembered per object). */
function viewOf(doc: ArchDocument, content: DiagramContent): ArchDocument {
  return structuredClone({
    ...doc,
    layers: content.layers,
    groundLayerId: content.groundLayerId,
    nodes: content.nodes,
    edges: content.edges,
    views: content.views,
    diagrams: undefined,
    openDiagramId: null,
    trail: [],
  })
}

/**
 * Gives the connectors of `content` the sides that keep them clear of shapes and of each other, in place.
 * `only` limits it to connectors that touch one of these shapes (the ones a layout moved). `told` hears the
 * work as it is done: for the routes worked out, the steps that the router's searches took for them
 * (`SIDE_STEP_WORK` each), and for each route tried what it is held against.
 * Returns the ids of the connectors whose sides were set.
 */
export function chooseSides(doc: ArchDocument, content: DiagramContent, only?: ReadonlySet<ID>, told?: Count): ID[] {
  const view = viewOf(doc, content)
  const hidden = new Set(view.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  const bodies = new Map<ID, Rect2>()
  for (const node of Object.values(view.nodes)) {
    if (node.kind !== 'zone' && node.kind !== 'text' && !hidden.has(node.layerId)) bodies.set(node.id, shrink(bodyOf(node), SLACK + 2))
  }
  const connectors = Object.keys(view.edges).length
  // What a route costs is what the router's searches took for it: their count is read before and after.
  let counted = searchSteps()
  /** Tells the steps that the searches took since the last telling, and what the route just tried is held against. */
  const tellRoute = (held = 0): void => {
    const steps = searchSteps()
    told?.((steps - counted) * SIDE_STEP_WORK + held)
    counted = steps
  }
  const routes = exactRoutes(view)
  tellRoute()
  const legs = new Map<ID, Leg[]>()
  for (const edge of Object.values(view.edges)) {
    const route = routes.get(edge.id)
    if (route) legs.set(edge.id, legsOf(route.points))
  }

  const rate = (edge: EdgeItem, source: AnchorSide, target: AnchorSide): Rated | null => {
    // An edge object that is not the document's own is routed afresh, on its own.
    const route = routeEdge(view, { ...edge, source: { ...edge.source, side: source }, target: { ...edge.target, side: target } })
    tellRoute(bodies.size + connectors)
    if (!route) return null
    let crossed = 0
    for (const [id, body] of bodies) {
      if (id === edge.source.nodeId || id === edge.target.nodeId) continue
      for (let i = 1; i < route.points.length; i++) {
        if (!segmentHits(route.points[i - 1], route.points[i], body)) continue
        crossed++
        break
      }
    }
    const own = legsOf(route.points)
    let shared = 0
    let opposed = 0
    for (const other of Object.values(view.edges)) {
      if (other.id === edge.id) continue
      const theirs = legs.get(other.id) ?? []
      // Connectors that share a shape may share a line on their way to it: a bracket.
      if ([other.source.nodeId, other.target.nodeId].some((id) => id === edge.source.nodeId || id === edge.target.nodeId)) {
        // Not so one that arrives at a shape along the line on which another leaves it: the two read as one
        // arrow with a head at each end, joined half way by whatever the first one came from. (Two connectors
        // between the same two shapes, there and back, are a pair and may look like one.)
        const meets = other.source.nodeId === edge.target.nodeId || other.target.nodeId === edge.source.nodeId
        const pair = other.source.nodeId === edge.target.nodeId && other.target.nodeId === edge.source.nodeId
        if (meets && !pair && sharedLength(own, theirs) >= SHARED_MIN) opposed++
        continue
      }
      if (sharedLength(own, theirs) >= SHARED_MIN) shared++
    }
    // A connector that leaves or arrives underneath a shape whose name is written there runs through the name:
    // not a reason to move a connector that is otherwise fine, but a reason to prefer another side when it moves.
    const caption =
      (route.sourceSide === 's' && hasCaption(view.nodes[edge.source.nodeId]) ? 1 : 0) + (route.targetSide === 's' && hasCaption(view.nodes[edge.target.nodeId]) ? 1 : 0)
    // Its own label must not land on a shape either.
    const box = labelBox(edge.label, route.labelAt, connectorTextSize(edge, view.settings))
    let covered = 0
    if (box) for (const body of bodies.values()) if (box.minX < body.maxX && box.maxX > body.minX && box.minZ < body.maxZ && box.maxZ > body.minZ) covered = 1
    // Crossing a shape is the worst, a shared line next, then a label on a shape, a head-to-tail meeting and a
    // caption; between clean routes the automatic sides, then the shorter one, win.
    const chosen = (source === 'auto' ? 0 : 1) + (target === 'auto' ? 0 : 1)
    return { cost: crossed * 1000 + shared * 100 + covered * 60 + opposed * OPPOSED_COST + caption * 10 + chosen * 4 + route.points.length + route.length / 1000, legs: own, opposed }
  }

  const changed: ID[] = []
  for (const edge of Object.values(view.edges)) {
    const real = content.edges[edge.id]
    if (edge.routing !== 'orthogonal' || edge.waypoints?.length || !legs.has(edge.id)) continue
    if (only && !only.has(edge.source.nodeId) && !only.has(edge.target.nodeId)) continue
    const from = view.nodes[edge.source.nodeId]
    const to = view.nodes[edge.target.nodeId]
    if (!from || !to || hidden.has(from.layerId) || hidden.has(to.layerId)) continue
    const current = rate(edge, edge.source.side, edge.target.side)
    // A straight connector is never the one to move for a head-to-tail meeting: the one that comes round a corner is.
    if (!current || (current.cost < 100 && (current.opposed === 0 || current.legs.length < 2))) continue
    let best = current
    let sides: [AnchorSide, AnchorSide] = [edge.source.side, edge.target.side]
    for (const source of SIDES) {
      for (const target of SIDES) {
        const rated = rate(edge, source, target)
        if (rated && rated.cost < best.cost - 1e-9) {
          best = rated
          sides = [source, target]
        }
      }
    }
    legs.set(edge.id, best.legs)
    if (sides[0] === edge.source.side && sides[1] === edge.target.side) continue
    // The copy is kept in step, so the connectors that follow are measured against the route this one now takes.
    edge.source.side = sides[0]
    edge.target.side = sides[1]
    real.source.side = sides[0]
    real.target.side = sides[1]
    changed.push(edge.id)
  }
  return changed
}
