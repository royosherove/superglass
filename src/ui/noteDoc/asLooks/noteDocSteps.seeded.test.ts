import { describe, expect, it } from 'vitest'
import { roomFor } from '../../../testing/time'
import type { ExplanationBlock } from '../../../model/types'
import {
  BLOCKS_FULL,
  EMPTY_ALREADY,
  ITEMS_FULL,
  NO_ROOM,
  NOT_SAID,
  NOTHING_ABOVE,
  NOTHING_SELECTED,
  NOTHING_TO_DELETE,
  RUNS_FULL,
  asKind,
  deleted,
  marked,
  newParagraph,
  typed,
} from './noteDocSteps'
import type { Caret, LineKind, Mark, Place, Range, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { FACE, HEBREW, TYPED_TEXTS, blocksOfNote, sign } from './noteDocStepsTexts'

/**
 * Random steps, the same at every run: each run begins at a typed text or at a note with no words and takes
 * twelve steps, the caret going on from where the step before left it three times of four. After every step
 * that was done the blocks are what the way back to Markdown and forward gives, within the bounds of a note,
 * and the caret stands at a whole character; a step that was not done says one of the reasons a step has.
 */

const RUNS = 5_000
const ROWS = 10
const STEPS = 12

/** A number from 0 to 1, the same sequence for the same seed. */
function numbersOf(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000
  }
}

/** What a person may type: words, the marks of Markdown by hand, and what is not seen, each by its number. */
const KEYS = ['a', 'b', 'c d', 'word ', ' ', '  ', '\n', '*', '**', '`', '#', '# ', '- ', '1. ', '[', ']', '(https://example.com/a)', '!', '>', '_', '\\', FACE, HEBREW, sign(0x200f), '\t', sign(0xd83d), sign(0xde00)]
const KINDS: readonly LineKind[] = ['text', 'heading', 'bullet', 'number']
const MARKS: readonly Mark[] = ['strong', 'em', 'code']
const REASONS = [BLOCKS_FULL, EMPTY_ALREADY, ITEMS_FULL, NO_ROOM, NOT_SAID, NOTHING_ABOVE, NOTHING_SELECTED, NOTHING_TO_DELETE, RUNS_FULL]

/** Every line of words with its block, its item and its length. */
function linesOf(blocks: readonly ExplanationBlock[]): Array<Place & { words: string }> {
  return blocks.flatMap((block, at) => {
    if (block.block === 'picture') return []
    const lines = block.block === 'list' ? block.items : [block.runs]
    return lines.map((runs, item) => ({ block: at, item, offset: 0, words: runs.map((run) => run.text).join('') }))
  })
}

interface Tried {
  done: number
  refused: Map<string, number>
}

function oneRun(seed: number, tried: Tried): void {
  const next = numbersOf(seed)
  const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const placeIn = (blocks: readonly ExplanationBlock[]): Place | undefined => {
    const lines = linesOf(blocks)
    if (lines.length === 0) return undefined
    const { words, ...line } = pick(lines)
    const offset = Math.floor(next() * (words.length + 1))
    const between = offset > 0 && /[\ud800-\udbff]/.test(words.charAt(offset - 1)) && /[\udc00-\udfff]/.test(words.charAt(offset))
    return { ...line, offset: between ? offset - 1 : offset }
  }
  let blocks = seed % 4 === 0 ? [] : blocksOfNote(TYPED_TEXTS[seed % TYPED_TEXTS.length][1])
  let caret: Caret = placeIn(blocks) ?? { block: -1, item: 0, offset: 0, opens: 'text' }
  for (let step = 0; step < STEPS; step += 1) {
    const here: Caret = next() < 0.75 ? caret : (placeIn(blocks) ?? caret)
    const [from, to] = [placeIn(blocks), placeIn(blocks)]
    const range: Range | undefined = from && to && { from, to }
    const chance = next()
    let stepped: Stepped
    if (range && chance < 0.1) stepped = marked(blocks, range, pick(MARKS), next() < 0.7)
    else if (range && chance < 0.14) stepped = deleted(blocks, range, 'back')
    else if (range && chance < 0.17) stepped = typed(blocks, range, pick(KEYS))
    else if (chance < 0.32) stepped = deleted(blocks, here, 'back')
    else if (chance < 0.37) stepped = deleted(blocks, here, 'forward')
    else if (chance < 0.47) stepped = newParagraph(blocks, here)
    else if (chance < 0.55) stepped = asKind(blocks, here, pick(KINDS))
    else stepped = typed(blocks, here, pick(KEYS))
    if (!stepped.ok) {
      expect(REASONS, `seed ${seed}, step ${step}`).toContain(stepped.why)
      tried.refused.set(stepped.why, (tried.refused.get(stepped.why) ?? 0) + 1)
      continue
    }
    try {
      heldAfter(stepped)
    } catch (error) {
      throw new Error(`seed ${seed}, step ${step}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
    tried.done += 1
    ;({ blocks, caret } = stepped)
  }
}

describe(`${RUNS.toLocaleString('en-US')} runs of ${STEPS} random steps on a note as it looks`, () => {
  // Measured: 1.6 s for the slowest row of the ten, on a machine with other work.
  it.each(Array.from({ length: ROWS }, (_, row) => row))(
    'end with blocks that the reader reads back the same: runs of row %i',
    (row) => {
      const tried: Tried = { done: 0, refused: new Map() }
      for (let run = 0; run < RUNS / ROWS; run += 1) oneRun(row * (RUNS / ROWS) + run, tried)
      const steps = (RUNS / ROWS) * STEPS
      // Most steps are done; the writer cannot say a few (a mark that would stand inside a word, or against a space).
      expect(tried.done / steps).toBeGreaterThan(0.6)
      expect((tried.refused.get(NOT_SAID) ?? 0) / steps).toBeLessThan(0.1)
    },
    roomFor(2),
  )
})
