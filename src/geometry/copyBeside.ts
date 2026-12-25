import { CLEARANCE } from '../commands/connected'
import { roomOf, roomReach } from '../factory/advice/place'
import { zoneOfNode } from '../model/factory'
import { footprintBounds, rectUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { WORLD } from '../model/validate'
import { LINE_HEIGHT } from '../scene/nodes/textFit'
import { zoneTitle } from './zoneTitle'

/**
 * Where a copy goes: Duplicate lays it next to its original, never on it and never far from it.
 *
 * The copy stands at a side of what was copied: to its right, level with it; else under it, their left edges
 * level; else over it; else at its left. There it stands one gap away. The gap is the one its line already
 * has: the clear space to its nearest neighbour in its row (for the places beside it) or in its column (for
 * the places under and over it), so a copy of the last shape of an even row carries the row on, and Duplicate
 * pressed again and again grows an even row. Where no neighbour gives a spacing, the gap is `COPY_GAP`.
 *
 * Where no side is free at its gap the copy fits the free space of a side: `COPY_GAP` from its original, or in
 * the middle of a space that is shorter. Then come the four corners.
 *
 * Beside its original it never passes another shape: a copy far from its original reads as a shape that moved.
 * Only where no side and no corner has a place does it stand just past the nearest thing in its way, level with
 * its original or in line with it: past one shape at the most, and no further off than `BEYOND_REACH`. Where
 * that has no place either it stands at the nearest free place of its row or of its column, past as many shapes
 * as it takes: a copy never lies on its original.
 *
 * A paste asks for a place: under the pointer, or where what was copied stands. Its copies stand exactly there
 * where they lie there on nothing, and else beside that place by the same order.
 *
 * Several shapes go as one block. A name written under a shape counts as part of the room the shape takes, so
 * a copy lies on no name and lays its own on nothing. A connector takes no place, but of the places of one
 * step those off every connector come first.
 *
 * A zone is a backdrop and takes no place either. But a copy stands where its original stands, inside the
 * zones that hold it and outside every other, where such a place is free; and it never lies across the edge
 * of a zone.
 *
 * The gap is kept to the unit, whatever the grid: shapes of different widths have no spacing that keeps each of
 * them on a line of the grid, and it is the spacing that a person reads ("Space evenly" of
 * ui/inspector/arrange.ts reads no grid either).
 */

/** The clear space between a shape and its copy where its line gives no spacing to repeat. */
export const COPY_GAP = 40
/**
 * A neighbour further off than this gives its line no spacing: the copy would stand far from its original. A
 * shape is half as deep as it is wide, and so is the reach down a column.
 */
const LINE_REACH = { x: 240, z: 120 } as const
/**
 * The most clear space between a shape and a copy that stands past its neighbour: two shapes' widths. Further
 * off, the copy reads as a shape of another part of the drawing.
 */
const BEYOND_REACH = 320
/**
 * How far past its own length a copy looks, at the most: to a place just past a neighbour, and from there the
 * spacing of a line. What stands further from what is copied, and from the zones that hold it, is in no copy's
 * way and gives no line its spacing.
 */
const SIGHT = BEYOND_REACH + LINE_REACH.x
/** Less than this is no overlap and no distance: sums of positions are not exact. */
const EPSILON = 1e-6

/** What a shape takes on its layer. */
export interface Standing {
  foot: Rect2
  /** Its footprint together with the name written under it. */
  room: Rect2
}

/** A zone as a copy meets it. */
export interface ZoneThere {
  /** Its footprint: a copy outside it keeps clear of this. */
  edge: Rect2
  /** The room it has for a copy: clear of its edge, and under its title. */
  inside: Rect2
  /** True where what is copied stands in it. */
  home: boolean
}

/** A connector as a copy meets it: the straight line between the middles of its two shapes. */
export interface Line {
  from: Vec2
  to: Vec2
}

/** Along a row, or down a column. */
type Axis = 'x' | 'z'

/** A side of what is copied: the way a copy is laid from it. */
interface Side {
  axis: Axis
  sign: 1 | -1
}

const RIGHT: Side = { axis: 'x', sign: 1 }
const UNDER: Side = { axis: 'z', sign: 1 }
const OVER: Side = { axis: 'z', sign: -1 }
const LEFT: Side = { axis: 'x', sign: -1 }
/** The sides, the first to take first. */
const SIDES = [RIGHT, UNDER, OVER, LEFT]

const lo = (rect: Rect2, axis: Axis): number => (axis === 'x' ? rect.minX : rect.minZ)
const hi = (rect: Rect2, axis: Axis): number => (axis === 'x' ? rect.maxX : rect.maxZ)
const across = (axis: Axis): Axis => (axis === 'x' ? 'z' : 'x')
const lengthOf = (rect: Rect2, axis: Axis): number => hi(rect, axis) - lo(rect, axis)
/** How far out a box reaches on a side, and where it begins on the way there. */
const front = (rect: Rect2, side: Side): number => (side.sign > 0 ? hi(rect, side.axis) : -lo(rect, side.axis))
const back = (rect: Rect2, side: Side): number => (side.sign > 0 ? lo(rect, side.axis) : -hi(rect, side.axis))
const toward = (side: Side, far: number): Vec2 => (side.axis === 'x' ? { x: side.sign * far, z: 0 } : { x: 0, z: side.sign * far })

function boxOf(standings: readonly Standing[]): Standing {
  const [first, ...rest] = standings
  return rest.reduce<Standing>(
    (box, standing) => ({ foot: rectUnion(box.foot, standing.foot), room: rectUnion(box.room, standing.room) }),
    first,
  )
}

function moved(rect: Rect2, by: Vec2): Rect2 {
  return { minX: rect.minX + by.x, maxX: rect.maxX + by.x, minZ: rect.minZ + by.z, maxZ: rect.maxZ + by.z }
}

/** True where two boxes share a stretch of an axis, or come within `air` of doing so. */
function shares(a: Rect2, b: Rect2, axis: Axis, air = 0): boolean {
  return lo(a, axis) - air < hi(b, axis) - EPSILON && hi(a, axis) + air > lo(b, axis) + EPSILON
}

function apart(a: Rect2, b: Rect2, air: number): boolean {
  return !shares(a, b, 'x', air) || !shares(a, b, 'z', air)
}

function within(a: Rect2, b: Rect2): boolean {
  return a.minX >= b.minX - EPSILON && a.maxX <= b.maxX + EPSILON && a.minZ >= b.minZ - EPSILON && a.maxZ <= b.maxZ + EPSILON
}

/**
 * The clear space between two shapes as a person reads it: along a row from footprint to footprint, down a
 * column from the name under the upper one to the footprint of the lower.
 */
function spaceBetween(a: Standing, b: Standing, axis: Axis): number {
  if (axis === 'x') return Math.max(b.foot.minX - a.foot.maxX, a.foot.minX - b.foot.maxX)
  return Math.max(b.foot.minZ - a.room.maxZ, a.foot.minZ - b.room.maxZ)
}

/**
 * The clear space the block has to its nearest neighbour in its row (`x`) or in its column (`z`), on either
 * side. A neighbour that touches it has no spacing to repeat, and one beyond `LINE_REACH` is not read as its
 * neighbour.
 */
function gapAlong(block: Standing, others: readonly Standing[], axis: Axis): number {
  const spacings = others
    .filter((other) => shares(other.foot, block.foot, across(axis)))
    .map((other) => spaceBetween(block, other, axis))
    .filter((spacing) => spacing >= CLEARANCE && spacing <= LINE_REACH[axis])
  return spacings.length > 0 ? Math.min(...spacings) : COPY_GAP
}

/** The places one gap from what is copied: at its four sides, and at its four corners, the first to take first. */
function placesAtTheGap(block: Standing, gap: Vec2): { sides: Vec2[]; corners: Vec2[] } {
  // No nearer than keeps the copy's name clear of its original's: a name may be wider than its shape.
  const beside = Math.max(lengthOf(block.foot, 'x') + gap.x, lengthOf(block.room, 'x') + CLEARANCE)
  const under = Math.max(block.room.maxZ - block.foot.minZ + gap.z, lengthOf(block.room, 'z') + CLEARANCE)
  const at = (side: Side): Vec2 => toward(side, side.axis === 'x' ? beside : under)
  const corner = (one: Side, other: Side): Vec2 => ({ x: at(one).x + at(other).x, z: at(one).z + at(other).z })
  return { sides: SIDES.map(at), corners: [corner(RIGHT, UNDER), corner(RIGHT, OVER), corner(LEFT, UNDER), corner(LEFT, OVER)] }
}

/** A shape with its name, moved. */
const movedBy = (standing: Standing, by: Vec2): Standing => ({ foot: moved(standing.foot, by), room: moved(standing.room, by) })

/**
 * True where the copies lie on no shape and on no name: the originals are in the way too. What is clear of the
 * room that the copies take together is clear of each of them, so only the rest is held against each copy.
 */
function onNothing(copied: readonly Standing[], others: readonly Standing[], by: Vec2): boolean {
  const together = moved(boxOf(copied).room, by)
  const near = [...copied, ...others].filter((there) => !apart(together, there.room, CLEARANCE))
  return copied.every((original) => near.every((there) => apart(moved(original.room, by), there.room, CLEARANCE)))
}

/** True where the copies, as they stand, lie on none of the shapes and on none of their names. */
function liesFree(copied: readonly Standing[], others: readonly Standing[]): boolean {
  return copied.every((copy) => others.every((there) => apart(copy.room, there.room, CLEARANCE)))
}

/** True where a copy keeps the gap of its line from a shape of that line, along each axis it was moved on. */
function keepsGap(copy: Standing, there: Standing, by: Vec2, gap: Vec2): boolean {
  return (
    (by.x === 0 || !shares(copy.foot, there.foot, 'z') || spaceBetween(copy, there, 'x') >= gap.x - EPSILON) &&
    (by.z === 0 || !shares(copy.foot, there.foot, 'x') || spaceBetween(copy, there, 'z') >= gap.z - EPSILON)
  )
}

/**
 * True where the copies keep the gap of the line they were laid along from every shape of that line, on both
 * sides: a copy never goes into a hole narrower than itself and its line's spacing twice. A corner keeps both.
 */
function keepsItsGaps(copied: readonly Standing[], others: readonly Standing[], by: Vec2, gap: Vec2): boolean {
  // A shape from which the copies together keep the gap is one from which each of them keeps it.
  const together = movedBy(boxOf(copied), by)
  const near = others.filter((there) => !keepsGap(together, there, by, gap))
  return copied.every((original) => near.every((there) => keepsGap(movedBy(original, by), there, by, gap)))
}

/**
 * True where the copies lie across no zone's edge: each zone holds them whole or not at all. With `stays`, each
 * holds them exactly where it holds their originals.
 */
function keepsToZones(copied: readonly Standing[], by: Vec2, zones: readonly ZoneThere[], stays: boolean): boolean {
  const rooms = copied.map((original) => moved(original.room, by))
  return zones.every((zone) => {
    const inside = rooms.every((room) => within(room, zone.inside))
    const outside = rooms.every((room) => apart(room, zone.edge, CLEARANCE))
    return stays ? (zone.home ? inside : outside) : inside || outside
  })
}

/** How far ahead of the block, on one side, each of the boxes in a copy's way begins. */
function ahead(block: Standing, side: Side, boxes: readonly Rect2[]): number[] {
  return boxes
    .filter((box) => shares(box, block.room, across(side.axis), CLEARANCE))
    .map((box) => back(box, side) - front(block.room, side))
    .filter((far) => far > -EPSILON)
}

/**
 * The places on one side where the copy fits the free space: `COPY_GAP` from what it stands next to, or in the
 * middle of a space that is shorter, and never touching. The space runs from what is copied to whatever stands
 * next on that side: a shape, a name, the edge of a zone it does not stand in, the end of the room inside one
 * it does. And one place more for each zone it stands in, the nearest first: past that zone's edge, where the
 * edge is what the copy stands next to.
 */
function fitsOn(block: Standing, side: Side, others: readonly Standing[], zones: readonly ZoneThere[]): Vec2[] {
  const length = lengthOf(block.room, side.axis)
  const rooms = others.map((other) => other.room)
  const edges = zones.filter((zone) => !zone.home).map((zone) => zone.edge)
  const walls = [...ahead(block, side, rooms), ...ahead(block, side, edges)]
  const homes = zones
    .filter((zone) => zone.home)
    // A copy may fill the room inside a zone to its end: that end is `CLEARANCE` short of a wall.
    .map((zone) => ({ edge: front(zone.edge, side) - front(block.room, side), wall: front(zone.inside, side) - front(block.room, side) + CLEARANCE }))
    .sort((one, other) => one.edge - other.edge)
  const fits: Vec2[] = []
  for (let left = 0; left <= homes.length; left++) {
    const from = left === 0 ? 0 : Math.max(0, homes[left - 1].edge)
    const to = Math.min(...walls, ...homes.slice(left).map((home) => home.wall), Infinity)
    const gap = Math.min(COPY_GAP, (to - from - length) / 2)
    if (gap >= CLEARANCE - EPSILON) fits.push(toward(side, from + gap + length))
  }
  return fits
}

/** True where the straight line crosses the box. */
function crosses(line: Line, box: Rect2): boolean {
  let enters = 0
  let leaves = 1
  for (const axis of ['x', 'z'] as const) {
    const run = line.to[axis] - line.from[axis]
    if (Math.abs(run) < EPSILON) {
      if (line.from[axis] <= lo(box, axis) || line.from[axis] >= hi(box, axis)) return false
      continue
    }
    const one = (lo(box, axis) - line.from[axis]) / run
    const other = (hi(box, axis) - line.from[axis]) / run
    enters = Math.max(enters, Math.min(one, other))
    leaves = Math.min(leaves, Math.max(one, other))
  }
  return enters < leaves - EPSILON
}

/** The places as they stand, those where no copy lies on a connector before the others. */
function offLinesFirst(places: readonly Vec2[], copied: readonly Standing[], lines: readonly Line[]): Vec2[] {
  const together = boxOf(copied).foot
  // A connector that crosses no part of what the copies take together crosses none of them.
  const onALine = (by: Vec2): boolean => {
    const near = lines.filter((line) => crosses(line, moved(together, by)))
    return copied.some((original) => near.some((line) => crosses(line, moved(original.foot, by))))
  }
  return [...places.filter((by) => !onALine(by)), ...places.filter(onALine)]
}

/**
 * How far from its original the copy of a block is laid, or null where the drawing is packed all round it.
 *
 * @param copied what is copied, as it stands: one shape or more
 * @param others every other shape that is in a copy's way
 * @param zones the zones a copy may not lie across
 * @param lines the connectors a copy keeps off where it can
 */
export function placeBeside(copied: readonly Standing[], others: readonly Standing[], zones: readonly ZoneThere[] = [], lines: readonly Line[] = []): Vec2 | null {
  const block = boxOf(copied)
  const gap = { x: gapAlong(block, others, 'x'), z: gapAlong(block, others, 'z') }
  const { sides, corners } = placesAtTheGap(block, gap)
  const atItsGap = (places: readonly Vec2[]): Vec2[] => places.filter((by) => keepsItsGaps(copied, others, by, gap))
  const fitted = SIDES.flatMap((side) => fitsOn(block, side, others, zones))
  const steps = [atItsGap(sides), fitted, atItsGap(corners)].map((places) => {
    const free = places.filter((by) => onNothing(copied, others, by))
    return offLinesFirst(free, copied, lines)
  })
  // Where its original stands first: in its zone while that has a place, however late in the order.
  for (const stays of [true, false]) {
    for (const places of steps) {
      const place = places.find((by) => keepsToZones(copied, by, zones, stays))
      if (place) return place
    }
  }
  return null
}

/** A place past what stands at one side: how far the copies are moved, and the clear space that leaves to what is copied. */
interface Beyond {
  by: Vec2
  clear: number
}

/** Told, for each place that a search past what stands tries, how many rooms it holds against that place. */
export type RoomsHeld = (rooms: number) => void

/** Rooms in the order in which they begin along an axis; `ends[at]` is how far the rooms up to that one reach. */
interface RoomsAlong {
  rooms: Rect2[]
  ends: number[]
}

function inOrderAlong(rooms: readonly Rect2[], axis: Axis): RoomsAlong {
  const inOrder = [...rooms].sort((one, other) => lo(one, axis) - lo(other, axis))
  let reach = -Infinity
  return { rooms: inOrder, ends: inOrder.map((room) => (reach = Math.max(reach, hi(room, axis)))) }
}

/**
 * The rooms that can come within `CLEARANCE` of the box along the axis: all but those that begin past it and
 * those that end short of it together with every room before them. The two halves of `shares` choose them, so
 * a room that it would find is never left out.
 */
function inReachOf(box: Rect2, { rooms, ends }: RoomsAlong, axis: Axis): Rect2[] {
  const beginsBefore = (room: Rect2): boolean => hi(box, axis) + CLEARANCE > lo(room, axis) + EPSILON
  let past = rooms.length
  for (let from = 0; from < past; ) {
    const middle = (from + past) >> 1
    if (beginsBefore(rooms[middle])) from = middle + 1
    else past = middle
  }
  const inReach: Rect2[] = []
  for (let at = past - 1; at >= 0 && lo(box, axis) - CLEARANCE < ends[at] - EPSILON; at--) inReach.push(rooms[at])
  return inReach
}

/** What a search past what stands is asked: the copies, what is in their way, and the rooms of both in order along an axis. */
interface Sought {
  copied: readonly Standing[]
  others: readonly Standing[]
  zones: readonly ZoneThere[]
  along: (axis: Axis) => RoomsAlong
  anywhere?: (by: Vec2) => boolean
  held?: RoomsHeld
}

/** `onNothing` for a search past what stands: the place is held against the rooms that can reach it along the axis alone. */
function onNothingInReach({ copied, along, held }: Sought, block: Standing, axis: Axis, by: Vec2): boolean {
  const together = moved(block.room, by)
  const inReach = inReachOf(together, along(axis), axis)
  held?.(inReach.length)
  const near = inReach.filter((room) => !apart(together, room, CLEARANCE))
  return copied.every((original) => near.every((room) => apart(moved(original.room, by), room, CLEARANCE)))
}

/**
 * How far the block is moved on one side to stand just past each thing in its row or column there: `CLEARANCE`
 * past the far end of a shape, of a name or of a zone's edge, or at the near end of the room inside a zone.
 */
function stopsPast(block: Standing, side: Side, others: readonly Standing[], zones: readonly ZoneThere[]): number[] {
  const inItsWay = (box: Rect2): boolean => shares(box, block.room, across(side.axis), CLEARANCE)
  const rooms = others.map((other) => other.room).filter(inItsWay)
  const there = zones.filter((zone) => inItsWay(zone.edge))
  return [
    ...[...rooms, ...there.map((zone) => zone.edge)].map((box) => front(box, side) + CLEARANCE - back(block.room, side)),
    ...there.map((zone) => back(zone.inside, side) - back(block.room, side)),
  ]
}

/**
 * The nearest place on one side that is just past something, within `BEYOND_REACH` and past one shape at the
 * most: on no shape, on no name and across no zone's edge. With `stays`, where the zones hold the originals.
 * With `anywhere`, past as many shapes and as far as it takes, at a place that `anywhere` lets a copy stand at.
 */
function nearestBeyond(side: Side, stays: boolean, sought: Sought): Beyond | undefined {
  const { copied, others, zones, anywhere } = sought
  const block = boxOf(copied)
  const length = lengthOf(block.room, side.axis)
  const walls = ahead(
    block,
    side,
    others.map((other) => other.room),
  )
  // Each distance once: shapes that lie on each other end at the same place, and a place is tried once.
  return [...new Set(stopsPast(block, side, others, zones))]
    .map((far) => ({ by: toward(side, far), clear: far - length }))
    .filter(({ clear }) => clear >= CLEARANCE - EPSILON)
    .filter(({ by, clear }) => (anywhere ? anywhere(by) : clear <= BEYOND_REACH + EPSILON && walls.filter((wall) => wall < clear - EPSILON).length <= 1))
    .sort((one, other) => one.clear - other.clear)
    .find(({ by }) => onNothingInReach(sought, block, side.axis, by) && keepsToZones(copied, by, zones, stays))
}

/**
 * How far from its original the copy of a block is laid where it has no place beside it (`placeBeside`): just
 * past the nearest thing in its way, level with it or in line with it; or null where that is out of reach.
 *
 * Of the four sides the nearest wins, and their order breaks a tie: a copy that took the first side in that
 * order would walk along a row to its end. As beside its original, a place where the zones hold the copy as
 * they hold its original comes before one where they do not.
 *
 * @param copied what is copied, as it stands: one shape or more
 * @param others every other shape that is in a copy's way
 * @param zones the zones a copy may not lie across
 * @param anywhere given, the copy goes past as many shapes as it takes, however far: to the nearest free place of
 *   its row or of its column at which `anywhere` lets it stand. `others` are then the shapes of that row and column.
 * @param held given, it is told how many rooms each place that is tried is held against
 */
export function placeBeyond(copied: readonly Standing[], others: readonly Standing[], zones: readonly ZoneThere[] = [], anywhere?: (by: Vec2) => boolean, held?: RoomsHeld): Vec2 | null {
  // A place is held against the rooms that can reach it alone: they are put in order once along each axis.
  const rooms = [...copied, ...others].map((there) => there.room)
  const lines: Partial<Record<Axis, RoomsAlong>> = {}
  const along = (axis: Axis): RoomsAlong => (lines[axis] ??= inOrderAlong(rooms, axis))
  const sought: Sought = { copied, others, zones, along, anywhere, held }
  for (const stays of [true, false]) {
    const places = SIDES.flatMap((side) => nearestBeyond(side, stays, sought) ?? [])
    const nearest = places.reduce<Beyond | null>((best, place) => (best === null || place.clear < best.clear - EPSILON ? place : best), null)
    if (nearest) return nearest.by
  }
  return null
}

/** A search for a place past what stands at the sides of what is copied, as `placeBeyond` answers it. */
export type SearchBeyond = (copied: readonly Standing[], others: readonly Standing[], zones?: readonly ZoneThere[], anywhere?: (by: Vec2) => boolean) => Vec2 | null

function standing(node: NodeItem): Standing {
  return { foot: footprintBounds(node), room: roomOf(node) }
}

/** True where one of `nodes`, as it stands, lies on one of `shapes` or on its name. */
export function liesOn(nodes: readonly NodeItem[], shapes: readonly NodeItem[]): boolean {
  return !liesFree(nodes.map(standing), shapes.map(standing))
}

/**
 * Says of a zone whether it is home to `nodes`: whether every one of them stands in it, or in a zone that stands
 * in it. With no shape every zone is.
 *
 * The zone above a shape is asked once and remembered for this one call by the shape itself, never by its id: a
 * pasted copy wears the id of its original and stands at another place.
 */
export function homeTo(doc: DiagramContent, nodes: readonly NodeItem[]): (zone: NodeItem) => boolean {
  const [first, ...rest] = nodes
  if (!first) return () => true
  const above = new Map<NodeItem, NodeItem | null>()
  const zoneAbove = (node: NodeItem): NodeItem | null => {
    let zone = above.get(node)
    if (zone === undefined) {
      zone = zoneOfNode(doc, node)
      above.set(node, zone)
    }
    return zone
  }
  // The zones round the first shape, the smallest first: the one that holds its centre, the one that holds that
  // zone, and so on. Every further shape keeps of them the first that its own way up meets and those above it:
  // the list only shrinks, and a way up ends where it meets the list.
  const round: ID[] = []
  for (let zone = zoneAbove(first); zone; zone = zoneAbove(zone)) round.push(zone.id)
  const placeOf = new Map(round.map((id, at) => [id, at]))
  let from = 0
  for (const node of rest) {
    if (from === round.length) break
    let meets = round.length
    for (let zone = zoneAbove(node); zone && meets === round.length; zone = zoneAbove(zone)) meets = placeOf.get(zone.id) ?? round.length
    from = Math.max(from, meets)
  }
  const homes = new Set(round.slice(from))
  return (zone) => homes.has(zone.id)
}

function zoneThere(zone: NodeItem, home: boolean): ZoneThere {
  const edge = footprintBounds(zone)
  // Its title is written in its north-west corner: a copy stands under that line.
  const { fontSize } = zone.style
  const title = zone.label.trim() === '' ? 0 : zoneTitle({ width: zone.size.width, fontSize }).north + fontSize * LINE_HEIGHT
  const inside = { minX: edge.minX + CLEARANCE, maxX: edge.maxX - CLEARANCE, minZ: edge.minZ + title + CLEARANCE, maxZ: edge.maxZ - CLEARANCE }
  return { edge, inside, home }
}

/** The connectors between the shapes given, each as the straight line a copy meets. */
function linesBetween(doc: DiagramContent, shapes: ReadonlyMap<ID, NodeItem>): Line[] {
  return Object.values(doc.edges).flatMap((edge) => {
    const from = shapes.get(edge.source.nodeId)
    const to = shapes.get(edge.target.nodeId)
    return from && to ? [{ from: from.position, to: to.position }] : []
  })
}

/**
 * The stretch of the drawing in which a copy of `copied` can be laid and can meet anything: the room of what is
 * copied and of the zones that hold it (a copy may stand just past such a zone), grown on every side by the
 * length of what is copied and by how far a copy looks (`SIGHT`).
 */
function stretchOf(copied: readonly Standing[], homes: readonly NodeItem[]): Rect2 {
  const block = boxOf(copied).room
  const held = homes.reduce((box, zone) => rectUnion(box, footprintBounds(zone)), block)
  const x = lengthOf(block, 'x') + SIGHT
  const z = lengthOf(block, 'z') + SIGHT
  return { minX: held.minX - x, maxX: held.maxX + x, minZ: held.minZ - z, maxZ: held.maxZ + z }
}

/** True where the shape may reach into the stretch: by a bound that measures no name (`roomReach`). */
function reachesInto(stretch: Rect2, node: NodeItem): boolean {
  const reach = roomReach(node)
  const { x, z } = node.position
  return x + reach > stretch.minX && x - reach < stretch.maxX && z + reach > stretch.minZ && z - reach < stretch.maxZ
}

/**
 * True where the shape may reach into the row or the column of the box, however far along it: there a copy laid
 * level with the box or in line with it can meet it. By a bound that measures no name (`roomReach`).
 */
function mayStandInLine(box: Rect2, node: NodeItem): boolean {
  const reach = roomReach(node)
  const { x, z } = node.position
  // A name is written under its shape: over its middle a shape that is not turned ends where its footprint ends.
  const over = node.rotation === 0 ? node.size.depth / 2 : reach
  const inRow = z + reach > box.minZ - CLEARANCE && z - over < box.maxZ + CLEARANCE
  return inRow || (x + reach > box.minX - CLEARANCE && x - reach < box.maxX + CLEARANCE)
}

/** True where the line may cross the stretch: its two ends are not both on one side of it. */
function runsThrough(stretch: Rect2, line: Line): boolean {
  return (
    Math.max(line.from.x, line.to.x) > stretch.minX &&
    Math.min(line.from.x, line.to.x) < stretch.maxX &&
    Math.max(line.from.z, line.to.z) > stretch.minZ &&
    Math.min(line.from.z, line.to.z) < stretch.maxZ
  )
}

/** A place that copies are asked to stand at: they stand there where they lie there on nothing. */
export interface Asked {
  /** The shapes that turn the copies aside there. Not given: every shape that is in their way. */
  turns?: (other: NodeItem) => boolean
}

/**
 * How far the copies of `nodes` are moved from their originals in the diagram `doc`, as it stands. `inSight` is
 * every other shape in sight of whoever copies. A zone is a backdrop: it is in the way of a zone alone, and not
 * of one that stands in it; a shape is in the way of a shape.
 *
 * With `asked`, `nodes` are copies laid at a place that was asked for, and `inSight` is every shape in sight.
 * They are moved by nothing where they lie there on nothing, and else beside that place. A shape that wears the
 * id of a copy and stands exactly where the copy is asked for is its original: the copy is laid beside it as
 * Duplicate lays it.
 *
 * Only what stands near is asked for its room: a copy of a few shapes costs what stands round them, and of the
 * rest of a large drawing one look at each shape and connector. Where the drawing is packed so that the copy
 * goes to the end of its row or column, the shapes of that row and column are asked too, each once.
 *
 * @param beyond the search for a place past what stands, where the copies have no place beside: `placeBeyond`
 */
export function copyOffsetAmong(doc: DiagramContent, nodes: readonly NodeItem[], inSight: readonly NodeItem[], asked?: Asked, beyond: SearchBeyond = placeBeyond): Vec2 {
  const stands = new Map<ID, NodeItem>(nodes.map((node) => [node.id, node]))
  const copies = new Map(stands)
  const isOriginal = (other: NodeItem): boolean => {
    const copy = copies.get(other.id)
    return asked !== undefined && copy !== undefined && copy.position.x === other.position.x && copy.position.z === other.position.z
  }
  const there = asked ? inSight.filter((other) => !isOriginal(other)) : inSight
  const isHome = homeTo(doc, nodes)
  const zonesCopied = nodes.some((node) => node.kind === 'zone')
  const shapesCopied = nodes.some((node) => node.kind !== 'zone')
  const inTheWay = (other: NodeItem): boolean => (other.kind === 'zone' ? zonesCopied && !isHome(other) : shapesCopied)
  for (const node of there) stands.set(node.id, node)
  const rooms = new Map<NodeItem, Standing>()
  const standingOf = (node: NodeItem): Standing => {
    const known = rooms.get(node) ?? standing(node)
    rooms.set(node, known)
    return known
  }
  const copied = nodes.map(standing)
  const stretch = stretchOf(copied, there.filter((node) => node.kind === 'zone' && isHome(node)))
  const near = there.filter((node) => reachesInto(stretch, node))
  // A zone lies under connectors as it lies under shapes: only the copy of a shape keeps off them.
  const lines = zonesCopied ? [] : linesBetween(doc, stands).filter((line) => runsThrough(stretch, line))
  const zones = near.filter((node) => node.kind === 'zone').map((zone) => zoneThere(zone, isHome(zone)))
  const others = near.filter(inTheWay).map(standingOf)
  if (asked && there.length === inSight.length) {
    const turning = asked.turns ? there.filter(asked.turns).filter(inTheWay).map(standingOf) : others
    if (liesFree(copied, turning)) return { x: 0, z: 0 }
  }
  const beside = placeBeside(copied, others, zones, lines) ?? beyond(copied, others, zones)
  if (beside) return beside
  const block = boxOf(copied).room
  const inLine = there.filter((node) => mayStandInLine(block, node))
  const inWorld = (by: Vec2): boolean => nodes.every(({ position }) => Math.abs(position.x + by.x) <= WORLD && Math.abs(position.z + by.z) <= WORLD)
  const zonesInLine = inLine.filter((node) => node.kind === 'zone').map((zone) => zoneThere(zone, isHome(zone)))
  // The place past the last thing of a row is free. Only a row and a column that both run from end to end of what
  // a position may be leave none: the copy then lies on what stands at its right, and not on its original.
  return beyond(copied, inLine.filter(inTheWay).map(standingOf), zonesInLine, inWorld) ?? toward(RIGHT, lengthOf(block, 'x') + COPY_GAP)
}
