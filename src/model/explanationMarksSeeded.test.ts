import { describe, expect, it } from 'vitest'
import { random } from '../persistence/testing/documents'
import type { Random } from '../persistence/testing/documents'
import { blocksOfMarks } from './explanationMarks'
import { AS_EXPLANATION, AS_NOTE, linkOf, pictureOf, readExplanation } from './explanationRead'
import type { ReadExplanation } from './explanationRead'
import { MOST_STEPS_A_CHARACTER, stepsOf } from './testing/readingSteps'
import type { ExplanationRun } from './types'

/**
 * Twenty thousand texts of 10,000 characters, made from a number: marks in every order, among them what nobody
 * sees and what a web page is written with. Whatever is typed, the one reader of marks answers, its answer is
 * data alone, and its work stays in step with the text: the steps of every text are counted.
 */

const of = (...codes: number[]): string => String.fromCharCode(...codes)
const TAG_OPEN = of(60)
const TAG_CLOSE = of(62)
const AT = of(64)

/** What a text is made of. The marks that nobody sees and the signs of a tag are written by their numbers. */
const PIECES: readonly string[] = [
  'a', 'b', 'word', ' ', ' ', ', ', '.', '1', '7',
  '*', '*', '**', '**', '***', '`', '`', '[', '[', ']', ']', '(', ')', '!', '![', '](', '# ', '## ', '- ', '* ', '1. ', '12) ',
  '](https://x.example/a)', '(https://x.example/)', '](picture 1)', '](picture 9)', '![p](picture 2)', 'https://y.example/b?c=d',
  `](mailto:someone${AT}x.example)`, '](javascript:alert(1))', '](data:text/html,x)', `](https://user:pw${AT}x.example/)`,
  `${TAG_OPEN}script${TAG_CLOSE}`, `${TAG_OPEN}/script${TAG_CLOSE}`, `${TAG_OPEN}img src=x onerror=y${TAG_CLOSE}`, `&lt;`,
  of(0), of(0x1b), of(0x7f), of(0x85), of(0x200b), of(0x202e), of(0x2028), of(0x2066), of(0xfeff), of(0xd83d), of(0xde00), of(0xdb40), of(0xdc41), of(0xd83d, 0xde00),
  '\t', '\r', '\r\n', '\n', '\n', '\n\n',
]
const BREAKS = /[\r\n]/g

const MOST = 10_000
const ROWS = 20
const TEXTS_A_ROW = 1_000
/** Of each row's texts, so many are also read at half their length: twice the text takes less than three times the steps. */
const HALVED_A_ROW = 25

/** A text of 10,000 characters; every second one is a single line, where the reader of a line has the most to do. */
function textOf(r: Random, oneLine: boolean): string {
  const pieces: string[] = []
  for (let length = 0; length < MOST; ) {
    const piece = r.pick(PIECES)
    pieces.push(piece)
    length += piece.length
  }
  const text = pieces.join('').slice(0, MOST)
  return oneLine ? text.replace(BREAKS, ' ') : text
}

const RUN_KEYS = ['text', 'strong', 'em', 'code', 'link']

/** What a run holds beside words, marks that are `true` and an address that the one rule of a link gave: nothing, for data. */
function faultOfRun(run: ExplanationRun): string | null {
  if (Object.keys(run).some((key) => !RUN_KEYS.includes(key))) return 'a run with a field that is not known'
  if (typeof run.text !== 'string' || run.text === '') return 'a run without words'
  if ([run.strong, run.em, run.code].some((mark) => mark !== undefined && mark !== true)) return 'a mark that is not true'
  return run.link === undefined || linkOf(run.link)?.href === run.link ? null : 'an address that the rule of a link did not give'
}

/** The first thing in an answer that is not the data of a block, or null. */
function faultOf(read: ReadExplanation): string | null {
  if (read.unknown.length > 0 || read.notes.some((note) => typeof note !== 'string')) return 'a note that is no sentence'
  for (const block of read.blocks) {
    const lines = block.block === 'picture' || block.block === 'code' || block.block === 'video' ? [] : block.block === 'list' ? block.items : [block.runs]
    const fault = lines.flat().map(faultOfRun).find((found) => found !== null)
    if (fault) return fault
    if (block.block === 'code' && (Object.keys(block).join() !== 'block,text' || typeof block.text !== 'string' || block.text.trim() === '')) return 'a block of code that is not one text with a letter'
    if (block.block === 'picture' && (typeof block.alt !== 'string' || (block.src !== undefined && pictureOf(block.src) !== block.src))) return 'a picture that the rule of a picture did not give'
  }
  return JSON.stringify(JSON.parse(JSON.stringify(read))) === JSON.stringify(read) ? null : 'something that is not written as it is read'
}

describe('twenty thousand texts of 10,000 characters of marks, read as a note', () => {
  it.each(Array.from({ length: ROWS }, (_, row) => row))('are each answered with data alone, in step with the text: thousand %i', (row) => {
    const r = random(20261219 + row)
    // The reader makes its tables at its first reading: that reading is not one of those counted.
    blocksOfMarks(textOf(random(row), false), [], AS_NOTE)
    const faults: string[] = []
    let mostSteps = 0
    let mostTimes = 0
    for (let n = 0; n < TEXTS_A_ROW; n++) {
      const text = textOf(r, n % 2 === 1)
      let read: ReadExplanation | undefined
      const reading = (): void => {
        read = blocksOfMarks(text, [], AS_NOTE)
      }
      try {
        const steps = stepsOf(reading)
        mostSteps = Math.max(mostSteps, steps)
        if (n < HALVED_A_ROW) mostTimes = Math.max(mostTimes, steps / Math.max(stepsOf(() => blocksOfMarks(text.slice(0, MOST / 2), [], AS_NOTE)), MOST / 2))
      } catch (thrown) {
        faults.push(`text ${n}: threw ${String(thrown)}`)
        continue
      }
      const fault = read && faultOf(read)
      if (fault) faults.push(`text ${n}: ${fault}`)
    }
    expect(faults).toEqual([])
    expect(mostSteps).toBeLessThanOrEqual(MOST_STEPS_A_CHARACTER * MOST)
    expect(mostTimes).toBeLessThan(3)
  })
})

describe('six thousand of those texts, read and then read again', () => {
  it.each([0, 1, 2, 3, 4, 5])('are what they were read as, with nothing more said: thousand %i', (row) => {
    const r = random(20261219 + row)
    const differ: string[] = []
    for (let n = 0; n < TEXTS_A_ROW; n++) {
      const text = textOf(r, n % 2 === 1)
      for (const as of [AS_NOTE, AS_EXPLANATION]) {
        const read = blocksOfMarks(text, [], as)
        const again = readExplanation(read.blocks, as)
        if (again.notes.length > 0 || JSON.stringify(again.blocks) !== JSON.stringify(read.blocks)) differ.push(`text ${n}, read as ${as.shown}`)
      }
    }
    expect(differ).toEqual([])
  })
})
