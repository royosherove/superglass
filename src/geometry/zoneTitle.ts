import type { NodeItem } from '../model/types'
import { facedOnStage } from './stageSides'

/** How far a zone's title stands in from the zone's north-west corner, and how far its lines end before the east edge. */
const INSET = 12
/** The space between a sign that stands before the title and the title's first letter. */
const SIGN_GAP = INSET / 2
/** How high a sign before the title stands, in lines of the title. */
const SIGN_LINES = 1.5

/** A zone as its title is laid: how wide it lies, and the size of the title's letters. */
export interface TitledZone {
  width: number
  fontSize: number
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
 * Where the title of a zone begins and how much room its lines have. A sign that stands before the title, in the
 * title's row, moves the title east by its own width and a gap, and the lines have that much less room.
 * Every file that an export writes lays the title by this answer.
 */
export function zoneTitle(zone: TitledZone, signWidth = 0): ZoneTitle {
  const west = INSET + (signWidth > 0 ? signWidth + SIGN_GAP : 0)
  return { west, sign: INSET, north: INSET, east: INSET, width: Math.max(zone.fontSize, zone.width - (west + INSET)) }
}

/** The side of the square sign that stands before a title whose lines are this high: a line and a half. */
export function zoneSignSide(lineHeight: number): number {
  return SIGN_LINES * lineHeight
}

/**
 * The room of one line of a zone's title, in thousandths of the size of its letters: the width its lines wrap
 * at, on the zone as it stands on the stage (turned a quarter, its depth lies where its width lay).
 */
export function titleRowOf(zone: NodeItem): number {
  const south = facedOnStage(zone, 's')
  const width = south === 'e' || south === 'w' ? zone.size.depth : zone.size.width
  const { fontSize } = zone.style
  return Math.floor((zoneTitle({ width, fontSize }).width * 1000) / fontSize)
}
