import { rectCenter, rectUnion, type Rect2 } from '../../model/geometry'
import type { Drawn } from '../laid'
import { laidSize } from '../laid/sizes'
import { IMPORT_LIMITS } from '../limits'
import type { Placed, PlacedShape } from '../placed/document'
import { DOT_LIMITS } from './limits'
import type { NodeLook } from './looks'

/**
 * Where the file puts the middle of a node, and each side that it says, in units of the drawing. Null: the file
 * says no such side that reads. `unkept`: the file says a side of the node, and that side is not kept.
 */
export interface Stand {
  x: number
  z: number
  width: number | null
  depth: number | null
  unkept: boolean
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

/** True for a side that a shape can have. */
const fits = (side: number): boolean => side >= IMPORT_LIMITS.leastSide && side <= IMPORT_LIMITS.mostSide

/** A side that the file says in inches. Null: it says none that reads, or one that a shape cannot have. */
function sideOf(inches: string | undefined): number | null {
  const side = inches === undefined ? null : numberOf(inches, DOT_LIMITS.pointsAnInch * DOT_LIMITS.unitsAPoint)
  return side !== null && fits(side) ? side : null
}

/**
 * The box that a `bb` gives a cluster: four numbers with commas between them, the lower left corner and then the
 * upper right, in points, y upward. Null: it says none, fewer or more numbers than four, a number that does not
 * read, an upper right that lies neither above nor to the right of the lower left, or a side that a shape cannot
 * have.
 */
function boxOf(bb: string | undefined): Pick<PlacedShape, 'x' | 'z' | 'width' | 'depth'> | null {
  const corners = bb?.split(',').map((signs) => numberOf(signs, DOT_LIMITS.unitsAPoint)) ?? []
  if (corners.length !== 4) return null
  const [left, low, right, high] = corners
  if (left === null || low === null || right === null || high === null) return null
  const width = right - left
  const depth = high - low
  // From a corner and half a side: the sum of two corners that read may be no number.
  return fits(width) && fits(depth) ? { x: left + width / 2, z: 0 - (low + depth / 2), width, depth } : null
}

/** Where a node stands and how large it is, as its file says. Null: the file says no place of it that reads. */
export function standOf(look: Pick<NodeLook, 'pos' | 'width' | 'height'>): Stand | null {
  const place = look.pos === undefined ? null : placeOf(look.pos)
  if (!place) return null
  const [width, depth] = [sideOf(look.width), sideOf(look.height)]
  const unkept = (look.width !== undefined && width === null) || (look.height !== undefined && depth === null)
  return { ...place, width, depth, unkept }
}

/** True where two stands say the same: one middle and the same sides. A side that is not said, or is said and not kept, is the same as another such. */
const sameStand = (one: Stand, other: Stand): boolean => one.x === other.x && one.z === other.z && one.width === other.width && one.depth === other.depth

/**
 * True where every thing stands inside the bounds of a drawing once the whole is moved round the middle of its
 * outline, reckoned as a placed drawing is moved (../placed/document.ts): a middle that would lie past the bound
 * there, or that is no number, would be held at the bound, away from where its file puts it.
 */
function standsWithin(shapes: readonly PlacedShape[]): boolean {
  let outline: Rect2 | null = null
  for (const { x, z, width, depth } of shapes) outline = rectUnion(outline, { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 })
  if (!outline) return true
  const middle = rectCenter(outline)
  const within = (at: number): boolean => Math.abs(at) <= IMPORT_LIMITS.place
  return shapes.every(({ x, z }) => within(x - middle.x) && within(z - middle.z))
}

/**
 * A drawing as its file places it. `stands`: whether it can stand so; one that cannot is laid out here where that
 * can be done. `unkept`: how many of its shapes say a side that is not kept, and have the usual one.
 */
export interface Written {
  placed: Placed
  stands: boolean
  unkept: number
}

/**
 * The drawing as its file places it: every shape with its middle where the file puts it, at the sides that the
 * file says and, for a side that it does not say, at the one of a drawing that is laid out here. A zone of the
 * drawing whose cluster says a box that reads stands at that box, under its label; any other zone is not in it,
 * and no shape is a zone by what lies on it. The connectors run between the same shapes, and the whole is moved
 * round its middle. `stands`: where each shape of the drawing stands. `boxes`: what the cluster of each zone says
 * as its box. Null: the drawing holds no shape, or a shape with no place: no drawing is half placed, and no box
 * is read then. It does not stand where two or more shapes all say one stand, which would lay them on one spot,
 * and where it cannot stand inside the bounds as its file places it.
 */
export function placedOf(drawn: Drawn, stands: ReadonlyArray<Stand | null>, boxes: ReadonlyArray<string | undefined>): Written | null {
  if (drawn.shapes.length === 0) return null
  const shapes: PlacedShape[] = []
  let onOneStand = drawn.shapes.length > 1
  let unkept = 0
  for (const [at, { kind, label }] of drawn.shapes.entries()) {
    const stand = stands[at]
    const first = stands[0]
    if (!stand || !first) return null
    onOneStand &&= sameStand(stand, first)
    if (stand.unkept) unkept++
    const usual = laidSize(kind, label)
    shapes.push({ kind, label, x: stand.x, z: stand.z, width: stand.width ?? usual.width, depth: stand.depth ?? usual.depth, zone: false })
  }
  // After the shapes, so that every end of a connector keeps its number.
  for (const [at, { label }] of drawn.zones.entries()) {
    const box = boxOf(boxes[at])
    if (box) shapes.push({ kind: 'box', label, ...box, zone: true })
  }
  const shapeOf = (end: Drawn['connectors'][number]['from']): number | null => ('shape' in end ? end.shape : null)
  const connectors = drawn.connectors.map(({ from, to, label, style }) => ({ from: shapeOf(from), to: shapeOf(to), label, style }))
  return { placed: { shapes, connectors, centre: true }, stands: !onOneStand && standsWithin(shapes), unkept }
}
