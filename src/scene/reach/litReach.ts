import type { RoutedEdge } from '../../geometry/routeTypes'
import type { EdgeItem, ID, Vec3 } from '../../model/types'
import type { Met } from './steps'

/**
 * THE FLOWS OF A REACH, LIT: each flow that brings the reach to a shape or to a check is drawn over its route
 * as the stage draws it, in one colour, at a width in pixels of the screen that no zoom makes thinner. How
 * strong a flow is says its step: the first step is the widest and fullest, the second quieter, every later
 * one the quietest. A flow that brought the reach to a check ends there with a bar across it: the check
 * stopped it. Pure: which flows, how strong, and where the bars lie.
 */

/** How a lit flow is drawn: its width in pixels of the screen, and how strong its colour is (0 to 1). */
export interface LitLook {
  px: number
  strength: number
}

/** The three strengths, the first step first. A step beyond the third is drawn as the third. */
export const STRENGTHS: readonly LitLook[] = Object.freeze([
  Object.freeze({ px: 6, strength: 1 }),
  Object.freeze({ px: 4, strength: 0.85 }),
  Object.freeze({ px: 2.5, strength: 0.7 }),
])

export const lookOfStep = (step: number): LitLook => STRENGTHS[Math.min(Math.max(step, 1), STRENGTHS.length) - 1]

/**
 * A bar: the width of its own line in pixels of the screen, half its length across the flow, and how far back
 * from the flow's end it lies, both in the drawing's units. It is nearly as long as an everyday shape is deep
 * and stands clear of the check's outline, so that it reads as a bar and not as part of the shape.
 */
export const BAR = Object.freeze({ px: 6, half: 32, back: 16 })

export interface LitFlow {
  id: ID
  /** The step of the reach that the flow is. */
  step: number
  look: LitLook
  /** The route as it is drawn, in the drawing's units. */
  points: readonly Vec3[]
  /** The two ends of the bar across the flow where it meets the check that stopped the reach; none on a flow to a shape that is no check. */
  bar?: readonly [Vec3, Vec3]
}

/** The line a route is drawn along: its curve where it has one, else its corners. */
const drawnAlong = (route: RoutedEdge): readonly Vec3[] => (route.samples.length >= 2 ? route.samples : route.points)

const span = (a: Vec3, b: Vec3): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)

/** The point a little way back along a line from its first point: `BAR.back` along it, or its far end where it is shorter. */
function backAlong(line: readonly Vec3[]): Vec3 {
  let [at, left] = [line[0], BAR.back]
  for (const next of line.slice(1)) {
    const length = span(at, next)
    if (length >= left) {
      const part = length > 0 ? left / length : 0
      return { x: at.x + (next.x - at.x) * part, y: at.y + (next.y - at.y) * part, z: at.z + (next.z - at.z) * part }
    }
    at = next
    left -= length
  }
  return at
}

/**
 * A bar across a line near one of its ends: a little way back from the end, at a right angle to the way the
 * line arrives there, lying level (in the sheet of a layer), so that it is across the line flat and from the
 * side. A line that arrives straight down or up gets a level bar along the first axis of the plan. None for a
 * line of no length.
 */
export function barAcross(points: readonly Vec3[], atEnd: boolean): [Vec3, Vec3] | undefined {
  const line = atEnd ? [...points].reverse() : points
  const end = line[0]
  const at = backAlong(line)
  if (span(at, end) < 1e-6) return undefined
  // Across the line and level: the way it arrives, turned a quarter round the upright axis.
  const level = Math.hypot(end.z - at.z, end.x - at.x)
  const [x, z] = level > 1e-6 ? [(-(end.z - at.z) / level) * BAR.half, ((end.x - at.x) / level) * BAR.half] : [BAR.half, 0]
  return [
    { x: at.x - x, y: at.y, z: at.z - z },
    { x: at.x + x, y: at.y, z: at.z + z },
  ]
}

/**
 * The flows to light for what a reach met, the furthest step first and the first step last, so that the
 * strongest lies over the rest. `shown`: the connectors that the stage draws now; one that is not drawn is not
 * lit.
 */
export function litReach(met: Met, edges: Readonly<Record<ID, EdgeItem>>, routes: ReadonlyMap<ID, RoutedEdge>, shown: (edge: EdgeItem) => boolean): LitFlow[] {
  const lit: LitFlow[] = []
  const light = (flow: ID, step: number, check?: ID): void => {
    const edge = Object.hasOwn(edges, flow) ? edges[flow] : undefined
    const route = routes.get(flow)
    if (!edge || !route || !shown(edge)) return
    const points = drawnAlong(route)
    if (points.length < 2) return
    const bar = check === undefined ? undefined : barAcross(points, edge.target.nodeId === check)
    lit.push({ id: flow, step, look: lookOfStep(step), points, ...(bar ? { bar } : null) })
  }
  for (const { step, by } of met.reached) for (const flow of by) light(flow, step)
  for (const { shape, step, by } of met.stopped) for (const flow of by) light(flow, step, shape)
  return lit.sort((a, b) => b.step - a.step)
}
