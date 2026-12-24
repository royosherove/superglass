import { describe, expect, it } from 'vitest'
import { numbersOf, sign } from '../ui/noteDoc/asLooks/noteDocStepsTexts'
import { fencedLog, lettersOf, LOG, MADE_LINES_WITH_WORDED_FENCES, madeFencedText, MORE_THAN_A_WORD, TICKS, TILDES } from '../ui/noteDoc/asLooks/noteFencedTexts'
import { blocksOfMarks, fencedParts } from './explanationMarks'
import { AS_NOTE, readExplanation } from './explanationRead'
import type { ExplanationBlock } from './types'

/** The parts of a text that holds code between two fences, as the one reader of blocks walks its lines. */

const codeOf = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))
const words = (text: string) => ({ code: false, text })
const code = (text: string, word = '') => ({ code: true, text, word })
const THREE_PARTS = [words('Wheel 14, rear'), code(LOG, 'truing'), words('Trued by noon')]

describe('the parts of a text with a fence', () => {
  it('are the lines before the block, the lines of the block to the letter, and the lines after it; the word after the opening signs is said', () => {
    expect(fencedParts(fencedLog())).toEqual(THREE_PARTS)
  })

  it.each([
    ['tildes', fencedLog(TILDES)],
    ['a carriage return before every line feed', fencedLog(TICKS, '\r\n')],
    ['lone carriage returns', fencedLog(TICKS, '\r')],
  ])('are the same three with %s', (_name, text) => {
    expect(fencedParts(text)).toEqual(THREE_PARTS)
  })

  it('say no word where nothing but blanks stands after the opening signs', () => {
    expect(fencedParts(`${TICKS}  \nhub\n${TICKS}`)).toEqual([code('hub')])
  })

  it.each(MORE_THAN_A_WORD)('say all that stands behind the opening signs, the blanks at its ends cut: $name', ({ text }) => {
    expect(fencedParts(text)[0]).toMatchObject({ code: true, word: text.split('\n')[0].slice(TICKS.length).trim() })
  })

  it('hold every letter of a text, in their lines or in the word of a fence: the texts with more than a word behind a fence and 1,000 made texts', () => {
    const next = numbersOf(2740)
    const texts = [...MORE_THAN_A_WORD.map((one) => one.text), ...Array.from({ length: 1_000 }, () => madeFencedText(next, MADE_LINES_WITH_WORDED_FENCES))]
    let behindSigns = 0
    for (const text of texts) {
      const parts = fencedParts(text)
      const onFences = parts.reduce((count, part) => count + (part.code ? lettersOf(part.word) : 0), 0)
      expect(parts.reduce((count, part) => count + lettersOf(part.text), onFences), JSON.stringify(text)).toBe(lettersOf(text))
      behindSigns += onFences
    }
    // The made texts do hold words behind the signs: a maker that laid none would hold nothing.
    expect(behindSigns).toBeGreaterThan(1_000)
  })

  it('take a fence after three blanks for a fence, and after four for a line of words', () => {
    expect(fencedParts(`   ${TICKS}\nhub\n   ${TICKS}`)).toEqual([code('hub')])
    expect(fencedParts(`    ${TICKS}\nhub\n    ${TICKS}`)).toEqual([words(`    ${TICKS}\nhub\n    ${TICKS}`)])
  })

  it('keep a line of three backticks as a line of a block that a longer fence opened', () => {
    const four = `${TICKS}${sign(0x60)}`
    expect(fencedParts(`${four}\nhub\n${TICKS}\nrim\n${four}\ntyre`)).toEqual([code(`hub\n${TICKS}\nrim`), words('tyre')])
  })

  it('keep a fence of the other sign, and a fence with words after it, as lines of an open block', () => {
    expect(fencedParts(`${TICKS}\n${TILDES}\n${TICKS} not yet\n${TICKS}`)).toEqual([code(`${TILDES}\n${TICKS} not yet`)])
  })

  it('give a block with no text where nothing stands between two fences, and no lines between two blocks', () => {
    expect(fencedParts(`hub\n${TICKS}\n${TICKS}\n${TICKS}\nrim\n${TICKS}`)).toEqual([words('hub'), code(''), code('rim')])
  })

  it('give the lines to the end of the text to a fence that no line closes', () => {
    expect(fencedParts(`hub\n${TICKS}\nrim\n\ntyre\n`)).toEqual([words('hub'), code('rim\n\ntyre\n')])
    expect(fencedParts(`hub\n${TICKS}`)).toEqual([words('hub'), code('')])
  })

  it('keep the line breaks that end a text as lines with no words after the last block', () => {
    expect(fencedParts(`${TICKS}\nhub\n${TICKS}`)).toEqual([code('hub')])
    expect(fencedParts(`${TICKS}\nhub\n${TICKS}\n`)).toEqual([code('hub'), words('')])
    expect(fencedParts(`${TICKS}\nhub\n${TICKS}\n\n`)).toEqual([code('hub'), words('\n')])
  })

  it('are one part of words for a text with no fence, the empty text too', () => {
    expect(fencedParts('hub\n\nrim')).toEqual([words('hub\n\nrim')])
    expect(fencedParts('')).toEqual([words('')])
  })

  it('hold the blocks of code that the reader reads of the same text as a note, for 1,000 made texts', () => {
    const next = numbersOf(2728)
    let blocks = 0
    for (let made = 0; made < 1_000; made += 1) {
      const text = madeFencedText(next)
      const kept = fencedParts(text).flatMap((part) => (part.code ? codeOf(readExplanation([{ block: 'code', text: part.text }], AS_NOTE).blocks) : []))
      expect(kept, JSON.stringify(text)).toEqual(codeOf(blocksOfMarks(text, [], AS_NOTE).blocks))
      blocks += kept.length
    }
    // The made texts do hold blocks: a maker that laid none would hold nothing.
    expect(blocks).toBeGreaterThan(300)
  })

  it('are 5,000 parts, every other one a block of one line, for a text of 5,000 fences with a line under each', () => {
    const parts = fencedParts(Array.from({ length: 5_000 }, () => `${TICKS}\nx`).join('\n'))
    expect(parts).toHaveLength(5_000)
    expect(parts.filter((part) => part.code)).toHaveLength(2_500)
  })
})
