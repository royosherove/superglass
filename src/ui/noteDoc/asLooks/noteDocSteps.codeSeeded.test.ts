import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { JPEG, PNG } from '../../../model/testing/pictures'
import type { ExplanationBlock } from '../../../model/types'
import { linked } from './noteDocLinkStep'
import { asKind, BLOCKS_FULL, deleted, EMPTY_ALREADY, homesOf, ITEMS_FULL, keepsWhatIsRead, marked, newParagraph, NO_ROOM, NOT_SAID, NOTHING_ABOVE, NOTHING_SELECTED, NOTHING_TO_DELETE, RUNS_FULL, typed, wordsByLine } from './noteDocSteps'
import type { Caret, LineKind, Place, Range, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { numbersOf } from './noteDocStepsTexts'
import { CODE_AS_MARKDOWN, WORDS_NOT_A_LINK } from '../noteDocWords'

/**
 * Made notes with blocks of code among paragraphs, headings, lists and pictures, the same at every run, and
 * twenty random steps on each. After every step that was done the note is read again as itself, and every block
 * of code that no range held is the same text, at the same place among the blocks of code.
 */

const NOTES = 1_000
const STEPS = 20

const TICK = '`'
/** Lines that a block may hold: blanks at their ends, a tab, no letter at all, and lines that begin as a fence of three does. */
const CODE_LINES = ['cone 06', '  hold 10 min  ', '\tramp 100', '', TICK.repeat(3), `${TICK.repeat(3)}ash`, '~~~', '# no heading', '- no item', '**no mark**', '![no](picture 1)']
const WORDS = ['Bisque firing', 'Glaze *firing*', 'Unload at **noon**', 'Raku', 'Shelf `three`']
const KEYS = ['a', 'kiln ', ' ', '*', TICK, '~', '# ', '- ', '[', 'x\ny']
const KINDS: readonly LineKind[] = ['text', 'heading', 'bullet', 'number']
const REASONS = [BLOCKS_FULL, CODE_AS_MARKDOWN, EMPTY_ALREADY, ITEMS_FULL, NO_ROOM, NOT_SAID, NOTHING_ABOVE, NOTHING_SELECTED, NOTHING_TO_DELETE, RUNS_FULL, WORDS_NOT_A_LINK]

const codes = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))

/** The Markdown of a made note, and the pictures that it names. */
function madeNote(next: () => number): { markdown: string; pictures: string[] } {
  const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const pictures: string[] = []
  const parts: string[] = []
  const code = (): string => {
    const lines = ['kiln log', ...Array.from({ length: 1 + Math.floor(next() * 4) }, () => pick(CODE_LINES)), 'end of log']
    const fence = TICK.repeat(4 + Math.floor(next() * 2))
    return `${fence}\n${lines.join('\n')}\n${fence}`
  }
  const count = 2 + Math.floor(next() * 6)
  for (let part = 0; part < count; part += 1) {
    const kind = next()
    if (kind < 0.3) parts.push(code())
    else if (kind < 0.55) parts.push(pick(WORDS))
    else if (kind < 0.7) parts.push(`## ${pick(WORDS)}`)
    else if (kind < 0.85) parts.push(`- ${pick(WORDS)}\n- ${pick(WORDS)}`)
    else if (pictures.length < 3) parts.push(`![shelf](picture ${pictures.push(pick([PNG, JPEG]))})`)
  }
  parts.splice(Math.floor(next() * (parts.length + 1)), 0, code())
  return { markdown: parts.join('\n\n'), pictures }
}

/** A place of the note with the line that it stands in: among the words of a line, or before or after a line that has none. */
type Stood = Place & { line: number }

function placeIn(blocks: readonly ExplanationBlock[], next: () => number): Stood {
  const homes = homesOf(blocks)
  const line = Math.floor(next() * homes.length)
  const words = wordsByLine(blocks)[line]
  return { ...homes[line], line, offset: Math.floor(next() * ((words === null ? 1 : words.length) + 1)) }
}

const comesFirst = (a: Stood, b: Stood): boolean => a.line < b.line || (a.line === b.line && a.offset <= b.offset)

/** The blocks of code that stay where the words of a range go: those that the range does not hold from the place before to the place after. */
function codesOutside(blocks: readonly ExplanationBlock[], one: Stood, other: Stood): string[] {
  const [from, to] = comesFirst(one, other) ? [one, other] : [other, one]
  return homesOf(blocks).flatMap(({ block }, line) => {
    const there = blocks[block]
    if (there.block !== 'code') return []
    const held = comesFirst(from, { block, item: 0, line, offset: 0 }) && comesFirst({ block, item: 0, line, offset: 1 }, to)
    return held ? [] : [there.text]
  })
}

interface Tried {
  done: number
  taken: number
  refused: Map<string, number>
}

function oneNote(seed: number, tried: Tried): void {
  const next = numbersOf(seed)
  const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const { markdown, pictures } = madeNote(next)
  let blocks = blocksOfMarks(markdown, pictures, AS_NOTE).blocks
  expect(keepsWhatIsRead(blocks), `seed ${seed}: the made note`).toBe(true)
  let caret: Caret = placeIn(blocks, next)
  for (let step = 0; step < STEPS && blocks.length > 0; step += 1) {
    const here: Caret = next() < 0.6 ? caret : placeIn(blocks, next)
    const [from, to] = [placeIn(blocks, next), placeIn(blocks, next)]
    const range: Range = { from, to }
    const chance = next()
    let stepped: Stepped
    let stay = codes(blocks)
    if (chance < 0.08) stepped = marked(blocks, range, pick(['strong', 'em', 'code'] as const), next() < 0.7)
    else if (chance < 0.12) stepped = asKind(blocks, range, pick(KINDS))
    else if (chance < 0.16) stepped = linked(blocks, range, next() < 0.7 ? 'https://kiln.example/log' : null)
    else if (chance < 0.26) {
      stepped = chance < 0.21 ? deleted(blocks, range, 'back') : typed(blocks, range, pick(KEYS))
      stay = codesOutside(blocks, from, to)
    } else if (chance < 0.42) stepped = deleted(blocks, here, 'back')
    else if (chance < 0.5) stepped = deleted(blocks, here, 'forward')
    else if (chance < 0.6) stepped = newParagraph(blocks, here)
    else if (chance < 0.66) stepped = asKind(blocks, here, pick(KINDS))
    else stepped = typed(blocks, here, pick(KEYS))
    const said = `seed ${seed}, step ${step}`
    if (!stepped.ok) {
      expect(REASONS, said).toContain(stepped.why)
      tried.refused.set(stepped.why, (tried.refused.get(stepped.why) ?? 0) + 1)
      continue
    }
    heldAfter(stepped)
    expect(keepsWhatIsRead(stepped.blocks), said).toBe(true)
    expect(codes(stepped.blocks), said).toEqual(stay)
    tried.done += 1
    if (stay.length < codes(blocks).length) tried.taken += 1
    blocks = stepped.blocks
    caret = stepped.caret
  }
}

describe('random steps on made notes that hold blocks of code', () => {
  it(`leave every block that no range held as it was, and the note read again as itself: ${NOTES} notes of ${STEPS} steps`, () => {
    const tried: Tried = { done: 0, taken: 0, refused: new Map() }
    for (let seed = 1; seed <= NOTES; seed += 1) oneNote(seed, tried)
    // The steps are not all refused, some take a block with a range, and some are answered by the sentence of a block.
    expect(tried.done).toBeGreaterThan(NOTES * 8)
    expect(tried.taken).toBeGreaterThan(50)
    expect(tried.refused.get(CODE_AS_MARKDOWN) ?? 0).toBeGreaterThan(100)
  })
})
