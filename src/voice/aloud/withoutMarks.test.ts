import { describe, expect, it } from 'vitest'
import { withoutMarks, withoutUnderscores } from './withoutMarks'

describe('a line as a check for secrets reads it without its marks of Markdown', () => {
  it('loses stars, tildes, backslashes, tags, comments and entities wherever they stand', () => {
    const table: [string, string][] = [
      ['**ab**cd', 'abcd'],
      ['ab*cd*', 'abcd'],
      ['ab~~cd~~', 'abcd'],
      ['ab\\cd', 'abcd'],
      ['ab<b>cd</b>', 'abcd'],
      ['ab<br/>', 'ab'],
      ['ab<!-- -->cd', 'abcd'],
      ['ab<!-- one -->cd<!-- two -->ef', 'abcdef'],
      ['ab&#8203;cd&#x200B;ef&zwnj;gh', 'abcdefgh'],
    ]
    for (const [line, read] of table) expect(withoutMarks(line)).toBe(read)
  })

  it('loses the quote marks, the list mark and the table bar at its head, and the table bar at its end', () => {
    const table: [string, string][] = [
      ['> ab', 'ab'],
      ['> > ab', 'ab'],
      ['>ab', 'ab'],
      ['- ab', 'ab'],
      ['  + ab', 'ab'],
      ['* ab', ' ab'],
      ['12. ab', 'ab'],
      ['3) ab', 'ab'],
      ['> - ab', 'ab'],
      ['| ab', 'ab'],
      ['ab |', 'ab'],
      ['| ab | cd |', 'ab | cd'],
    ]
    for (const [line, read] of table) expect(withoutMarks(line)).toBe(read)
  })

  it('keeps a line with none of them as it is: its blanks, a dash and a number inside it, a sign of less and more', () => {
    for (const line of ['First the builder.', '  two blanks before and two behind  ', 'a - b, 3.5 and 2 < 3 > 1', 'ab_cd', '-ab', '1.5 ab', 'AT&T; and R&D', '<!-- never closed', '']) expect(withoutMarks(line)).toBe(line)
  })

  it('keeps a line that begins an item of a list or a row of a table as it is where it is the lower line of a pair, and loses the marks of any other', () => {
    for (const line of ['- ab', '* ab', '  + ab', '2. ab', '> - ab', '| ab |']) expect(withoutMarks(line, true)).toBe(line)
    const table: [string, string][] = [
      ['> ab', 'ab'],
      ['  ab**cd**', '  abcd'],
      ['ab |', 'ab'],
      ['-ab', '-ab'],
    ]
    for (const [line, read] of table) expect(withoutMarks(line, true)).toBe(read)
  })

  it('has a second copy without the underscores', () => {
    expect(withoutUnderscores('_ab__cd_')).toBe('abcd')
  })

  it('reads a megabyte of comments that never close, of tags that never close and of blanks before a letter', () => {
    const count = 1 << 18
    for (const piece of ['<!--', '<a  ', '&#12', '   |']) {
      const line = `${piece.repeat(count)}x`
      expect(withoutMarks(line).length).toBeLessThanOrEqual(line.length)
    }
  })
})
