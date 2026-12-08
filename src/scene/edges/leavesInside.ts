import type { RoutedEdge } from '../../geometry/routeTypes'
import { getRoutes, routeToPoint } from '../../geometry/routing'
import { trailOf } from '../../model/diagrams'
import { edgeAttachY, footprintCorners, rotateLocal, unrotateLocal } from '../../model/geometry'
import type { EdgeEnd as EndName } from '../../model/halfShown'
import { isLayerVisible, layerElevation } from '../../model/layers'
import type { ArchDocument, EdgeEnd, EdgeItem, ID, InsidePlace, NodeItem, Vec3 } from '../../model/types'
import { attachmentPoint } from '../handles/attach'
import { inSight } from '../inside/rimFacing'
import type { Facing } from '../inside/rimFacing'
import type { RimArrow } from '../inside/rimLayout'
import type { RimDragState } from '../inside/rimState'
import { layoutEdge } from './layout'

/**
 * The connectors that leave a diagram inside. With the diagram inside a shape open, a connector of the diagram
 * above that comes through that shape and has a shape inside (the one its end says, else the one chosen for
 * it) is drawn from that shape toward its place at the rim AS THE CONNECTOR IT IS, and fades to nothing on the
 * way, exactly as a connector into a layer that is not shown does: the same rule, called as it is
 * (src/geometry/shownStretch.ts through `layoutEdge` with `half`; drawn by `EdgeMesh` in `EdgesView`).
 *
 * No connector has one end inside and one outside, so what is drawn is a STAND-IN: a connector of named parts
 * that is never laid into the document. It has the look, the routing and the kind of the connector above and
 * nothing of its place there; both its ends name the shape inside, and the end that leaves is routed to the
 * outer end of its rim arrow's place, under its plate, as an end carried through the air is (`routeToPoint`).
 *
 * In Basic and in AI factory alike. Where a line is drawn here it is the ONE arrow of its connector: the rim
 * draws no arrow and no line of its own for it (`leavesFading`: one thing is not told twice), and its plate is
 * the line's name. While the app chooses the shape, the line runs toward its plate at the rim. Once a person
 * has said the shape, the arrow stands AT that shape: a short line straight out of the side it is on, its name
 * where it has faded out (`SAID_REACH`), so that the two are one thing wherever its end is put, and it never
 * runs along a connector of the diagram. It is no longer than the room it has: it stops short of a shape that
 * stands in its way (`roomOutOf`), so that it is never taken for a connector between the two.
 *
 * Where a person put the line's end on its shape's outline (`EdgeEnd.insideAt`), it leaves the shape there. And
 * an arrow whose end is in the hand (`CarriedEnd`) is drawn where it would be let go: the arrow itself goes
 * with the pointer, as a connector whose end is carried does.
 *
 * In the 3D view an arrow that nobody placed keeps to the sides of its shape that face the camera (`Facing`,
 * chosen as the view comes to rest: inside/rimFacing.ts): at a side that faces away its head and the strong
 * first stretch of its line would stand behind the shape's own body. One the app chooses that leaves the side
 * toward the rim for it stands at its shape as one a person said does: straight out of its side, its name at
 * its tail. Several that the app sends to one shape stay toward the rim, where their names stand in a
 * column: at the shape their names would lie on one another's lines. An arrow a person placed stays where
 * it was put, in every view.
 *
 * Pure: handed the rim's arrows, the document and the interface, it reads no store and nothing of the page.
 */

/** A connector of the diagram above as it is drawn inside: from its shape toward its rim arrow. */
export interface LeavingLine {
  /** Its rim arrow's key. */
  key: string
  /** The stand-in that is drawn: never in the document. */
  edge: EdgeItem
  route: RoutedEdge
  /** The end that is seen, at the shape inside: the target of a connector that comes in, the source of one that goes out. */
  shown: EndName
  /** The layer of its shape: the line goes with it. */
  layerId: ID
  /** The arrow stands at its shape, its name with it; false while its line runs toward its place at the rim, where its name stands. */
  atShape: boolean
}

/** An arrow's end in the hand, as the rim's drag tells it: which arrow, the shape under the pointer that takes it, and the place on its outline. */
export type CarriedEnd = Pick<RimDragState, 'key' | 'overId' | 'at'>

const NONE: readonly LeavingLine[] = Object.freeze([])

/** The id of the stand-in for a rim arrow: no connector of a document has it, so nothing asked by id finds it. */
export function leavingId(key: string): ID {
  return `\u0000leaves:${key}`
}

/**
 * How far straight out of its shape the line of an arrow a person said is routed, in the diagram's units. It is
 * gone half way (`shownStretch`), so it is drawn for half of this, and its name stands where it has faded out.
 */
export const SAID_REACH = 160

/** How far short of a shape that stands in its way such a line stops, as it is drawn. */
export const SAID_CLEAR = 10

/** The least that is drawn of such a line, however near a shape stands in its way: an arrowhead and as much line again. */
export const SAID_LEAST = 24

/** How far to either side of its way a shape still stands in it: the room an arrowhead takes. */
const SAID_LANE = 10

/** The way out of a shape through each of its sides, in the shape's own frame. */
const OUT = { n: { x: 0, z: -1 }, e: { x: 1, z: 0 }, s: { x: 0, z: 1 }, w: { x: -1, z: 0 } } as const

/**
 * Where the end that leaves is routed to. For an arrow that runs toward the rim: the end of its place there
 * further from the drawing, where its plate stands; the line is gone half way there or sooner, so it fades out
 * as it comes under its name. For one that stands at its shape: straight out of the side the line stands on, as
 * far as it has room there (it is gone half way, so it is routed twice as far as it is drawn).
 */
function farPoint(doc: ArchDocument, { arrow, shape, atShape }: Tied, stays: EdgeEnd): { x: number; z: number } {
  if (!atShape || stays.side === 'auto' || stays.side === 'up' || stays.side === 'down') return arrow.outer
  const at = attachmentPoint(shape, stays.side, stays.offset ?? 0)
  const out = rotateLocal(shape, OUT[stays.side].x, OUT[stays.side].z)
  const reach = 2 * Math.max(SAID_LEAST, Math.min(SAID_REACH / 2, roomOutOf(doc, shape, at, out) - SAID_CLEAR))
  return { x: at.x + out.x * reach, z: at.z + out.z * reach }
}

/**
 * How far the way straight out of `shape` from `at` is free, in the diagram's units: as far as the first other
 * shape on a layer that is shown that stands in it. A zone is a backdrop and stands in no line's way.
 */
function roomOutOf(doc: ArchDocument, shape: NodeItem, at: { x: number; z: number }, out: { x: number; z: number }): number {
  let room = Infinity
  for (const other of Object.values(doc.nodes)) {
    if (other.id === shape.id || other.kind === 'zone' || !isLayerVisible(doc, other.layerId)) continue
    const corners = footprintCorners(other).map((corner) => ({ x: corner.x - at.x, z: corner.z - at.z }))
    const along = corners.map((corner) => corner.x * out.x + corner.z * out.z)
    const across = corners.map((corner) => corner.z * out.x - corner.x * out.z)
    const inItsWay = Math.max(...along) > 0 && Math.min(...across) <= SAID_LANE && Math.max(...across) >= -SAID_LANE
    if (inItsWay) room = Math.min(room, Math.max(0, Math.min(...along)))
  }
  return room
}

/** How far apart, in the diagram's units, two lines leave one side of a shape at the least: nearer, they would read as one. */
const APART = 8

/** Where along the side `side` of `shape` a point of that side lies, from -1 to 1 (`EdgeEnd.offset`). */
function alongSide(shape: NodeItem, side: RimArrow['side'], at: { x: number; z: number }): number {
  const local = unrotateLocal(shape, at.x - shape.position.x, at.z - shape.position.z)
  const across = side === 'n' || side === 's'
  const half = (across ? shape.size.width : shape.size.depth) / 2
  return half > 0 ? Math.max(-1, Math.min(1, (across ? local.x : local.z) / half)) : 0
}

/** An arrow that has a shape inside, with that shape. */
interface Tied {
  arrow: RimArrow
  above: EdgeItem
  shape: NodeItem
  /** Where on the shape's outline a person put the line's end; undefined where the app chooses. */
  place: InsidePlace | undefined
  /** Where the rim ties the arrow to that shape; null where it is tied to another (an end in the hand). */
  tie: RimArrow['tie']
  /** The arrow stands at this shape, not toward the rim: a person said the shape (or is about to: an end in the hand over it), or the side toward the rim is out of the camera's sight. */
  atShape: boolean
  /** The side of the shape the line stands on. */
  side: RimArrow['side']
}

/** The sides of `shape` at which a connector of the open diagram ends or begins. */
function busySides(doc: ArchDocument, shape: NodeItem): Set<string> {
  const busy = new Set<string>()
  for (const route of getRoutes(doc).values()) {
    const edge = doc.edges[route.id]
    if (edge?.source.nodeId === shape.id) busy.add(route.sourceSide)
    if (edge?.target.nodeId === shape.id) busy.add(route.targetSide)
  }
  return busy
}

/**
 * The side an arrow stands on while nobody put its end somewhere, of the sides of its shape that are in the
 * camera's sight (`facing`: every side, seen from above). While the app chooses the shape: the one toward its
 * place at the rim (`rim`), where its line runs to. At a shape a person said, and where the side toward the rim
 * is out of sight: the first side where no connector of the diagram ends or begins, beginning with the one
 * toward the rim, then the sides beside it (the top before the bottom, where a shape's name stands) and the far
 * side. With no side free, the first of them.
 */
function sideOf(doc: ArchDocument, shape: NodeItem, rim: RimArrow['side'], said: boolean, facing: Facing | null): RimArrow['side'] {
  const across = rim === 'w' || rim === 'e'
  const far = ({ w: 'e', e: 'w', n: 's', s: 'n' } as const)[rim]
  const order = [rim, ...(across ? (['n', 's'] as const) : (['w', 'e'] as const)), far].filter((side) => inSight(facing, side))
  if (!said && order[0] === rim) return rim
  const busy = busySides(doc, shape)
  return order.find((side) => !busy.has(side)) ?? order[0]
}

/**
 * Where each line leaves its shape while nobody put its end somewhere: the side that faces its arrow (the rim's
 * own side), at the place the rim ties the arrow to. Arrows whose ties fall together on one side of one shape
 * (the corner nearest them all) leave it side by side instead, in the order they stand along the rim, so that
 * several ways to one shape are several lines.
 */
function placesOf(tied: readonly Tied[]): Map<string, number> {
  const places = new Map<string, number>()
  const sides = new Map<string, Tied[]>()
  for (const one of tied) {
    if (one.place) continue
    const side = `${one.shape.id} ${one.side}`
    sides.set(side, [...(sides.get(side) ?? []), one])
  }
  for (const here of sides.values()) {
    const across = here[0].side === 'n' || here[0].side === 's'
    const length = across ? here[0].shape.size.width : here[0].shape.size.depth
    const atTie = here.map((one) => (one.tie ? alongSide(one.shape, one.side, one.tie) : 0))
    const together = atTie.some((place, i) => atTie.some((other, j) => j > i && (Math.abs(place - other) * length) / 2 < APART))
    here.forEach((one, rank) => places.set(one.arrow.key, together ? (2 * (rank + 1)) / (here.length + 1) - 1 : atTie[rank]))
  }
  return places
}

/** The stand-in for `arrow`: the look, the routing and the kind of the connector above; both ends at `shape`, the one that stays at its place: where a person put it, else on its side at `offset`. */
function standIn({ arrow, above, shape, place, side }: Tied, offset: number): EdgeItem {
  const stays: EdgeEnd = { nodeId: shape.id, side, offset: place?.offset ?? offset }
  const leaves: EdgeEnd = { nodeId: shape.id, side: 'auto' }
  return {
    id: leavingId(arrow.key),
    source: arrow.end === 'source' ? stays : leaves,
    target: arrow.end === 'target' ? stays : leaves,
    routing: above.routing,
    label: '',
    style: above.style,
    ...(above.factory?.role === undefined ? {} : { factory: { role: above.factory.role } }),
  }
}

/** The levels of the sheets a line could be lying on. */
function sheetsOf(doc: ArchDocument): number[] {
  return doc.layers.filter((layer) => layer.visible).map((layer) => layerElevation(doc, layer.id))
}

/**
 * What a pointer can be on of `line`, FROM ITS SHAPE to where it has faded out: exactly what the layout draws
 * (`layoutEdge`'s own `reach`, which runs the way the connector does: turned round for one that comes in). The
 * line lies level, so the rule reads nothing of how it is seen; `flat` is handed on all the same, as the stage
 * hands it.
 */
export function leavingReach(doc: ArchDocument, line: LeavingLine, flat: boolean): readonly Vec3[] {
  const half = { shown: line.shown, flat, spread: doc.settings.layerSpacing, sheet: layerElevation(doc, line.layerId) }
  const { reach } = layoutEdge(line.route, line.edge.style, { sheets: sheetsOf(doc), label: null, half })
  return line.shown === 'source' ? reach : reach.toReversed()
}

/** The shape `arrow` stands at and its place there: its own, or for an end in the hand the ones it would be let go at (no shape over nothing that takes it). */
function standsAt(arrow: RimArrow, above: EdgeItem, carried: CarriedEnd | null): { shapeId: ID | null; place: InsidePlace | undefined; tie: RimArrow['tie']; said: boolean } {
  if (carried?.key === arrow.key) return { shapeId: carried.overId, place: carried.at ?? undefined, tie: null, said: true }
  if (arrow.said !== null) return { shapeId: arrow.said, place: above[arrow.end].insideAt, tie: null, said: true }
  return { shapeId: arrow.chosen, place: undefined, tie: arrow.tie, said: false }
}

function linesOf(doc: ArchDocument, arrows: readonly RimArrow[], carried: CarriedEnd | null, facing: Facing | null): readonly LeavingLine[] {
  const frame = trailOf(doc).at(-1)
  if (!frame) return NONE
  const stand = arrows.flatMap((arrow) => {
    const above = frame.edges[arrow.edgeId]
    if (!above) return []
    const at = standsAt(arrow, above, carried)
    const shape = at.shapeId === null ? undefined : doc.nodes[at.shapeId]
    return shape && isLayerVisible(doc, shape.layerId) ? [{ arrow, above, shape, ...at }] : []
  })
  /** How many arrows the app sends to a shape: several stay toward the rim, whichever sides face the camera. */
  const sent = (shape: NodeItem): number => stand.filter((one) => !one.said && one.shape === shape).length
  const tied: Tied[] = []
  for (const { arrow, above, shape, place, tie, said } of stand) {
    const side = place?.side ?? sideOf(doc, shape, arrow.side, said, said || sent(shape) === 1 ? facing : null)
    // One that left the side toward the rim stands at its shape, in the middle of its side: the rim's point on the shape is of the side it left.
    const atShape = said || side !== arrow.side
    tied.push({ arrow, above, shape, place, tie: atShape ? null : tie, atShape, side })
  }
  const places = placesOf(tied)
  const lines: LeavingLine[] = []
  for (const one of tied) {
    const { arrow, shape } = one
    const edge = standIn(one, places.get(arrow.key) ?? 0)
    const far = farPoint(doc, one, edge[arrow.end])
    const route = routeToPoint(doc, edge, arrow.end === 'source' ? 'target' : 'source', { x: far.x, y: edgeAttachY(doc, shape), z: far.z })
    if (!route) continue
    const line: LeavingLine = { key: arrow.key, edge, route, shown: arrow.end, layerId: shape.layerId, atShape: one.atShape }
    // Too short for the rule to draw anything of it: the rim keeps its own line.
    if (leavingReach(doc, line, false).length >= 2) lines.push(line)
  }
  return lines
}

/** Where `line` meets its shape: the end of it that stays, and is taken hold of. */
export function endAtShape(line: LeavingLine): Vec3 {
  const { samples } = line.route
  return line.shown === 'source' ? samples[0] : samples[samples.length - 1]
}

let last: { doc: ArchDocument; arrows: readonly RimArrow[]; carried: CarriedEnd | null; facing: Facing | null; lines: readonly LeavingLine[] } | null = null

/**
 * The lines that leave the open diagram, one for each of `arrows` (the rim's, `drawnRim`) that has a shape
 * inside on a layer that is shown, where the router has a route for it; the one whose end is in the hand
 * (`carried`) where it would be let go; in the 3D view, one nobody placed at a side of its shape that faces the
 * camera (`facing`; null seen from above). Worked out once for a document, its arrows, what is carried and the
 * sides in sight: asked again, the very same answer.
 */
export function leavingLines(doc: ArchDocument, arrows: readonly RimArrow[], carried: CarriedEnd | null = null, facing: Facing | null = null): readonly LeavingLine[] {
  if (arrows.length === 0) return NONE
  if (last && last.doc === doc && last.arrows === arrows && last.carried === carried && last.facing === facing) return last.lines
  const lines = linesOf(doc, arrows, carried, facing)
  last = { doc, arrows, carried, facing, lines }
  return lines
}

/** True where the line of `arrow` is among `lines`: it is drawn fading from its shape, and the rim draws no arrow of its own for it. */
export function leavesFading(lines: readonly LeavingLine[], arrow: Pick<RimArrow, 'key'>): boolean {
  return lines.some((line) => line.key === arrow.key)
}
