import { expect } from 'vitest'
import { wordsOfRuns } from '../../../model/explanation'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'
import { typed } from './noteDocSteps'
import type { Caret, Stepped } from './noteDocSteps'
import { writtenAndRead } from './noteDocStepsTexts'

/** The words of the line of a caret; undefined where the blocks have no such line. */
function wordsAt(blocks: readonly ExplanationBlock[], caret: Caret): string | undefined {
  const block = blocks[caret.block]
  if (block === undefined) return undefined
  // Beside a picture or a block of code: before it or after it, as one sign would be; its line with no words yet stands after it.
  if (block.block === 'picture' || block.block === 'code' || block.block === 'video') return caret.item !== 0 ? undefined : caret.opens !== undefined ? '' : ' '
  const runs = block.block === 'list' ? block.items[caret.item] : caret.item === 0 ? block.runs : undefined
  return runs && wordsOfRuns(runs)
}

const pairAt = (words: string, offset: number): boolean => /[\ud800-\udbff]/.test(words.charAt(offset - 1)) && /[\udc00-\udfff]/.test(words.charAt(offset))

/**
 * What every step that was done is held to: the way back to Markdown and forward gives the same blocks, within
 * the bounds of a note, and the caret stands at a place of those blocks (in the words of a line, or before or after
 * a picture or a block of code), never between the two units of one character.
 */
export function heldAfter(stepped: Stepped): asserts stepped is Extract<Stepped, { ok: true }> {
  if (!stepped.ok) throw new Error(`refused: ${stepped.why}`)
  const { blocks, caret } = stepped
  expect(writtenAndRead(blocks)).toEqual(blocks)
  expect(marksOfBlocks(blocks).length).toBeLessThanOrEqual(AS_NOTE.bounds.text)
  expect(blocks.length).toBeLessThanOrEqual(AS_NOTE.bounds.blocks)
  for (const block of blocks) if (block.block === 'list') expect(block.items.length).toBeLessThanOrEqual(AS_NOTE.bounds.items)
  // A size is said of an open heading alone.
  if (caret.level !== undefined) expect(caret.opens).toBe('heading')
  if (caret.block === -1) {
    expect(caret).toEqual({ block: -1, item: 0, offset: 0, opens: caret.opens, level: caret.level })
    expect(caret.opens).toBeDefined()
    return
  }
  const words = wordsAt(blocks, caret)
  expect(words, `a caret at ${JSON.stringify(caret)}`).toBeDefined()
  expect(caret.offset).toBeGreaterThanOrEqual(0)
  expect(caret.offset).toBeLessThanOrEqual(words?.length ?? 0)
  expect(pairAt(words ?? '', caret.offset), `between two halves: ${JSON.stringify(caret)}`).toBe(false)
  if (caret.opens !== undefined) expect(caret.offset).toBe(words?.length)
}

/** Letters typed one after another from a caret, each a step held to what every step is held to: the note and the caret after the last. */
export function typedOneByOne(blocks: readonly ExplanationBlock[], caret: Caret, letters: string): Extract<Stepped, { ok: true }> {
  let at: Extract<Stepped, { ok: true }> = { ok: true, blocks: [...blocks], caret }
  for (const letter of letters) {
    const stepped = typed(at.blocks, at.caret, letter)
    heldAfter(stepped)
    at = stepped
  }
  return at
}

/** The caret at the end of the last line of a note. */
export function endOf(blocks: readonly ExplanationBlock[]): Caret {
  const block = blocks.length - 1
  const last = blocks[block]
  if (last === undefined || last.block === 'picture' || last.block === 'code' || last.block === 'video') return { block: -1, item: 0, offset: 0, opens: 'text' }
  const item = last.block === 'list' ? last.items.length - 1 : 0
  const runs = last.block === 'list' ? last.items[item] : last.runs
  return { block, item, offset: runs.reduce((sum, run) => sum + run.text.length, 0) }
}
