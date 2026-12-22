import { isDotsAlone, partOfAddress } from '../src/api/addressPart'
import { LONGEST_FOUND_ID, show, wellFormed } from '../src/api/fields'
import { CliError, EXIT } from './errors'

/**
 * Whether a text can be the id of a diagram: no longer than an id that finds one, well formed, since no
 * address can be written with half of a pair of surrogates that stands alone, and more than dots.
 */
const canBeAnId = (written: string): boolean => written.length <= LONGEST_FOUND_ID && wellFormed(written) === written && !isDotsAlone(written)

/** What is said of a text that can be the id of no diagram: the text short, in quotes and on one line, and what an id looks like. */
export const notAnIdSaid = (written: string): string =>
  `${show(written)} cannot be the id of a diagram: an id is well-formed text of ${LONGEST_FOUND_ID} characters at the most, such as "checkout-flow".`

/** @throws CliError `notAnIdSaid` for a text that can be the id of no diagram */
export function refuseNoId(written: string): void {
  if (!canBeAnId(written)) throw new CliError(notAnIdSaid(written), EXIT.notFound)
}

/**
 * An id as the part of an address that names its diagram.
 *
 * @throws CliError `notAnIdSaid` for a text of dots alone and for no text at all, which would be no part
 */
export function idAsPart(id: string): string {
  // No text at all is refused here and not as a name: a tool may be given it where it names no diagram.
  const part = partOfAddress(id)
  if (part === undefined) throw new CliError(notAnIdSaid(id), EXIT.notFound)
  return part
}
