import { shrink, SLACK } from '../../../api/check'
import { layoutDiagram } from '../../../api/layout'
import type { LayoutDirection } from '../../../api/layout'
import { tidy as toThreeDecimals } from '../../../commands/arrange'
import { zoneOfNode } from '../../../model/factory'
import { footprintBounds } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { isLoop } from '../../../model/loopLogic'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../../model/types'
import { connectorsThrough, planTidy, tidied } from './tidy'

/**
 * "Arrange the shapes": the plan of one press. Pure: the document is read and never written.
 *
 * The arrangement is the one an agent's `layout` makes (`layoutDiagram`, api/layout.ts), on a copy: columns (or
 * rows) that follow the connectors, on the grid, a zone carried with what is in it, a band for each layer.
 *  - Everything: the layers that hold a shape a person can move are arranged; a shape on such a layer that
 *    stays (locked, or off the stage) is marked locked on the copy, so the layout leaves it. The layout does not
 *    go round a shape that stays: where a moved shape would lie on one, nothing is planned. A zone is carried
 *    with ALL that is in it or not at all: where one shape of a zone stays (or the zone itself), the zone and
 *    everything in it stay, and are counted. And nothing is planned where any shape, moved or staying, would
 *    then stand in another zone than it stood in, or in none: a run reads a shape's zone from where it stands.
 *  - One layer: everything, asked of that layer alone. The other layers stay as they are and are not counted
 *    as stayed; the layout lines the layer up with the shapes it connects to there and moves it clear of them.
 *  - A selection: the copy holds only the selected shapes and the connectors between two of them, so they are
 *    arranged among themselves and keep their middle. The block is never set down where a moved shape lies on a
 *    shape that stays, nor where a shape would stand in another zone than it stood in (a run reads which zone a
 *    shape stands in from where the shape is): it moves across the flow, a grid step at a time, until neither
 *    is so. A selection never moves or resizes a zone.
 * Every connector within reach that has a moved shape at an end is then given up (its bend points describe the
 * old arrangement) and tidied as a selection is (./tidy.ts). Connectors between shapes that did not move keep
 * every hand-made thing, also where a moved shape now stands on their line: the plan counts every connector of
 * the drawing that runs through a shape afterwards and did not before, so that the press can say so.
 */

export interface ArrangeRequest {
  direction: LayoutDirection
  /** The shapes to arrange among themselves (zones aside), or null for every shape of the open diagram. */
  selection: readonly ID[] | null
  /**
   * The one layer to arrange where every shape is asked for: the shapes of the other layers were not asked for
   * and stay. Without it, every layer.
   */
  layer?: ID
  /** The shapes a person can reach and move. */
  movable: ReadonlySet<ID>
  /** The connectors a person can reach. */
  reach: ReadonlySet<ID>
}

export type ArrangeRefusal =
  /**
   * Shapes that stay stand in the way of the arrangement of everything: a moved shape would lie on one, or a
   * shape would stand in another zone than it stood in. How many, and which: the shapes that cannot move (for a
   * shape that only stays with its zone, the ones of that zone that hold it there).
   */
  | { kind: 'in-the-way'; shapes: number; ids: ID[] }
  /**
   * A selection has no place to stand, arranged. `apart`: its shapes do not all stand in one zone (or all in
   * none), and a block that keeps each of them where it stands is hardly ever there. (Everything arranged says
   * so too where the arrangement itself, with no shape that stays to answer for it, would carry a shape over
   * the edge of a zone.)
   */
  | { kind: 'no-room'; shapes: number; apart: boolean }

export interface ArrangePlan {
  /** The shapes that change, as they will be: where they stand and, for a zone, its size and turn. */
  nodes: Record<ID, NodeItem>
  /** The connectors that change, as they will be. */
  edges: Record<ID, EdgeItem>
  /** The layers the moved shapes are on. */
  layers: number
  /** Connectors that had bend points and lose them with the old arrangement. */
  handMade: number
  /**
   * Connectors that run through a shape afterwards and did not before the press: those of the moved shapes,
   * and those between shapes that stayed whose line a moved shape now stands on.
   */
  through: number
  /** Of those, the connectors a person cannot reach: they are not on the stage. */
  throughOffStage: number
  /**
   * Shapes that were asked for and cannot move: locked, or not on the stage. Where everything is arranged a
   * zone is counted like any other shape, as it is among the arranged; a selection never moves a zone.
   */
  stayed: number
  /** Shapes that could move and stay with their zone: it holds a shape that stays, and is carried whole or not at all. */
  held: number
  /** Why nothing is planned, where that is so. */
  refusal?: ArrangeRefusal
}

/** How far a selection's block is moved across the flow to find room, in grid steps. */
export const ROOM_STEPS = 60

function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

function face(node: NodeItem): Rect2 {
  return shrink(footprintBounds(node), SLACK)
}

/** The shapes of `staying` that one of `placed` lies on, by footprint. */
function liesOn(placed: readonly NodeItem[], staying: readonly NodeItem[]): NodeItem[] {
  const faces = placed.map(face)
  return staying.filter((node) => {
    const own = face(node)
    return faces.some((other) => overlap(other, own))
  })
}

function shownShapes(doc: ArchDocument): NodeItem[] {
  const hidden = new Set(doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return Object.values(doc.nodes).filter((node) => node.kind !== 'zone' && !hidden.has(node.layerId))
}

function nothing(stayed: number, refusal?: ArrangeRefusal, held = 0): ArrangePlan {
  return { nodes: {}, edges: {}, layers: 0, handMade: 0, through: 0, throughOffStage: 0, stayed, held, ...(refusal ? { refusal } : {}) }
}

/**
 * The loops of moved shapes that have bend points, carried: a tidy passes a loop over, so its bend points go as
 * far as its shape does, as they do when a person moves the shape. The dot it leaves by goes with the shape.
 */
function loopsCarried(doc: ArchDocument, nodes: Record<ID, NodeItem>, touched: readonly ID[]): Record<ID, EdgeItem> {
  const carried: Record<ID, EdgeItem> = {}
  for (const id of touched) {
    const edge = doc.edges[id]
    if (!isLoop(edge) || !edge.waypoints?.length) continue
    const from = doc.nodes[edge.source.nodeId].position
    const to = nodes[edge.source.nodeId].position
    if (to.x === from.x && to.z === from.z) continue
    carried[id] = { ...edge, waypoints: edge.waypoints.map((point) => ({ x: toThreeDecimals(point.x + to.x - from.x), z: toThreeDecimals(point.z + to.z - from.z) })) }
  }
  return carried
}

/** The connectors of moved shapes, given up and tidied in the document as it will be; a loop is carried instead. */
function withConnectors(doc: ArchDocument, nodes: Record<ID, NodeItem>, request: ArrangeRequest, stayed: number, held = 0): ArrangePlan {
  const moved = Object.keys(nodes)
  if (moved.length === 0) return nothing(stayed, undefined, held)
  const touched = Object.values(doc.edges)
    .filter((edge) => request.reach.has(edge.id) && (!!nodes[edge.source.nodeId] || !!nodes[edge.target.nodeId]))
    .map((edge) => edge.id)
  const carried = loopsCarried(doc, nodes, touched)
  const arranged: ArchDocument = { ...doc, nodes: { ...doc.nodes, ...nodes }, edges: { ...doc.edges, ...carried } }
  const tidy = planTidy(arranged, touched, true)
  // Counted over the whole drawing, before the press and after it: a moved shape may be set down on the line
  // of a connector between two shapes that stayed, and that connector keeps its route.
  const was = connectorsThrough(doc)
  const through = [...connectorsThrough(tidied(arranged, tidy))].filter((id) => !was.has(id))
  return {
    nodes,
    edges: { ...carried, ...tidy.edges },
    layers: new Set(moved.map((id) => nodes[id].layerId)).size,
    handMade: tidy.handMadeGone,
    through: through.length,
    // A connector may be counted that a person cannot see ("Show only" takes it off the stage): the press says so.
    throughOffStage: through.filter((id) => !request.reach.has(id)).length,
    stayed,
    held,
  }
}

/**
 * Each zone that stands in no other, with all that stands in it, zones in zones too: the wholes an arrangement
 * of everything carries. A shape that stands in no zone, and a zone with nothing in it, are part of none.
 */
function zoneWholes(doc: ArchDocument): ID[][] {
  const wholes = new Map<ID, ID[]>()
  for (const node of Object.values(doc.nodes)) {
    let outer: NodeItem | null = null
    for (let zone = zoneOfNode(doc, node); zone; zone = zoneOfNode(doc, zone)) outer = zone
    if (!outer) continue
    const whole = wholes.get(outer.id)
    if (whole) whole.push(node.id)
    else wholes.set(outer.id, [outer.id, node.id])
  }
  return [...wholes.values()]
}

function arrangeEverything(doc: ArchDocument, request: ArrangeRequest): ArrangePlan {
  const copy = structuredClone(doc)
  const asked = (id: ID): boolean => request.layer === undefined || doc.nodes[id]?.layerId === request.layer
  // A shape of a layer that was not asked for stays as one that cannot move does, and is not counted.
  const movable = request.layer === undefined ? request.movable : new Set([...request.movable].filter(asked))
  const layerIds = copy.layers.filter((layer) => Object.values(copy.nodes).some((node) => node.layerId === layer.id && movable.has(node.id))).map((layer) => layer.id)
  // A zone is carried with all that is in it, or not at all: where a shape of a whole cannot move, the layout
  // would carry the zone off without it (or the shapes off without their zone). Such a whole stays, and each
  // shape of it that could have moved knows which shapes hold it there.
  const heldBy = new Map<ID, ID[]>()
  for (const whole of zoneWholes(doc)) {
    const fixed = whole.filter((id) => !movable.has(id))
    if (fixed.length > 0) for (const id of whole) if (movable.has(id)) heldBy.set(id, fixed)
  }
  const stays = (id: ID): boolean => !movable.has(id) || heldBy.has(id)
  let stayed = 0
  for (const node of Object.values(copy.nodes)) {
    if (!stays(node.id)) continue
    if (!movable.has(node.id) && asked(node.id)) stayed++
    // The layout leaves a locked shape where it is.
    if (layerIds.includes(node.layerId)) node.locked = true
  }
  const held = heldBy.size
  const { moved } = layoutDiagram(copy, { layerIds, grid: doc.settings.gridSize, direction: request.direction })
  const nodes: Record<ID, NodeItem> = {}
  for (const id of moved) nodes[id] = copy.nodes[id]
  const placed = moved.map((id) => nodes[id]).filter((node) => node.kind !== 'zone')

  // The shapes that stay and stand in the way, each named by what holds it where it is.
  const inTheWay = new Set<ID>()
  const blame = (id: ID): void => {
    for (const holder of heldBy.get(id) ?? [id]) inTheWay.add(holder)
  }
  for (const node of liesOn(placed, shownShapes(doc).filter((shape) => stays(shape.id)))) blame(node.id)
  // No shape, moved or staying, may stand in another zone than it stood in, or in none.
  let strayed = 0
  for (const node of Object.values(doc.nodes)) {
    const was = zoneOfNode(doc, node)?.id ?? null
    const now = zoneOfNode(copy, copy.nodes[node.id])?.id ?? null
    if (was === now) continue
    strayed++
    // A zone was set down round a shape that stays; or a moved shape was set down in a zone that stays.
    if (stays(node.id)) blame(node.id)
    else if (now !== null && stays(now)) blame(now)
    else if (was !== null && stays(was)) blame(was)
  }
  if (inTheWay.size > 0) return nothing(stayed, { kind: 'in-the-way', shapes: inTheWay.size, ids: [...inTheWay] }, held)
  // The arrangement itself would do it (two zones of one size, each round the other's middle, are fitted one
  // round the other): said as for a selection, whose ways out work here too.
  if (strayed > 0) return nothing(stayed, { kind: 'no-room', shapes: placed.length, apart: new Set(placed.map((node) => zoneOfNode(doc, doc.nodes[node.id])?.id ?? null)).size > 1 }, held)
  return withConnectors(doc, nodes, request, stayed, held)
}

function arrangeSelection(doc: ArchDocument, selection: readonly ID[], request: ArrangeRequest): ArrangePlan {
  const asked = [...new Set(selection)].filter((id) => !!doc.nodes[id] && doc.nodes[id].kind !== 'zone')
  const moving = asked.filter((id) => request.movable.has(id))
  const stayed = asked.length - moving.length
  if (moving.length < 2) return nothing(stayed)
  const among = new Set(moving)
  const whole = structuredClone(doc)
  const copy: ArchDocument = { ...whole, nodes: {}, edges: {} }
  for (const id of moving) copy.nodes[id] = whole.nodes[id]
  for (const edge of Object.values(whole.edges)) if (among.has(edge.source.nodeId) && among.has(edge.target.nodeId)) copy.edges[edge.id] = edge
  const layerIds = copy.layers.filter((layer) => moving.some((id) => copy.nodes[id].layerId === layer.id)).map((layer) => layer.id)
  layoutDiagram(copy, { layerIds, grid: doc.settings.gridSize, direction: request.direction })

  const grid = Math.max(1, doc.settings.gridSize)
  const staying = shownShapes(doc).filter((node) => !among.has(node.id))
  const zoneWas = new Map(moving.map((id) => [id, zoneOfNode(doc, doc.nodes[id])?.id ?? null]))
  for (let step = 0; step <= ROOM_STEPS; step++) {
    // Across the flow: down for left to right, right for top to bottom.
    const dx = request.direction === 'down' ? step * grid : 0
    const dz = request.direction === 'down' ? 0 : step * grid
    const placed = moving.map((id): NodeItem => ({ ...copy.nodes[id], position: { x: copy.nodes[id].position.x + dx, z: copy.nodes[id].position.z + dz } }))
    if (liesOn(placed, staying).length > 0) continue
    if (placed.some((node) => (zoneOfNode(doc, node)?.id ?? null) !== zoneWas.get(node.id))) continue
    const nodes: Record<ID, NodeItem> = {}
    for (const node of placed) {
      const was = doc.nodes[node.id]
      if (was.position.x !== node.position.x || was.position.z !== node.position.z) nodes[node.id] = node
    }
    return withConnectors(doc, nodes, request, stayed)
  }
  return nothing(stayed, { kind: 'no-room', shapes: moving.length, apart: new Set(zoneWas.values()).size > 1 })
}

/** The plan of one press of "Arrange the shapes left to right" or "… top to bottom". */
export function planArrangement(doc: ArchDocument, request: ArrangeRequest): ArrangePlan {
  return request.selection ? arrangeSelection(doc, request.selection, request) : arrangeEverything(doc, request)
}
