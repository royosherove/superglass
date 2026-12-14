import { zoneOfNode } from '../model/factory'
import { footprintBounds, rotateLocal, unrotateLocal } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { homeLoopsOf, ringOf } from '../model/homeLoop'
import { isNodeEditable } from '../model/layers'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../model/types'
import { HOME_LOOP_RULES, homeLoopByHand, layoutHomeLoops, ringPoint, shownSpans } from './homeLoopLayout'
import type { HomeLoopByHand, LaidHomeLoop } from './homeLoopLayout'
import { nodeFootprint, pointInOutline } from './outline'

/**
 * Room for a loop that a hand is about to lay between two shapes: which other shapes its line would cover, where
 * each of them goes so that the line is free, and why none goes where one cannot. A shape is covered where a
 * stretch of the line that would be drawn runs under its outline, under the name written under it, or nearer to
 * either than loops keep from each other (`HOME_LOOP_RULES.gap`).
 *
 * The line is the layout's: the loop as `homeLoopByHand` lays it among the loops that stand, the stretches of it
 * that `shownSpans` draws, each walked as straight pieces between points of `ringPoint`. So a shape on the part
 * of the ring that is hidden under one of its two shapes is not covered, and neither is a shape that stands
 * wholly inside the ring: no line touches it.
 *
 * A covered shape steps straight across the loop, outward: away from the straight line from tip to tip, on the
 * side of it where its middle stands, and never into the ring. It goes the fewest steps of the grid at which it
 * has a place, and keeps the offset to the grid that it had: step k is the point of its own grid nearest to k
 * steps straight across. A place is clear of the new line, in the zone in which the shape stood (or in none), not
 * under the line of another loop, and on no shape that stays. A shape never steps over the edge of a zone. A shape
 * that may move and on which a moved shape then lies goes on the same way in its turn. Only places change: no
 * size, no turn, no layer and no connector.
 *
 * The two shapes of the loop, zones, shapes that are locked or stand on a locked layer, shapes whose layer takes
 * no press, and shapes that are not shown never move; one that is not shown is in nobody's way.
 *
 * Either every covered shape is cleared or none moves, and one value says why not (`HomeLoopRoomRefused`). When
 * every shape has its place the loops are laid once more, on the drawing as moved: there the new loop must still
 * be one that a hand may lay, with no loop crowded that had room, and its line must cover no shape. No second
 * round is tried.
 *
 * Nothing here reads a store or a screen, and the drawing is never written. What a drawing does not hold is
 * handed in (`HomeLoopRoomAsked`).
 */

/** The room that the name written under a shape takes, in the shape's own frame: it turns and moves with the shape. */
export interface NameRoomUnder {
  /** Half its width: it is centred under the shape. */
  halfWidth: number
  /** Where it begins and ends southward of the shape's middle. */
  top: number
  bottom: number
}

/** What the drawing itself does not say. */
export interface HomeLoopRoomAsked {
  /** The shapes that are shown. One that is not is never covered, never moves and is in the way of no move. */
  shown: ReadonlySet<ID>
  /** The loops that had no room before the new one (`crowdedHomeLoops`). */
  crowdedBefore: ReadonlySet<ID>
  /** Whether a layer takes no press: it is out of focus or drawn as a ghost. */
  inert: (layerId: ID) => boolean
  /** The room of the name under a shape, or null where it has none there. */
  nameRoom: (shape: NodeItem) => NameRoomUnder | null
}

export interface HomeLoopRoom {
  /** The shapes that the line would cover: the one whose middle stands nearest the straight line from tip to tip first, two as near by their ids. */
  covered: readonly ID[]
  /** Where each shape that steps aside goes, in the order in which they are placed; none where a covered shape cannot be cleared. */
  moves: readonly HomeLoopMove[]
  /** Why nothing moves though shapes are covered, and the shape that it is said of; null where every covered shape is cleared. */
  refused: { why: HomeLoopRoomRefused; shape: ID } | null
}

/**
 * Why no shape steps aside. A covered shape is locked or stands on a locked layer (`locked`), or its layer takes
 * no press (`inert`). A shape would have to step over the edge of a zone (`zone`). More shapes would move than
 * may (`tooMany`). A shape finds no free place within the steps that it may go (`noPlace`). Another loop bars it
 * (`line`): its line runs where the shape would stand, the moves would crowd a loop that had room, or the new
 * loop as it lies after the moves would cover a shape again.
 *
 * Where several hold: first a covered shape that never moves, in the order of `covered`, locked before inert;
 * then the first shape that finds no place, in the order in which the shapes are placed; then what the loops say
 * after the moves. Of a shape that finds no place the reason is what barred the nearest place clear of the new line.
 */
export type HomeLoopRoomRefused = 'locked' | 'inert' | 'zone' | 'tooMany' | 'noPlace' | 'line'

/** A shape that steps aside, and the place of its middle afterwards. */
export interface HomeLoopMove {
  id: ID
  to: Vec2
}

const NOTHING_COVERED: HomeLoopRoom = { covered: [], moves: [], refused: null }

/** A line keeps this far from an outline and from a name. */
const { gap: MARGIN } = HOME_LOOP_RULES

/** Two shapes may touch: each footprint is drawn in by this much before the two are said to lie on each other, as the check of a drawing takes them. */
const TOUCHING = 2

/** A shape steps aside by this many steps of the grid at the most: further off it would stand in another part of the drawing. */
const MOST_STEPS = 60

/** No more shapes than this step aside for one loop: more would be the drawing laid out anew, which a hand that lays a loop did not ask for. */
const MOST_MOVED = 8

/** A straight piece of a line that is drawn. */
type Piece = readonly [from: Vec2, to: Vec2]

/** The drawn pieces of a loop, and the box that holds them all. */
interface Line {
  pieces: Piece[]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** The line of a laid loop as it is drawn: each stretch in straight pieces, as short as the steps at which the layout itself walks a line. */
function lineOf(laid: LaidHomeLoop, home: NodeItem, end: NodeItem): Line {
  const step = Math.PI / HOME_LOOP_RULES.bendSteps
  const line: Line = { pieces: [], minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  const { wayOut, wayBack } = shownSpans(laid, home, end)
  for (const { from, to } of [...wayOut, ...wayBack]) {
    const count = Math.max(1, Math.ceil((to - from) / step))
    const points = Array.from({ length: count + 1 }, (_, at) => ringPoint(laid, from + ((to - from) * at) / count))
    for (const [at, point] of points.entries()) {
      if (at > 0) line.pieces.push([points[at - 1], point])
      line.minX = Math.min(line.minX, point.x)
      line.maxX = Math.max(line.maxX, point.x)
      line.minZ = Math.min(line.minZ, point.z)
      line.maxZ = Math.max(line.maxZ, point.z)
    }
  }
  return line
}

/**
 * A shape as a line and another shape meet it, each number from its middle: its outline and the room of its name
 * in its own frame, how far the two reach, and the ground that it takes on the sheet (its footprint, drawn in so
 * that two may touch, and the room of its name as it lies turned).
 */
interface Stood {
  shape: NodeItem
  outline: readonly Vec2[]
  name: readonly Vec2[] | null
  reach: number
  ground: readonly Rect2[]
}

function boundsOf(points: readonly Vec2[]): Rect2 {
  const [xs, zs] = [points.map((point) => point.x), points.map((point) => point.z)]
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

function stoodOf(shape: NodeItem, nameRoom: HomeLoopRoomAsked['nameRoom']): Stood {
  const outline = nodeFootprint(shape)
  const room = nameRoom(shape)
  const name = room && [
    { x: -room.halfWidth, z: room.top },
    { x: room.halfWidth, z: room.top },
    { x: room.halfWidth, z: room.bottom },
    { x: -room.halfWidth, z: room.bottom },
  ]
  const { x, z } = shape.position
  const face = footprintBounds(shape)
  const ground = [{ minX: face.minX - x + TOUCHING, maxX: face.maxX - x - TOUCHING, minZ: face.minZ - z + TOUCHING, maxZ: face.maxZ - z - TOUCHING }]
  if (name) ground.push(boundsOf(name.map((corner) => rotateLocal(shape, corner.x, corner.z))))
  return { shape, outline, name, reach: Math.max(0, ...[...outline, ...(name ?? [])].map((corner) => Math.hypot(corner.x, corner.z))), ground }
}

/** Whether two shapes lie on each other, each with its middle at a place. */
function lieOnEachOther(one: Stood, at: Vec2, other: Stood, where: Vec2): boolean {
  return one.ground.some((a) => other.ground.some((b) => a.minX + at.x < b.maxX + where.x && a.maxX + at.x > b.minX + where.x && a.minZ + at.z < b.maxZ + where.z && a.maxZ + at.z > b.minZ + where.z))
}

/** How far a point lies from a straight piece. */
function apart(point: Vec2, from: Vec2, to: Vec2): number {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  const length = dx * dx + dz * dz
  const share = length > 0 ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / length)) : 0
  return Math.hypot(point.x - from.x - share * dx, point.z - from.z - share * dz)
}

/** On which side of the straight line from `from` to `to` a point lies: below 0 on one, above 0 on the other. */
const sideOf = (from: Vec2, to: Vec2, point: Vec2): number => (to.x - from.x) * (point.z - from.z) - (to.z - from.z) * (point.x - from.x)

/** Whether a straight piece runs inside an outline, across it, or nearer to it than the margin. */
function nearer(from: Vec2, to: Vec2, outline: readonly Vec2[]): boolean {
  if (pointInOutline(outline, from)) return true
  return outline.some((corner, at) => {
    const next = outline[(at + 1) % outline.length]
    if (sideOf(from, to, corner) * sideOf(from, to, next) < 0 && sideOf(corner, next, from) * sideOf(corner, next, to) < 0) return true
    return Math.min(apart(from, corner, next), apart(to, corner, next), apart(corner, from, to), apart(next, from, to)) < MARGIN
  })
}

/** Whether a line covers a shape that stands with its middle at this place. */
function covers(line: Line, stood: Stood, middle: Vec2): boolean {
  const far = stood.reach + MARGIN
  // A shape that lies far from the whole line is passed over before any piece is walked.
  if (!(middle.x + far > line.minX && middle.x - far < line.maxX && middle.z + far > line.minZ && middle.z - far < line.maxZ)) return false
  return line.pieces.some(([from, to]) => {
    // Most pieces lie far from the shape: no outline is walked for them.
    if (apart(middle, from, to) >= far) return false
    const [a, b] = [from, to].map((point) => unrotateLocal(stood.shape, point.x - middle.x, point.z - middle.z))
    return nearer(a, b, stood.outline) || (stood.name !== null && nearer(a, b, stood.name))
  })
}

/** A loop that stands, with the shapes that it passes. Its drawn line is made when a place near it is first asked. */
interface Standing {
  laid: LaidHomeLoop
  shapes: readonly ID[]
  reach: number
  line: Line | null
}

/** The loops that stand, as they lie beside the new one. */
function standingLoops(doc: ArchDocument, home: ID, end: ID, shown: ReadonlySet<ID>): Standing[] {
  const laid = layoutHomeLoops(doc, { shown, draft: { home, end: { nodeId: end } } })
  return homeLoopsOf(doc).flatMap((loop) => {
    const lies = laid.get(loop.id)
    if (!lies || lies.unseen) return []
    // No point of a loop lies further from its middle than this, however its line is bent.
    const reach = lies.bend ? lies.rx * Math.hypot(1, HOME_LOOP_RULES.bendReach) : Math.max(lies.rx, lies.ry)
    return [{ laid: lies, shapes: ringOf(loop), reach, line: null }]
  })
}

/** What a shape that steps aside is held against. */
interface Around {
  doc: ArchDocument
  /** The line of the new loop, and the direction across it. */
  line: Line
  across: Vec2
  standing: Standing[]
  /** The shapes that stay where they are, and those that have their new place. */
  fixed: Map<Stood, Vec2>
  /** The shapes that may move and have neither a new place nor a turn to come. */
  free: Set<Stood>
  grid: number
}

/** The place this many steps of the grid straight across the loop (below 0: against that direction): the point of the shape's own grid nearest to it. */
function stepped({ grid, across }: Around, from: Vec2, steps: number): Vec2 {
  return { x: from.x + grid * Math.round(steps * across.x), z: from.z + grid * Math.round(steps * across.z) }
}

/** Whether the line of a loop that stands, and that the shape is no shape of, covers the shape at this place. */
function underStanding({ doc, standing }: Around, stood: Stood, at: Vec2): boolean {
  return standing.some((loop) => {
    if (loop.shapes.includes(stood.shape.id)) return false
    // A loop that lies far from the place is passed over before its line is made.
    const { centre, home, end } = loop.laid
    if (!(Math.hypot(at.x - centre.x, at.z - centre.z) <= loop.reach + stood.reach + MARGIN)) return false
    loop.line ??= lineOf(loop.laid, doc.nodes[home], doc.nodes[end])
    return covers(loop.line, stood, at)
  })
}

/** How far a shape's middle stands across the loop from the straight line from tip to tip. */
const fromAxis = (laid: LaidHomeLoop, at: Vec2): number => (at.x - laid.centre.x) * laid.across.x + (at.z - laid.centre.z) * laid.across.z

/** Which way across the loop is outward for a shape: 1 along `across`, -1 against it. */
function outwardOf(around: Around, laid: LaidHomeLoop, stood: Stood): number {
  const off = fromAxis(laid, stood.shape.position)
  if (Math.abs(off) > 1e-9) return Math.sign(off)
  // Its middle stands on the line from tip to tip: the way on which fewer steps clear the line, and against `across`, where the way out lies, when both take as many.
  const toClear = (way: number): number => {
    for (let step = 1; step <= MOST_STEPS; step++) if (!covers(around.line, stood, stepped(around, stood.shape.position, way * step))) return step
    return Infinity
  }
  return toClear(1) < toClear(-1) ? 1 : -1
}

/** Whether a shape at a place lies on a shape that stays or that has its new place. */
function onFixed({ fixed }: Around, stood: Stood, at: Vec2): boolean {
  for (const [other, where] of fixed) if (lieOnEachOther(stood, at, other, where)) return true
  return false
}

/**
 * The nearest place this way at which a shape is clear of every line, in its zone and on no shape that stays; or
 * why it has none: what barred the nearest place that is clear of the new line.
 */
function placeOf(around: Around, stood: Stood, way: number): Vec2 | HomeLoopRoomRefused {
  const { shape } = stood
  const zone = zoneOfNode(around.doc, shape)
  let barred: HomeLoopRoomRefused | null = null
  for (let step = 1; step <= MOST_STEPS; step++) {
    const at = stepped(around, shape.position, way * step)
    if (covers(around.line, stood, at)) continue
    // Beyond the edge of a zone there is no place for it, however far it went.
    if (zoneOfNode(around.doc, { ...shape, position: at }) !== zone) return barred ?? 'zone'
    const bar = underStanding(around, stood, at) ? 'line' : onFixed(around, stood, at) ? 'noPlace' : null
    if (!bar) return at
    barred ??= bar
  }
  return barred ?? 'noPlace'
}

/** The covered shapes placed one after another, each with what it pushes; or why one of them is not placed, and which. */
function stepAside(around: Around, laid: LaidHomeLoop, covered: readonly Stood[]): HomeLoopMove[] | NonNullable<HomeLoopRoom['refused']> {
  // A shape that is pushed goes the way of the shape that pushed it; a covered shape is asked its own way when its turn comes.
  const turns: { stood: Stood; way: number | null }[] = covered.map((stood) => ({ stood, way: null }))
  const moves: HomeLoopMove[] = []
  // The list grows as it is walked: a pushed shape has its turn after those that were covered.
  for (const { stood, way: pushed } of turns) {
    if (moves.length === MOST_MOVED) return { why: 'tooMany', shape: stood.shape.id }
    const way = pushed ?? outwardOf(around, laid, stood)
    const at = placeOf(around, stood, way)
    if (typeof at === 'string') return { why: at, shape: stood.shape.id }
    around.fixed.set(stood, at)
    moves.push({ id: stood.shape.id, to: at })
    const along = (other: Stood) => way * fromAxis(laid, other.shape.position)
    const lainOn = [...around.free].filter((other) => lieOnEachOther(stood, at, other, other.shape.position)).sort((a, b) => along(a) - along(b) || (a.shape.id < b.shape.id ? -1 : 1))
    for (const other of lainOn) {
      around.free.delete(other)
      turns.push({ stood: other, way })
    }
  }
  return moves
}

/** The shapes of these that a laid loop covers, each at its place: the one whose middle stands nearest the straight line from tip to tip first, two as near by their ids. */
function coveredBy(laid: LaidHomeLoop, line: Line, shapes: readonly Stood[], where: (stood: Stood) => Vec2): Stood[] {
  const inward = (stood: Stood): number => Math.abs(fromAxis(laid, where(stood)))
  return shapes.filter((stood) => covers(line, stood, where(stood))).sort((a, b) => inward(a) - inward(b) || (a.shape.id < b.shape.id ? -1 : 1))
}

/**
 * The room that a loop from `home` to `end` would need. A loop that a hand may not lay there, and one of which
 * nothing would be drawn, covers nothing.
 */
export function homeLoopRoom(doc: ArchDocument, home: ID, end: ID, asked: HomeLoopRoomAsked): HomeLoopRoom {
  const byHand = (drawing: ArchDocument): HomeLoopByHand => homeLoopByHand(drawing, home, end, asked.shown, asked.crowdedBefore)
  const first = byHand(doc)
  if (first.why !== null) return NOTHING_COVERED
  const { laid } = first
  const line = lineOf(laid, doc.nodes[home], doc.nodes[end])
  const shapes = Object.values(doc.nodes)
    .filter((shape) => asked.shown.has(shape.id) && shape.kind !== 'zone')
    .map((shape) => stoodOf(shape, asked.nameRoom))
  const isEnd = ({ shape }: Stood): boolean => shape.id === home || shape.id === end
  const others = shapes.filter((stood) => !isEnd(stood))
  const covered = coveredBy(laid, line, others, (stood) => stood.shape.position)
  if (covered.length === 0) return NOTHING_COVERED
  const inTheWay = new Set(covered)
  const stopped = (refused: NonNullable<HomeLoopRoom['refused']>): HomeLoopRoom => ({ covered: covered.map((stood) => stood.shape.id), moves: [], refused })

  const mayMove = ({ shape }: Stood): boolean => isNodeEditable(doc, shape) && !asked.inert(shape.layerId)
  const stays = covered.find((stood) => !mayMove(stood))
  if (stays) return stopped({ why: isNodeEditable(doc, stays.shape) ? 'inert' : 'locked', shape: stays.shape.id })

  const size = doc.settings.gridSize
  const around: Around = {
    doc,
    line,
    across: laid.across,
    standing: standingLoops(doc, home, end, asked.shown),
    fixed: new Map(shapes.filter((stood) => isEnd(stood) || !mayMove(stood)).map((stood) => [stood, stood.shape.position])),
    free: new Set(others.filter((stood) => mayMove(stood) && !inTheWay.has(stood))),
    grid: size > 1 && Number.isFinite(size) ? size : 1,
  }
  const moves = stepAside(around, laid, covered)
  if (!Array.isArray(moves)) return stopped(moves)

  // One round: the loops as they lie on the drawing with every shape at its new place.
  const moved: ArchDocument = { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(moves.map(({ id, to }) => [id, { ...doc.nodes[id], position: to }])) } }
  const after = byHand(moved)
  if (after.why !== null) return stopped({ why: 'line', shape: moves[0].id })
  const [still] = coveredBy(after.laid, lineOf(after.laid, moved.nodes[home], moved.nodes[end]), others, (stood) => around.fixed.get(stood) ?? stood.shape.position)
  if (still) return stopped({ why: 'line', shape: still.shape.id })
  return { covered: covered.map((stood) => stood.shape.id), moves, refused: null }
}
