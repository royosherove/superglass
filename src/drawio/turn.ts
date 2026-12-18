import { conceptById, KINDS } from '../model/defaults'
import { DRAWIO_LIMITS } from './limits'
import type { Shape } from './shapes'
import { readSoftly, signOf } from './threat'
import type { Sign } from './threat'

interface Sides {
  width: number
  depth: number
}

const across = ({ width, depth }: Sides): Sides => ({ width: depth, depth: width })

const FULL_TURN = 360

/** A turn of so many degrees lays a shape across the way it lay. */
const laysAcross = (degrees: number): boolean => degrees % 180 !== 0

/**
 * A shape that the app draws level whatever its file turns it by: free text, whose words the stage keeps level, and
 * a shape of the catalogue whose picture is not turned. A sure sign of a threat model is turned with its drawing,
 * and a plain shape that was read as one of the pack as the plain shape is.
 */
const staysLevel = ({ kind, concept }: Shape): boolean => kind === 'text' || (concept !== undefined && !signOf(concept) && !readSoftly(concept))

/** A shape whose style turns it by `rotation` and which is drawn level: counted, as a look that is not carried. */
export const turnUnseen = (shape: Shape): boolean => staysLevel(shape) && shape.cell.style.rotated !== 0

/** Sides are kept to the hundredth, as a diagram stores them. */
const kept = (side: number): number => Math.max(DRAWIO_LIMITS.leastSide, Math.round(side * 100) / 100)

/**
 * THE SIDES OF A SURE SIGN. The stage fits the drawing of a shape of the pack into its sides by one scale and never
 * stretches it, so a boundary line in the tall thin box of a file would be drawn a third as long. The side that
 * says how long the sign is stays as the file says it, and the other has the proportions of the pack's drawing.
 */
function sidesOfSign({ id, long }: Sign, box: Sides): Sides {
  const concept = conceptById(id)
  if (!long || !concept) return box
  // The sides that the catalogue makes one of: the pack's own where its file says them, else those of its kind.
  const drawn = { ...KINDS[concept.kind].size, ...concept.size }
  return long === 'depth' ? { width: kept((box.depth * drawn.width) / drawn.depth), depth: box.depth } : { width: box.width, depth: kept((box.width * drawn.depth) / drawn.width) }
}

/**
 * THE SIDES AND THE ROTATION OF A SHAPE AS ITS FILE TURNS IT. The box of a file is that of the shape before
 * `rotation` turns it and after `direction` did: a shape that points north or south has its sides the other way
 * round and stands, turned, in the same place. A zone stays square to its layer, since a turned zone looks the
 * same and is no longer cut or filled along its sides: it has the sides that `rotation` leaves it on the page. A
 * sure sign of a threat model is turned from the way that its file draws what the pack draws with no turn, and has
 * the sides that `sidesOfSign` says.
 */
export function standingOf(shape: Shape): { size: Sides; rotation: number } {
  const { rotated, pointing } = shape.cell.style
  const box: Sides = { width: shape.width, depth: shape.depth }
  if (staysLevel(shape)) return { size: box, rotation: 0 }
  if (shape.kind === 'zone') return { size: laysAcross(rotated) ? across(box) : box, rotation: 0 }
  const sign = signOf(shape.concept)
  const turned = (pointing + FULL_TURN - (sign?.stands ?? 0)) % FULL_TURN
  const lying = laysAcross(turned) ? across(box) : box
  return { size: sign ? sidesOfSign(sign, lying) : lying, rotation: (rotated + turned) % FULL_TURN }
}
