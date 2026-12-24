import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomFor } from '../../../testing/time'
import type { ExplanationBlock } from '../../../model/types'
import type { Caret, Place, Range } from './noteDocSteps'
import { endOf, heldAfter } from './noteDocStepsTestkit'
import { TYPED_TEXTS, blocksOfNote, numbersOf, sign } from './noteDocStepsTexts'
import { LISTS_12, PARAGRAPHS_150, THREE_WORDS, lettersAsParagraphs, listsByTurns, outlineOf } from './noteLooksLongTexts'
import { IN_NO_WORDS, caretOrRange, laid, laidByWholeSteps } from './noteLooksTyping'

/**
 * A text of several lines is laid near the caret and the note is read once at the end (`laid`). These rows hold
 * it to the plain way, a step on the whole note for every line (`laidByWholeSteps`): the same note, the same
 * caret, the same refusal with the same sentence, for texts drawn by chance, the same at every run, for notes
 * at their bounds, and for long texts of short lines.
 */

/** How often the reading at the end was not the lines that were laid, so that the text was laid by whole steps. */
const ends = vi.hoisted(() => ({ notKept: 0 }))

vi.mock('./noteDocStepsNear', async (original) => {
  const real = await original<typeof import('./noteDocStepsNear')>()
  return {
    ...real,
    ended: (...asked: Parameters<typeof real.ended>) => {
      const end = real.ended(...asked)
      if (end === null) ends.notKept += 1
      return end
    },
  }
})

type Picks = <T>(of: readonly T[]) => T

/** A place in the words of a note, drawn by chance, never between the halves of a character; undefined in a note with no words. */
function placeIn(blocks: readonly ExplanationBlock[], next: () => number): Place | undefined {
  const lines = blocks.flatMap((block, at) => {
    if (block.block === 'picture' || block.block === 'code' || block.block === 'video') return []
    return (block.block === 'list' ? block.items : [block.runs]).map((runs, item) => ({ block: at, item, words: runs.map((run) => run.text).join('') }))
  })
  if (lines.length === 0) return undefined
  const { words, ...line } = lines[Math.floor(next() * lines.length)]
  // The end of a line as often as a place inside it: a text is mostly pasted there.
  const offset = next() < 0.5 ? words.length : Math.floor(next() * (words.length + 1))
  const between = offset > 0 && /[\ud800-\udbff]/.test(words.charAt(offset - 1)) && /[\udc00-\udfff]/.test(words.charAt(offset))
  return { ...line, offset: between ? offset - 1 : offset }
}

/** A caret or a range in a note, drawn by chance. */
function standIn(blocks: readonly ExplanationBlock[], next: () => number): Caret | Range {
  const [from, to] = [placeIn(blocks, next), placeIn(blocks, next)]
  if (!from || !to) return IN_NO_WORDS
  return next() < 0.2 ? caretOrRange(from, to) : from
}

const sameBothWays = (blocks: readonly ExplanationBlock[], at: Caret | Range, text: string, said: string): void => {
  const near = laid(blocks, at, text)
  expect(near, said).toEqual(laidByWholeSteps(blocks, at, text))
  if (near.ok) heldAfter(near)
}

/** Lines that a person may paste: words, the marks of Markdown by hand, lines with nothing and lines of what is not seen. */
const LINES = [
  'a', 'two words', 'word ', ' led by a space', '', '', ' ', sign(0x9), sign(0xa0), sign(0x200b), sign(0x3000), sign(0xfeff), sign(0x85), sign(0x2028),
  '- a point', '* a star', '1. first', '12) twelfth', '007. seven', '# A heading', '### A third', '####### seven hashes', '#', '-', '1.', '- - twice', '- # both', '1. - both',
  '**strong**', '*leaning*', '`code`', '**open', '*', '`', '[a link](https://example.com/a)', '![shown](picture 1)', '> quoted', 'a  b', '\\', sign(0x1f600), sign(0x5e9, 0x5dc), sign(0xd83d),
]
const LINE_ENDS = ['\n', '\n', '\r\n', '\r']

/** A text of one to nine lines, drawn by chance. */
function textOf(pick: Picks, next: () => number): string {
  const lines = Array.from({ length: 1 + Math.floor(next() * 9) }, () => pick(LINES))
  return lines.map((line, at) => (at === 0 ? line : pick(LINE_ENDS) + line)).join('')
}

const NOTES: ReadonlyArray<ExplanationBlock[]> = [
  [],
  blocksOfNote('First line of the note\n\nA second **strong** line with `code` and *more*'),
  blocksOfNote('# Heading\n\n- one\n- two\n- three\n\n1. first\n2. second\n\nA paragraph\nof two rows\n\n## Under\n\n- last'),
  blocksOfNote(Array.from({ length: 198 }, (_, i) => `paragraph ${i}`).join('\n\n')),
  ...TYPED_TEXTS.map(([, text]) => blocksOfNote(text)),
]

const RUNS = 6_000
const ROWS = 6

/** Words of a long line: plain ones, and what a link, a list, a number or a picture would begin or end beside a pasted line. */
const WORDS = ['plain', 'words', 'of', 'a', 'note', '(aside)', 'x)', '1.', '12)', '.', '-', '#', '[open', 'a.b', 'example.com/a)', '(picture', '3)', '!', '2', sign(0xa0), sign(0x1f600), sign(0x5e9, 0x5dc)]
/** Lines that would join the words after them where no rule kept them apart. */
const JOINING = ['12', '1', '[w](https://example.com/', '[w]', '](https://example.com/', '*a*', 'a *b*', '**b', 'a `', 'word(', '![s](picture', 'see [a](https://example.com/a)', '# h', '- p', '1. n', 'ends in a blank ']
/** How a long line begins and ends: plain, an item, a heading, with marked words before it, with marked words in or after it. */
const AROUND: ReadonlyArray<readonly [before: string, after: string]> = [['', ''], ['', ''], ['- ', ''], ['3. ', ''], ['## ', ''], ['**Strong** then ', ''], ['`code` ', ''], ['', ' and *leaning* words'], ['', ' `code`'], ['First row\n', '']]
const LONG_RUNS = 3_000

describe('a text of several lines laid into a note as it looks', () => {
  beforeEach(() => {
    ends.notKept = 0
  })

  it.each(Array.from({ length: ROWS }, (_, row) => row))(
    `is the note, the caret and the refusal of a step on the whole note for every line: ${(RUNS / ROWS).toLocaleString('en-US')} texts drawn by chance, row %i`,
    (row) => {
      for (let run = 0; run < RUNS / ROWS; run += 1) {
        const seed = row * (RUNS / ROWS) + run
        const next = numbersOf(seed)
        const pick: Picks = (of) => of[Math.floor(next() * of.length)]
        const blocks = seed % 3 === 0 ? pick(NOTES.slice(0, 4)) : pick(NOTES)
        sameBothWays(blocks, standIn(blocks, next), textOf(pick, next), `seed ${seed}`)
      }
      expect(ends.notKept).toBe(0)
    },
    roomFor(20),
  )

  it.each(Array.from({ length: ROWS }, (_, row) => row))(
    `is the same where it is laid into the middle of a long line, whose words after the caret are held aside: ${(LONG_RUNS / ROWS).toLocaleString('en-US')} texts drawn by chance, row %i`,
    (row) => {
      for (let run = 0; run < LONG_RUNS / ROWS; run += 1) {
        const seed = 50_000 + row * (LONG_RUNS / ROWS) + run
        const next = numbersOf(seed)
        const pick: Picks = (of) => of[Math.floor(next() * of.length)]
        const [before, after] = pick(AROUND)
        const long = Array.from({ length: 30 + Math.floor(next() * 120) }, () => pick(WORDS)).join(' ')
        const blocks = blocksOfNote(`A line before\n\n${before}${long}${after}\n\n- an item after\n- and one more`)
        const words = blocks[1].block === 'picture' || blocks[1].block === 'code' || blocks[1].block === 'video' ? '' : (blocks[1].block === 'list' ? blocks[1].items[0] : blocks[1].runs).map((one) => one.text).join('')
        const offset = Math.floor(next() * Math.min(words.length, 60))
        const between = /[\ud800-\udbff]/.test(words.charAt(offset - 1)) && /[\udc00-\udfff]/.test(words.charAt(offset))
        const lines = Array.from({ length: 2 + Math.floor(next() * 6) }, () => (next() < 0.4 ? pick(JOINING) : pick(LINES)))
        const text = lines.map((line, at) => (at === 0 ? line : pick(LINE_ENDS) + line)).join('')
        sameBothWays(blocks, { block: 1, item: 0, offset: between ? offset - 1 : offset }, text, `seed ${seed}`)
      }
      expect(ends.notKept).toBe(0)
    },
    roomFor(40),
  )

  /** A numbered list of that many items after a paragraph, then a list with dots, and a last paragraph that fills the note but for `room` characters. */
  const fullNote = (items: number, room: number): ExplanationBlock[] => {
    const head = `Start\n\n${Array.from({ length: items }, (_, n) => `${n + 1}. i`).join('\n')}\n\n- dot\n- dot\n\n`
    return blocksOfNote(head + 'w'.repeat(10_000 - room - head.length))
  }
  const SHORT = ['a', '1. b', '- c', '# d', '', 'ee ff', '12. g', '* h', '**s**', 'x'.repeat(30)]

  it.each([7, 8, 9, 10, 11, 97, 98, 99, 100])(
    'holds the bounds of a note for the whole note at the same line with the same sentence: a numbered list of %i items in a note that is nearly full',
    (items) => {
      const refusals = new Set<string>()
      for (let seed = 0; seed < 60; seed += 1) {
        const next = numbersOf(items * 1000 + seed)
        const pick: Picks = (of) => of[Math.floor(next() * of.length)]
        const blocks = fullNote(items, Math.floor(next() * 60))
        // The end of an item of the list, of the first paragraph, or of an item with a dot.
        const at: Caret = pick([{ block: 1, item: Math.floor(next() * items), offset: 1 }, { block: 0, item: 0, offset: 5 }, { block: 2, item: 1, offset: 3 }, { block: 1, item: items - 1, offset: 1 }])
        const text = Array.from({ length: 1 + Math.floor(next() * 7) }, () => pick(SHORT)).join('\n')
        const whole = laidByWholeSteps(blocks, at, `\n${text}`)
        expect(laid(blocks, at, `\n${text}`), `seed ${seed}: ${JSON.stringify(text)} at ${JSON.stringify(at)}`).toEqual(whole)
        if (!whole.ok) refusals.add(whole.why.slice(0, 40))
      }
      expect(ends.notKept).toBe(0)
      // Both a note that has no room and a text that is laid are met.
      expect(refusals.size).toBeGreaterThan(0)
    },
    roomFor(20),
  )

  it.each<[name: string, note: string, text: string]>([
    ['lists of a hundred by turns, a note of three words', THREE_WORDS, `\n${listsByTurns(320)}`],
    ['lists of a hundred by turns, a note of 150 paragraphs', PARAGRAPHS_150, `\n${listsByTurns(220)}`],
    ['lists of a hundred by turns, a note of twelve lists', LISTS_12, `\n${listsByTurns(110)}`],
    ['lists of a hundred that begin in the last line of the note', LISTS_12, listsByTurns(110)],
    ['an outline of four headings with 99 points each', THREE_WORDS, outlineOf(4, 99)],
    ['an outline with no line between its parts', THREE_WORDS, outlineOf(4, 99).replace(/\n\n/g, '\n')],
    ['lines of one letter as paragraphs, more than a note holds', THREE_WORDS, lettersAsParagraphs(260)],
    ['lines of one letter as paragraphs, into a note of 150', PARAGRAPHS_150, lettersAsParagraphs(60)],
    ['lists of a hundred by turns, more than a note has room for', PARAGRAPHS_150, `\n${listsByTurns(330, 'a longer line of words')}`],
  ])(
    'is what whole steps give for a long text of short lines: %s',
    (_name, markdown, text) => {
      const note = blocksOfNote(markdown)
      sameBothWays(note, endOf(note), text, 'at the end of the note')
      const inside: Caret = { block: 0, item: 0, offset: 1 }
      sameBothWays(note, inside, text, 'inside its first line')
      expect(ends.notKept).toBe(0)
    },
    roomFor(60),
  )
})
