import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { floorsOf } from '../model/layersApart'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { shrink, SLACK } from './check'
import { layoutDiagram } from './layout'
import type { LayoutDirection, LeftToFix } from './layout'
import type { OrdersAsked } from './layoutOrders'
import type { LayoutStrategy } from './layoutStrategies'
import { nameReach, roomsOf } from './pictureNames'

/**
 * Some shapes of a diagram arranged among themselves: where they would stand. Pure: the diagram is read and
 * never written. A person's "Arrange the shapes" on a selection and the operation `layout` with `shapes` both
 * ask it.
 *
 * The arrangement is the one `layoutDiagram` makes (./layout.ts) of a copy that holds only those shapes and the
 * connectors between two of them: they follow their own connectors and keep their middle. The block is never
 * set down where a moved shape lies on a shape that stays or either covers the name written under the other, nor
 * where a shape would stand in another zone than it stood in (a run reads which zone a shape stands in from where
 * the shape is): it moves across the flow, a grid step at a time, until neither is so, and where it would pass a
 * shape that stays, back across the flow or along it (`placesFor`), to where its connectors to the shapes that stay
 * are shortest: so the rows of the drawing keep their order. Past another it goes only where no such place is free. No zone is moved or resized, and no shape that was not asked for.
 * The search counts its work and ends at a bound (`ROOM_WORK_AT_MOST`): past it nothing is placed.
 */

export interface ShapesAsked {
  /** The shapes to arrange, laid in this order. A zone among them is passed over, and so is an id of no shape. */
  shapes: readonly ID[]
  /** The shapes that can move. One that was asked for and is not among them stays, and is counted. */
  movable: ReadonlySet<ID>
  /** Which way the flow runs: left to right (default) or top to bottom. */
  direction?: LayoutDirection
  /** How the shapes are set out among themselves: the layout's own where left out. */
  strategy?: LayoutStrategy
  /** Grid size: every shape centre ends up on a multiple of it, and the block looks for room a grid step at a time. */
  grid: number
  /** Space between consecutive ranks, and between neighbours in a rank: the layout's own where left out. */
  rankGap?: number
  nodeGap?: number
  /** Tries other orders where connectors between two of the shapes cross, as in a layout. */
  orders?: OrdersAsked
  /** The drawing lays its layers apart in the flat view: each shape stands over its partner on another layer. */
  stacked?: boolean
}

export interface ShapesPlaced {
  /** The shapes whose place changes, as they will be. */
  nodes: Record<ID, NodeItem>
  /** Shapes that were asked for and cannot move. */
  stayed: number
  /**
   * Why nothing is placed, where the block has no place to stand: how many shapes it holds, and whether they
   * stand `apart`, not all in one zone (or all in none): a block that keeps each of them where it stands is
   * hardly ever there.
   */
  noRoom?: { shapes: number; apart: boolean }
  /**
   * Why nothing is placed, where the search ended at its bound of work: how many shapes the block holds. Whether
   * there is room for them is not known.
   */
  tooLong?: { shapes: number }
}

/** How far the block is moved to find room, in grid steps. */
const ROOM_STEPS = 60

type Axis = 'x' | 'z'

/** A place that the block is tried in: so far from where the arrangement laid it, along one axis. */
interface Aside {
  axis: Axis
  by: number
}

/**
 * Whether the block, moved, still has before it and behind it the shapes that it had where the arrangement laid it: it
 * has passed none of `others`. `block` and `others` are places of the middles of shapes along each axis.
 */
function orderKept(block: Record<Axis, readonly number[]>, others: Record<Axis, readonly number[]>): (aside: Aside) => boolean {
  const roomOn = (axis: Axis): { back: number; forth: number } => {
    const [first, last] = block[axis].reduce(([least, most], at) => [Math.min(least, at), Math.max(most, at)], [Infinity, -Infinity])
    let [back, forth] = [Infinity, Infinity]
    for (const at of others[axis]) {
      if (at > last) forth = Math.min(forth, at - last)
      if (at < first) back = Math.min(back, first - at)
    }
    return { back, forth }
  }
  const room = { x: roomOn('x'), z: roomOn('z') }
  return ({ axis, by }) => (by < 0 ? -by < room[axis].back : by < room[axis].forth)
}

/**
 * The places that the block may stand in, in lists, the best list first: across the flow from where it was laid as
 * long as it passes no shape that stays; then, passing none, back across the flow and either way along it, each a list
 * to take the nearest place of; then across the flow past others.
 */
function placesFor(direction: LayoutDirection | undefined, grid: number, kept: (aside: Aside) => boolean): Aside[][][] {
  const [across, along]: Axis[] = direction === 'down' ? ['x', 'z'] : ['z', 'x']
  const steps = Array.from({ length: ROOM_STEPS }, (_, at) => (at + 1) * grid)
  const ahead = steps.map((by): Aside => ({ axis: across, by }))
  const near = ahead.filter(kept)
  const ways: Aside[][] = [steps.map((by) => ({ axis: across, by: -by })), steps.map((by) => ({ axis: along, by })), steps.map((by) => ({ axis: along, by: -by }))]
  return [[[{ axis: across, by: 0 }, ...near]], ways.map((way) => way.filter(kept)), [ahead.slice(near.length)]]
}

/**
 * The most work the search for room of one placing does: past it the search ends and nothing is placed. One
 * unit is one thing held against another, or one cell of a net asked: a face, or the room of a name, against one of
 * a shape that stays, a cell of the net of those, a cell of a net of zones, a zone that a place is held against. The
 * dearest search found in a drawing of the most shapes a file holds (20,000 shapes in one zone, all of them
 * arranged, every step tried) counts 5.5 million for each of the four ways that the block is moved: the bound stands
 * twice over them all.
 */
export const ROOM_WORK_AT_MOST = 50_000_000

/** Counts the work of one search. */
export type Count = (units: number) => void

/** Ends a search whose work has passed its bound: thrown by its count and caught by `placeShapes` alone. */
class PastTheBound extends Error {}

function countTo(most: number): Count {
  let done = 0
  return (units) => {
    done += units
    if (done > most) throw new PastTheBound()
  }
}

/**
 * Said where the shapes have no place to be arranged in. `apart`: they do not all stand in one zone (or all in
 * none): moving them clear of the rest would not help, so the sentence says what does.
 */
export function noRoom(shapes: number, apart = false): string {
  if (apart) return `These ${shapes} shapes are not all in one zone, and an arrangement moves no shape out of its zone. Arrange those of one zone at a time.`
  return `There is no room here to arrange these ${shapes} shapes. Move them clear of the rest, or make their zone larger, first.`
}

/** Said where the search for room ended at its bound of work: what a person or an agent can do. */
export function tooLong(shapes: number): string {
  return `Finding room for these ${shapes} shapes would take too long in this drawing. Arrange fewer of them at a time.`
}

function overlap(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}

function face(node: NodeItem): Rect2 {
  return shrink(footprintBounds(node), SLACK)
}

/** The side of a cell of the net that keeps faces: about two shapes wide. */
const CELL = 400
/** A face that touches more cells than this is kept beside the net, and asked of every time. */
const MANY_CELLS = 64

function cellsOf(own: Rect2): string[] | null {
  const [fromX, toX, fromZ, toZ] = [own.minX, own.maxX, own.minZ, own.maxZ].map((at) => Math.floor(at / CELL))
  if ((toX - fromX + 1) * (toZ - fromZ + 1) > MANY_CELLS) return null
  const cells: string[] = []
  for (let x = fromX; x <= toX; x++) for (let z = fromZ; z <= toZ; z++) cells.push(`${x},${z}`)
  return cells
}

/**
 * Whether a face lies on one of `nodes`, asked many times. Their faces, or what `takenBy` says that each takes, are
 * kept by the cells of a net that they touch, so a face is held against its neighbours alone: a block of thousands
 * is tried in every place of its search beside thousands of shapes that stay. `count` is told of every face held
 * against one and of every cell asked, once for each asking.
 */
function lainOn(nodes: readonly NodeItem[], count?: Count, takenBy = (node: NodeItem): Rect2[] => [face(node)]): (asked: Rect2) => boolean {
  const large: Rect2[] = []
  const net = new Map<string, Rect2[]>()
  for (const own of nodes.flatMap(takenBy)) {
    const cells = cellsOf(own)
    if (!cells) large.push(own)
    for (const cell of cells ?? []) {
      const held = net.get(cell)
      if (held) held.push(own)
      else net.set(cell, [own])
    }
  }
  let held = 0
  const hits = (asked: Rect2) => (own: Rect2) => {
    held++
    return overlap(asked, own)
  }
  const cellsAsked = (asked: Rect2): string[] => {
    const cells = cellsOf(asked) ?? [...net.keys()]
    held += cells.length
    return cells
  }
  return (asked) => {
    held = 0
    const lies = large.some(hits(asked)) || cellsAsked(asked).some((cell) => net.get(cell)?.some(hits(asked)))
    count?.(held)
    return lies
  }
}

/** The shapes of `staying` that one of `placed` lies on, by footprint. */
export function liesOn(placed: readonly NodeItem[], staying: readonly NodeItem[]): NodeItem[] {
  const underPlaced = lainOn(placed)
  return staying.filter((node) => underPlaced(face(node)))
}

/**
 * Which zone a shape stands in, asked many times: for every shape and zone the answer of `zoneOfNode`
 * (../model/factory.ts), the smallest zone on its layer that holds its centre. The zones are kept by the cells
 * of nets that they touch. The cells of each net are twice as wide as those of the net before, and a zone is kept
 * in the first net whose cells are as wide as its longer side: it touches a few cells there, and a place is in
 * one cell of every net. So a shape is held against the zones around it alone, where around is as far as their
 * longer sides reach: a block of thousands is tried in every place of its search in a drawing of thousands of
 * zones. `count` is told of every cell asked and of every zone that a place is held against.
 */
export function zoneFinder(content: DiagramContent, count?: Count): (node: NodeItem) => NodeItem | null {
  interface Kept {
    zone: NodeItem
    area: number
    /** Its number among the zones of the drawing. */
    order: number
  }
  const nets = new Map<number, Map<string, Kept[]>>()
  let zones = 0
  for (const zone of Object.values(content.nodes)) {
    if (zone.kind !== 'zone') continue
    const kept: Kept = { zone, area: zone.size.width * zone.size.depth, order: zones++ }
    // A unit more on every side: a centre on the very edge of a zone is in a cell that the zone is kept in.
    const own = shrink(footprintBounds(zone), -1)
    const width = Math.max(own.maxX - own.minX, own.maxZ - own.minZ)
    // A zone without a size or a place that is a number holds no shape.
    if (!Number.isFinite(width)) continue
    let side = CELL
    while (side < width) side *= 2
    const net = nets.get(side) ?? new Map<string, Kept[]>()
    nets.set(side, net)
    // The cells from one edge to the other: two, seldom three.
    const cells = (from: number, to: number): number[] => Array.from({ length: Math.min(3, Math.floor(to / side) - Math.floor(from / side) + 1) }, (_, at) => Math.floor(from / side) + at)
    for (const x of cells(own.minX, own.maxX)) {
      for (const z of cells(own.minZ, own.maxZ)) {
        const held = net.get(`${x},${z}`)
        if (held) held.push(kept)
        else net.set(`${x},${z}`, [kept])
      }
    }
  }
  return (node) => {
    // A zone stands only in a larger one.
    const atLeast = node.kind === 'zone' ? node.size.width * node.size.depth : -1
    let best: Kept | null = null
    for (const [side, net] of nets) {
      const around = net.get(`${Math.floor(node.position.x / side)},${Math.floor(node.position.z / side)}`) ?? []
      count?.(1 + around.length)
      for (const kept of around) {
        const { zone, area } = kept
        if (zone.id === node.id || zone.layerId !== node.layerId || !(area > atLeast)) continue
        // The smallest zone holds the shape; of two zones of one area, the one that comes first in the drawing.
        const smaller = best ? area < best.area || (area === best.area && kept.order < best.order) : area < Infinity
        if (smaller && pointInFootprint(zone, node.position)) best = kept
      }
    }
    return best ? best.zone : null
  }
}

/** The shapes that stand in the way of a moved one: every shape that is no zone, on a layer that is shown. */
export function shownShapes(content: DiagramContent): NodeItem[] {
  const hidden = new Set(content.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return Object.values(content.nodes).filter((node) => node.kind !== 'zone' && !hidden.has(node.layerId))
}

/** The layers whose shapes an arrangement keeps clear of one another, together: all of them, or in a stack those of each floor. */
export const floorsKeptClear = (content: DiagramContent, stacked: boolean): ID[][] => (stacked ? floorsOf(content) : [content.layers.map((layer) => layer.id)])

/**
 * Where the shapes asked for stand once they are arranged among themselves. `leftToFix` is the count that
 * `layoutDiagram` takes: with it, shapes of a following layer go each to their own partner where that leaves no
 * more to fix among the shapes asked for. `workAtMost` is where the search for room ends (`tooLong`), and `told`
 * is told what the search counts, as it counts.
 */
export function placeShapes(content: DiagramContent, asked: ShapesAsked, leftToFix?: LeftToFix, workAtMost = ROOM_WORK_AT_MOST, told?: Count): ShapesPlaced {
  const named = [...new Set(asked.shapes)].filter((id) => !!content.nodes[id] && content.nodes[id].kind !== 'zone')
  const moving = named.filter((id) => asked.movable.has(id))
  const stayed = named.length - moving.length
  if (moving.length < 2) return { nodes: {}, stayed }
  const among = new Set(moving)
  // Only the shapes asked for and the connectors between two of them: the layout knows of nothing else.
  const copy: DiagramContent = { layers: content.layers, groundLayerId: content.groundLayerId, nodes: {}, edges: {}, views: [] }
  for (const id of moving) copy.nodes[id] = structuredClone(content.nodes[id])
  for (const edge of Object.values(content.edges)) if (among.has(edge.source.nodeId) && among.has(edge.target.nodeId)) copy.edges[edge.id] = structuredClone(edge)
  const theirLayers = new Set(moving.map((id) => copy.nodes[id].layerId))
  const layerIds = content.layers.filter((layer) => theirLayers.has(layer.id)).map((layer) => layer.id)
  layoutDiagram(copy, { layerIds, grid: asked.grid, direction: asked.direction, strategy: asked.strategy, rankGap: asked.rankGap, nodeGap: asked.nodeGap, orders: asked.orders, stacked: asked.stacked, nameReach }, leftToFix)

  const grid = Math.max(1, asked.grid)
  const bound = countTo(workAtMost)
  const count: Count = told ? (units) => (told(units), bound(units)) : bound
  // In a stack a shape is in the way of those on its own floor alone: over the others it may stand.
  const floors = floorsKeptClear(content, asked.stacked === true)
  const others = shownShapes(content).filter((node) => !among.has(node.id))
  const stays = new Map(floors.flatMap((floor) => {
    const onOne = lainOn(others.filter((node) => floor.includes(node.layerId)), count, roomsOf)
    return floor.map((id) => [id, onOne] as const)
  }))
  const zoneOf = zoneFinder(content, count)
  // The names are measured once: a step moves their rooms as far as the block.
  const taken = moving.flatMap((id) => roomsOf(copy.nodes[id]).map((room) => ({ stay: stays.get(copy.nodes[id].layerId), room })))
  try {
    const zoneWas = new Map(moving.map((id) => [id, zoneOf(content.nodes[id])?.id ?? null]))
    const middles = (nodes: readonly NodeItem[]): Record<Axis, number[]> => ({ x: nodes.map(({ position }) => position.x), z: nodes.map(({ position }) => position.z) })
    const kept = orderKept(middles(moving.map((id) => copy.nodes[id])), middles(others))
    const apart = new Set(zoneWas.values()).size > 1
    // Shapes of several zones have a place as one block only by luck: it is not looked for further than across the flow.
    const lists = placesFor(asked.direction, grid, apart ? () => false : kept)
    const at = ({ axis, by }: Aside, { x, z }: Vec2): Vec2 => (axis === 'x' ? { x: x + by, z } : { x, z: z + by })
    const fits = (aside: Aside): boolean => {
      const { x: dx, z: dz } = at(aside, { x: 0, z: 0 })
      if (taken.some(({ stay, room }) => stay?.({ minX: room.minX + dx, maxX: room.maxX + dx, minZ: room.minZ + dz, maxZ: room.maxZ + dz }))) return false
      return moving.every((id) => (zoneOf({ ...copy.nodes[id], position: at(aside, copy.nodes[id].position) })?.id ?? null) === zoneWas.get(id))
    }
    // The connectors from the block to the shapes that stay: how far each reaches, end to end.
    const out = Object.values(content.edges).flatMap(({ source, target }) => {
      const [own, other] = among.has(source.nodeId) ? [source.nodeId, target.nodeId] : [target.nodeId, source.nodeId]
      return among.has(own) && !among.has(other) && content.nodes[other] ? [{ own: copy.nodes[own].position, other: content.nodes[other].position }] : []
    })
    const reach = (aside: Aside): number => out.reduce((sum, { own, other }) => sum + Math.hypot(at(aside, own).x - other.x, at(aside, own).z - other.z), 0)
    for (const ways of lists) {
      const found = ways.flatMap((way) => way.find(fits) ?? [])
      if (!found.length) continue
      const best = found.reduce((least, aside) => (reach(aside) < reach(least) ? aside : least))
      const nodes: Record<ID, NodeItem> = {}
      for (const id of moving) {
        const position = at(best, copy.nodes[id].position)
        const was = content.nodes[id].position
        if (was.x !== position.x || was.z !== position.z) nodes[id] = { ...copy.nodes[id], position }
      }
      return { nodes, stayed }
    }
    return { nodes: {}, stayed, noRoom: { shapes: moving.length, apart } }
  } catch (error) {
    if (!(error instanceof PastTheBound)) throw error
    return { nodes: {}, stayed, tooLong: { shapes: moving.length } }
  }
}
