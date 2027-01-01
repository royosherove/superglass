import { routeEdge, exactRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import { turningCorners } from '../geometry/selfCross'
import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import { liesApart } from '../model/layersApart'
import { readSankeys } from '../model/sankey'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { legsOf } from './check'
import { runsAlongEdge } from './edgeRuns'
import type { EdgeRun } from './edgeRuns'
import { SIDES, turnedBy } from './joinNotes'
import type { Turn } from './joinNotes'

/**
 * What may lead a connector clear of the edge of a shape that it runs along (./edgeRuns.ts): each way is one operation.
 * They are only made here. Whether one is good is for ./edgeNotes.ts to try.
 */

/** How far from the edge bend points lead the line past it, or the shape is moved from the line, the nearest first: one lane of connectors, two and three. */
const OFF_THE_LINE = [16, 32, 48] as const

/** What is sent for one connector: other sides or bend points for it, or another place for the shape. */
export type Way = (Turn & { waypoints?: Vec2[] }) | { shape: ID; position: Vec2 }

/** The drawing as the operation of a way leaves it. */
export function laidBy(view: ArchDocument, way: Way): ArchDocument {
  if ('shape' in way) {
    const node = view.nodes[way.shape]
    return { ...view, nodes: { ...view.nodes, [node.id]: { ...node, position: { ...node.position, ...way.position } } } }
  }
  const { waypoints, ...turn } = way
  const turned = turnedBy(view, turn)
  return waypoints ? { ...turned, edges: { ...turned.edges, [turn.connector]: { ...turned.edges[turn.connector], waypoints } } } : turned
}

const whole = ({ x, z }: Vec2): Vec2 => ({ x: Math.round(x) + 0, z: Math.round(z) + 0 })

/** The corners of a line, its two ends with them. */
const cornersOf = ({ points }: RoutedEdge): Vec2[] => [points[0], ...turningCorners(points), points[points.length - 1]]

/** The leg of a line that runs along an edge of the shape: which one it is, whether it runs along x, and whether that is the edge where x or z is least. */
interface LegAtEdge {
  leg: number
  across: boolean
  low: boolean
}

function legAtEdge(line: readonly Vec2[], at: Rect2): LegAtEdge | null {
  const leg = line.findIndex((_, i) => i > 0 && runsAlongEdge(legsOf([line[i - 1], line[i]].map(({ x, z }) => ({ x, y: 0, z }))), at))
  if (leg < 1) return null
  const [from, to] = [line[leg - 1], line[leg]]
  const across = Math.abs(to.x - from.x) > Math.abs(to.z - from.z)
  const [beside, least, most] = across ? [from.z, at.minZ, at.maxZ] : [from.x, at.minX, at.maxX]
  return { leg, across, low: Math.abs(beside - least) < Math.abs(beside - most) }
}

/** The bend points of a line with that leg set off from the shape: past the edge it runs along first, then past the one across. */
function bendsPast(line: readonly Vec2[], at: Rect2, { leg, across, low }: LegAtEdge): Vec2[][] {
  const [from, to] = [line[leg - 1], line[leg]]
  const along = ({ x, z }: Vec2): number => (across ? x : z)
  const beside = ({ x, z }: Vec2): number => (across ? z : x)
  const spot = (place: number, off: number): Vec2 => (across ? { x: place, z: off } : { x: off, z: place })
  const [least, most, start, end] = across ? [at.minZ, at.maxZ, at.minX, at.maxX] : [at.minX, at.maxX, at.minZ, at.maxZ]
  const [near, far] = along(from) < along(to) ? [start, end] : [end, start]
  // A leg that begins or ends at a shape of the connector stays there, and steps aside half way to the edge.
  const [out, back] = [(along(from) + near) / 2, (along(to) + far) / 2]
  const set = (off: number): Vec2[] => [
    ...line.slice(1, leg - 1),
    ...(leg === 1 ? [spot(out, beside(from)), spot(out, off)] : [spot(along(from), off)]),
    ...(leg === line.length - 1 ? [spot(back, off), spot(back, beside(to))] : [spot(along(to), off)]),
    ...line.slice(leg + 1, -1),
  ]
  return [low, !low].flatMap((past) => OFF_THE_LINE.map((off) => set(past ? least - off : most + off).map(whole)))
}

/** The ways of a right-angled connector that goes round every shape that is shown, also those of the layers between its two shapes, as bend points. */
function* roundEveryShape(view: ArchDocument, connector: ID): Generator<Way> {
  const shown = Object.fromEntries(visibleNodes(view).map((node) => [node.id, { ...node, layerId: view.groundLayerId }]))
  for (const fromSide of SIDES) {
    for (const toSide of SIDES) {
      const turn = { connector, fromSide, toSide }
      const edge = turnedBy(view, turn).edges[connector]
      const route = routeEdge({ ...view, nodes: shown, edges: { [connector]: edge } }, { ...edge })
      const waypoints = route ? turningCorners(route.points).map(whole) : []
      if (waypoints.length > 0) yield { ...turn, waypoints }
    }
  }
}

/** Another place for the shape, a little off the line, in the same zone: none where somebody locked it, and none for a bar of a Sankey or a shape that stands elsewhere in a later phase. */
function* movedOff(view: ArchDocument, shape: ID, { across, low }: LegAtEdge): Generator<Way> {
  const node = view.nodes[shape]
  if (node.locked || node.later || view.layers.some(({ id, locked }) => locked && id === node.layerId) || readSankeys(view).sankeyOfBar(shape) !== undefined) return
  const zone = zoneOfNode(view, node)?.id
  for (const off of OFF_THE_LINE) {
    const by = low ? off : -off
    const position = whole({ x: node.position.x + (across ? 0 : by), z: node.position.z + (across ? by : 0) })
    if (zoneOfNode(view, { ...node, position: { ...node.position, ...position } })?.id === zone) yield { shape, position }
  }
}

/** What may be sent for one connector, the least change first: another side for one end, bend points past the shape, another side for both, bend points round every shape, another place for the shape. */
export function* waysOf(view: ArchDocument, { edge, shape }: EdgeRun): Generator<Way> {
  const connector = edge.id
  for (const fromSide of SIDES) yield { connector, fromSide }
  for (const toSide of SIDES) yield { connector, toSide }
  const route = exactRoutes(view).get(connector)
  const line = route ? cornersOf(route) : []
  const at = footprintBounds(view.nodes[shape])
  const leg = legAtEdge(line, at)
  // Where the layers lie apart a place in the flat view is none that can be sent.
  const places = !liesApart(view)
  if (leg && places) for (const waypoints of bendsPast(line, at, leg)) yield { connector, waypoints }
  for (const fromSide of SIDES) for (const toSide of SIDES) yield { connector, fromSide, toSide }
  if (!places) return
  yield* roundEveryShape(view, connector)
  if (leg) yield* movedOff(view, shape, leg)
}
