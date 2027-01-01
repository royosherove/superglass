import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { floorsOf } from '../model/layersApart'
import { ownCopy } from '../model/ownCopy'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { passesOver } from './arrangedLeaves'
import { shrink, SLACK, straddles } from './checkShared'
import { cutsBetween, planLegs } from './connectorCrossings'
import type { PlanLeg } from './connectorCrossings'
import { layoutDiagram, pastAFile, USUAL_GAPS, ZONE_PADDING, ZONE_TITLE } from './layout'
import type { LayoutDirection, LeftToFix } from './layout'
import type { Finished, OrdersAsked } from './layoutOrders'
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
 * the shape is) or lie across the edge of one: a shape that stood whole in its zone stays whole in it. One that lay
 * across an edge before may lie across that one again. The places on every side of where it was laid are tried, a grid step apart (`placesFor`), and the one
 * that costs least is taken: how far the block goes, how often connectors cross with it there, and whether it has the
 * usual gap of the layout to the shapes that stay (`cheapestPlace`). Closer to one than `LEAST_GAP` it stands only where no
 * place has that: then the answer names the two shapes that stand closest (`close`).
 * No zone is moved or resized, and no shape that was not asked for. Where a zone that holds them all has no place for the
 * block, the answer says how large it has to be (`sizeEnough`).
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
   * hardly ever there. `enough`: the size at which the zone that holds them all has a place for it, its middle kept.
   */
  noRoom?: NoRoom
  /**
   * Why nothing is placed, where the search ended at its bound of work: how many shapes the block holds. Whether
   * there is room for them is not known.
   */
  tooLong?: { shapes: number }
}

export interface NoRoom {
  shapes: number
  apart: boolean
  enough?: ZoneSize
}

/** How large a zone is on the plan. */
export type ZoneSize = Pick<NodeItem['size'], 'width' | 'depth'>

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

/** How far the block is moved to find room along one axis, in grid steps. */
const ROOM_STEPS = 60

/**
 * What a place costs beside the units that the block goes for it: each crossing and each thing to fix that the drawing has
 * with the block there, and each unit that its gap lacks to the usual one. The place that costs least is taken: near and clear are weighed here alone.
 */
const CROSSING_IN_UNITS = 60
const NARROW_IN_UNITS = 2

/**
 * Once a search has done this much work, in the unit of `ROOM_WORK_AT_MOST`, a block is moved along one axis alone: one of
 * thousands of shapes is tried on every side near by only.
 */
const EVERY_SIDE_UP_TO = 1_000_000

/** The most work that the crossings of the places of one search are counted with, in the unit of `ROOM_WORK_AT_MOST`: the nearest places come first. */
const WEIGHING_AT_MOST = 5_000_000

/**
 * So many places at the most are looked at with their connectors finished, as they would be drawn, and of a drawing of
 * many connectors fewer, two at the least: to finish one takes longer than to weigh every place by straight lines.
 */
const FINISHED_AT_MOST = 4
const CONNECTORS_FINISHED_AT_MOST = 80
/** In a drawing of more shapes than this none is: what is left to fix is looked for among all of them each time. */
const SHAPES_FINISHED_UP_TO = 200

/** A place that the block is tried in: so far from where the arrangement laid it. */
interface Aside extends Vec2 {
  /** How far that is. */
  far: number
  /** Whether it is along one axis. */
  straight: boolean
}

/**
 * The places that a block is tried in, the nearest first, the one where it was laid at the head. Of two that are as near,
 * across the flow comes first, and ahead before back.
 */
function placesFor(direction: LayoutDirection | undefined, grid: number): Aside[] {
  const places: (Aside & { turned: number })[] = []
  for (let across = -ROOM_STEPS; across <= ROOM_STEPS; across++) {
    for (let along = -ROOM_STEPS; along <= ROOM_STEPS; along++) {
      const [x, z] = direction === 'down' ? [across, along] : [along, across]
      places.push({ x: x * grid, z: z * grid, far: Math.hypot(x, z) * grid, straight: across === 0 || along === 0, turned: Math.abs(Math.atan2(along, across)) })
    }
  }
  return places.sort((a, b) => a.far - b.far || a.turned - b.turned)
}

/**
 * The most work the search for room of one placing does: past it the search ends and nothing is placed. One
 * unit is one thing held against another, or one cell of a net asked: a face, or the room of a name, against one of
 * a shape that stays, a cell of the net of those, a cell of a net of zones, a zone that a place is held against. The
 * dearest search found in a drawing of the most shapes a file holds (20,000 shapes in one zone, all of them
 * arranged, every step tried) counts 5.5 million for each of the four ways along an axis: the bound stands over them
 * all, with the places on every side (`EVERY_SIDE_UP_TO`).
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

/** How a direction is said. */
export const wayWord = (direction: LayoutDirection = 'right'): string => (direction === 'right' ? 'left to right' : 'top to bottom')

/**
 * Said where the shapes have no place to be arranged in, in the direction that was asked. `apart`: they do not all stand
 * in one zone (or all in none): moving them clear of the rest would not help, so the sentence says what does. `enough`:
 * how large their zone has to be. `strangers`: the names of shapes that no operation put in the zones of these.
 */
export function noRoom({ shapes, apart, enough }: NoRoom, direction?: LayoutDirection, strangers = ''): string {
  const none = apart ? `There is no room to arrange these ${shapes} shapes ${wayWord(direction)} with each kept in its zone.` : `There is no room here to arrange these ${shapes} shapes.`
  const size = enough && `their zone ${enough.width} wide and ${enough.depth} deep`
  if (strangers) return `${none} Take out first, with "in": null, what no operation put there: ${strangers}.${size ? ` Then make ${size}.` : ''}`
  if (size) return `${none} Make ${size} first, or move them clear of the rest.`
  if (apart) return `${none} The other direction may have room. Else arrange those of one zone at a time.`
  return `${none} Move them clear of the rest, or make their zone larger, first.`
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

/** The four edges of a zone, each a room of no width: a face lies on one where it lies across that edge (`straddles`). */
function edgesOf(zone: NodeItem): Rect2[] {
  const frame = footprintBounds(zone)
  return [{ ...frame, maxX: frame.minX }, { ...frame, minX: frame.maxX }, { ...frame, maxZ: frame.minZ }, { ...frame, minZ: frame.maxZ }]
}

/** Whether one of `moving`, set down in a place, lies across an edge of a zone of its layer that it did not lie across where it stood. */
function edgeFinder(content: DiagramContent, moving: readonly ID[], count: Count): (node: NodeItem) => boolean {
  const zones = new Map<ID, NodeItem[]>()
  for (const zone of Object.values(content.nodes)) {
    if (zone.kind === 'zone') zones.set(zone.layerId, [...(zones.get(zone.layerId) ?? []), zone])
  }
  const onEdge = new Map([...zones].map(([layerId, own]) => [layerId, lainOn(own, count, edgesOf)]))
  const lies = (node: NodeItem): boolean => onEdge.get(node.layerId)?.(face(node)) ?? false
  const acrossOf = (node: NodeItem): NodeItem[] => {
    const own = zones.get(node.layerId) ?? []
    count(own.length)
    return own.filter((zone) => straddles(footprintBounds(node), footprintBounds(zone)))
  }
  const was = new Map(moving.map((id) => content.nodes[id]).filter(lies).map((node) => [node.id, new Set(acrossOf(node))]))
  return (node) => lies(node) && (!was.has(node.id) || acrossOf(node).some((zone) => !was.get(node.id)?.has(zone)))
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

/** Of one place of a block: what its connectors meet there. */
interface LinesMet {
  /** How many things the connectors of the block meet as straight lines with the block moved so far. */
  at: (by: Vec2) => number
  /** The work of one such count. */
  work: number
}

/** The most work of one count of what connectors meet: a drawing that takes more is not counted, and its nearest place is taken. */
const LINES_AT_MOST = 50_000

/**
 * What changes with the place of a block: how often its connectors to the shapes that stay cross others, and how often
 * a connector passes over a shape, as straight lines on the plan. Connectors that are drawn on floors of their own do not meet.
 */
function linesMet(content: DiagramContent, block: Readonly<Record<ID, NodeItem>>, floors: readonly ID[][], others: readonly NodeItem[]): LinesMet {
  interface Line {
    from: NodeItem
    to: NodeItem
  }
  const moves = ({ id }: NodeItem): boolean => Object.hasOwn(block, id)
  const parts = floors.map((floor) => {
    const shown = new Set(content.layers.filter(({ id, visible }) => visible && floor.includes(id)).map(({ id }) => id))
    const lines = Object.values(content.edges).flatMap(({ source, target }): Line[] => {
      const [from, to] = [source, target].map(({ nodeId }) => block[nodeId] ?? content.nodes[nodeId])
      return from && to && from !== to && shown.has(from.layerId) && shown.has(to.layerId) ? [{ from, to }] : []
    })
    return {
      staying: lines.filter(({ from, to }) => !moves(from) && !moves(to)),
      moving: lines.filter(({ from, to }) => moves(from) || moves(to)),
      bodies: others.filter(({ layerId }) => shown.has(layerId)),
      own: Object.values(block).filter(({ layerId }) => shown.has(layerId)),
    }
  })
  const work = parts.reduce((sum, { staying, moving, bodies, own }) => sum + moving.length * (staying.length + moving.length + bodies.length + own.length) + staying.length * own.length, 0)
  if (work > LINES_AT_MOST) return { at: () => 0, work: 0 }
  const legsOf = ({ from, to }: Line): PlanLeg[] => planLegs([from, to].map(({ position }) => ({ ...position, y: 0 })))
  const over = (lines: readonly Line[], bodies: readonly NodeItem[]): number =>
    lines.reduce((sum, { from, to }) => sum + bodies.filter((body) => body.id !== from.id && body.id !== to.id && passesOver(from, to, body)).length, 0)
  const cuts = (one: readonly PlanLeg[], rest: readonly PlanLeg[][]): number => rest.reduce((sum, other) => sum + cutsBetween(one, other), 0)
  const legsStaying = parts.map(({ staying }) => staying.map(legsOf))
  const at = (by: Vec2): number => {
    const moved = (node: NodeItem): NodeItem => (moves(node) ? { ...node, position: { x: node.position.x + by.x, z: node.position.z + by.z } } : node)
    return parts.reduce((sum, { staying, moving, bodies, own }, part) => {
      const lines = moving.map(({ from, to }) => ({ from: moved(from), to: moved(to) }))
      const legs = lines.map(legsOf)
      const crossings = legs.reduce((some, one, index) => some + cuts(one, legsStaying[part]) + cuts(one, legs.slice(index + 1)), 0)
      return sum + crossings + over(lines, bodies) + over([...staying, ...lines], own.map(moved))
    }, 0)
  }
  return { at, work }
}

/**
 * What the drawing has with the block moved so far, once whoever asked has finished its connectors. Undefined where they
 * finish none, or the drawing is so large that it is counted by straight lines alone.
 */
function finishedWith(content: DiagramContent, block: readonly NodeItem[], orders?: OrdersAsked): ((by: Vec2) => Finished | null) | undefined {
  if (!orders?.finished || orders.goesOn?.(content) || Object.keys(content.nodes).length > SHAPES_FINISHED_UP_TO) return undefined
  const finish = orders.finished
  const moved = block.map(({ id }) => id)
  const among = new Set(moved)
  return (by) => {
    const tried = ownCopy(content)
    for (const { id, position } of block) tried.nodes[id].position = { x: position.x + by.x, z: position.z + by.z }
    // Bend points describe the old arrangement: they go, as after the layout.
    for (const edge of Object.values(tried.edges)) if (among.has(edge.source.nodeId) || among.has(edge.target.nodeId)) delete edge.waypoints
    return finish(tried, moved, among)
  }
}

/** What the places of a block are weighed by. */
interface Weigh {
  /** The widest of the gaps that the block keeps in a place; null where it has no room there. */
  gapAt: (aside: Aside) => number | null
  /** The gap that is kept where nothing speaks against it. */
  usual: number
  met: LinesMet
  /** Hears the work of counting by straight lines. */
  count: Count
  /** The work that the search has done so far. */
  spent: () => number
  finished?: (by: Vec2) => Finished | null
  /** How many places are looked at with their connectors finished. */
  finishes: number
}

const finishesFor = (connectors: number): number => Math.max(2, Math.min(FINISHED_AT_MOST, Math.floor(CONNECTORS_FINISHED_AT_MOST / connectors)))

/**
 * Of `places`, the nearest first, the one that costs least with a gap of `least` or wider; undefined where none has that.
 * All are weighed by straight lines, and the few that come out best, with the nearest whatever the lines tell, by what would be drawn there.
 */
function cheapestPlace(places: readonly Aside[], least: number, { gapAt, usual, met, count, spent, finished, finishes }: Weigh): Aside | undefined {
  const weighed: { aside: Aside; beside: number; cost: number }[] = []
  let [cheapest, work] = [Infinity, 0]
  for (const aside of places) {
    if (aside.far >= cheapest || work > WEIGHING_AT_MOST) break
    if (!aside.straight && spent() > EVERY_SIDE_UP_TO) continue
    const gap = gapAt(aside)
    if (gap === null || gap < least) continue
    work += met.work
    count(met.work)
    const beside = aside.far + NARROW_IN_UNITS * (usual - gap)
    const cost = beside + CROSSING_IN_UNITS * met.at(aside)
    weighed.push({ aside, beside, cost })
    cheapest = Math.min(cheapest, cost)
  }
  const byCost = [...weighed].sort((a, b) => a.cost - b.cost)
  if (!finished || weighed.length < 2) return byCost[0]?.aside
  const nearest = weighed.slice(0, Math.max(1, Math.floor(finishes / 3)))
  let best: { aside: Aside; cost: number } | undefined
  for (const { aside, beside } of [...new Set([...nearest, ...byCost])].slice(0, finishes)) {
    if (best && beside >= best.cost) continue
    const left = finished(aside)
    if (!left) return byCost[0].aside
    const cost = beside + CROSSING_IN_UNITS * (left.crossings + left.toFix)
    if (!best || cost < best.cost) best = { aside, cost }
  }
  return best?.aside
}

/**
 * The least size at which a zone holds the block in one of `places`, clear of what stays, with the room that a layout leaves
 * inside a zone. The zone keeps its middle, as it does where its size is written. Undefined where it is turned by an odd
 * angle, is that large already, or would be larger than a zone may be. `clear`: whether a place is clear of the shapes that stay.
 */
function sizeEnough(zone: NodeItem, block: readonly Rect2[], places: readonly Aside[], grid: number, clear: (aside: Aside) => boolean): ZoneSize | undefined {
  if (zone.rotation % 90 !== 0) return undefined
  const turned = zone.rotation % 180 !== 0
  const { width, depth } = zone.size
  const [wide, deep] = turned ? [depth, width] : [width, depth]
  const [minX, minZ] = [Math.min(...block.map((one) => one.minX)), Math.min(...block.map((one) => one.minZ))]
  const [maxX, maxZ] = [Math.max(...block.map((one) => one.maxX)), Math.max(...block.map((one) => one.maxZ))]
  const side = (was: number, middle: number, from: number, to: number): number => Math.max(was, 2 * grid * Math.ceil((Math.max(middle - from, to - middle) + ZONE_PADDING) / grid))
  let least: { x: number; z: number } | undefined
  for (const aside of places) {
    const x = side(wide, zone.position.x, minX + aside.x, maxX + aside.x)
    const z = side(deep, zone.position.z, minZ + aside.z - ZONE_TITLE, maxZ + aside.z)
    if ((!least || x * z < least.x * least.z) && clear(aside)) least = { x, z }
  }
  if (!least) return undefined
  const size = { width: turned ? least.z : least.x, depth: turned ? least.x : least.z }
  if (size.width === width && size.depth === depth) return undefined
  return pastAFile([{ ...zone, size: { ...zone.size, ...size } }]).zones > 0 ? undefined : size
}

/**
 * Where the shapes asked for stand once they are arranged among themselves. `leftToFix` is the count that
 * `layoutDiagram` takes: with it, shapes of a following layer go each to their own partner where that leaves no
 * more to fix among the shapes asked for. `workAtMost` is where the search for room ends (`tooLong`), and `told`
 * is told what the search counts, as it counts. `grown` is the zone that was made larger for a second look: a size that is
 * enough is then worked out for that one alone, since a size of the next zone round it is no size of this one.
 */
export function placeShapes(content: DiagramContent, asked: ShapesAsked, leftToFix?: LeftToFix, workAtMost = ROOM_WORK_AT_MOST, told?: Count, grown?: ID): ShapesPlaced {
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
  let none: NoRoom | undefined
  // The names are measured once: a step moves their rooms as far as the block.
  const taken = moving.flatMap((id) => roomsOf(copy.nodes[id]).map((room) => ({ stay: stays.get(copy.nodes[id].layerId), room })))
  try {
    const zoneWas = new Map(moving.map((id) => [id, zoneOf(content.nodes[id])?.id ?? null]))
    const acrossAnew = edgeFinder(content, moving, count)
    const apart = new Set(zoneWas.values()).size > 1
    const moved = (room: Rect2, { x, z }: Vec2): Rect2 => ({ minX: room.minX + x, maxX: room.maxX + x, minZ: room.minZ + z, maxZ: room.maxZ + z })
    const at = ({ x, z }: Vec2, node: NodeItem): NodeItem => ({ ...node, position: { x: node.position.x + x, z: node.position.z + z } })
    const clear = (aside: Aside): boolean => !taken.some(({ stay, room }) => stay?.(moved(room, aside)))
    const whole = (node: NodeItem): boolean => (zoneOf(node)?.id ?? null) === zoneWas.get(node.id) && !acrossAnew(node)
    const fits = (aside: Aside): boolean => clear(aside) && moving.every((id) => whole(at(aside, copy.nodes[id])))
    const places = placesFor(asked.direction, grid)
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
    const weigh: Weigh = { gapAt, usual, met: linesMet(content, copy.nodes, floors, others), count, spent: () => spent, finished: finishedWith(content, moving.map((id) => copy.nodes[id]), asked.orders), finishes: finishesFor(Object.keys(content.edges).length) }
    // Shapes that stand arranged already stay, with room round them or where no place has more: the usual gap is for a
    // block that is set down anew.
    const [laid] = places
    const stands = moving.every((id) => copy.nodes[id].position.x === content.nodes[id].position.x && copy.nodes[id].position.z === content.nodes[id].position.z)
    const has = stands ? (gapAt(laid) ?? -1) : -1
    const roomy = has >= LEAST_GAP ? laid : cheapestPlace(places, LEAST_GAP, weigh)
    const closer = (): Aside | undefined => CLOSER_GAPS.filter((gap) => gap > has).reduce<Aside | undefined>((found, gap) => found ?? cheapestPlace(places, gap, weigh), undefined)
    const best = roomy ?? closer() ?? (has < 0 ? undefined : laid)
    if (best) {
      const nodes: Record<ID, NodeItem> = {}
      for (const id of moving) {
        const { position } = at(best, copy.nodes[id])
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
    none = { shapes: moving.length, apart }
    const holds = apart ? null : zoneWas.get(moving[0])
    const zone = holds && (grown ?? holds) === holds ? content.nodes[holds] : undefined
    const sizes = zone && sizeEnough(zone, own.map(({ outline }) => outline), places.filter(({ straight }) => straight || spent <= EVERY_SIDE_UP_TO), grid, (aside) => clear(aside) && keeps(aside, LEAST_GAP))
    if (zone && sizes) {
      // Said where the same arrangement has a place in the zone once it is that large.
      const then = placeShapes({ ...content, nodes: { ...content.nodes, [zone.id]: { ...zone, size: { ...zone.size, ...sizes } } } }, asked, leftToFix, workAtMost - spent, told, zone.id)
      none.enough = then.noRoom ? then.noRoom.enough : then.tooLong ? undefined : sizes
    }
    return { nodes: {}, stayed, noRoom: none }
  } catch (error) {
    if (!(error instanceof PastTheBound)) throw error
    if (none) return { nodes: {}, stayed, noRoom: none }
    return { nodes: {}, stayed, tooLong: { shapes: moving.length } }
  }
}
