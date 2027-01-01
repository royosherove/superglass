import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { floorsOf } from '../model/layersApart'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { shrink, SLACK } from './check'
import { layoutDiagram, USUAL_GAPS } from './layout'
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
 * are shortest: so the rows of the drawing keep their order. There it keeps the usual gap of the layout to the shapes
 * that stay, or `LEAST_GAP` where that is not to be had. Past another shape it goes only where no such place is free, and
 * closer to one than `LEAST_GAP` only where there is none past the others either: then the answer names the two shapes that stand closest (`close`).
 * No zone is moved or resized, and no shape that was not asked for.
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
  /** Where no place keeps `LEAST_GAP` to every shape that stays: the two shapes that stand closest, and how far apart. */
  close?: CloseBy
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

/** A shape that was placed, the shape beside it that stays, and the units between their outlines along the wider of the two axes. */
export interface CloseBy {
  placed: ID
  stays: ID
  gap: number
}

/** The units that are kept free between a placed shape and one that stays, wherever the drawing has a place for that. */
export const LEAST_GAP = 24

/** The gaps tried where `LEAST_GAP` is not to be had, the widest first. */
const CLOSER_GAPS = [16, 8, 0]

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
 * The places that the block may stand in, each way a list to take the nearest place of. `inOrder` passes no shape that
 * stays, the best first: across the flow from where the block was laid; then back across the flow and either way
 * along it. `past` goes across the flow past others.
 */
function placesFor(direction: LayoutDirection | undefined, grid: number, kept: (aside: Aside) => boolean): Record<'inOrder' | 'past' | 'pastOtherWays', Aside[][][]> {
  const [across, along]: Axis[] = direction === 'down' ? ['x', 'z'] : ['z', 'x']
  const steps = Array.from({ length: ROOM_STEPS }, (_, at) => (at + 1) * grid)
  const ahead = steps.map((by): Aside => ({ axis: across, by }))
  const near = ahead.filter(kept)
  const ways: Aside[][] = [steps.map((by) => ({ axis: across, by: -by })), steps.map((by) => ({ axis: along, by })), steps.map((by) => ({ axis: along, by: -by }))]
  return { inOrder: [[[{ axis: across, by: 0 }, ...near]], ways.map((way) => way.filter(kept))], past: [[ahead.slice(near.length)]], pastOtherWays: [ways.map((way) => way.filter((aside) => !kept(aside)))] }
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

/**
 * Said where a placed shape stands closer than `LEAST_GAP` to one that stays, each named as the reader knows it: what
 * is so, why, and what to do.
 */
export function closeBy(placed: string, stays: string, gap: number): string {
  const units = Math.floor(gap)
  return `${placed} is ${units} ${units === 1 ? 'unit' : 'units'} from ${stays}: there was no room for ${LEAST_GAP}. Move one away and arrange again.`
}

/** "58 crossings now, 82 before." */
export function crossingsNow(now: number, before: number): string {
  const is = now === 0 ? 'No crossings now' : `${now} ${now === 1 ? 'crossing' : 'crossings'} now`
  return `${is}, ${before === 0 ? 'none' : before} before.`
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

/** How far two outlines are apart: along the axis on which they are further from each other. */
const between = (a: Rect2, b: Rect2): number => Math.max(0, a.minX - b.maxX, b.minX - a.maxX, a.minZ - b.maxZ, b.minZ - a.maxZ)

/** The shapes that stand in the way of a moved one: every shape that is no zone, on a layer that is shown. */
export function shownShapes(content: DiagramContent): NodeItem[] {
  const hidden = new Set(content.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return Object.values(content.nodes).filter((node) => node.kind !== 'zone' && !hidden.has(node.layerId))
}

/** The layers whose shapes an arrangement keeps clear of one another, together: all of them, or in a stack those of each floor. */
export const floorsKeptClear = (content: DiagramContent, stacked: boolean): ID[][] => (stacked ? floorsOf(content) : [content.layers.map((layer) => layer.id)])

/** Of the shapes placed and those that stay on the same floor, the two that stand closest. `count` is told of every pair held against each other. */
function closestOf(placed: ReadonlyArray<{ id: ID; layerId: ID; outline: Rect2 }>, staying: readonly NodeItem[], floors: readonly ID[][], count: Count): CloseBy | undefined {
  let closest: CloseBy | undefined
  for (const floor of floors) {
    const beside = staying.filter((node) => floor.includes(node.layerId)).map((node) => ({ id: node.id, outline: footprintBounds(node) }))
    for (const one of placed) {
      if (!floor.includes(one.layerId)) continue
      count(beside.length)
      for (const other of beside) {
        const gap = between(one.outline, other.outline)
        if (!closest || gap < closest.gap) closest = { placed: one.id, stays: other.id, gap }
      }
    }
  }
  return closest
}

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
  let spent = 0
  const count: Count = (units) => {
    spent += units
    told?.(units)
    bound(units)
  }
  // In a stack a shape is in the way of those on its own floor alone: over the others it may stand.
  const floors = floorsKeptClear(content, asked.stacked === true)
  const others = shownShapes(content).filter((node) => !among.has(node.id))
  /** By each layer: whether a room lies on one that `takenBy` says a shape in the way there takes. */
  const inTheWay = (takenBy?: (node: NodeItem) => Rect2[]): Map<ID, (asked: Rect2) => boolean> =>
    new Map(floors.flatMap((floor) => {
      const onOne = lainOn(others.filter((node) => floor.includes(node.layerId)), count, takenBy)
      return floor.map((id) => [id, onOne] as const)
    }))
  const stays = inTheWay(roomsOf)
  const outlines = inTheWay()
  const zoneOf = zoneFinder(content, count)
  // The names are measured once: a step moves their rooms as far as the block.
  const taken = moving.flatMap((id) => roomsOf(copy.nodes[id]).map((room) => ({ stay: stays.get(copy.nodes[id].layerId), room })))
  try {
    const zoneWas = new Map(moving.map((id) => [id, zoneOf(content.nodes[id])?.id ?? null]))
    const middles = (nodes: readonly NodeItem[]): Record<Axis, number[]> => ({ x: nodes.map(({ position }) => position.x), z: nodes.map(({ position }) => position.z) })
    const kept = orderKept(middles(moving.map((id) => copy.nodes[id])), middles(others))
    const apart = new Set(zoneWas.values()).size > 1
    // Shapes of several zones have a place as one block only by luck: it is not looked for further than across the flow.
    const { inOrder, past, pastOtherWays } = placesFor(asked.direction, grid, apart ? () => false : kept)
    const at = ({ axis, by }: Aside, { x, z }: Vec2): Vec2 => (axis === 'x' ? { x: x + by, z } : { x, z: z + by })
    const moved = (room: Rect2, aside: Aside): Rect2 => {
      const { x: dx, z: dz } = at(aside, { x: 0, z: 0 })
      return { minX: room.minX + dx, maxX: room.maxX + dx, minZ: room.minZ + dz, maxZ: room.maxZ + dz }
    }
    const fits = (aside: Aside): boolean => {
      if (taken.some(({ stay, room }) => stay?.(moved(room, aside)))) return false
      return moving.every((id) => (zoneOf({ ...copy.nodes[id], position: at(aside, copy.nodes[id].position) })?.id ?? null) === zoneWas.get(id))
    }
    // The connectors from the block to the shapes that stay: how far each reaches, end to end.
    const out = Object.values(content.edges).flatMap(({ source, target }) => {
      const [own, other] = among.has(source.nodeId) ? [source.nodeId, target.nodeId] : [target.nodeId, source.nodeId]
      return among.has(own) && !among.has(other) && content.nodes[other] ? [{ own: copy.nodes[own].position, other: content.nodes[other].position }] : []
    })
    const reach = (aside: Aside): number => out.reduce((sum, { own, other }) => sum + Math.hypot(at(aside, own).x - other.x, at(aside, own).z - other.z), 0)
    const usual = Math.max(asked.nodeGap ?? USUAL_GAPS.node, LEAST_GAP)
    const gaps = [...new Set([usual, LEAST_GAP, ...CLOSER_GAPS])]
    const own = moving.map((id) => ({ id, outline: footprintBounds(copy.nodes[id]), others: outlines.get(copy.nodes[id].layerId) }))
    // The outlines that stay are kept `SLACK` smaller on every side (`face`).
    const keeps = (aside: Aside, gap: number): boolean => gap === 0 || !own.some(({ outline, others: lies }) => lies?.(shrink(moved(outline, aside), -(gap + SLACK))))
    /** The widest of the gaps that the block keeps in a place; null where it has no room there. Every place is looked at once. */
    const gapIn = new Map<Aside, number | null>()
    const gapAt = (aside: Aside): number | null => {
      let gap = gapIn.get(aside)
      if (gap === undefined) gapIn.set(aside, (gap = fits(aside) ? (gaps.find((one) => keeps(aside, one)) ?? 0) : null))
      return gap
    }
    /** The best place of the first list that has one, with the first of the gaps that is to be had there. */
    const placeIn = (lists: Aside[][][], ...least: number[]): Aside | undefined => {
      for (const ways of lists) {
        for (const gap of least) {
          const found = ways.flatMap((way) => way.find((aside) => (gapAt(aside) ?? -1) >= gap) ?? [])
          if (found.length) return found.reduce((best, aside) => (reach(aside) < reach(best) ? aside : best))
        }
      }
      return undefined
    }
    // Shapes that stand arranged already stay, with room round them or where no place has more: the usual gap is for a
    // block that is set down anew.
    const [[[laid]]] = inOrder
    const stands = moving.every((id) => copy.nodes[id].position.x === content.nodes[id].position.x && copy.nodes[id].position.z === content.nodes[id].position.z)
    // A block that stands close to others and has no room on its own side of the drawing goes past others any way.
    const elsewhere = (): Aside | undefined => (stands && !apart ? placeIn(pastOtherWays, usual, LEAST_GAP) : undefined)
    const has = stands ? (gapAt(laid) ?? -1) : -1
    const roomy = has >= LEAST_GAP ? laid : (placeIn([...inOrder, ...past], usual, LEAST_GAP) ?? elsewhere())
    const closer = (): Aside | undefined => CLOSER_GAPS.filter((gap) => gap > has).reduce<Aside | undefined>((found, gap) => found ?? placeIn([...inOrder, ...past], gap), undefined)
    const best = roomy ?? closer() ?? (has < 0 ? undefined : laid)
    if (best) {
      const nodes: Record<ID, NodeItem> = {}
      for (const id of moving) {
        const position = at(best, copy.nodes[id].position)
        const was = content.nodes[id].position
        if (was.x !== position.x || was.z !== position.z) nodes[id] = { ...copy.nodes[id], position }
      }
      if (roomy) return { nodes, stayed }
      const placed = own.map(({ id, outline }) => ({ id, layerId: copy.nodes[id].layerId, outline: moved(outline, best) }))
      const placing: ShapesPlaced = { nodes, stayed, close: closestOf(placed, others, floors, count) }
      if (Object.keys(nodes).length === 0) return placing
      // From there other places are in reach. They are looked at now: the same arrangement asked for once more then moves nothing.
      const once = { ...content, nodes: { ...content.nodes, ...nodes } }
      const further = placeShapes(once, asked, leftToFix, workAtMost - spent, told)
      return further.noRoom || further.tooLong ? placing : { ...further, nodes: { ...nodes, ...further.nodes } }
    }
    return { nodes: {}, stayed, noRoom: { shapes: moving.length, apart } }
  } catch (error) {
    if (!(error instanceof PastTheBound)) throw error
    return { nodes: {}, stayed, tooLong: { shapes: moving.length } }
  }
}
