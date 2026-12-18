import type { Shape } from './shapes'

interface Sides {
  width: number
  depth: number
}

const across = ({ width, depth }: Sides): Sides => ({ width: depth, depth: width })

/** A turn of so many degrees lays a shape across the way it lay. */
const laysAcross = (degrees: number): boolean => degrees % 180 !== 0

/**
 * A shape that the app draws level whatever its file turns it by: free text, whose words the stage keeps level, and
 * a shape of the catalogue, whose picture is not turned.
 */
const staysLevel = ({ kind, concept }: Shape): boolean => kind === 'text' || concept !== undefined

/** A shape whose style turns it by `rotation` and which is drawn level: counted, as a look that is not carried. */
export const turnUnseen = (shape: Shape): boolean => staysLevel(shape) && shape.cell.style.rotated !== 0

/**
 * THE SIDES AND THE ROTATION OF A SHAPE AS ITS FILE TURNS IT. The box of a file is that of the shape before
 * `rotation` turns it and after `direction` did: a shape that points north or south has its sides the other way
 * round and stands, turned, in the same place. A zone stays square to its layer, since a turned zone looks the
 * same and is no longer cut or filled along its sides: it has the sides that `rotation` leaves it on the page.
 */
export function standingOf(shape: Shape): { size: Sides; rotation: number } {
  const { rotated, pointing } = shape.cell.style
  const box: Sides = { width: shape.width, depth: shape.depth }
  if (staysLevel(shape)) return { size: box, rotation: 0 }
  if (shape.kind === 'zone') return { size: laysAcross(rotated) ? across(box) : box, rotation: 0 }
  return { size: laysAcross(pointing) ? across(box) : box, rotation: (rotated + pointing) % 360 }
}
