import { describe, expect, it } from 'vitest'
import { MOST_LETTERS, MOST_LINES, MOST_OF_A_LINE, MOST_SENTENCES, THE_REST, whatIsRead } from './whatIsRead'
import type { AnswerBlock } from './whatIsRead'

const said = (...lines: string[]): AnswerBlock[] => lines.map((line) => ({ type: 'paragraph', spans: [{ text: line }] }))

/**
 * What the patterns are handed while an answer is read: the letters of the longest text, and of all texts
 * together, a text counted each time a pattern looks at it. A text of more than `most` letters ends the run
 * there: a row counts letters and never waits for a pattern.
 */
function handed(answer: AnswerBlock[], most: number): { longest: number; letters: number } {
  const exec = RegExp.prototype.exec
  const count = { longest: 0, letters: 0 }
  RegExp.prototype.exec = function (text: string) {
    if (!(text.length <= most)) throw new Error(`a pattern was handed ${text.length} letters`)
    count.longest = Math.max(count.longest, text.length)
    count.letters += text.length
    return exec.call(this, text)
  }
  try {
    whatIsRead('done', answer)
  } finally {
    RegExp.prototype.exec = exec
  }
  return count
}

describe('what is read aloud of an answer', () => {
  it('is a short answer whole', () => {
    expect(whatIsRead('done', said('Added Gate after Builder.'))).toBe('Added Gate after Builder.')
    expect(whatIsRead('done', said('Added Gate. It checks the build.'))).toBe('Added Gate. It checks the build.')
  })

  it('is the first two sentences of a longer one, and that the rest is in the chat', () => {
    expect(MOST_SENTENCES).toBe(2)
    expect(whatIsRead('done', said('One. Two. Three.'))).toBe(`One. Two. ${THE_REST}`)
    expect(whatIsRead('done', said('Is it done? Yes!', 'More follows.'))).toBe(`Is it done? Yes! ${THE_REST}`)
    expect(whatIsRead('done', said('Version 3.5 is out. It is fast. Try it.'))).toBe(`Version 3.5 is out. It is fast. ${THE_REST}`)
  })

  it('ends no sentence at e.g. or i.e. where a blank follows: an answer of two sentences with both in it is said whole', () => {
    const two = 'Put a gate after the builder, e.g. a review gate. Keep the checks, i.e. the ones that ran.'
    expect(whatIsRead('done', said(two))).toBe(two)
    expect(whatIsRead('done', said(`${two} Then ship it.`))).toBe(`${two} ${THE_REST}`)
  })

  it('takes E.g. and I.e. at the start of a sentence the same way, and the end of a line still ends its sentence', () => {
    const two = 'E.g. a review gate holds it. I.e. a person passes it.'
    expect(whatIsRead('done', said(two))).toBe(two)
    expect(whatIsRead('done', said('Add a gate, e.g.', 'A review gate holds it.', 'Then ship it.'))).toBe(`Add a gate, e.g. A review gate holds it. ${THE_REST}`)
  })

  it('still ends a sentence at a word that only ends in those letters', () => {
    expect(whatIsRead('done', said('Save it as mile.g. Ask Jodi.e. Then ship it.'))).toBe(`Save it as mile.g. Ask Jodi.e. ${THE_REST}`)
  })

  it('cuts at the end of a word where the sentences pass the most letters', () => {
    const long = `${Array.from({ length: 100 }, () => 'gates').join(' ')}.`
    expect(long.length).toBe(600)
    const read = whatIsRead('done', said(long)) ?? ''
    expect(read.endsWith(`gates. ${THE_REST}`)).toBe(true)
    const begin = read.slice(0, -THE_REST.length - 1)
    expect(begin.length).toBeLessThanOrEqual(MOST_LETTERS + 1)
    expect(begin.length).toBeGreaterThan(MOST_LETTERS - 6)
    expect(begin.replace(/gates[ .]/g, '')).toBe('')
  })

  it('reads the words of a list, a title and bold or code words, each line as a sentence, and leaves a block of code out', () => {
    const answer: AnswerBlock[] = [
      { type: 'heading', spans: [{ text: 'What I did' }] },
      { type: 'code' },
      { type: 'list', items: [[{ text: 'Added ' }, { text: 'Gate' }], [{ text: 'Moved Builder' }]] },
    ]
    expect(whatIsRead('done', answer)).toBe(`What I did. Added Gate. ${THE_REST}`)
    expect(whatIsRead('done', answer.slice(1))).toBe('Added Gate. Moved Builder.')
    expect(whatIsRead('done', [{ type: 'code' }])).toBeNull()
  })

  it('reads a link by its words and never by its address, and leaves a bare address and an id in brackets out', () => {
    expect(whatIsRead('done', said('See [the guide](https://example.com/a_(b)?c=1) first.'))).toBe('See the guide first.')
    expect(whatIsRead('done', said('It is at https://example.com/docs/page.'))).toBe('It is at.')
    expect(whatIsRead('done', said('Docs (https://example.com) and <https://example.com/x> are there.'))).toBe('Docs and are there.')
    expect(whatIsRead('done', said('Added Gate (n_4f2a) after Builder [node12].'))).toBe('Added Gate after Builder.')
    expect(whatIsRead('done', said('Added Gate (the new one) after Builder.'))).toBe('Added Gate (the new one) after Builder.')
  })

  it('takes control letters and marks that are not seen out of the line, and keeps a tab and a line break as the blank they are', () => {
    const mark = (code: number): string => String.fromCodePoint(code)
    // A null, a bell, an escape, a delete, a soft hyphen, zero-width marks, marks that turn the direction of writing, letters of the tag block.
    const unseen = [0x00, 0x07, 0x1b, 0x7f, 0x9b, 0xad, 0x200b, 0x200d, 0x202e, 0x2066, 0x2069, 0xe0001, 0xe0041]
    for (const code of unseen) expect(whatIsRead('done', said(`Added ${mark(code)}Ga${mark(code)}te.${mark(code)}`)), code.toString(16)).toBe('Added Gate.')
    expect(whatIsRead('done', said(unseen.map(mark).join('')))).toBeNull()
    expect(whatIsRead('done', said(`Added${mark(0x09)}Gate${mark(0x0a)}after${mark(0xfeff)}Builder.`))).toBe('Added Gate after Builder.')
    // An id in brackets is left out also where such a mark stands in it.
    expect(whatIsRead('done', said(`Added Gate (n_${mark(0x200b)}4f2a) after Builder.`))).toBe('Added Gate after Builder.')
  })

  it('reads a failed turn by the sentence it is handed, under the same bound', () => {
    expect(whatIsRead('failed', said('The agent could not finish.'))).toBe('The agent could not finish.')
    expect(whatIsRead('failed', said('It broke. Twice. Then again.'))).toBe(`It broke. Twice. ${THE_REST}`)
  })

  it('is nothing for a turn that was stopped and for an answer with no words', () => {
    expect(whatIsRead('stopped', said('Added Gate after Builder.'))).toBeNull()
    expect(whatIsRead('done', [])).toBeNull()
    expect(whatIsRead('done', said('', '  ', '---'))).toBeNull()
  })

  it('hands its patterns the beginning of a line alone, however long the line is and whatever it is made of', () => {
    for (const mark of [',', '-', ';', '[']) {
      const run = `a${mark.repeat(1_000_000)}b`
      const spaced = `Added Gate ${`${mark} `.repeat(500_000)}after Builder.`
      expect(handed(said(run), MOST_OF_A_LINE).longest).toBeLessThanOrEqual(MOST_OF_A_LINE)
      expect(handed(said(spaced), MOST_OF_A_LINE).longest).toBeLessThanOrEqual(MOST_OF_A_LINE)
      expect(handed([{ type: 'list', items: [[{ text: run }], [{ text: spaced }]] }], MOST_OF_A_LINE).longest).toBeLessThanOrEqual(MOST_OF_A_LINE)
      // A line with no blank in its beginning is one word that no voice says: the answer goes on after it.
      expect(whatIsRead('done', said(run, 'Done.'))).toBe(`Done. ${THE_REST}`)
      expect(whatIsRead('done', said(spaced))).toBe(`Added Gate. ${THE_REST}`)
    }
  })

  it('looks at the first lines of an answer alone: ten thousand lines hand the patterns what the first of them do', () => {
    const lines = Array.from({ length: 10_000 }, (_, at) => `(n_${at}) https://example.com/${at}`)
    expect(handed(said(...lines), MOST_OF_A_LINE)).toEqual(handed(said(...lines.slice(0, MOST_LINES)), MOST_OF_A_LINE))
    expect(handed(said(...lines), MOST_OF_A_LINE).longest).toBeGreaterThan(0)
    expect(whatIsRead('done', said(...lines, 'Done.'))).toBeNull()
    expect(whatIsRead('done', said('Done.', ...lines))).toBe(`Done. ${THE_REST}`)
    expect(whatIsRead('done', said('Done.', ...lines.slice(0, MOST_LINES - 1)))).toBe('Done.')
  })

  it('cuts a long line at a blank and never inside an id in brackets or a link: neither is said by its half', () => {
    const before = `Added Gate ${'https://example.com/a '.repeat(100)}`.slice(0, MOST_OF_A_LINE - 12)
    expect(before.endsWith(' ')).toBe(false)
    const read = (astride: string): string | null => whatIsRead('done', said(`${before} ${astride} after Builder.`))
    expect(read('(n_4f2a_0123456789abcdef)')).toBe(`Added Gate. ${THE_REST}`)
    expect(read('[node_0123456789abcdef_12]')).toBe(`Added Gate. ${THE_REST}`)
    expect(read('[the long guide of gates](https://example.com/guide)')).toBe(`Added Gate. ${THE_REST}`)
    expect(read('[guide](https://example.com/a/long/way/to/the/guide)')).toBe(`Added Gate. ${THE_REST}`)
    expect(read('<https://example.com/a/long/way/to/the/guide>')).toBe(`Added Gate. ${THE_REST}`)
    // A line of exactly the most letters is handed over whole; one letter more, and its last word is not.
    const whole = `${'gates '.repeat(333)}g.`
    expect(whole.length).toBe(MOST_OF_A_LINE)
    expect(handed(said(whole), MOST_OF_A_LINE).longest).toBe(MOST_OF_A_LINE)
    expect(handed(said(`${'gates '.repeat(333)}go.`), MOST_OF_A_LINE).longest).toBe(MOST_OF_A_LINE - 3)
  })
})
