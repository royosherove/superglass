import type { DiagramBuilder } from '../builder'
import type { Explained } from '../explain'
import { CAST } from './cast'
import type { ContainerKey } from './cast'
import { INSIDES } from './insides'

/**
 * What the containers of the bike share open, for a drawing that stands them on its main diagram. The diagrams
 * inside are rows of the one list, so a container opens the same diagram in every drawing of the bike share.
 */

/** The rows that a container opens. */
const ROWS = INSIDES.filter((row) => row.opens.every((shape) => Object.hasOwn(CAST, shape)))

/** The sentence that ends the explanation of each container: what a person sees inside it. */
export const SEEN_INSIDE = Object.fromEntries(ROWS.flatMap((row) => row.opens.map((shape) => [shape, row.opensWith]))) as Readonly<Record<ContainerKey, string>>

/**
 * Draws each diagram that a container opens and makes the container open it. Gives what a person reads of the
 * shapes inside: the drawing lays it once it is built.
 */
export function openContainers(d: DiagramBuilder): Explained[] {
  for (const row of ROWS) {
    row.add(d.diagram(row.key, row.name))
    d.explode(row.opens, row.key)
  }
  return ROWS.flatMap((row) => row.explained.map((one): Explained => ({ ...one, in: row.key })))
}
