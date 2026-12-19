import { wordsOfRuns } from '../../../model/explanation'
import { blocksOfMarks, joined, marksOfBlocks, picturesOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE, readExplanation } from '../../../model/explanationRead'
import type { ReadAs } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun } from '../../../model/types'

/**
 * The steps of typing a sticky note as it looks. Pure: each takes the blocks of a note and a caret or a range,
 * and gives the blocks after it and where the caret stands, or the reason it was not done.
 *
 * ONE TRUTH: the Markdown. Every step lays its change on the lines of the note, writes them by the one writer
 * (`marksOfBlocks`) and reads them back by the one reader (`blocksOfMarks`, as a note). The blocks a step gives
 * are what was read: written and read again they are the same blocks, so the look never shows what the Markdown
 * does not say; a step whose blocks would not be read again as themselves is not done, and says so. No rule of
 * what a mark is stands in this file.
 *
 * WHAT MARKDOWN CANNOT HOLD YET LIVES IN THE CARET: a blank line is nothing and a row loses the spaces at its
 * ends, so a line with no word in it and a space that waits for its word are said by the caret (`opens`,
 * `space`), and the next typed letter lays them.
 *
 * A picture is never changed by a step: no place is inside one, and what would take one out is refused.
 */

/** What a line of words is: a paragraph, a heading, or an item of a list with dots or with numbers. */
export type LineKind = 'text' | 'heading' | 'bullet' | 'number'

/** A mark over words that a step puts on or takes off. */
export type Mark = 'strong' | 'em' | 'code'

/**
 * A place in the words of a note: the block, the item of a list (0 elsewhere) and how many characters of that
 * line stand before it, in UTF-16 units. Never between the two units of one character.
 */
export interface Place {
  block: number
  item: number
  offset: number
}

/** Where a person types. */
export interface Caret extends Place {
  /**
   * A line of this kind with no word in it stands open after the caret's line, and the caret is in it. Block -1:
   * it stands before the first line, as in a note with no words.
   */
  opens?: LineKind
  /** A space was typed at the end of the line and waits for the word after it. */
  space?: true
}

/** Words from one place to another, in either order. */
export interface Range {
  from: Place
  to: Place
}

export type Stepped = { ok: true; blocks: ExplanationBlock[]; caret: Caret } | { ok: false; why: string }

export const NO_SUCH_PLACE = 'There is no such place in the words of the note.'
export const NOTHING_TO_DELETE = 'There is nothing to delete there.'
export const PICTURE_IN_THE_WAY = 'A picture stands there: no step takes a picture out.'
export const NOTHING_SELECTED = 'Select the words first.'
export const EMPTY_ALREADY = 'The line has no words yet.'
export const NOTHING_ABOVE = 'A line with no words above these would not be kept: type its words first.'
export const NOT_SAID = 'Markdown cannot say that here: nothing was changed.'

const { bounds } = AS_NOTE
export const NO_ROOM = `A sticky note holds ${bounds.text.toLocaleString('en-US')} characters, marks counted: there is no room for this.`
export const BLOCKS_FULL = `A sticky note holds ${bounds.blocks} paragraphs, headings and lists: there is no room for one more.`
export const ITEMS_FULL = `A list of a sticky note holds ${bounds.items} items: there is no room for one more.`
export const RUNS_FULL = `A line of a sticky note holds ${bounds.runs} stretches of marked words: there is no room for one more.`

/** The reader with room for one more of each: what passes a bound of a note is seen, and never cut in silence. */
const ONE_MORE: ReadAs = { ...AS_NOTE, bounds: { ...bounds, blocks: bounds.blocks + 1, items: bounds.items + 1, runs: bounds.runs + 1 } }

const refused = (why: string): Stepped => ({ ok: false, why })

/**
 * Typed words as a run keeps them, by the one reader of blocks: what is not seen in them is a space and several
 * spaces are one. The spaces at their ends stay: they are typed between words.
 */
function asWords(text: string): string {
  const [block] = readExplanation([{ block: 'text', runs: [{ text }] }], AS_NOTE).blocks
  return block?.block === 'text' ? wordsOfRuns(block.runs) : ''
}

/* ------------------------------------------------------------------ lines */

type Picture = Extract<ExplanationBlock, { block: 'picture' }>

/** One line of a note as a step sees it: a paragraph, a heading, one item of a list; or a picture, which has no words. */
interface Line {
  kind: LineKind
  runs: ExplanationRun[]
  picture?: Picture
}

function linesOf(blocks: readonly ExplanationBlock[]): Line[] {
  return blocks.flatMap((block): Line[] => {
    if (block.block === 'picture') return [{ kind: 'text', runs: [], picture: block }]
    if (block.block === 'list') return block.items.map((runs) => ({ kind: block.ordered ? 'number' : 'bullet', runs }))
    return [{ kind: block.block, runs: block.runs }]
  })
}

/** Lines as blocks: items of one kind that follow each other are one list, as the reader reads them. */
function blocksOf(lines: readonly Line[]): ExplanationBlock[] {
  const blocks: ExplanationBlock[] = []
  for (const { kind, runs, picture } of lines) {
    const last = blocks[blocks.length - 1]
    if (picture) blocks.push(picture)
    else if (kind === 'text' || kind === 'heading') blocks.push({ block: kind, runs })
    else if (last?.block === 'list' && last.ordered === (kind === 'number')) last.items.push(runs)
    else blocks.push({ block: 'list', ordered: kind === 'number', items: [runs] })
  }
  return blocks
}

/** The block and the item of every line, in the order of `linesOf`. */
function homesOf(blocks: readonly ExplanationBlock[]): Array<Pick<Place, 'block' | 'item'>> {
  return blocks.flatMap((block, at) => (block.block === 'list' ? block.items.map((_, item) => ({ block: at, item })) : [{ block: at, item: 0 }]))
}

const lengthOf = (line: Line): number => wordsOfRuns(line.runs).length

/** True for a line that Markdown would not keep: no word in it, and no code that holds a space. */
const isEmpty = (line: Line): boolean => !line.picture && line.runs.every((run) => !run.code && run.text.trim() === '')

const isFirstHalf = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff
const isSecondHalf = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff
/** True where `offset` stands between the two units of one character. */
const splitsAPair = (words: string, offset: number): boolean => offset > 0 && isFirstHalf(words.charCodeAt(offset - 1)) && isSecondHalf(words.charCodeAt(offset))

/** The runs of the words from `start` to `end` of a line. */
function part(runs: readonly ExplanationRun[], start: number, end: number): ExplanationRun[] {
  const out: ExplanationRun[] = []
  let passed = 0
  for (const run of runs) {
    const [from, to] = [Math.max(start - passed, 0), Math.min(end - passed, run.text.length)]
    if (from < to) out.push({ ...run, text: run.text.slice(from, to) })
    passed += run.text.length
  }
  return out
}

/** No mark at all: what typed words wear where the marks beside them cannot be said. */
const BARE: ExplanationRun = { text: '' }

/**
 * The marks that words typed at `offset` may wear, the likeliest first: those of the word they join (the words
 * before them; the words after them where a space or the start of the line stands before), those of the other
 * side, and none. Each as a run with no words.
 */
function wornAt(runs: readonly ExplanationRun[], offset: number): ExplanationRun[] {
  let passed = 0
  let before: ExplanationRun | undefined
  let after: ExplanationRun | undefined
  for (const run of runs) {
    const end = passed + run.text.length
    if (offset > passed && offset <= end) before = run
    if (offset >= passed && offset < end) after = run
    passed = end
  }
  const words = wordsOfRuns(runs)
  const joinsNext = /^[ \n]?$/.test(words.charAt(offset - 1)) && /^[^ \n]$/.test(words.charAt(offset))
  const sides = (joinsNext ? [after, before] : [before, after]).flatMap((run) => (run ? [{ ...run, text: '' }] : []))
  return [...sides, BARE].filter((run, at, all) => all.findIndex((other) => JSON.stringify(other) === JSON.stringify(run)) === at)
}

/* ------------------------------------------------- where a caret or a range stands */

/** A line by its index among the lines and a place in its words. */
interface Stood {
  line: number
  offset: number
}

/** Where a place stands among the lines; null where the note has no such place. A picture holds none. */
function stoodAt(blocks: readonly ExplanationBlock[], lines: readonly Line[], place: Place): Stood | null {
  const line = homesOf(blocks).findIndex((home) => home.block === place.block && home.item === place.item)
  if (line < 0 || lines[line].picture) return null
  const words = wordsOfRuns(lines[line].runs)
  const whole = Number.isInteger(place.offset) && place.offset >= 0 && place.offset <= words.length && !splitsAPair(words, place.offset)
  return whole ? { line, offset: place.offset } : null
}

/** The line after which a caret's open line stands (-1: before the first); null where the note has no such line. */
function openAfter(blocks: readonly ExplanationBlock[], caret: Caret): number | null {
  if (caret.block === -1) return -1
  const line = homesOf(blocks).findIndex((home) => home.block === caret.block && home.item === caret.item)
  return line < 0 ? null : line
}

const comesFirst = (a: Stood, b: Stood): boolean => a.line < b.line || (a.line === b.line && a.offset <= b.offset)

/** The two ends of a range as they stand, the earlier first; null where either is no place. */
function endsOf(blocks: readonly ExplanationBlock[], lines: readonly Line[], range: Range): [Stood, Stood] | null {
  const [from, to] = [stoodAt(blocks, lines, range.from), stoodAt(blocks, lines, range.to)]
  if (!from || !to) return null
  return comesFirst(from, to) ? [from, to] : [to, from]
}

/* --------------------------------------------- written, read, and the caret carried */

/** The lines after a step's change, before they are written, and where the caret stands in them. */
interface Laid {
  lines: Line[]
  /** The caret's line; with `opens`, the line after which the open line stands (-1: before the first). */
  line: number
  offset: number
  opens?: LineKind
  space?: true
}

/** The words of every line, a line break between two lines: where a caret stands is one number. */
const wordsOfLines = (lines: readonly Line[]): string => lines.map((line) => wordsOfRuns(line.runs)).join('\n')

const startOf = (lines: readonly Line[], line: number): number => lines.slice(0, line).reduce((sum, one) => sum + lengthOf(one) + 1, 0)

/**
 * Where a caret that stood at `at` among the characters `before` stands among those that stayed, `after`, and
 * whether a space before it went. Null where `after` holds a character that `before` does not: reading takes
 * marks and spaces away and adds nothing, so such a character is a mark the writer could not write as one.
 */
function carried(before: string, after: string, at: number): { at: number; spaceWent: boolean } | null {
  let stayed = 0
  let spaceStayed = false
  let i = 0
  for (let j = 0; j < after.length; j += 1) {
    while (i < before.length && before[i] !== after[j]) i += 1
    if (i === before.length) return null
    if (i < at) stayed += 1
    spaceStayed ||= i === at - 1
    i += 1
  }
  return { at: stayed, spaceWent: before[at - 1] === ' ' && !spaceStayed && after[stayed - 1] !== ' ' }
}

/** The line and the place in it of the `at`-th character of `wordsOfLines`; the end of the last line beyond them. */
function standingAt(lines: readonly Line[], at: number): Stood {
  let left = at
  for (let line = 0; line < lines.length; line += 1) {
    const length = lengthOf(lines[line])
    if (left <= length || line === lines.length - 1) return { line, offset: Math.min(left, length) }
    left -= length + 1
  }
  return { line: -1, offset: 0 }
}

/** The lines without those that have no words; the caret's own such line stands open after the line before it. */
function withoutEmptyLines(laid: Laid): Laid {
  const lines: Line[] = []
  let { line, offset, opens } = laid
  laid.lines.forEach((one, at) => {
    const stays = !isEmpty(one)
    if (stays) lines.push(one)
    if (at !== laid.line) return
    line = lines.length - 1
    if (stays || opens !== undefined) return
    opens = one.kind
    offset = line < 0 ? 0 : lengthOf(lines[line])
  })
  return { ...laid, lines, line, offset, opens }
}

/** What passes a bound of a note in what was read with room for one more, as a sentence; undefined where nothing does. */
function pastABound(blocks: readonly ExplanationBlock[]): string | undefined {
  if (blocks.length > bounds.blocks) return BLOCKS_FULL
  if (blocks.some((block) => block.block === 'list' && block.items.length > bounds.items)) return ITEMS_FULL
  return linesOf(blocks).some((line) => line.runs.length > bounds.runs) ? RUNS_FULL : undefined
}

/** Markdown read as the blocks of a note, with the pictures of `blocks` in hand and room for one more of each. */
const readAs = (markdown: string, blocks: readonly ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(markdown, picturesOfBlocks(blocks), ONE_MORE).blocks

/**
 * The end of every step: the lines written as Markdown and read back, within the bounds of a note, and the caret
 * carried to where it stands in what was read.
 */
function settled(change: Laid): Stepped {
  const laid = withoutEmptyLines(change)
  const written = blocksOf(laid.lines.map((line) => ({ ...line, runs: joined(line.runs) })))
  const markdown = marksOfBlocks(written)
  if (markdown.length > bounds.text) return refused(NO_ROOM)
  const blocks = readAs(markdown, written)
  const over = pastABound(blocks)
  if (over !== undefined) return refused(over)
  // What was read is what a note keeps: its own Markdown fits a label and is read as the same blocks, or the
  // step is not done. The reader reads stars inside strong words that the writer has no way to write again.
  const kept = marksOfBlocks(blocks)
  if (kept.length > bounds.text) return refused(NO_ROOM)
  if (kept !== markdown && JSON.stringify(readAs(kept, blocks)) !== JSON.stringify(blocks)) return refused(NOT_SAID)
  const lines = linesOf(blocks)
  const before = wordsOfLines(laid.lines)
  const end = laid.line < 0 ? 0 : startOf(laid.lines, laid.line) + (laid.opens === undefined ? laid.offset : lengthOf(laid.lines[laid.line]))
  const moved = carried(before, wordsOfLines(lines), end)
  if (!moved) return refused(NOT_SAID)
  const stood = laid.line < 0 ? { line: -1, offset: 0 } : standingAt(lines, moved.at)
  if (stood.line < 0) return { ok: true, blocks, caret: { block: -1, item: 0, offset: 0, opens: laid.opens ?? laid.lines[laid.line].kind } }
  const words = wordsOfRuns(lines[stood.line].runs)
  const caret: Caret = { ...homesOf(blocks)[stood.line], offset: laid.opens === undefined ? stood.offset : words.length }
  if (laid.opens !== undefined) caret.opens = laid.opens
  else if (caret.offset > 0 && caret.offset === words.length && (laid.space || moved.spaceWent)) caret.space = true
  return { ok: true, blocks, caret }
}

/* ------------------------------------------------------------------ the steps */

/**
 * Takes the words from one place to another out of the lines: what is left of the two lines is one line of the
 * first's kind, and the caret stands where the words stood. Null, and nothing taken, where a picture stands among them.
 */
function cutOut(lines: Line[], from: Stood, to: Stood): Laid | null {
  if (lines.slice(from.line, to.line + 1).some((line) => line.picture)) return null
  const runs = [...part(lines[from.line].runs, 0, from.offset), ...part(lines[to.line].runs, to.offset, Number.POSITIVE_INFINITY)]
  lines.splice(from.line, to.line - from.line + 1, { kind: lines[from.line].kind, runs })
  return { lines, line: from.line, offset: from.offset }
}

const settledOr = (laid: Laid | null, why: string): Stepped => (laid ? settled(laid) : refused(why))

/** The lines with a run of words laid into the line of a caret. The lines it is handed stay as they are. */
function laidInto({ lines, line, offset }: Laid, run: ExplanationRun): Laid {
  const { kind, runs } = lines[line]
  const withWords = { kind, runs: [...part(runs, 0, offset), run, ...part(runs, offset, Number.POSITIVE_INFINITY)] }
  return { lines: lines.map((one, at) => (at === line ? withWords : one)), line, offset: offset + run.text.length }
}

/**
 * Words typed where a caret stands in a line, wearing the first marks that Markdown can say there: a letter
 * typed against an emphasised word joins it, since a star says nothing against a letter.
 */
function typedInto(caret: Laid, words: string): Stepped {
  let stepped = refused(NOT_SAID)
  for (const worn of wornAt(caret.lines[caret.line].runs, caret.offset)) {
    stepped = settled(laidInto(caret, { ...worn, text: words }))
    if (stepped.ok || stepped.why !== NOT_SAID) break
  }
  return stepped
}

/** How many units the character before (`back`) or after `offset` has. */
const unitsAt = (words: string, offset: number, back: boolean): number => (splitsAPair(words, back ? offset - 1 : offset + 1) ? 2 : 1)

/**
 * Backspace (`back`) or Delete at a caret, or over a range: the character beside the caret goes, whole; at the
 * start of a line the line joins the one before it, at its end the one after joins it, and the joined line is
 * of the first's kind. A caret in an open line closes it.
 */
export function deleted(blocks: readonly ExplanationBlock[], at: Caret | Range, toward: 'back' | 'forward'): Stepped {
  const lines = linesOf(blocks)
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    return ends ? settledOr(cutOut(lines, ...ends), PICTURE_IN_THE_WAY) : refused(NO_SUCH_PLACE)
  }
  const back = toward === 'back'
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    if (after === null) return refused(NO_SUCH_PLACE)
    const line = back ? after : after + 1
    if (line < 0 || line >= lines.length) return refused(NOTHING_TO_DELETE)
    if (lines[line].picture) return refused(PICTURE_IN_THE_WAY)
    return settled({ lines, line, offset: back ? lengthOf(lines[line]) : 0 })
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  if (back && at.space) return settled({ lines, ...here })
  const words = wordsOfRuns(lines[here.line].runs)
  const inLine = back ? here.offset > 0 : here.offset < words.length
  const other = back ? here.line - 1 : here.line + 1
  if (!inLine && (other < 0 || other >= lines.length)) return refused(NOTHING_TO_DELETE)
  const far: Stood = inLine
    ? { line: here.line, offset: here.offset + (back ? -1 : 1) * unitsAt(words, here.offset, back) }
    : { line: other, offset: back ? lengthOf(lines[other]) : 0 }
  return settledOr(back ? cutOut(lines, far, here) : cutOut(lines, here, far), PICTURE_IN_THE_WAY)
}

/** Words typed at a caret, or in place of a range. They wear the marks of the word they join (`wornAt`). */
export function typed(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string): Stepped {
  if (text.length > bounds.text) return refused(NO_ROOM)
  const lines = linesOf(blocks)
  const words = asWords(text)
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    if (!ends) return refused(NO_SUCH_PLACE)
    const cut = cutOut(lines, ...ends)
    return cut ? typedInto(cut, words) : refused(PICTURE_IN_THE_WAY)
  }
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    if (after === null) return refused(NO_SUCH_PLACE)
    lines.splice(after + 1, 0, { kind: at.opens, runs: [{ text: words }] })
    return settled({ lines, line: after + 1, offset: words.length })
  }
  const here = stoodAt(blocks, lines, at)
  return here ? typedInto({ lines, ...here }, (at.space ? ' ' : '') + words) : refused(NO_SUCH_PLACE)
}

/** The kind of the line that Enter begins after a line of this kind: a heading is followed by a paragraph. */
const kindAfter = (kind: LineKind): LineKind => (kind === 'heading' ? 'text' : kind)

/**
 * Enter. Inside a line: the words after the caret are a line of their own. At the end of a line: a line with no
 * words opens after it. In an open item of a list: the item becomes a paragraph, which is how a list is left.
 */
export function newParagraph(blocks: readonly ExplanationBlock[], at: Caret): Stepped {
  const lines = linesOf(blocks)
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    if (after === null) return refused(NO_SUCH_PLACE)
    if (at.opens === 'text' || at.opens === 'heading') return refused(EMPTY_ALREADY)
    return settled({ lines, line: after, offset: 0, opens: 'text' })
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  if (here.offset === 0) return refused(NOTHING_ABOVE)
  const { kind, runs } = lines[here.line]
  if (here.offset === wordsOfRuns(runs).length) return settled({ lines, ...here, opens: kindAfter(kind) })
  lines.splice(here.line, 1, { kind, runs: part(runs, 0, here.offset) }, { kind: kindAfter(kind), runs: part(runs, here.offset, Number.POSITIVE_INFINITY) })
  return settled({ lines, line: here.line + 1, offset: 0 })
}

/** A run with a mark put on or taken off. */
function withMark(run: ExplanationRun, mark: Mark, on: boolean): ExplanationRun {
  const out: ExplanationRun = { ...run }
  if (on) out[mark] = true
  else delete out[mark]
  return out
}

/**
 * A mark put on the words of a range, or taken off them, across marks and lines. The caret stands at the later
 * end. Marks do not move a place: the range holds the same words after.
 */
export function marked(blocks: readonly ExplanationBlock[], range: Range, mark: Mark, on: boolean): Stepped {
  const lines = linesOf(blocks)
  const ends = endsOf(blocks, lines, range)
  if (!ends) return refused(NO_SUCH_PLACE)
  const [from, to] = ends
  if (from.line === to.line && from.offset === to.offset) return refused(NOTHING_SELECTED)
  for (let line = from.line; line <= to.line; line += 1) {
    const { runs } = lines[line]
    const start = line === from.line ? from.offset : 0
    const end = line === to.line ? to.offset : Number.POSITIVE_INFINITY
    const inside = part(runs, start, end).map((run) => withMark(run, mark, on))
    lines[line] = { ...lines[line], runs: [...part(runs, 0, start), ...inside, ...part(runs, end, Number.POSITIVE_INFINITY)] }
  }
  return settled({ lines, ...to })
}

/** The line of the caret as a paragraph, a heading, or an item of a list with dots or with numbers. */
export function asKind(blocks: readonly ExplanationBlock[], at: Caret, kind: LineKind): Stepped {
  const lines = linesOf(blocks)
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    return after === null ? refused(NO_SUCH_PLACE) : settled({ lines, line: after, offset: 0, opens: kind })
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  lines[here.line] = { ...lines[here.line], kind }
  return settled({ lines, ...here, space: at.space })
}
