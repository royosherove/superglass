import { wordsOfRuns } from '../../../model/explanation'
import { blocksOfMarks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock, HeadingDepth } from '../../../model/types'
import { asKind, deleted, homesOf, linesOf, standsWhole } from './noteDocSteps'
import type { Caret, LineKind, Place, Range, Stepped } from './noteDocSteps'

/**
 * THE KIND OF A LINE OF THE LOOK, CHANGED BY A PERSON: by the mark of a list or of a heading typed at the start
 * of a line, and by the buttons over the look. Pure, as the steps are (./noteDocSteps.ts), and made of them.
 * WHAT A MARK IS, THE ONE READER OF A NOTE SAYS: this file asks it and holds no rule of its own.
 */

type Homes = ReturnType<typeof homesOf>

/** Which line a place is in, among the lines of these homes; -1 where it is in none. */
const lineIn = (homes: Homes, place: Pick<Place, 'block' | 'item'>): number => homes.findIndex((home) => home.block === place.block && home.item === place.item)

/** A word that stands in for the words of a line, where the reader is asked what stands before them. */
const SOME_WORD = 'x'

/** What a line begins as: its kind and, for a heading under the first size, its size. */
interface Begins {
  kind: Exclude<LineKind, 'text'>
  level?: HeadingDepth
}

/** What the reader of a note takes `mark`, a blank and a word for: a heading or an item of that word alone, or null. */
function begunBy(mark: string): Begins | null {
  const blocks = blocksOfMarks(`${mark} ${SOME_WORD}`, [], AS_NOTE).blocks
  const [block] = blocks
  if (blocks.length !== 1 || block.block === 'text' || block.block === 'picture' || block.block === 'code' || block.block === 'video') return null
  const runs = block.block === 'list' ? block.items[0] : block.runs
  if (wordsOfRuns(runs) !== SOME_WORD) return null
  return block.block === 'list' ? { kind: block.ordered ? 'number' : 'bullet' } : { kind: 'heading', level: block.level }
}

/**
 * A BLANK TYPED AFTER A MARK THAT BEGINS A LINE: where the words from the start of a paragraph to the caret are
 * such a mark (a dash, a number and a dot, one to six hashes: whatever the reader of a note reads so), the mark
 * goes and the line is a list item or a heading of that size, at once, with the words after the caret; with
 * none, it stands open. One step. Null where the blank is a blank like any other.
 */
export function begunAsTyped(blocks: readonly ExplanationBlock[], at: Caret | Range, typed: string): Stepped | null {
  if (typed !== ' ' || 'from' in at || at.opens !== undefined || at.space || at.offset === 0) return null
  const line = linesOf(blocks)[lineIn(homesOf(blocks), at)]
  if (line?.kind !== 'text' || standsWhole(line)) return null
  const before = wordsOfRuns(line.runs).slice(0, at.offset)
  // A mark that begins a line is its first word: after a blank the reader is not asked, so it is asked once a line.
  const begins = /\s/u.test(before) ? null : begunBy(before)
  if (!begins) return null
  const without = deleted(blocks, { from: { ...at, offset: 0 }, to: at }, 'back')
  return without.ok ? asKind(without.blocks, without.caret, begins.kind, begins.level) : without
}

/** The kinds that a button of the look puts on a line, and takes off a line that has them. */
export type PressedKind = 'bullet' | 'heading'

/**
 * A press on the button of a list or of a heading: the line of the caret, or every line of words that the
 * selection reaches, becomes one; where each of them is one already, a paragraph again. Null beside a picture
 * or a block of code, which is neither.
 */
export function kindPressed(blocks: readonly ExplanationBlock[], at: Caret | Range, kind: PressedKind): Stepped | null {
  const homes = homesOf(blocks)
  const lineOf = (place: Place): number => lineIn(homes, place)
  const lines = linesOf(blocks)
  const open = 'from' in at ? undefined : at.opens
  const [first, last] = ('from' in at ? [lineOf(at.from), lineOf(at.to)] : [lineOf(at), lineOf(at)]).sort((one, other) => one - other)
  const reached = open !== undefined ? [] : lines.slice(first, last + 1).filter((line) => !standsWhole(line))
  if (open === undefined && reached.length === 0) return null
  const has = open === undefined ? reached.every((line) => line.kind === kind) : open === kind
  return asKind(blocks, at, has ? 'text' : kind)
}

/**
 * The words of a selection in a note whose lines changed their kinds: lines of one list are one block, so a
 * place is another after such a step, in the same line at the same letter. Undefined where the lines are not
 * as many as they were.
 */
export function sameWordsIn(before: readonly ExplanationBlock[], after: readonly ExplanationBlock[], { from, to }: Range): Range | undefined {
  const [was, homes] = [homesOf(before), homesOf(after)]
  if (was.length !== homes.length) return undefined
  const [first, last] = [homes[lineIn(was, from)], homes[lineIn(was, to)]]
  return first && last ? { from: { ...first, offset: from.offset }, to: { ...last, offset: to.offset } } : undefined
}
