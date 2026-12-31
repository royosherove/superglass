import { useMemo, useSyncExternalStore } from 'react'
import { standingOutline } from '../../geometry/outline'
import { measurePath, pointAtDistance, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { ROUTE_METRICS } from '../../geometry/routing'
import { ownEntry } from '../../model/ownEntry'
import type { ArchDocument, EdgeItem, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { intoName, nameOnStage } from '../nodes/labelLayout'

/**
 * A connector on the side of a shape that has its name begins and ends below that name. A flat picture may stand
 * the name beside its shape instead, so that it can be read, and the end of the line would then stand in empty air.
 * In that picture alone the line goes on to the shape. The route of the diagram stays as it is: for the stage, the
 * check, the files that are drawn from it.
 */

/** How far from the words of a name, in units of the diagram, an end still counts as standing below it: the room that the router leaves, and a hair. */
const BELOW = ROUTE_METRICS.captionClear + 0.5
/** An end this near its shape meets it already. */
const MEETS = 0.5

/** The shapes whose names stand elsewhere than under them in the picture that is being made. */
let aside: ReadonlySet<ID> = new Set()
const listeners = new Set<() => void>()

/** Says whose names a picture stands beside their shapes. None when it is made. */
export function namesStandAside(shapes: ReadonlySet<ID>): void {
  if (shapes.size === 0 && aside.size === 0) return
  aside = shapes
  for (const listener of listeners) listener()
}

const listen = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Where the ray from `from` along `dir` first meets the outline of a shape; null where it goes past. */
function meets(node: NodeItem, from: Vec2, dir: Vec2): Vec2 | null {
  const outline = standingOutline(node).map(({ x, z }) => ({ x: x + node.position.x, z: z + node.position.z }))
  let nearest = Infinity
  outline.forEach((a, at) => {
    const b = outline[(at + 1) % outline.length]
    const [sx, sz] = [b.x - a.x, b.z - a.z]
    const across = dir.x * sz - dir.z * sx
    if (Math.abs(across) < 1e-9) return
    const along = ((a.x - from.x) * sz - (a.z - from.z) * sx) / across
    const share = ((a.x - from.x) * dir.z - (a.z - from.z) * dir.x) / across
    if (along >= 0 && share >= 0 && share <= 1) nearest = Math.min(nearest, along)
  })
  return Number.isFinite(nearest) ? { x: from.x + dir.x * nearest, z: from.z + dir.z * nearest } : null
}

/** Where a line that ends at `end`, coming from `before`, meets its shape; null where it does so already, or its end does not stand below the shape's name. */
function onShape(node: NodeItem | undefined, end: Vec3, before: Vec3): Vec3 | null {
  const name = node && nameOnStage(node)
  if (!name) return null
  const at = intoName(name, end)
  if (Math.abs(at.x) > name.halfWidth + BELOW || at.z > name.bottom + BELOW) return null
  const long = Math.hypot(end.x - before.x, end.z - before.z)
  if (long < 1e-6) return null
  const there = meets(node, end, { x: (end.x - before.x) / long, z: (end.z - before.z) / long })
  return there && Math.hypot(there.x - end.x, there.z - end.z) > MEETS ? { x: there.x, y: end.y, z: there.z } : null
}

/** A route whose line goes on to each of its shapes whose name stands aside; the route itself where none does. */
export function routeToShapes(route: RoutedEdge, { source, target }: { source?: NodeItem; target?: NodeItem }): RoutedEdge {
  const { samples } = route
  if (samples.length < 2) return route
  const start = onShape(source, samples[0], samples[1])
  const end = onShape(target, samples[samples.length - 1], samples[samples.length - 2])
  if (!start && !end) return route
  const reach = (way: readonly Vec3[]): Vec3[] => [...(start ? [start] : []), ...way, ...(end ? [end] : [])]
  const longer = reach(samples)
  const path = measurePath(longer)
  const { length } = path
  return { ...route, points: reach(route.points), samples: longer, length, pointAt: (t) => pointAtDistance(path, t * length), tangentAt: (t) => tangentAtDistance(path, t * length) }
}

/** The route of a connector as the stage draws it now: the diagram's own, and in a picture to the shapes whose names stand aside. */
export function useRouteDrawn(route: RoutedEdge, edge: Pick<EdgeItem, 'source' | 'target'>, docNow: () => ArchDocument): RoutedEdge {
  const names = useSyncExternalStore(listen, () => aside)
  const { source, target } = edge
  return useMemo(() => {
    const of = (id: ID): NodeItem | undefined => (names.has(id) ? ownEntry(docNow().nodes, id) : undefined)
    return names.size === 0 ? route : routeToShapes(route, { source: of(source.nodeId), target: of(target.nodeId) })
  }, [names, route, source.nodeId, target.nodeId, docNow])
}
