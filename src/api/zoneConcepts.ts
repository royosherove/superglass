import type { ShapeKind } from '../model/types'

/**
 * A concept whose own kind is "zone" is drawn as a zone in every shape theme: a region that holds other shapes,
 * never a picture. This file answers which concepts those are and holds what every answer says of them, so that
 * the catalogue an agent reads, the table of a terminal and the answer of addShape say the same thing.
 */

/** True for a concept that is drawn as a zone. */
export function isDrawnAsZone(concept: { kind: ShapeKind }): boolean {
  return concept.kind === 'zone'
}

/** The word a catalogue says after the id of a concept: "picture" where the shape theme draws one, else its kind. */
export function drawnAs(concept: { kind: ShapeKind; picture: boolean }): string {
  return concept.picture ? 'picture' : concept.kind
}

type Pictured = { picture: boolean; sign: boolean }

/** What a row says of a picture that `style.markColor` has nothing to colour on, and "" of any other concept. */
export function noSign(concept: Pictured): string {
  return concept.picture && !concept.sign ? 'no sign' : ''
}

/** The line under rows that say it: the field that colours such a picture. None where no row says it. */
export const noSignMeans = (concepts: readonly Pictured[]): string[] =>
  concepts.some((concept) => noSign(concept) !== '') ? ['"no sign": "style.markColor" has nothing to colour on that picture. "fill" colours it.'] : []

/** The id of a concept as an overview lists it, where no line says what each concept is: "sandbox (zone)". */
export function idInOverview(concept: { id: string; kind: ShapeKind }): string {
  return isDrawnAsZone(concept) ? `${concept.id} (zone)` : concept.id
}

const A_ZONE = 'drawn as a zone, a region that holds other shapes'
const plainBy = (field: string, example: string): string => `${field}, such as ${example}, draws it as a plain shape`

/** What the mark of `idInOverview` means, said once in the head of an overview. */
export const ZONE_MARK_MEANS = `An id marked (zone) is ${A_ZONE}; ${plainBy('"kind" beside the concept', '"roundedBox"')}.`

/** The same for the table of a terminal, whose column SHAPE says zone. */
export const ZONE_COLUMN_MEANS = `SHAPE zone: the concept is ${A_ZONE}; ${plainBy('--kind beside --concept', '--kind roundedBox')}.`

/** What the answer of addShape says of a shape that a concept alone made a zone. */
export const DREW_A_ZONE = `${A_ZONE}; ${plainBy('"kind"', '"roundedBox"')}`
