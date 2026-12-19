import type { RoutedEdge } from '../../geometry/routeTypes'
import { bandBetween, bandPoint } from '../../geometry/sankeyBand'

/**
 * A route sampled once into a flat table, evenly spaced along its length.
 *
 * Every packet (and every dot of its trail) needs a position on its route every frame. Asking the route each
 * time would cost a call and a fresh object per dot; the table makes it two array reads and a blend, with no
 * garbage, however the router happens to implement `pointAt`.
 *
 * The AI factory interface places the work of a run with the same tables (`scene/factory/itemBuffers.ts`):
 * `routeTable`, `sampleRoute` and `RouteTable` are read from there (see sharedExports.test.ts).
 */
export interface RouteTable {
  /** Length of the route in world units. */
  length: number
  /** Number of equal steps the route is divided into; 0 when the route could not be sampled. */
  segments: number
  /** x, y, z for each of the `segments + 1` sample points. */
  points: Float32Array
  /**
   * The same route spaced evenly by its length as seen from straight above (see `planTable`), or null when it
   * has no extent seen from there: a connector that goes straight up.
   */
  plan: RouteTable | null
  /**
   * How far along the route each of this table's sample points is as seen from straight above (the ground
   * covered up to it), for `sampleBetween`. Null when `plan` is.
   */
  planReach: Float64Array | null
  /**
   * For the band of a Sankey alone (a route that says its `reach`): the step in x and z, for each sample point,
   * from the middle line to the edge of the band toward +z, as the band is drawn (`geometry/sankeyBand.ts`).
   * The way of a band is measured as seen from above, so its step at a share of the way is the same whichever
   * table places the point there: this table carries it and its plan table does not. Null for any other route.
   */
  across: Float32Array | null
  /** Half the width of the band, in world units; 0 where `across` is null. */
  reach: number
}

/** World units between samples: well under the radius of a rounded corner, so packets hug the drawn line. */
const STEP = 4
const MAX_SEGMENTS = 4096

const NO_POINTS = new Float32Array(0)

/** The table of a route that carries nothing: it has a hole in it or cannot be evaluated. */
function unsampled(length: number): RouteTable {
  return { length, segments: 0, points: NO_POINTS, plan: null, planReach: null, across: null, reach: 0 }
}

/**
 * The steps across a band for the sample points of its table (see `RouteTable.across`), or null for a route
 * that is no band of some width. The band is the one between the two ends of the route, twice its reach wide,
 * with the bend and on the course that the route says.
 */
function bandSteps(route: RoutedEdge, segments: number): Float32Array | null {
  const reach = route.reach ?? 0
  if (!(reach > 0) || !Number.isFinite(reach)) return null
  const band = bandBetween(route.points[0], route.points[route.points.length - 1], reach * 2, route.bow, route.course)
  const steps = new Float32Array((segments + 1) * 2)
  for (let i = 0; i <= segments; i++) {
    const middle = bandPoint(band, i / segments, 0)
    const edge = bandPoint(band, i / segments, 1)
    steps[i * 2] = edge.x - middle.x
    steps[i * 2 + 1] = edge.z - middle.z
  }
  return steps
}

export function buildRouteTable(route: RoutedEdge): RouteTable {
  const length = Number.isFinite(route.length) ? Math.max(0, route.length) : 0
  const segments = Math.max(1, Math.min(MAX_SEGMENTS, Math.ceil(length / STEP)))
  const points = new Float32Array((segments + 1) * 3)
  let across: Float32Array | null
  try {
    for (let i = 0; i <= segments; i++) {
      const p = route.pointAt(i / segments)
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        // A route with a hole in it cannot carry a packet anywhere sensible: draw none on it.
        return unsampled(length)
      }
      points[i * 3] = p.x
      points[i * 3 + 1] = p.y
      points[i * 3 + 2] = p.z
    }
    across = bandSteps(route, segments)
  } catch {
    // Same for a route that cannot be evaluated: one bad connector must not stop the frame loop.
    return unsampled(length)
  }
  // Ground covered, seen from straight above, up to each sample.
  const reach = new Float64Array(segments + 1)
  for (let i = 1; i <= segments; i++) {
    const a = i * 3
    reach[i] = reach[i - 1] + Math.hypot(points[a] - points[a - 3], points[a + 2] - points[a - 1])
  }
  const plan = planTable(points, segments, reach)
  return { length, segments, points, plan, planReach: plan ? reach : null, across, reach: across ? route.reach! : 0 }
}

/** A route shorter than this seen from above is a point there: nothing to space evenly. */
const MIN_PLAN_LENGTH = 1

/**
 * The route again, spaced evenly by its length in plan (X and Z only).
 *
 * A connector between two layers has a vertical riser, which a camera looking straight down cannot see: a
 * packet placed by true distance stands still on screen for as long as it climbs. Placed by this table instead
 * it keeps moving along the line as it is drawn for the whole trip, and changes layer in passing at the riser.
 */
function planTable(points: Float32Array, segments: number, covered: Float64Array): RouteTable | null {
  const length = covered[segments]
  if (!(length >= MIN_PLAN_LENGTH)) return null
  const steps = Math.max(1, Math.min(MAX_SEGMENTS, Math.ceil(length / STEP)))
  const out = new Float32Array((steps + 1) * 3)
  let i = 0
  for (let k = 0; k <= steps; k++) {
    const at = (k / steps) * length
    // The last stretch of the true table that reaches this distance; a riser (no distance covered) is skipped.
    while (i < segments - 1 && covered[i + 1] < at) i++
    const span = covered[i + 1] - covered[i]
    const f = span > 0 ? Math.min(1, Math.max(0, (at - covered[i]) / span)) : 1
    const a = i * 3
    out[k * 3] = points[a] + (points[a + 3] - points[a]) * f
    out[k * 3 + 1] = points[a + 1] + (points[a + 4] - points[a + 1]) * f
    out[k * 3 + 2] = points[a + 2] + (points[a + 5] - points[a + 2]) * f
  }
  return { length, segments: steps, points: out, plan: null, planReach: null, across: null, reach: 0 }
}

/** Routes are immutable and replaced whenever the document changes, so a table lives exactly as long as its route. */
const tables = new WeakMap<RoutedEdge, RouteTable>()

export function routeTable(route: RoutedEdge): RouteTable {
  let table = tables.get(route)
  if (!table) {
    table = buildRouteTable(route)
    tables.set(route, table)
  }
  return table
}

/**
 * Writes the point at fraction `t` (0..1, clamped) of the route into `out[offset .. offset + 2]`.
 * The table must have at least one segment.
 */
export function sampleRoute(table: RouteTable, t: number, out: Float32Array, offset: number): void {
  const u = (t <= 0 ? 0 : t >= 1 ? 1 : t) * table.segments
  const i = Math.min(table.segments - 1, Math.floor(u))
  const f = u - i
  const a = i * 3
  const points = table.points
  out[offset] = points[a] + (points[a + 3] - points[a]) * f
  out[offset + 1] = points[a + 1] + (points[a + 4] - points[a + 1]) * f
  out[offset + 2] = points[a + 2] + (points[a + 5] - points[a + 2]) * f
}

/**
 * Writes the point at fraction `t` (0..1, clamped) of the route into `out[offset .. offset + 2]`, with distance
 * counted `share` of the way from true distance (0) to distance as seen from straight above (1).
 *
 * For a view that is neither: a parallel camera tilted a little off the vertical, or one on its way between
 * the two. Whatever the share, the point is on the route. Only the pace along it changes: the nearer the view
 * is to looking straight down, the less of the trip a riser takes, until it takes none. (A point part of the
 * way between where the two tables put a packet would be off the route wherever there is a riser: in the air
 * beside it.) The table must have a plan table.
 */
export function sampleBetween(table: RouteTable, share: number, t: number, out: Float32Array, offset: number): void {
  const reach = table.planReach!
  const n = table.segments
  const points = table.points
  // Sample i is at `i * step` by true distance and at `reach[i]` seen from above: here it is at a blend of the two.
  const step = (table.length / n) * (1 - share)
  const at = (t <= 0 ? 0 : t >= 1 ? 1 : t) * (step * n + share * reach[n])
  // The stretch the distance falls in. Both distances only ever grow along the route, so their blend does too.
  let i = 0
  let end = n
  while (end - i > 1) {
    const mid = (i + end) >> 1
    if (step * mid + share * reach[mid] <= at) i = mid
    else end = mid
  }
  const span = step + share * (reach[i + 1] - reach[i])
  const f = span > 0 ? Math.min(1, Math.max(0, (at - (step * i + share * reach[i])) / span)) : 0
  const a = i * 3
  out[offset] = points[a] + (points[a + 3] - points[a]) * f
  out[offset + 1] = points[a + 1] + (points[a + 4] - points[a + 1]) * f
  out[offset + 2] = points[a + 2] + (points[a + 5] - points[a + 2]) * f
}

/**
 * Moves the point in `out[offset .. offset + 2]`, which stands at fraction `t` (0..1, clamped) of the middle
 * line of a band, across the band: by `share` of the way from the middle line to its edge toward +z (below
 * nought, toward the other edge). Its height stays. The table must be a band's: `across` is not null.
 */
export function shiftAcross(table: RouteTable, t: number, share: number, out: Float32Array, offset: number): void {
  const u = (t <= 0 ? 0 : t >= 1 ? 1 : t) * table.segments
  const i = Math.min(table.segments - 1, Math.floor(u))
  const f = u - i
  const a = i * 2
  const steps = table.across!
  out[offset] += (steps[a] + (steps[a + 2] - steps[a]) * f) * share
  out[offset + 2] += (steps[a + 1] + (steps[a + 3] - steps[a + 1]) * f) * share
}
