import { describe, expect, it } from 'vitest'
import { tailLine } from './tailLine'

describe('one line of what an agent did, as a person is shown it', () => {
  it('keeps a line of 120 units whole and cuts a longer one in the middle: 40 units, an ellipsis, the last 79', () => {
    const whole = 'x'.repeat(120)
    expect(tailLine(whole)).toBe(whole)
    const long = `Read ${'a'.repeat(200)}/src/server/index.ts`
    const cut = tailLine(long)
    expect(cut).toHaveLength(120)
    expect(cut).toBe(`${long.slice(0, 40)}…${long.slice(-79)}`)
    expect(cut.endsWith('/src/server/index.ts')).toBe(true)
  })

  it('makes one line of a text with line breaks and tabs', () => {
    expect(tailLine('  Read\r\n\tpackage.json \u2028 twice\n')).toBe('Read package.json twice')
    expect(tailLine(' \n\t ')).toBe('')
  })

  it('makes one blank of a run of braille blanks, like any white space', () => {
    expect(tailLine('Read a\u2800\u2800 \u2800b')).toBe('Read a b')
    expect(tailLine('\u2800\u2800')).toBe('')
  })

  it('writes out a mark that a terminal obeys or that nobody sees', () => {
    expect(tailLine('Read \u001b[2J\u0007a\u202eb\u0085c\u200bd')).toBe('Read \\u001b[2J\\u0007a\\u202eb\\u0085c\\u200bd')
    // oxlint-disable-next-line no-control-regex -- control characters are exactly what must not be there
    expect(tailLine('\u001b]8;;http://example.com\u001b\\press\u001b]8;;\u001b\\')).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/u)
  })

  it('drops half a pair at the cut', () => {
    const face = '\u{1f600}'
    const atTheStart = tailLine(`${'a'.repeat(39)}${face}${'b'.repeat(100)}`)
    expect(atTheStart).toBe(`${'a'.repeat(39)}…${'b'.repeat(79)}`)
    const atTheEnd = tailLine(`${'a'.repeat(100)}${face}${'b'.repeat(78)}`)
    expect(atTheEnd).toBe(`${'a'.repeat(40)}…${'b'.repeat(78)}`)
    // A pair that the cut leaves whole stays.
    expect(tailLine(`${'a'.repeat(100)}${face}${'b'.repeat(77)}`)).toBe(`${'a'.repeat(40)}…${face}${'b'.repeat(77)}`)
  })

  it('leaves no half of a mark that is written out at the cut: one that the cut would halve is left out whole', () => {
    for (const written of ['\\u001b', '\\u202e', '\\udb40\\udc41']) {
      for (let aside = 0; aside <= 12; aside += 1) {
        const atTheStart = tailLine(`${'a'.repeat(40 - aside)}${written.repeat(3)}${'b'.repeat(200)}`)
        expect(atTheStart).toMatch(/^a*(?:\\u[0-9a-f]{4})*…b{79}$/)
        const atTheEnd = tailLine(`${'a'.repeat(200)}${written.repeat(3)}${'b'.repeat(79 - aside)}`)
        expect(atTheEnd).toMatch(/^a{40}…(?:\\u[0-9a-f]{4})*b*$/)
        for (const cut of [atTheStart, atTheEnd]) expect(cut.length).toBeGreaterThan(114)
      }
    }
  })
})
