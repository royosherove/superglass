import { EXPLAIN_LIMITS, linkOf } from '../../../model/explanationRead'
import { ADDRESS_TO_TYPE } from '../../explain/words'

/**
 * The text of the field of an address (./NoteLooksLinkRow.tsx) as the address to lay. What an address is, the
 * one rule says (`linkOf`); here is only what the FIELD takes of a person's typing and pasting.
 */

/**
 * The most characters that the field holds: the longest address, and room for the blanks that a paste brings at
 * its ends. A field that is full may hold a text that was cut, so it is never an address.
 */
export const FIELD_HOLDS = EXPLAIN_LIMITS.address + 252

const BLANKS_AT_ITS_ENDS = /^[ \t\r\n]+|[ \t\r\n]+$/g
/** A scheme with its slashes and, right after them, a name with a colon and no digits of a port after it: a second scheme, which a parser would take for a host. */
const TWO_SCHEMES = /^[a-z][a-z0-9+.-]*:\/*[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i
/** A host typed with no scheme: letters, digits, dots and hyphens of any script, the first a letter or a digit. So it holds no colon. */
const BARE_HOST = /^[\p{L}\p{N}][\p{L}\p{N}.-]*$/u

/**
 * The address to lay for the text of the field, in the spelling of the one rule; null where it is none. The
 * blanks and line breaks at the two ends are cut and nothing inside is mended. A host typed with no scheme is
 * asked once more as an https address.
 */
export function addressTyped(text: string): string | null {
  if (text.length >= FIELD_HOLDS) return null
  const typed = text.replace(BLANKS_AT_ITS_ENDS, '')
  if (typed.length > EXPLAIN_LIMITS.address || TWO_SCHEMES.test(typed)) return null
  const asTyped = linkOf(typed)
  if (asTyped) return asTyped.href
  if (/[\\@]/.test(typed) || !BARE_HOST.test(typed.split(/[/?#]/, 1)[0])) return null
  return linkOf(ADDRESS_TO_TYPE + typed)?.href ?? null
}
