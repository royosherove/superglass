import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { LIMITS } from '../../../model/validate'
import { withinBound } from '../noteDocBound'
import { homesOf, typed } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { sign } from './noteDocStepsTexts'
import { isTypedAsItLooks } from './noteLooksGate'

/** Which sticky notes are typed into as they look. The words are a made-up firing log of a pottery. */

const TICKS = sign(0x60).repeat(3)
const fenced = (text: string): string => `${TICKS}\n${text}\n${TICKS}`
/** Fences around blanks alone, after a block of words: the reader lays no block of code for them. */
const amongWords = (blanks: string): string => `Bisque firing\n\n${fenced('cone 06')}\n\n${fenced(blanks)}\n\nUnload at noon`
const lettersOf = (letters: number): string => 'k'.repeat(letters)

/** What the dialog asks of a note as it opens: the note within its bound, read as a note. */
function typedInto(note: string): boolean {
  const held = withinBound(note)
  return isTypedAsItLooks(held, blocksOfMarks(held.text, [], AS_NOTE))
}

describe('a sticky note is typed into as it looks', () => {
  it.each<[name: string, note: string]>([
    ['words alone', 'Bisque firing at cone 06'],
    ['a block of code among its words', `Bisque firing\n\n${fenced('cone 06\n  hold 10 min')}\n\nUnload at noon`],
    ['a block of code that no fence closes', `Bisque firing\n\n${TICKS}\ncone 06`],
    ['as many letters as the dialog holds, in one block of code', fenced(lettersOf(LIMITS.label - fenced('').length))],
  ])('where it holds %s', (_name, note) => {
    expect(typedInto(note)).toBe(true)
  })

  it('and still is after a letter was typed in a line of words beside a block of code', () => {
    const { blocks } = blocksOfMarks(`Bisque firing\n\n${fenced('cone 06')}\n\nUnload at noon`, [], AS_NOTE)
    const stepped = typed(blocks, { ...homesOf(blocks)[0], offset: 6 }, 's')
    heldAfter(stepped)
    expect(typedInto(marksOfBlocks(stepped.blocks))).toBe(true)
  })
})

describe('a sticky note is typed as Markdown', () => {
  it.each<[name: string, note: string]>([
    ['a fence that carries a word', `${TICKS}kiln\ncone 06\n${TICKS}`],
    ['fences around three spaces', amongWords('   ')],
    ['fences around two blank lines', amongWords('\n')],
    ['fences around a tab', amongWords(sign(9))],
    ['fences around a blank that does not break (160)', amongWords(sign(160))],
    ['fences around a form feed (12)', amongWords(sign(12))],
    ['two fences with no line between them', `Bisque firing\n\n${TICKS}\n${TICKS}\n\nUnload at noon`],
    ['fences around a blank line, and no other block', `Bisque firing\n\n${fenced('')}`],
    ['a fence as its last line', `Bisque firing\n${TICKS}`],
    ['one letter more than the dialog holds, in words', lettersOf(LIMITS.label + 1)],
    ['one letter more than the dialog holds, in one block of code', fenced(lettersOf(LIMITS.label + 1 - fenced('').length))],
    ['more letters than the dialog holds, the bound among the lines of a block of code', `Kiln log\n\n${fenced(lettersOf(LIMITS.label))}\n\nUnload at noon`],
  ])('where it holds %s', (_name, note) => {
    expect(typedInto(note)).toBe(false)
  })
})
