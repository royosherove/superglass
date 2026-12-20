import { wordsOfRuns } from '../../../model/explanation'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'
import { blocksOf, homesOf, isEmpty, linesOf, sideOf, sideWith } from './noteDocSteps'
import type { Around, Caret, Line, Side, Stepped } from './noteDocSteps'

/**
 * Many steps that follow each other at one caret, as a text of many lines takes them. A step of
 * ./noteDocSteps.ts writes every line it is handed as Markdown and reads it back. Here, once a step was done on
 * the whole note, each next one is handed the lines near the caret alone, as a note of their own, and is told
 * what stands around them (`Around`): the lines that the caret has left behind and those after it are kept
 * aside as they were read. At the end the whole note is written and read once, and what is read must be the
 * lines that the steps left. So a line costs what its own words cost, however long the note is, and the look
 * still shows nothing that the Markdown does not say.
 */

type Done = Extract<Stepped, { ok: true }>

/** A step at a caret, on a whole note or, with `around`, on a few lines of one. */
export type Step = (blocks: readonly ExplanationBlock[], at: Caret, around?: Around) => Stepped

/** A note taken apart around its caret. It belongs to one walk, which adds to it in place. */
interface Near {
  /** The lines before those near the caret; the caret leaves more behind as it goes on. */
  before: Line[]
  /** What `before` comes to. */
  behind: Side
  /** The lines near the caret as a note of their own, and the caret in it. */
  blocks: ExplanationBlock[]
  caret: Caret
  after: readonly Line[]
  ahead: Side
  /** Whether a step was done since the note was taken apart. */
  stepped: boolean
}

/**
 * Where a walk stands. `whole` is the note with its caret after the last step on all of it. Steps go `whole`
 * for good, or `whole once`: until one is done, after which the note is as its Markdown reads; then `near`.
 */
export interface Walk {
  whole: Done
  goes: 'whole' | 'whole once' | 'near'
  near?: Near
}

/** A walk after one more step, or as it was with the reason the step was not done. */
export interface Walked {
  walk: Walk
  refused?: string
}

const OPEN_BEFORE = { block: -1, item: 0, offset: 0 }

/** The line of a caret among the lines of its blocks; -1 for a line that stands open before the first, and where there is no such line. */
const lineAt = (blocks: readonly ExplanationBlock[], caret: Caret): number => homesOf(blocks).findIndex((home) => home.block === caret.block && home.item === caret.item)

/** A caret as it stands in its own line and the lines after it, once the lines before are taken away. */
const withoutLinesBefore = (caret: Caret): Caret => (caret.opens === undefined ? { ...caret, block: 0, item: 0 } : { ...OPEN_BEFORE, opens: caret.opens })

/** How many lines stand before the line of a caret: with an open line, its own line is one of them. */
const linesBefore = (line: number, caret: Caret): number => (caret.opens === undefined ? line : line + 1)

/**
 * A note taken apart around its caret: null where it holds a picture, whose number in the Markdown is said by
 * the pictures before it, or has no such place. A line with no words is left out on both sides: the next step
 * would not keep it.
 */
function nearOf({ blocks, caret }: Done): Near | null {
  const lines = linesOf(blocks)
  const line = lineAt(blocks, caret)
  if (lines.some((one) => one.picture) || (line < 0 && caret.block !== -1)) return null
  const from = linesBefore(line, caret)
  const to = caret.opens === undefined ? from + 1 : from
  const before = lines.slice(0, from).filter((one) => !isEmpty(one))
  const after = lines.slice(to).filter((one) => !isEmpty(one))
  return { before, behind: sideOf(before, 'last'), blocks: blocksOf(lines.slice(from, to)), caret: withoutLinesBefore(caret), after, ahead: sideOf(after, 'first'), stepped: false }
}

/** One step on the lines near the caret, which are then what it left; the reason where it was not done, and nothing changes. */
function stepNear(near: Near, step: Step): string | undefined {
  const lines = linesOf(near.blocks)
  const line = lineAt(near.blocks, near.caret)
  const known = line >= 0 || near.caret.block === -1
  const from = known ? linesBefore(line, near.caret) : 0
  // The step would not keep a line with no words: it is not kept aside either.
  const left = lines.slice(0, from).filter((one) => !isEmpty(one))
  const behind = left.reduce(sideWith, near.behind)
  const stepped = step(blocksOf(lines.slice(from)), known ? withoutLinesBefore(near.caret) : near.caret, { before: behind, after: near.ahead })
  if (!stepped.ok) return stepped.why
  near.before.push(...left)
  Object.assign(near, { behind, blocks: stepped.blocks, caret: stepped.caret, stepped: true })
  return undefined
}

/** One step where the walk stands. */
export function walked(walk: Walk, step: Step): Walked {
  if (walk.goes !== 'near') {
    const stepped = step(walk.whole.blocks, walk.whole.caret)
    return stepped.ok ? { walk: { whole: stepped, goes: walk.goes === 'whole' ? 'whole' : 'near' } } : { walk, refused: stepped.why }
  }
  const near = walk.near ?? nearOf(walk.whole)
  if (!near) return walked({ whole: walk.whole, goes: 'whole' }, step)
  const refused = stepNear(near, step)
  return refused === undefined ? { walk: { ...walk, near } } : { walk: { ...walk, near }, refused }
}

/** The caret of the lines near it as it stands in the whole note. */
function caretIn(blocks: readonly ExplanationBlock[], lines: readonly Line[], { before, blocks: nearBlocks, caret }: Near): Caret {
  const homes = homesOf(blocks)
  if (caret.block !== -1) return { ...caret, ...homes[before.length + lineAt(nearBlocks, caret)] }
  const last = before.length - 1
  return last < 0 ? caret : { ...caret, ...homes[last], offset: wordsOfRuns(lines[last].runs).length }
}

/**
 * The note and the caret at the end of a walk. Where steps were done near the caret, the whole note is written
 * and read here, once: null where what is read is not the lines that the steps left, and nothing is to be kept
 * of the walk.
 */
export function ended({ whole, near }: Walk): Stepped | null {
  if (!near?.stepped) return whole
  const lines = [...near.before, ...linesOf(near.blocks), ...near.after]
  const { blocks } = blocksOfMarks(marksOfBlocks(blocksOf(lines)), [], AS_NOTE)
  if (JSON.stringify(linesOf(blocks)) !== JSON.stringify(lines)) return null
  return { ok: true, blocks, caret: caretIn(blocks, lines, near) }
}
