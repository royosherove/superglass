import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, ID, NodeItem } from '../model/types'
import { shrink, SLACK } from './check'
import { layoutDiagram } from './layout'
import type { LayoutDirection, LeftToFix } from './layout'

/**
 * Some shapes of a diagram arranged among themselves: where they would stand. Pure: the diagram is read and
 * never written. A person's "Arrange the shapes" on a selection and the operation `layout` with `shapes` both
 * ask it.
 *
 * The arrangement is the one `layoutDiagram` makes (./layout.ts) of a copy that holds only those shapes and the
 * connectors between two of them: they follow their own connectors and keep their middle. The block is never
 * set down where a moved shape lies on a shape that stays, nor where a shape would stand in another zone than
 * it stood in (a run reads which zone a shape stands in from where the shape is): it moves across the flow, a
 * grid step at a time, until neither is so. No zone is moved or resized, and no shape that was not asked for.
 */

export interface ShapesAsked {
  /** The shapes to arrange, laid in this order. A zone among them is passed over, and so is an id of no shape. */
  shapes: readonly ID[]
  /** The shapes that can move. One that was asked for and is not among them stays, and is counted. */
  movable: ReadonlySet<ID>
  /** Which way the flow runs: left to right (default) or top to bottom. */
  direction?: LayoutDirection
  /** Grid size: every shape centre ends up on a multiple of it, and the block looks for room a grid step at a time. */
  grid: number
  /** Space between consecutive ranks, and between neighbours in a rank: the layout's own where left out. */
  rankGap?: number
  nodeGap?: number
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
}

/** How far the block is moved across the flow to find room, in grid steps. */
const ROOM_STEPS = 60

/**
 * Said where the shapes have no place to be arranged in. `apart`: they do not all stand in one zone (or all in
 * none): moving them clear of the rest would not help, so the sentence says what does.
 */
export function noRoom(shapes: number, apart = false): string {
  if (apart) return `These ${shapes} shapes are not all in one zone, and an arrangement moves no shape out of its zone. Arrange those of one zone at a time.`
  return `There is no room here to arrange these ${shapes} shapes. Move them clear of the rest, or make their zone larger, first.`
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
 * Whether a face lies on one of `nodes`, asked many times. Their faces are kept by the cells of a net that they
 * touch, so a face is held against its neighbours alone: a block of thousands is tried in every place of its
 * search beside thousands of shapes that stay.
 */
function lainOn(nodes: readonly NodeItem[]): (asked: Rect2) => boolean {
  const large: Rect2[] = []
  const net = new Map<string, Rect2[]>()
  for (const node of nodes) {
    const own = face(node)
    const cells = cellsOf(own)
    if (!cells) large.push(own)
    for (const cell of cells ?? []) {
      const held = net.get(cell)
      if (held) held.push(own)
      else net.set(cell, [own])
    }
  }
  const hits = (asked: Rect2) => (own: Rect2) => overlap(asked, own)
  return (asked) => large.some(hits(asked)) || (cellsOf(asked) ?? [...net.keys()]).some((cell) => net.get(cell)?.some(hits(asked)))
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
 * in the first net whose cells are as wide as it is: it touches a few cells there, and a place is in one cell of
 * every net. So a shape is held against the zones around it alone, whatever their sizes: a block of thousands is
 * tried in every place of its search in a drawing of thousands of zones.
 */
export function zoneFinder(content: DiagramContent): (node: NodeItem) => NodeItem | null {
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
      for (const kept of net.get(`${Math.floor(node.position.x / side)},${Math.floor(node.position.z / side)}`) ?? []) {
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

/**
 * Where the shapes asked for stand once they are arranged among themselves. `leftToFix` is the count that
 * `layoutDiagram` takes: with it, shapes of a following layer go each to their own partner where that leaves no
 * more to fix among the shapes asked for.
 */
export function placeShapes(content: DiagramContent, asked: ShapesAsked, leftToFix?: LeftToFix): ShapesPlaced {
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
  layoutDiagram(copy, { layerIds, grid: asked.grid, direction: asked.direction, rankGap: asked.rankGap, nodeGap: asked.nodeGap }, leftToFix)

  const grid = Math.max(1, asked.grid)
  const onOneThatStays = lainOn(shownShapes(content).filter((node) => !among.has(node.id)))
  const zoneOf = zoneFinder(content)
  const zoneWas = new Map(moving.map((id) => [id, zoneOf(content.nodes[id])?.id ?? null]))
  for (let step = 0; step <= ROOM_STEPS; step++) {
    // Across the flow: down for left to right, right for top to bottom.
    const dx = asked.direction === 'down' ? step * grid : 0
    const dz = asked.direction === 'down' ? 0 : step * grid
    const placed = moving.map((id): NodeItem => ({ ...copy.nodes[id], position: { x: copy.nodes[id].position.x + dx, z: copy.nodes[id].position.z + dz } }))
    if (placed.some((node) => onOneThatStays(face(node)))) continue
    if (placed.some((node) => (zoneOf(node)?.id ?? null) !== zoneWas.get(node.id))) continue
    const nodes: Record<ID, NodeItem> = {}
    for (const node of placed) {
      const was = content.nodes[node.id]
      if (was.position.x !== node.position.x || was.position.z !== node.position.z) nodes[node.id] = node
    }
    return { nodes, stayed }
  }
  return { nodes: {}, stayed, noRoom: { shapes: moving.length, apart: new Set(zoneWas.values()).size > 1 } }
}
