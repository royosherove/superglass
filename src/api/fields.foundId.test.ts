import { describe, expect, it } from 'vitest'
import { isFoundId, LONGEST_FOUND_ID } from './fields'

const mark = (code: number): string => `a${String.fromCodePoint(code)}b`

describe('a text that can be the id of a diagram of a workspace', () => {
  it('is the name of a file without its ending: letters, spaces, dots inside, marks of other scripts', () => {
    for (const id of ['orders', 'Two words', 'a.b', 'a b%2F.', mark(0xe9), mark(0x1f600), '-first', 'a'.repeat(LONGEST_FOUND_ID)]) expect(isFoundId(id)).toBe(true)
  })

  it('is never empty, longer than an id that finds a file, or a name that begins with a dot', () => {
    for (const id of ['', 'a'.repeat(LONGEST_FOUND_ID + 1), '.', '..', '.hidden']) expect(isFoundId(id)).toBe(false)
  })

  it('never holds a half of a pair of surrogates that stands alone, at either end or in the middle', () => {
    const [high, low] = [String.fromCharCode(0xd83d), String.fromCharCode(0xde00)]
    for (const id of [high, low, `a${high}`, `${low}a`, `a${high}b`, `${low}${high}`]) expect(isFoundId(id)).toBe(false)
    expect(isFoundId(`a${high}${low}b`)).toBe(true)
  })

  it('never holds a slash, a backslash or a control character', () => {
    for (const id of ['a/b', '../x', '/opt/x', mark(0x5c), mark(0), mark(9), mark(10), mark(0x1b), mark(0x1f)]) expect(isFoundId(id)).toBe(false)
  })
})
