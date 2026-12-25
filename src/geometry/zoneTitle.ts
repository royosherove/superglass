import type { NodeItem } from '../model/types'
import { cornerRadius } from './outline'
import { facedOnStage } from './stageSides'

/** How far a zone's title stands in from the zone's north-west corner, and how far its lines end before the east edge. */
const INSET = 12
/** The space between a sign that stands before the title and the title's first letter. */
const SIGN_GAP = INSET / 2
/** How high a sign before the title stands, in lines of the title. */
const SIGN_LINES = 1.5
/** The corner that a zone has by itself, at the most: a title that begins `INSET` in lies inside its arc. */
const OWN_CORNER = cornerRadius('zone', Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)

/** A zone as its title is laid: how wide it lies, the size of the title's letters and the corner it draws. */
export interface TitledZone {
  width: number
  fontSize: number
  /** The radius that the zone draws at its corners, at most half its short side. Absent: the title lies as in a zone that says none. */
  radius?: number
}

/** Where the title of a zone lies, counted from the zone's own edges. */
export interface ZoneTitle {
  /** From the west edge to the title's first letter. */
  west: number
  /** From the west edge to a sign that stands before the title: the sign's top is level with the top of the title's first row. */
  sign: number
  /** From the north edge to the top of the title's first row. */
  north: number
  /** From the end of the title's widest line to the east edge, at the least. */
  east: number
  /** The width a line of the title wraps at: never less than the size of one letter. */
  width: number
}

/**
 * How far in from the side of a zone the arc of a round north corner lies, at a depth under the north edge: a
 * whole radius at the edge itself, nothing from a depth of the radius on, and nothing for a radius that is no
 * length. What stands in a row of the zone begins past it, and ends as far before the other side.
 */
export function cornerArcAt(radius: number | undefined, depth: number): number {
  if (radius === undefined || !Number.isFinite(radius) || radius <= 0) return 0
  // A depth that is no number is taken as the edge itself, where the arc lies furthest in.
  const under = Number.isNaN(depth) ? 0 : Math.min(radius, Math.max(0, depth))
  // Across the circle of the corner at that depth: the half chord, never more than the radius.
  return radius - Math.sqrt(under * (2 * radius - under))
}

/**
 * The corner radius that moves the title of a zone: the radius that the zone draws, where it is rounder than
 * the corner that a zone has by itself. Up to that corner the title lies inside the arc as it is, so a zone
 * that says the corner of its kind is laid as the zone that says none.
 */
export function roundForTitle(radius: number | undefined): number | undefined {
  return radius !== undefined && radius > OWN_CORNER ? radius : undefined
}

/** How much rounder than the corner that a zone has by itself the corner is that the zone draws: nothing up to that corner. */
export function rounderThanOwn(radius: number | undefined): number {
  return (roundForTitle(radius) ?? OWN_CORNER) - OWN_CORNER
}

/**
 * Where the title of a zone begins and how much room its lines have. A sign that stands before the title, in the
 * title's row, moves the title east by its own width and a gap, and the lines have that much less room. In a
 * zone with round corners the sign and the title begin past the arc at the top of their row, and the lines end
 * as far before the arc of the east corner. In a zone too narrow for that the arc gives way, down to the inset
 * of a zone with no radius: as far as leaves the sign, its gap and one letter of the title west of the east
 * edge. Every file that an export writes lays the title by this answer.
 */
export function zoneTitle(zone: TitledZone, signWidth = 0): ZoneTitle {
  const before = signWidth > 0 ? signWidth + SIGN_GAP : 0
  const pastArc = INSET + cornerArcAt(roundForTitle(zone.radius), INSET)
  // What the zone leaves west of its sign and the first letter. A width that is no number keeps the whole arc.
  const room = zone.width - before - zone.fontSize
  const edge = room < pastArc ? Math.max(INSET, room) : pastArc
  const west = edge + before
  return { west, sign: edge, north: INSET, east: edge, width: Math.max(zone.fontSize, zone.width - (west + edge)) }
}

/** The side of the square sign that stands before a title whose lines are this high: a line and a half. */
export function zoneSignSide(lineHeight: number): number {
  return SIGN_LINES * lineHeight
}

/**
 * The room of one line of a zone's title, in thousandths of the size of its letters: the width its lines wrap
 * at, on the zone as it stands on the stage (turned a quarter, its depth lies where its width lay). Asked with
 * no radius: the line that is cut by this room keeps the room of a zone with the corners of its kind.
 */
export function titleRowOf(zone: NodeItem): number {
  const south = facedOnStage(zone, 's')
  const width = south === 'e' || south === 'w' ? zone.size.depth : zone.size.width
  const { fontSize } = zone.style
  return Math.floor((zoneTitle({ width, fontSize }).width * 1000) / fontSize)
}
