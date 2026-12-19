import { beforeEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../../../testing/time'
import type { ExplanationBlock } from '../../../model/types'
import { asKind, deleted, marked, newParagraph, typed } from './noteDocSteps'
import type { Stepped } from './noteDocSteps'
import { blocksOfNote } from './noteDocStepsTexts'

/** What the steps hand the one writer and the one reader of marks: how often, and how many characters. */
const handed = vi.hoisted(() => ({ writes: 0, reads: 0, characters: 0 }))

vi.mock('../../../model/explanationMarks', async (original) => {
  const real = await original<typeof import('../../../model/explanationMarks')>()
  return {
    ...real,
    marksOfBlocks: (...asked: Parameters<typeof real.marksOfBlocks>) => {
      handed.writes += 1
      return real.marksOfBlocks(...asked)
    },
    blocksOfMarks: (...asked: Parameters<typeof real.blocksOfMarks>) => {
      handed.reads += 1
      handed.characters += asked[0].length
      return real.blocksOfMarks(...asked)
    },
  }
})

const PARAGRAPH = 'Some *words* of a **note** with `code` in a line.'

/** A note of about `size` characters of Markdown, in paragraphs. */
const noteOf = (size: number): ExplanationBlock[] => blocksOfNote(Array.from({ length: Math.floor(size / (PARAGRAPH.length + 2)) }, () => PARAGRAPH).join('\n\n'))

const middle = { block: 20, item: 0, offset: 7 }
const STEPS: ReadonlyArray<readonly [name: string, step: (blocks: ExplanationBlock[]) => Stepped]> = [
  ['a letter typed', (blocks) => typed(blocks, middle, 'x')],
  ['Backspace', (blocks) => deleted(blocks, middle, 'back')],
  ['Enter', (blocks) => newParagraph(blocks, middle)],
  ['a mark over a range', (blocks) => marked(blocks, { from: { ...middle, offset: 0 }, to: { ...middle, offset: 4 } }, 'strong', true)],
  ['the kind of a line', (blocks) => asKind(blocks, middle, 'bullet')],
]

describe('the cost of one step on a note as it looks', () => {
  beforeEach(() => {
    Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
  })

  it.each(STEPS)('is the note written twice and read once, at any size: %s', (_name, step) => {
    for (const size of [2_500, 5_000, 9_900]) {
      const note = noteOf(size)
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(step(note).ok).toBe(true)
      expect(handed).toMatchObject({ writes: 2, reads: 1 })
      expect(handed.characters).toBeGreaterThan(size * 0.9)
      expect(handed.characters).toBeLessThanOrEqual(size + 8)
    }
  })

  itByTheClock('grows with the size of the note and no faster: four times the note in under twelve times the time', () => {
    const timeAt = (size: number): number => {
      const note = noteOf(size)
      return quickestOf(5, () => typed(note, middle, 'x'), steadyMs)
    }
    expect(timeAt(9_900)).toBeLessThan(timeAt(2_475) * 12)
  })
})
