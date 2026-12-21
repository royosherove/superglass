import type { Drawn } from '../laid'
import { laidSize } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import type { Placed, PlacedShape } from '../placed/document'
import { DOT_LIMITS } from './limits'
import type { NodeLook } from './looks'

/** Where the file puts the middle of a node, and each side that it says, in units of the drawing. Null: the file says no such side that reads. */
export interface Stand {
  x: number
  z: number
  width: number | null
  depth: number | null
}

/** A number as a DOT file writes it: digits with a point among them, a sign before them and an exponent after them. */
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** The number that a few signs of the file write, `times` over. Null: they write none, more signs than a number is read from, or a number that is not finite then. */
function numberOf(signs: string, times: number): number | null {
  const written = signs.trim()
  if (written.length > DOT_LIMITS.numberSigns || !NUMBER.test(written)) return null
  const value = Number(written) * times
  // Nought has no sign in a diagram.
  return Number.isFinite(value) ? value + 0 : null
}

/**
 * Where a `pos` puts the middle of its node: two numbers with a comma between them, in points, y upward. A mark of
 * exclamation and a third number after them are read past. Null: it does not read.
 */
function placeOf(pos: string): Pick<Stand, 'x' | 'z'> | null {
  const comma = pos.indexOf(',')
  if (comma < 0) return null
  const after = pos.slice(comma + 1)
  const ends = after.search(/[,!]/)
  const x = numberOf(pos.slice(0, comma), DOT_LIMITS.unitsAPoint)
  const y = numberOf(ends < 0 ? after : after.slice(0, ends), DOT_LIMITS.unitsAPoint)
  return x === null || y === null ? null : { x, z: 0 - y }
}

/** A side that the file says in inches. Null: it says none that reads, or one that a shape cannot have. */
function sideOf(inches: string | undefined): number | null {
  const side = inches === undefined ? null : numberOf(inches, DOT_LIMITS.pointsAnInch * DOT_LIMITS.unitsAPoint)
  return side !== null && side >= IMPORT_LIMITS.leastSide && side <= IMPORT_LIMITS.mostSide ? side : null
}

/** Where a node stands and how large it is, as its file says. Null: the file says no place of it that reads. */
export function standOf(look: Pick<NodeLook, 'pos' | 'width' | 'height'>): Stand | null {
  const place = look.pos === undefined ? null : placeOf(look.pos)
  return place && { ...place, width: sideOf(look.width), depth: sideOf(look.height) }
}

/**
 * The drawing as its file places it: every shape with its middle where the file puts it, at the sides that the
 * file says and, for a side that it does not say, at the one of a drawing that is laid out here. No shape is a
 * zone, the connectors run between the same shapes, and the whole is moved round its middle. `stands`: where
 * each shape of the drawing stands. Null: the drawing holds a zone, or a shape with no place: no drawing is half
 * placed.
 */
export function placedOf(drawn: Drawn, stands: ReadonlyArray<Stand | null>): Placed | null {
  if (drawn.zones.length > 0) return null
  const shapes: PlacedShape[] = []
  for (const [at, { kind, label }] of drawn.shapes.entries()) {
    const stand = stands[at]
    if (!stand) return null
    const usual = laidSize(kind, label)
    shapes.push({ kind, label, x: stand.x, z: stand.z, width: stand.width ?? usual.width, depth: stand.depth ?? usual.depth, zone: false })
  }
  const shapeOf = (end: Drawn['connectors'][number]['from']): number | null => ('shape' in end ? end.shape : null)
  const connectors = drawn.connectors.map(({ from, to, label, style }) => ({ from: shapeOf(from), to: shapeOf(to), label, style }))
  return { shapes, connectors, centre: true }
}
