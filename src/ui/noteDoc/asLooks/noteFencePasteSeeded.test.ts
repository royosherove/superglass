import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks, picturesOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { JPEG, PNG } from '../../../model/testing/pictures'
import type { ExplanationBlock } from '../../../model/types'
import { withinBound } from '../noteDocBound'
import { BLOCKS_FULL, EMPTY_ALREADY, homesOf, ITEMS_FULL, NO_ROOM, NOT_SAID, NOTHING_ABOVE, RUNS_FULL, wordsByLine } from './noteDocSteps'
import type { Caret, Place, Range } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { numbersOf } from './noteDocStepsTexts'
import { lettersOf, MADE_LINES_WITH_WORDED_FENCES, madeFencedText, TICKS } from './noteFencedTexts'
import { isTypedAsItLooks } from './noteLooksGate'
import { pasted, TOO_MANY_LINES } from './noteLooksTyping'

/**
 * Made texts with fences pasted at made places of made notes, the same at every run. After every paste that is
 * done, the blocks of code that it laid are those that the reader reads of the pasted text as a note, every block
 * that stood before and that no range held is the same text, and the note is still typed as it looks. A paste at
 * a caret adds every letter of its text to the note, the lines of fences too; where it lays a block, the one word
 * behind opening signs is left out.
 */

const PASTES = 1_000
const WORDS = ['Rear wheel', 'Front *hub*', 'Dish at **2 mm**', 'Spare', 'Tape `rim`']
const CODE_LINES = ['spoke 3  tension 92', '\tloose', '', TICKS, '~~~', '# rim', '- hub']
const REASONS = [BLOCKS_FULL, EMPTY_ALREADY, ITEMS_FULL, NO_ROOM, NOT_SAID, NOTHING_ABOVE, RUNS_FULL, TOO_MANY_LINES]

const codes = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))
const readAsNote = (blocks: readonly ExplanationBlock[]) => blocksOfMarks(marksOfBlocks(blocks), picturesOfBlocks(blocks), AS_NOTE)
const typedAsItLooks = (blocks: readonly ExplanationBlock[]): boolean => isTypedAsItLooks(withinBound(marksOfBlocks(blocks)), readAsNote(blocks))

/** A made note of up to seven parts: paragraphs, headings, lists, pictures and blocks of code. */
function madeNote(next: () => number): ExplanationBlock[] {
  const pick = <One>(of: readonly One[]): One => of[Math.floor(next() * of.length)]
  const pictures: string[] = []
  const parts = Array.from({ length: Math.floor(next() * 7) }, (): string => {
    const kind = next()
    if (kind < 0.25) return `${TICKS}\`\nlog\n${Array.from({ length: 1 + Math.floor(next() * 3) }, () => pick(CODE_LINES)).join('\n')}\nend\n${TICKS}\``
    if (kind < 0.5) return pick(WORDS)
    if (kind < 0.62) return `## ${pick(WORDS)}`
    if (kind < 0.76) return `- ${pick(WORDS)}\n- ${pick(WORDS)}`
    if (kind < 0.88) return `1. ${pick(WORDS)}\n2. ${pick(WORDS)}\n3. ${pick(WORDS)}`
    return `![gauge](picture ${pictures.push(pick([PNG, JPEG]))})`
  })
  return blocksOfMarks(parts.join('\n\n'), pictures, AS_NOTE).blocks
}

/** A line of the note and a place in it: among its words, or before or after a line that stands whole. */
type Stood = Place & { line: number }

function placeIn(blocks: readonly ExplanationBlock[], next: () => number): Stood {
  const homes = homesOf(blocks)
  const line = Math.floor(next() * homes.length)
  const words = wordsByLine(blocks)[line]
  return { ...homes[line], line, offset: Math.floor(next() * ((words === null ? 1 : words.length) + 1)) }
}

/** Where a paste is made, and how many of the note's blocks of code stand before it and from which one on they stand after it. */
interface Where {
  at: Caret | Range
  before: number
  after: number
}

function madePlace(blocks: readonly ExplanationBlock[], next: () => number): Where {
  if (blocks.length === 0) return { at: { block: -1, item: 0, offset: 0, opens: 'text' }, before: 0, after: 0 }
  const whole = wordsByLine(blocks).map((words) => words === null)
  const isCode = homesOf(blocks).map((home) => blocks[home.block].block === 'code')
  const codeBefore = (line: number): number => isCode.slice(0, line).filter(Boolean).length
  const one = placeIn(blocks, next)
  const kind = next()
  if (kind < 0.2) {
    const count = codeBefore(one.line + 1)
    return { at: { block: one.block, item: one.item, offset: whole[one.line] ? 1 : (wordsByLine(blocks)[one.line] ?? '').length, opens: 'text' }, before: count, after: count }
  }
  const { line: _line, ...place } = one
  if (kind < 0.7) {
    const count = codeBefore(one.line) + (isCode[one.line] && one.offset === 1 ? 1 : 0)
    return { at: place, before: count, after: count }
  }
  const other = placeIn(blocks, next)
  const [from, to] = one.line < other.line || (one.line === other.line && one.offset <= other.offset) ? [one, other] : [other, one]
  if (from.line === to.line && from.offset === to.offset) return madePlace(blocks, next)
  const { line: _other, ...second } = other
  const before = codeBefore(from.line) + (isCode[from.line] && from.offset === 1 ? 1 : 0)
  const after = codeBefore(to.line) + (isCode[to.line] && to.offset === 1 ? 1 : 0)
  return { at: { from: place, to: second }, before, after: Math.max(before, after) }
}

/**
 * What stands behind the signs of the fences that open a block in a text, by a walk of its own: whether each is
 * one word at the most, so that the text comes in with its blocks, and how many letters those words hold.
 */
function behindOpeningSigns(text: string): { oneWordEach: boolean; letters: number } {
  const words: string[] = []
  let opened: { sign: string; signs: number } | null = null
  for (const line of text.split(/\r\n?|\n/)) {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (!fence) continue
    const behind = fence[2].trim()
    if (opened === null) {
      opened = { sign: fence[1][0], signs: fence[1].length }
      words.push(behind)
    } else if (behind === '' && fence[1][0] === opened.sign && fence[1].length >= opened.signs) opened = null
  }
  return { oneWordEach: words.every((word) => !/[\s`~]/.test(word)), letters: words.reduce((count, word) => count + lettersOf(word), 0) }
}

/** `PASTES` made pastes of texts drawn from `lines`, each held as the head of this file says: how many were done, laid a block, were counted by their letters, and of those how many held more than a word behind a fence. */
function madePastes(seed: number, lines?: readonly string[]) {
  {
    const next = numbersOf(seed)
    const tally = { done: 0, withCode: 0, refused: 0, counted: 0, worded: 0 }
    for (let paste = 0; paste < PASTES; paste += 1) {
      const blocks = madeNote(next)
      expect(typedAsItLooks(blocks)).toBe(true)
      const where = madePlace(blocks, next)
      const text = madeFencedText(next, lines)
      const behind = behindOpeningSigns(text)
      const stood = JSON.stringify(blocks)
      const { stepped, cut } = pasted(blocks, where.at, text)
      const said = `${JSON.stringify(text)} at ${JSON.stringify(where.at)} of ${JSON.stringify(marksOfBlocks(blocks))}`
      expect(JSON.stringify(blocks), said).toBe(stood)
      expect(cut).toBe(false)
      if (!stepped.ok) {
        expect(REASONS, said).toContain(stepped.why)
        tally.refused += 1
        continue
      }
      heldAfter(stepped)
      const laid = behind.oneWordEach ? codes(blocksOfMarks(text, [], AS_NOTE).blocks) : []
      const were = codes(blocks)
      expect(codes(stepped.blocks), said).toEqual([...were.slice(0, where.before), ...laid, ...were.slice(where.after)])
      expect(readAsNote(stepped.blocks).notes, said).toEqual([])
      expect(typedAsItLooks(stepped.blocks), said).toBe(true)
      tally.done += 1
      if (laid.length > 0) tally.withCode += 1
      if ('from' in where.at) continue
      expect(lettersOf(marksOfBlocks(stepped.blocks)), said).toBe(lettersOf(marksOfBlocks(blocks)) + lettersOf(text) - (laid.length > 0 ? behind.letters : 0))
      tally.counted += 1
      if (!behind.oneWordEach) tally.worded += 1
    }
    return tally
  }
}

describe('made texts with fences pasted at made places of made notes', () => {
  it(`lay the blocks of code that the reader reads of them, keep every other block and leave a note that is typed as it looks, ${PASTES} times`, () => {
    const tally = madePastes(27_280)
    // The made pastes do lay blocks: a maker that laid none would hold nothing.
    expect(tally.done).toBeGreaterThan(400)
    expect(tally.withCode).toBeGreaterThan(250)
    expect(tally.counted).toBeGreaterThan(250)
  })

  it(`lay no block of a text with more than one word behind the signs of a fence, and every letter of it where it is laid, ${PASTES} times`, () => {
    const tally = madePastes(27_401, MADE_LINES_WITH_WORDED_FENCES)
    expect(tally.done).toBeGreaterThan(400)
    expect(tally.withCode).toBeGreaterThan(250)
    expect(tally.counted).toBeGreaterThan(250)
    // The made texts do come in with words behind a fence: a count that met none would hold nothing of them.
    expect(tally.worded).toBeGreaterThan(40)
  })
})
