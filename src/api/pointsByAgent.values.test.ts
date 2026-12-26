import { describe, expect, it } from 'vitest'
import { LONGEST_SHOWN } from './fields'
import { harbour, POINTS } from './testing/harbourPoints'
import { refusal } from './testing/refusal'

/**
 * What stands where true or false belongs in `startPoint` and `endPoint`: refused through each operation in one
 * short line that names what is taken and never writes the value out whole.
 */

const LONG = 'x'.repeat(100_000)
/** A text with a mark that turns the writing, made from its number. */
const TURNED = `${String.fromCharCode(0x202e)}eslaf`
/** The units that no sentence writes raw, as ranges of their numbers: the controls and the marks that turn or hide writing. */
const HIDDEN: readonly (readonly [number, number])[] = [[0x00, 0x1f], [0x7f, 0x9f], [0x061c, 0x061c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]]
const hasRawMark = (text: string): boolean => Array.from(text, (unit) => unit.charCodeAt(0)).some((unit) => HIDDEN.some(([from, to]) => unit >= from && unit <= to))

const VALUES: readonly (readonly [string, unknown, string])[] = [
  ['the text true', 'true', '"true"'],
  ['the text yes', 'yes', '"yes"'],
  ['the number 1', 1, '1'],
  ['the number 0', 0, '0'],
  ['an empty text', '', '""'],
  ['a list', [true], 'a list'],
  ['a record', { is: true }, 'an object'],
  ['a text of 100,000 letters', LONG, `"${'x'.repeat(LONGEST_SHOWN)}…"`],
  ['the name __proto__', '__proto__', '"__proto__"'],
  ['the name constructor', 'constructor', '"constructor"'],
]

const DOORS: readonly (readonly [string, (point: string, value: unknown) => Record<string, unknown>, string, string])[] = [
  ['addShape', (point, value) => ({ op: 'addShape', label: 'Crane', [point]: value }), '', ''],
  ['updateShape', (point, value) => ({ op: 'updateShape', shape: 'pier', [point]: value }), '', ', or null to take the word off'],
  ['updateWhere', (point, value) => ({ op: 'updateWhere', shapes: {}, set: { [point]: value } }), 'set.', ', or null to take the word off'],
]

const drawing = harbour()

describe.each(DOORS)('%s', (door, op, prefix, orNull) => {
  const cases = POINTS.flatMap((point) => VALUES.map(([what, value, shown]) => [point, what, value, shown] as const))

  it.each(cases)('%s: %s is refused in one line that names what is taken', (point, _what, value, shown) => {
    expect(refusal(drawing, op(point, value))).toBe(`ops[0] (${door}): "${prefix}${point}" must be true or false${orNull}, not ${shown}.`)
  })

  it.each(POINTS)('%s: a text with a mark that turns the writing is refused with the mark by its number', (point) => {
    const said = refusal(drawing, op(point, TURNED))
    expect(said.startsWith(`ops[0] (${door}): "${prefix}${point}" must be true or false${orNull}, not "`)).toBe(true)
    expect(hasRawMark(said)).toBe(false)
    expect(hasRawMark(TURNED)).toBe(true)
    expect(said.toLowerCase()).toContain('202e')
    expect(said.length).toBeLessThan(160)
  })
})
