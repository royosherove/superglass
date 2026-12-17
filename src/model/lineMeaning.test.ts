import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { LINE_MEANINGS, meaningOf, meaningReads } from './lineMeaning'
import type { LineMeaning } from './lineMeaning'

describe('what a connector means', () => {
  it('has one word, trusts', () => {
    expect(LINE_MEANINGS).toEqual(['trusts'])
  })

  it('reads from the shape at the start to the shape at the end', () => {
    expect(meaningReads('trusts', '"from"', '"to"')).toBe('"from" trusts "to"')
  })

  it('is the word a connector holds, and nothing where it holds none', () => {
    const edge = createEdge({ source: 'a', target: 'b' })
    expect(meaningOf(edge)).toBeUndefined()
    expect(meaningOf({ ...edge, means: 'trusts' })).toBe('trusts')
  })

  it.each(['Trusts', 'trusts ', '', 'constructor', 'toString', '__proto__'])('takes %j for no word: the table is read to the letter, and never by a name every object has', (held) => {
    expect(meaningOf({ means: held as LineMeaning })).toBeUndefined()
  })
})
