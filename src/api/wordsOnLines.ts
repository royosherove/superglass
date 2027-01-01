import { headLength } from '../geometry/headLength'
import type { RoutedEdge } from '../geometry/routeTypes'
import { rectsOverlap } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { EdgeItem, ID, Vec3 } from '../model/types'
import { partInside, segmentHits } from './segmentHits'

/**
 * What the words of a connector lie on in the flat view beside shapes and other words: the lines of other
 * connectors, and arrowheads. A place for words is weighed by it, and the check has a note of the lines.
 */

/** A connector as it is drawn: its line with the rectangle round it, and its arrowheads. */
interface DrawnLine {
  id: ID
  path: readonly Vec3[]
  reach: Rect2
  heads: readonly Rect2[]
}

/** Half the width of an arrowhead, in its length. */
const HEAD_HALF = 0.4

function around(points: ReadonlyArray<{ x: number; z: number }>): Rect2 {
  const reach = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const { x, z } of points) {
    reach.minX = Math.min(reach.minX, x)
    reach.maxX = Math.max(reach.maxX, x)
    reach.minZ = Math.min(reach.minZ, z)
    reach.maxZ = Math.max(reach.maxZ, z)
  }
  return reach
}

/** The rectangle round the arrowhead whose tip is the first of these points of a line. */
function headAt([tip, ...rest]: readonly Vec3[], length: number): Rect2[] {
  const from = rest.find(({ x, z }) => Math.hypot(x - tip.x, z - tip.z) > 0.5)
  if (!from) return []
  const far = Math.hypot(from.x - tip.x, from.z - tip.z)
  const [x, z] = [((from.x - tip.x) * length) / far, ((from.z - tip.z) * length) / far]
  return [around([tip, { x: tip.x + x - z * HEAD_HALF, z: tip.z + z + x * HEAD_HALF }, { x: tip.x + x + z * HEAD_HALF, z: tip.z + z - x * HEAD_HALF }])]
}

/** The connectors of a diagram as the flat view draws them. */
export function drawnLines(edges: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>): DrawnLine[] {
  return edges.flatMap(({ id, style }) => {
    const route = routes.get(id)
    if (!route) return []
    const length = headLength(style.width)
    const heads = [...(style.arrowStart === 'arrow' ? headAt(route.points, length) : []), ...(style.arrowEnd === 'arrow' ? headAt(route.points.toReversed(), length) : [])]
    return [{ id, path: route.samples, reach: around(route.samples), heads }]
  })
}

/** Two lines that are no further apart are drawn as one, in units of the drawing. */
const ONE_LINE = 3

/** How far a place is from a line. */
const farFrom = ({ x, z }: Vec3, path: readonly Vec3[]): number =>
  path.reduce((least, to, i) => {
    const from = path[Math.max(0, i - 1)]
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const t = Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz || 1)))
    return Math.min(least, Math.hypot(x - from.x - t * dx, z - from.z - t * dz))
  }, Infinity)

/** Whether a piece of a line that runs under these words leaves the line `along` there. */
function leaves(from: Vec3, to: Vec3, words: Rect2, along: readonly Vec3[]): boolean {
  const part = partInside(from, to, words)
  return part !== null && part.some((t) => farFrom({ x: from.x + (to.x - from.x) * t, y: from.y, z: from.z + (to.z - from.z) * t }, along) > ONE_LINE)
}

/** The other connectors whose line runs under the words of one that stand in this rectangle. `along`: the line of that one; what runs along it there is left out. */
export const linesUnder = (words: Rect2, own: ID, drawn: readonly DrawnLine[], along?: readonly Vec3[]): ID[] =>
  drawn.flatMap(({ id, path, reach }) => (id !== own && rectsOverlap(words, reach, 1) && path.some((at, i) => i > 0 && (along ? leaves(path[i - 1], at, words, along) : segmentHits(path[i - 1], at, words))) ? [id] : []))

/** What a place for words costs: each line of another connector under them, and each arrowhead. An arrowhead that is covered takes the way of a line from it. */
const A_LINE = 8
const A_HEAD = 12

/** How bad a place for the words of a connector is by what they would lie on there; 0 where that is nothing. */
export const burdenOf = (words: Rect2, own: ID, drawn: readonly DrawnLine[]): number =>
  A_LINE * linesUnder(words, own, drawn).length + A_HEAD * drawn.reduce((sum, { heads }) => sum + heads.filter((head) => rectsOverlap(words, head)).length, 0)
