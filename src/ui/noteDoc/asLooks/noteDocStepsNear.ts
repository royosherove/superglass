import { wordsOfRuns } from '../../../model/explanation'
import { blocksOfMarks, joined, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun } from '../../../model/types'
import { blocksOf, EMPTY_ALREADY, homesOf, isEmpty, linesOf, NOTHING_ABOVE, sameBlocks, sideOf, sideWith, standsWhole } from './noteDocSteps'
import type { Around, Caret, Line, Side, Stepped } from './noteDocSteps'

/**
 * Many steps that follow each other at one caret, as a text of many lines takes them. A step of
 * ./noteDocSteps.ts writes every line it is handed as Markdown and reads it back. Here, once a step was done on
 * the whole note, each next one is handed the lines near the caret alone, as a note of their own, and is told
 * what stands around them (`Around`): the lines that the caret has left behind and those after it are kept
 * aside as they were read. At the end the whole note is written and read once, and what is read must be the
 * lines that the steps left. So a line costs what its own words cost, however long the note is, and the look
 * still shows nothing that the Markdown does not say.
 *
 * WORDS HELD ASIDE. A text laid into the middle of a long line would pay for the words after the caret at every
 * step: each of its lines is typed in front of them and parted from them again. While those words are plain (no
 * mark begins or ends in them, and no line), all but their first few are held aside. The steps are the same
 * steps in the same order, on a line that ends in those few: what the reader makes of a line, and where it puts
 * the caret, is settled by the first sign after the first blank of plain words, whatever follows them. The words
 * held are counted in the bound of the note. A step that touches the few is taken again with all of them in
 * their line, and they stand there again at the end.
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
  /** The plain words at the end of the last of the lines near the caret, while most of them are held aside. */
  held?: Held
}

interface Held {
  /** The first of the plain words, which stay in the line: up to the first sign after their first blank. */
  stays: string
  /** The words after those, as they stood. */
  rest: string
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
const withoutLinesBefore = (caret: Caret): Caret => (caret.opens === undefined ? { ...caret, block: 0, item: 0 } : { ...caret, ...OPEN_BEFORE })

/** How many lines stand before the line of a caret: with an open line, its own line is one of them. */
const linesBefore = (line: number, caret: Caret): number => (caret.opens === undefined ? line : line + 1)

/**
 * A note taken apart around its caret: null where it holds a picture, whose number in the Markdown is said by
 * the pictures before it, or a block of code, which the walk near the caret does not know, or has no such place. A line with no words is left out on both sides: the next step
 * would not keep it.
 */
function nearOf({ blocks, caret }: Done): Near | null {
  const lines = linesOf(blocks)
  const line = lineAt(blocks, caret)
  if (lines.some(standsWhole) || (line < 0 && caret.block !== -1)) return null
  const from = linesBefore(line, caret)
  const to = caret.opens === undefined ? from + 1 : from
  const before = lines.slice(0, from).filter((one) => !isEmpty(one))
  const after = lines.slice(to).filter((one) => !isEmpty(one))
  return { before, behind: sideOf(before, 'last'), blocks: blocksOf(lines.slice(from, to)), caret: withoutLinesBefore(caret), after, ahead: sideOf(after, 'first'), stepped: false }
}

/** What a mark or a line begins or ends with: a star, a backtick, a closing bracket, a line break. */
const MARKS_AND_BREAKS = /[`*\]\n]/
/** Words up to the first sign after their first blank. */
const TO_THE_SECOND_WORD = /^\s*\S+\s+\S/u
/** Fewer characters than these are not held aside: a step reads them as fast. */
const WORTH_HOLDING = 64

const isBare = (run: ExplanationRun | undefined): run is ExplanationRun => run !== undefined && !run.strong && !run.em && !run.code && run.link === undefined

const withText = (side: Side, more: number): Side => ({ ...side, text: side.text + more })

/** Holds aside the plain words after the caret in the last of the lines near it, where they are plain to the end of the line and enough of them. */
function hold(near: Near): void {
  const lines = linesOf(near.blocks)
  const at = lines.length - 1
  if (near.held || near.caret.opens !== undefined || at < 0 || lineAt(near.blocks, near.caret) !== at) return
  const { runs } = lines[at]
  const last = runs[runs.length - 1]
  if (!isBare(last)) return
  const plain = last.text.slice(Math.max(near.caret.offset - (wordsOfRuns(runs).length - last.text.length), 0))
  const stays = MARKS_AND_BREAKS.test(plain) ? undefined : TO_THE_SECOND_WORD.exec(plain)?.[0]
  if (stays === undefined || plain.length - stays.length < WORTH_HOLDING) return
  const rest = plain.slice(stays.length)
  lines[at] = { ...lines[at], runs: [...runs.slice(0, -1), { text: last.text.slice(0, last.text.length - rest.length) }] }
  Object.assign(near, { blocks: blocksOf(lines), ahead: withText(near.ahead, rest.length), held: { stays, rest } })
}

/** Whether the few words that stayed still end the last line as plain words, with the caret before them: no step has touched them. */
function standsIn(near: Near, { stays }: Held): boolean {
  const lines = linesOf(near.blocks)
  const at = lines.length - 1
  const runs = at < 0 ? [] : lines[at].runs
  const last = runs[runs.length - 1]
  if (!isBare(last) || !last.text.endsWith(stays)) return false
  const line = lineAt(near.blocks, near.caret)
  return line < at || (near.caret.opens === undefined && near.caret.offset <= wordsOfRuns(runs).length - stays.length)
}

/** The words held aside stand at the end of their line again. */
function letGo(near: Near): void {
  const { held } = near
  if (!held) return
  const lines = linesOf(near.blocks)
  const last: Line = lines.pop() ?? { kind: 'text', runs: [] }
  lines.push({ ...last, runs: joined([...last.runs, { text: held.rest }]) })
  Object.assign(near, { blocks: blocksOf(lines), ahead: withText(near.ahead, -held.rest.length), held: undefined })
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

/**
 * One step while words are held aside. It is kept where it left the few that stayed as they were, and where it
 * was refused for where the caret stands, before a line is written. Any other step is taken again with the words
 * back in their line: where the reader takes some of the few for a mark, the caret is carried by all of them.
 */
function stepHolding(near: Near, held: Held, step: Step): string | undefined {
  const { before, behind, blocks, caret, stepped } = near
  const lines = before.length
  const refused = stepNear(near, step)
  if (refused === undefined ? standsIn(near, held) : refused === EMPTY_ALREADY || refused === NOTHING_ABOVE) return refused
  before.length = lines
  Object.assign(near, { behind, blocks, caret, stepped })
  letGo(near)
  return stepNear(near, step)
}

/** One step where the walk stands. */
export function walked(walk: Walk, step: Step): Walked {
  if (walk.goes !== 'near') {
    const stepped = step(walk.whole.blocks, walk.whole.caret)
    return stepped.ok ? { walk: { whole: stepped, goes: walk.goes === 'whole' ? 'whole' : 'near' } } : { walk, refused: stepped.why }
  }
  const near = walk.near ?? nearOf(walk.whole)
  if (!near) return walked({ whole: walk.whole, goes: 'whole' }, step)
  hold(near)
  const refused = near.held ? stepHolding(near, near.held, step) : stepNear(near, step)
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
  letGo(near)
  const lines = [...near.before, ...linesOf(near.blocks), ...near.after]
  const { blocks } = blocksOfMarks(marksOfBlocks(blocksOf(lines)), [], AS_NOTE)
  if (!sameBlocks(linesOf(blocks), lines)) return null
  return { ok: true, blocks, caret: caretIn(blocks, lines, near) }
}
