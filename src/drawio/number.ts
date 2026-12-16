import type { Held } from '../solid/model/xml'
import { DRAWIO_LIMITS } from './limits'

const MINUS = 0x2d
const POINT = 0x2e
const NOUGHT = 0x30
const NINE = 0x39

const isDigit = (byte: number | undefined): boolean => byte !== undefined && byte >= NOUGHT && byte <= NINE

/**
 * A number of a geometry: a plain decimal number of so many characters at the most (`-12`, `40.5`). Anything else
 * is no number, and is told as NaN: a value that is not whole, an empty one, an exponent, a word.
 */
export function numberOf(value: Held): number {
  const digits = value.bytes[0] === MINUS ? 1 : 0
  if (!value.whole || value.length <= digits || value.length > DRAWIO_LIMITS.numberCharacters) return Number.NaN
  let points = 0
  for (let at = digits; at < value.length; at++) {
    if (value.bytes[at] === POINT) points++
    else if (!isDigit(value.bytes[at])) return Number.NaN
  }
  // A digit stands at each end of the digits, and one point between them at the most.
  if (points > 1 || !isDigit(value.bytes[digits]) || !isDigit(value.bytes[value.length - 1])) return Number.NaN
  return Number(String.fromCharCode(...value.bytes.subarray(0, value.length)))
}
