import { describe, expect, it } from 'vitest'
import { showLines } from '../src/api/fields'
import { marksWrittenOut } from '../src/testing/marks'
import { jsonSaid } from './format'

/**
 * JSON leaves most marks as they are, also those that a terminal obeys (the controls after DEL) and those that
 * no person sees (a mark that turns a line's order, a tag). What the command line prints as JSON holds each of
 * them as its escape: a parser reads the same value, and a terminal is handed letters alone.
 */

describe('what the command line prints as JSON', () => {
  // Every mark that a message writes out, by the rule itself; a half of a pair stands alone among them.
  const marks = marksWrittenOut()
  const value = { [`key ${marks.slice(0, 40).join('')}`]: marks, text: `before ${marks.join(' ')} after`, deep: [{ label: `a${marks.slice(-3).join('b')}c` }], plain: 'Orders "quoted" \\ back', count: 3, none: null }

  it.each([['on one line', undefined], ['on lines of its own', 2]] as const)('holds every mark that a message writes out as its escape, %s: a parser reads the same value', (_, indent) => {
    expect(marks.length).toBeGreaterThan(6_000)
    const printed = jsonSaid(value, indent)
    expect(JSON.parse(printed)).toEqual(value)
    expect(showLines(printed)).toBe(printed)
    expect(marks.filter((mark) => printed.includes(mark))).toEqual([])
  })

  it('writes a mark of two halves as two escapes, and a control after DEL as one', () => {
    expect(jsonSaid({ tag: String.fromCodePoint(0xe0041), csi: String.fromCharCode(0x9b) })).toBe('{"tag":"\\udb40\\udc41","csi":"\\u009b"}')
  })

  it('prints null for a value that JSON does not write: nothing at all, a function, a symbol', () => {
    expect([undefined, () => 1, Symbol('unwritten')].map((value) => jsonSaid(value))).toEqual(['null', 'null', 'null'])
    expect(jsonSaid(undefined, 2)).toBe('null')
  })

  it('prints a value that holds no such mark to the byte as JSON does', () => {
    const honest = { name: 'Checkout flow', label: 'Zahlung für Bücher 👩‍💻 ❤️ سلام', lines: 'two\nlines\tand a tab', list: [1, null, true, { deep: 'x' }] }
    expect(jsonSaid(honest, 2)).toBe(JSON.stringify(honest, null, 2))
    expect(jsonSaid(honest)).toBe(JSON.stringify(honest))
  })
})
