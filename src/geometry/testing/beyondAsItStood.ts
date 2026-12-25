import type { Rect2 } from '../../model/geometry'
import type { Vec2 } from '../../model/types'
import type { SearchBeyond, Standing, ZoneThere } from '../copyBeside'

/**
 * The search for a place past what stands (`placeBeyond` of ../copyBeside.ts) as it stood while every place was
 * held against every room of the row and the column. The rows hand it to `copyOffsetAmong` and hold the search
 * of today to its places. It is kept to the letter and reads no rule from outside: the clear space is handed in.
 */

const BEYOND_REACH = 320
const EPSILON = 1e-6

type Axis = 'x' | 'z'

interface Side {
  axis: Axis
  sign: 1 | -1
}

const RIGHT: Side = { axis: 'x', sign: 1 }
const UNDER: Side = { axis: 'z', sign: 1 }
const OVER: Side = { axis: 'z', sign: -1 }
const LEFT: Side = { axis: 'x', sign: -1 }
const SIDES = [RIGHT, UNDER, OVER, LEFT]

const lo = (rect: Rect2, axis: Axis): number => (axis === 'x' ? rect.minX : rect.minZ)
const hi = (rect: Rect2, axis: Axis): number => (axis === 'x' ? rect.maxX : rect.maxZ)
const across = (axis: Axis): Axis => (axis === 'x' ? 'z' : 'x')
const lengthOf = (rect: Rect2, axis: Axis): number => hi(rect, axis) - lo(rect, axis)
const front = (rect: Rect2, side: Side): number => (side.sign > 0 ? hi(rect, side.axis) : -lo(rect, side.axis))
const back = (rect: Rect2, side: Side): number => (side.sign > 0 ? lo(rect, side.axis) : -hi(rect, side.axis))
const toward = (side: Side, far: number): Vec2 => (side.axis === 'x' ? { x: side.sign * far, z: 0 } : { x: 0, z: side.sign * far })

function rectUnion(a: Rect2, b: Rect2): Rect2 {
  return { minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minZ: Math.min(a.minZ, b.minZ), maxZ: Math.max(a.maxZ, b.maxZ) }
}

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

function shares(a: Rect2, b: Rect2, axis: Axis, air = 0): boolean {
  return lo(a, axis) - air < hi(b, axis) - EPSILON && hi(a, axis) + air > lo(b, axis) + EPSILON
}

function apart(a: Rect2, b: Rect2, air: number): boolean {
  return !shares(a, b, 'x', air) || !shares(a, b, 'z', air)
}

function within(a: Rect2, b: Rect2): boolean {
  return a.minX >= b.minX - EPSILON && a.maxX <= b.maxX + EPSILON && a.minZ >= b.minZ - EPSILON && a.maxZ <= b.maxZ + EPSILON
}

interface Beyond {
  by: Vec2
  clear: number
}

/** The search as it stood, with `clearance` as the clear space that a copy keeps from a shape, a name and a zone's edge. */
export function beyondAsItStood(clearance: number): SearchBeyond {
  const CLEARANCE = clearance

  function onNothing(copied: readonly Standing[], others: readonly Standing[], by: Vec2): boolean {
    const together = moved(boxOf(copied).room, by)
    const near = [...copied, ...others].filter((there) => !apart(together, there.room, CLEARANCE))
    return copied.every((original) => near.every((there) => apart(moved(original.room, by), there.room, CLEARANCE)))
  }

  function keepsToZones(copied: readonly Standing[], by: Vec2, zones: readonly ZoneThere[], stays: boolean): boolean {
    const rooms = copied.map((original) => moved(original.room, by))
    return zones.every((zone) => {
      const inside = rooms.every((room) => within(room, zone.inside))
      const outside = rooms.every((room) => apart(room, zone.edge, CLEARANCE))
      return stays ? (zone.home ? inside : outside) : inside || outside
    })
  }

  function ahead(block: Standing, side: Side, boxes: readonly Rect2[]): number[] {
    return boxes
      .filter((box) => shares(box, block.room, across(side.axis), CLEARANCE))
      .map((box) => back(box, side) - front(block.room, side))
      .filter((far) => far > -EPSILON)
  }

  function stopsPast(block: Standing, side: Side, others: readonly Standing[], zones: readonly ZoneThere[]): number[] {
    const inItsWay = (box: Rect2): boolean => shares(box, block.room, across(side.axis), CLEARANCE)
    const rooms = others.map((other) => other.room).filter(inItsWay)
    const there = zones.filter((zone) => inItsWay(zone.edge))
    return [
      ...[...rooms, ...there.map((zone) => zone.edge)].map((box) => front(box, side) + CLEARANCE - back(block.room, side)),
      ...there.map((zone) => back(zone.inside, side) - back(block.room, side)),
    ]
  }

  function nearestBeyond(side: Side, copied: readonly Standing[], others: readonly Standing[], zones: readonly ZoneThere[], stays: boolean, anywhere?: (by: Vec2) => boolean): Beyond | undefined {
    const block = boxOf(copied)
    const length = lengthOf(block.room, side.axis)
    const walls = ahead(
      block,
      side,
      others.map((other) => other.room),
    )
    return [...new Set(stopsPast(block, side, others, zones))]
      .map((far) => ({ by: toward(side, far), clear: far - length }))
      .filter(({ clear }) => clear >= CLEARANCE - EPSILON)
      .filter(({ by, clear }) => (anywhere ? anywhere(by) : clear <= BEYOND_REACH + EPSILON && walls.filter((wall) => wall < clear - EPSILON).length <= 1))
      .sort((one, other) => one.clear - other.clear)
      .find(({ by }) => onNothing(copied, others, by) && keepsToZones(copied, by, zones, stays))
  }

  return function placeBeyond(copied: readonly Standing[], others: readonly Standing[], zones: readonly ZoneThere[] = [], anywhere?: (by: Vec2) => boolean): Vec2 | null {
    for (const stays of [true, false]) {
      const places = SIDES.flatMap((side) => nearestBeyond(side, copied, others, zones, stays, anywhere) ?? [])
      const nearest = places.reduce<Beyond | null>((best, place) => (best === null || place.clear < best.clear - EPSILON ? place : best), null)
      if (nearest) return nearest.by
    }
    return null
  }
}
