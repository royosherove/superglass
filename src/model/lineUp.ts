import { footprintUnion, pointInFootprint } from './geometry'
import type { Rect2 } from './geometry'
import { isNodeEditable } from './layers'
import type { DiagramContent, EdgeItem, ID, NodeItem, Vec2 } from './types'

/**
 * Lining shapes up, spacing them evenly and moving them, as plain maths on the shapes of one diagram: the
 * commands of Arrange and the operation of an agent both call this file, so both put a shape at the same place.
 *
 * Shapes are lined up by the bounds of their (rotated) footprints, ignoring which layer they sit on, so shapes
 * of several layers line up the way they look in the 2D view. A move has the manners of a drag: a zone carries
 * the shapes that sit inside it, locked shapes stay put, and a connector's hand-placed bend points travel along
 * when both of its ends move together.
 */

/** What a move reads of a diagram: the root of a drawing, or a diagram inside a shape. */
type Drawing = Pick<DiagramContent, 'layers' | 'nodes' | 'edges'>

/**
 * What is lined up as one: a shape, or the shapes of a group that is selected whole. A group is lined up by the
 * box round the footprints of its shapes and every shape of it moves by the same distance, so it keeps its
 * arrangement.
 */
export type Block = NodeItem | NodeItem[]

/** A layer-plane axis: x runs left to right in a flat diagram, z top to bottom. */
export type Axis = 'x' | 'z'
/** Which part of each footprint is brought into line: its low edge, its middle or its high edge. */
export type AlignEdge = 'min' | 'center' | 'max'
/** New footprint centres, by node id. */
export type Positions = Record<ID, Vec2>

export const EPSILON = 1e-6

export function shapesOf(block: Block): NodeItem[] {
  return Array.isArray(block) ? block : [block]
}

function span(rect: Rect2, axis: Axis): [number, number] {
  return axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
}

/** Each block with its shapes and the low and the high edge of its box along an axis. A block of no shapes is left out. */
function spans(blocks: readonly Block[], axis: Axis): Array<{ shapes: NodeItem[]; low: number; high: number }> {
  return blocks.flatMap((block) => {
    const shapes = shapesOf(block)
    const box = footprintUnion(shapes)
    if (!box) return []
    const [low, high] = span(box, axis)
    return [{ shapes, low, high }]
  })
}

function shifted(node: NodeItem, axis: Axis, delta: number): Vec2 {
  return axis === 'x'
    ? { x: node.position.x + delta, z: node.position.z }
    : { x: node.position.x, z: node.position.z + delta }
}

/**
 * Brings one edge (or the middle) of every block onto a common line.
 *
 * @param anchors the blocks that define the line. By default every block does (the line is the outermost
 *   edge, or the middle of them all). Pass the blocks that cannot move (locked ones) to line the rest
 *   up with them instead.
 * @returns new centres for the shapes that have to move; shapes already on the line are left out
 */
export function alignPositions(
  blocks: readonly Block[],
  axis: Axis,
  edge: AlignEdge,
  anchors: readonly Block[] = blocks,
): Positions {
  const out: Positions = {}
  const refs = spans(anchors.length > 0 ? anchors : blocks, axis)
  if (refs.length === 0) return out
  const low = Math.min(...refs.map((ref) => ref.low))
  const high = Math.max(...refs.map((ref) => ref.high))
  const line = edge === 'min' ? low : edge === 'max' ? high : (low + high) / 2
  for (const { shapes, low: a, high: b } of spans(blocks, axis)) {
    const delta = line - (edge === 'min' ? a : edge === 'max' ? b : (a + b) / 2)
    if (Math.abs(delta) > EPSILON) for (const node of shapes) out[node.id] = shifted(node, axis, delta)
  }
  return out
}

/**
 * Spaces three or more blocks evenly along an axis: the two outermost stay where they are and the gaps
 * between neighbours become equal (negative, i.e. an even overlap, when the blocks do not fit).
 *
 * @returns new centres for the shapes that have to move
 */
export function distributePositions(blocks: readonly Block[], axis: Axis): Positions {
  const out: Positions = {}
  const boxes = spans(blocks, axis).sort((a, b) => a.low + a.high - (b.low + b.high) || a.low - b.low)
  if (boxes.length < 3) return out
  const first = boxes[0]
  const last = boxes[boxes.length - 1]
  const between = boxes.slice(1, -1)
  const occupied = between.reduce((sum, box) => sum + (box.high - box.low), 0)
  const gap = (last.low - first.high - occupied) / (boxes.length - 1)
  let cursor = first.high + gap
  for (const box of between) {
    const delta = cursor - box.low
    if (Math.abs(delta) > EPSILON) {
      for (const node of box.shapes) {
        const to = shifted(node, axis, delta)
        out[node.id] = { x: tidy(to.x), z: tidy(to.z) }
      }
    }
    cursor += box.high - box.low + gap
  }
  return out
}

/**
 * A coordinate to three decimals, which is how a drag writes it. Even gaps are rarely whole numbers, and adding
 * a distance to a position leaves crumbs of floating point: without this the document fills up with
 * -66.66666666666669 and 2.589999999999975. (Not snapped to the grid: that would make the gaps uneven.)
 */
export function tidy(value: number): number {
  // "+ 0" turns the -0 that rounding a small negative number leaves into 0.
  return Math.round(value * 1000) / 1000 + 0
}

function footprintArea(node: NodeItem): number {
  return node.size.width * node.size.depth
}

/**
 * The shapes a zone carries when it moves: everything on its layer whose centre lies inside it and that is
 * smaller than the zone. This is the one place that says so: the pointer, the gizmo and the arrow keys all
 * ask here, so a zone behaves the same under each. The size test keeps a large backdrop from being carried
 * off by a small zone on top of it, and two overlapping zones from dragging each other round in circles.
 */
export function zoneContents(doc: Drawing, zone: NodeItem): NodeItem[] {
  if (zone.kind !== 'zone') return []
  const area = footprintArea(zone)
  return Object.values(doc.nodes).filter(
    (node) =>
      node.id !== zone.id &&
      node.layerId === zone.layerId &&
      footprintArea(node) < area &&
      pointInFootprint(zone, node.position),
  )
}

/** Those of `ids` that may be moved: shapes that exist and are not locked, on layers that are shown and not locked. */
export function movableIds(doc: Drawing, ids: readonly ID[]): ID[] {
  return ids.filter((id) => {
    const node = doc.nodes[id]
    return !!node && isNodeEditable(doc, node)
  })
}

/**
 * The shapes that ride along with the zones among `ids`: what stands on each (`zoneContents`) and may be
 * edited. A zone inside a zone brings its own contents too. Shapes already in `ids` are not repeated, and a
 * shape of `stays` goes along with no zone.
 */
export function zonePassengers(doc: Drawing, ids: readonly ID[], stays?: ReadonlySet<ID>): ID[] {
  const taken = new Set(ids)
  const passengers: ID[] = []
  const zones = ids.map((id) => doc.nodes[id]).filter((node): node is NodeItem => !!node && node.kind === 'zone')
  while (zones.length > 0) {
    for (const node of zoneContents(doc, zones.pop()!)) {
      if (taken.has(node.id) || stays?.has(node.id) || !isNodeEditable(doc, node)) continue
      taken.add(node.id)
      passengers.push(node.id)
      if (node.kind === 'zone') zones.push(node)
    }
  }
  return passengers
}

/**
 * Turns "these shapes go here" into the full set of moves: drops shapes that may not move, and adds the
 * contents of every zone that moves (unless a content shape has a move of its own).
 *
 * @param told a count of the work, for a caller that bounds it. A zone that moves is asked about every shape of
 *   its diagram: the count is told that many units the moment the zone joins the moves, before the zone is
 *   asked, and what the count throws ends the plan.
 * @param stays shapes that go along with no zone, by id: they move only where `positions` names them.
 * @returns how far each shape travels, by id
 */
export function planMoves(doc: Drawing, positions: Positions, told?: (units: number) => void, stays?: ReadonlySet<ID>): Map<ID, Vec2> {
  const moves = new Map<ID, Vec2>()
  const all = told ? Object.keys(doc.nodes).length : 0
  const join = (node: NodeItem, delta: Vec2): void => {
    moves.set(node.id, delta)
    if (node.kind === 'zone') told?.(all)
  }
  for (const [id, to] of Object.entries(positions)) {
    const node = doc.nodes[id]
    if (!node || !isNodeEditable(doc, node)) continue
    const delta = { x: to.x - node.position.x, z: to.z - node.position.z }
    if (delta.x !== 0 || delta.z !== 0) join(node, delta)
  }
  // Zones found on the way (a zone inside a moving zone) are processed in turn, so nesting works to any depth.
  const queue = [...moves.keys()]
  for (let i = 0; i < queue.length; i++) {
    const zone = doc.nodes[queue[i]]
    const delta = moves.get(queue[i])
    if (!zone || !delta || zone.kind !== 'zone') continue
    for (const inside of zoneContents(doc, zone)) {
      if (moves.has(inside.id) || positions[inside.id] || stays?.has(inside.id) || !isNodeEditable(doc, inside)) continue
      join(inside, delta)
      queue.push(inside.id)
    }
  }
  return moves
}

/**
 * The bend points of a connector that travel under these moves, with how far: they belong to the pair of its
 * ends, so they follow only where both ends make the same move. Null where it has none or they stay as laid.
 */
export function bendsThatTravel(edge: Pick<EdgeItem, 'source' | 'target' | 'waypoints'>, moves: ReadonlyMap<ID, Vec2>): { points: Vec2[]; by: Vec2 } | null {
  if (!edge.waypoints?.length) return null
  const a = moves.get(edge.source.nodeId)
  const b = moves.get(edge.target.nodeId)
  return a && b && a.x === b.x && a.z === b.z ? { points: edge.waypoints, by: a } : null
}

/** The bend points that travel under these moves, connector by connector: one walk of the connectors. */
export function bendsUnder(edges: DiagramContent['edges'], moves: ReadonlyMap<ID, Vec2>): Array<{ points: Vec2[]; by: Vec2 }> {
  return Object.values(edges).flatMap((edge) => bendsThatTravel(edge, moves) ?? [])
}

/**
 * Applies planned moves to a document draft.
 *
 * Everything it writes is written to three decimals, as a drag writes it. A move is planned as a distance, and a
 * position plus a distance is not the number that was asked for: 320 + (2.59 - 320) is 2.589999999999975. So what
 * the arrange maths decided ("2.59") is what the document gets, for the shapes that were sent somewhere and for
 * the ones a zone carries along. `travelling` is the bend points that travel, for a caller that walked the
 * connectors already (`bendsUnder`).
 */
export function applyMoves(draft: Pick<DiagramContent, 'nodes' | 'edges'>, moves: ReadonlyMap<ID, Vec2>, travelling = bendsUnder(draft.edges, moves)): void {
  if (moves.size === 0) return
  for (const [id, delta] of moves) {
    const node = draft.nodes[id]
    if (!node) continue
    node.position.x = tidy(node.position.x + delta.x)
    node.position.z = tidy(node.position.z + delta.z)
  }
  for (const bends of travelling) {
    for (const point of bends.points) {
      point.x = tidy(point.x + bends.by.x)
      point.z = tidy(point.z + bends.by.z)
    }
  }
}

/** Whether a block may be moved or resized: every shape of it may be changed, so that a group never comes apart. */
export function canChange(doc: Drawing, block: readonly NodeItem[]): boolean {
  return block.every((node) => isNodeEditable(doc, node))
}

/**
 * The places with every block that may not be changed staying, whole: each of its shapes is sent to the place it
 * has, so that a group never comes apart.
 */
export function fixedBlocksStay(doc: Drawing, positions: Positions, blocks: readonly NodeItem[][]): Positions {
  const places = { ...positions }
  for (const block of blocks) if (!canChange(doc, block)) for (const node of block) places[node.id] = node.position
  return places
}

/**
 * Gives the shapes of each block one distance, to the last digit. A place that is read back as a distance
 * differs in its last digit from shape to shape, and the bends between two shapes follow only where both make
 * the same move.
 */
export function oneDistanceABlock(moves: ReadonlyMap<ID, Vec2>, blocks: readonly NodeItem[][]): void {
  for (const block of blocks) {
    const distances = block.flatMap((node) => moves.get(node.id) ?? [])
    for (const distance of distances) Object.assign(distance, distances[0])
  }
}
