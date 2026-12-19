import { describe, expect, it } from 'vitest'
import { holdsAMark } from './noteDocMarks'

describe('a text that holds a mark', () => {
  it.each([
    ['a heading', '# Shopping'],
    ['a list with dots', 'Buy:\n- milk\n- bread'],
    ['a numbered list', '1. first\n2. second'],
    ['strong words', 'This is **due** today'],
    ['emphasised words', 'This is *due* today'],
    ['code', 'Run `make` first'],
    ['a link', 'See [the plan](https://example.com/plan)'],
    ['a mark after plain paragraphs', 'One.\n\nTwo.\n\n## Three'],
  ])('%s', (_what, text) => {
    expect(holdsAMark(text)).toBe(true)
  })

  it.each([
    ['no text', ''],
    ['blank lines alone', '\n\n  \n'],
    ['one line of plain words', 'Call the plumber'],
    ['plain paragraphs', 'One line\nand the next.\n\nA second paragraph.'],
    ['a star that closes nothing', '2 * 3 is 6'],
    ['a number sign inside a line', 'Ticket #12 is open'],
    ['a line that names a picture the note does not have', '![a plan](picture 1)'],
  ])('not: %s', (_what, text) => {
    expect(holdsAMark(text)).toBe(false)
  })

  it('asks the reader of a note: a mark that ends a note of 10,000 characters is read', () => {
    const text = `${'word '.repeat(2000).slice(0, 9993)}\n\n# End`
    expect([text.length, holdsAMark(text)]).toEqual([10_000, true])
  })
})
