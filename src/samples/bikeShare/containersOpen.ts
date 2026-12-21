import type { DiagramBuilder } from '../builder'
import type { Explained } from '../explain'
import { CAST } from './cast'
import { INSIDES, NODES_INSIDE, openRows } from './insides'

/**
 * What the shapes of the bike share open, for a drawing that stands the containers on its main diagram. The
 * diagrams inside are rows of the one list, so a shape opens the same diagram in every drawing of the bike share.
 */

/** The sentence that ends the explanation of each shape that opens a diagram, a machine too: what a person sees inside it. */
export const SEEN_INSIDE: Readonly<Record<string, string>> = Object.fromEntries([...INSIDES, ...NODES_INSIDE].flatMap((row) => row.opens.map((shape) => [shape, row.opensWith])))

/**
 * Draws each diagram that one of the shapes `drawn` opens and makes the shape open it: a row of the list is built
 * where the drawing holds every shape that the row names. Gives what a person reads of the shapes inside: the
 * drawing lays it once it is built.
 */
export function openInsides(d: DiagramBuilder, drawn: readonly string[]): Explained[] {
  const rows = INSIDES.filter((row) => row.opens.every((shape) => drawn.includes(shape)))
  openRows(d, rows)
  return rows.flatMap((row) => row.explained.map((one): Explained => ({ ...one, in: row.key })))
}

/** The same for a drawing whose only shapes that open one of these diagrams are the containers. */
export const openContainers = (d: DiagramBuilder): Explained[] => openInsides(d, Object.keys(CAST))
