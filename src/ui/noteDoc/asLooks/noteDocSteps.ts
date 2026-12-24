import { wordsOfRuns } from '../../../model/explanation'
import { beginsAsFence, blocksOfMarks, joined, marksOfBlocks, picturesOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE, readExplanation } from '../../../model/explanationRead'
import type { ReadAs } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun, HeadingDepth } from '../../../model/types'
import { CODE_AS_MARKDOWN } from '../noteDocWords'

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
 * A picture is never changed by a step. It is a line with two places, before it and after it: words typed there
 * are a line of their own beside it, and a deleting key takes it away, whole, only where the caret stands at it.
 *
 * A block of code is such a line too, and no step changes a letter of it: it is typed between its fences, as
 * Markdown. It goes with the words of a range that holds it from its place before to its place after, and never
 * by a deleting key at a caret, which changes nothing there and says so (`CODE_AS_MARKDOWN`).
 */

/** What a line of words is: a paragraph, a heading, or an item of a list with dots or with numbers. */
export type LineKind = 'text' | 'heading' | 'bullet' | 'number'

/** A mark over words that a step puts on or takes off. */
export type Mark = 'strong' | 'em' | 'code'

/**
 * A place in the words of a note: the block, the item of a list (0 elsewhere) and how many characters of that
 * line stand before it, in UTF-16 units. Never between the two units of one character. Beside a picture or a
 * block of code: 0 before it, 1 after it.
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
  /** The size of that open line where it is a heading under the first size. */
  level?: HeadingDepth
  /** A space was typed at the end of the line and waits for the word after it. */
  space?: true
  /** The caret stands after marked words and outside their marks: what is typed there wears none. */
  bare?: true
}

/** Words from one place to another, in either order. */
export interface Range {
  from: Place
  to: Place
}

export type Stepped = { ok: true; blocks: ExplanationBlock[]; caret: Caret } | { ok: false; why: string }

export const NO_SUCH_PLACE = 'There is no such place in the words of the note.'
export const NOTHING_TO_DELETE = 'There is nothing to delete there.'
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

/** Whether a typed text holds no words as a note keeps them: nothing at all, or only what is not seen. */
export const saysNoWords = (text: string): boolean => asWords(text).trim() === ''

/**
 * The text of a block of code as a note keeps it, by the one reader of blocks: what is not seen in it is one
 * blank each, tabs and line breaks stay. Empty where a note keeps no block of it: it holds no letter.
 */
export function asCode(text: string): string {
  const [block] = readExplanation([{ block: 'code', text }], AS_NOTE).blocks
  return block?.block === 'code' ? block.text : ''
}

/**
 * Blocks or lines as one text to compare them by. A picture is megabytes: it is said by a number, the same
 * picture by the same number, so that two notes are compared in the time of their words and their code.
 */
function comparable(said: readonly ExplanationBlock[] | readonly Line[], pictures: Map<string, number>): string {
  return JSON.stringify(said, (key, value: unknown) => {
    if (key !== 'src' || typeof value !== 'string') return value
    if (!pictures.has(value)) pictures.set(value, pictures.size)
    return pictures.get(value)
  })
}

/** True where two lists of blocks, or of lines, say the same: the same words, marks and kinds, and the same pictures at the same places. */
export function sameBlocks<Said extends readonly ExplanationBlock[] | readonly Line[]>(a: Said, b: Said): boolean {
  const pictures = new Map<string, number>()
  return comparable(a, pictures) === comparable(b, pictures)
}

/* ------------------------------------------------------------------ lines */

type Picture = Extract<ExplanationBlock, { block: 'picture' }>
type Code = Extract<ExplanationBlock, { block: 'code' }>

/**
 * One line of a note as a step sees it: a paragraph, a heading, one item of a list; or a picture or a block of
 * code, which stands whole: it has no words, and two places.
 */
export interface Line {
  kind: LineKind
  runs: ExplanationRun[]
  /** The size of a heading under the first, as the note says it: it stays with the line while the line is a heading. */
  level?: HeadingDepth
  picture?: Picture
  code?: Code
}

/** True for a line that stands whole, a picture or a block of code: no words, a place before it (0) and one after it (1). */
export const standsWhole = (line: Line): boolean => line.picture !== undefined || line.code !== undefined

export function linesOf(blocks: readonly ExplanationBlock[]): Line[] {
  return blocks.flatMap((block): Line[] => {
    if (block.block === 'picture') return [{ kind: 'text', runs: [], picture: block }]
    if (block.block === 'list') return block.items.map((runs) => ({ kind: block.ordered ? 'number' : 'bullet', runs }))
    if (block.block === 'code') return [{ kind: 'text', runs: [], code: block }]
    // A note holds no video: its reader reads none.
    if (block.block === 'video') return []
    return [block.block === 'heading' && block.level !== undefined ? { kind: 'heading', runs: block.runs, level: block.level } : { kind: block.block, runs: block.runs }]
  })
}

/** Lines as blocks: items of one kind that follow each other are one list, as the reader reads them. */
export function blocksOf(lines: readonly Line[]): ExplanationBlock[] {
  const blocks: ExplanationBlock[] = []
  for (const { kind, runs, level, picture, code } of lines) {
    const last = blocks[blocks.length - 1]
    if (picture) blocks.push(picture)
    else if (code) blocks.push(code)
    else if (kind === 'heading') blocks.push(level === undefined ? { block: kind, runs } : { block: kind, runs, level })
    else if (kind === 'text') blocks.push({ block: kind, runs })
    else if (last?.block === 'list' && last.ordered === (kind === 'number')) last.items.push(runs)
    else blocks.push({ block: 'list', ordered: kind === 'number', items: [runs] })
  }
  return blocks
}

/** The block and the item of every line, in the order of `linesOf`: a picture and a block of code are each a line with no words. */
export function homesOf(blocks: readonly ExplanationBlock[]): Array<Pick<Place, 'block' | 'item'>> {
  return blocks.flatMap((block, at) => (block.block === 'list' ? block.items.map((_, item) => ({ block: at, item })) : [{ block: at, item: 0 }]))
}

const lengthOf = (line: Line): number => wordsOfRuns(line.runs).length

/** The last place of a line: after its words, or after what stands whole in it. */
const lastPlaceOf = (line: Line): number => (standsWhole(line) ? 1 : lengthOf(line))

/** How many lines that stand whole are among the lines before one of them. */
const wholeBefore = (lines: readonly Line[], line: number): number => lines.slice(0, line).filter(standsWhole).length

/** The words of every line as the look draws them, in the order of `homesOf`; null for a line that stands whole. */
export const wordsByLine = (blocks: readonly ExplanationBlock[]): Array<string | null> => linesOf(blocks).map((line) => (standsWhole(line) ? null : wordsOfRuns(line.runs)))

/**
 * True where these blocks, written as Markdown and read again as a note, are these very blocks: a step on them
 * then changes how the Markdown is spelled and nothing that a person sees.
 */
export const keepsWhatIsRead = (blocks: readonly ExplanationBlock[]): boolean => sameBlocks(blocksOfMarks(marksOfBlocks(blocks), picturesOfBlocks(blocks), AS_NOTE).blocks, blocks)

/** True for a line that Markdown would not keep: no word in it, and no code that holds a space. */
export const isEmpty = (line: Line): boolean => !standsWhole(line) && line.runs.every((run) => !run.code && run.text.trim() === '')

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

/** Each of these wearings once, at its first place. */
const eachOnce = (worn: readonly ExplanationRun[]): ExplanationRun[] => worn.filter((run, at) => worn.findIndex((other) => JSON.stringify(other) === JSON.stringify(run)) === at)

/** A run without its address. */
export function unlinked(run: ExplanationRun): ExplanationRun {
  const out: ExplanationRun = { ...run }
  delete out.link
  return out
}

/** The run whose last word stands right before `offset`; undefined inside a run and at the start of a line. */
function endingAt(runs: readonly ExplanationRun[], offset: number): ExplanationRun | undefined {
  let passed = 0
  for (const run of runs) {
    passed += run.text.length
    if (passed >= offset) return passed === offset && offset > 0 ? run : undefined
  }
  return undefined
}

/**
 * The marks that words typed at `offset` may wear, the likeliest first: those of the word they join (the words
 * before them; the words after them where a space or the start of the line stands before), those of the other
 * side, and none. Each as a run with no words. A LINK DOES NOT GROW AT ITS END: right after its last word they
 * wear its other marks and not its address.
 */
function wornAt(runs: readonly ExplanationRun[], offset: number): ExplanationRun[] {
  let passed = 0
  let before: ExplanationRun | undefined
  let after: ExplanationRun | undefined
  for (const run of runs) {
    const end = passed + run.text.length
    if (offset > passed && offset <= end) before = offset === end ? unlinked(run) : run
    if (offset >= passed && offset < end) after = run
    passed = end
  }
  const words = wordsOfRuns(runs)
  const joinsNext = /^[ \n]?$/.test(words.charAt(offset - 1)) && /^[^ \n]$/.test(words.charAt(offset))
  const sides = (joinsNext ? [after, before] : [before, after]).flatMap((run) => (run ? [{ ...run, text: '' }] : []))
  return eachOnce([...sides, BARE])
}

/* ------------------------------------------------- where a caret or a range stands */

/** A line by its index among the lines and a place in its words. */
interface Stood {
  line: number
  offset: number
}

/** Where a place stands among the lines; null where the note has no such place. Beside a line that stands whole: before it or after it. */
function stoodAt(blocks: readonly ExplanationBlock[], lines: readonly Line[], place: Place): Stood | null {
  const line = homesOf(blocks).findIndex((home) => home.block === place.block && home.item === place.item)
  if (line < 0) return null
  const words = wordsOfRuns(lines[line].runs)
  const whole = Number.isInteger(place.offset) && place.offset >= 0 && place.offset <= lastPlaceOf(lines[line]) && !splitsAPair(words, place.offset)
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
  /** The size of the open line where it is a heading under the first size. */
  level?: HeadingDepth
  space?: true
}

/** An open line as a caret or a step says it: its kind and, for a heading under the first size, its size. */
const openAs = (opens: LineKind, level: HeadingDepth | undefined): Pick<Laid, 'opens' | 'level'> => (opens === 'heading' && level !== undefined ? { opens, level } : { opens })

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
  let { line, offset } = laid
  let open = laid.opens === undefined ? {} : openAs(laid.opens, laid.level)
  laid.lines.forEach((one, at) => {
    const stays = !isEmpty(one)
    if (stays) lines.push(one)
    if (at !== laid.line) return
    line = lines.length - 1
    if (stays || open.opens !== undefined) return
    open = openAs(one.kind, one.level)
    offset = line < 0 ? 0 : lengthOf(lines[line])
  })
  return { ...laid, lines, line, offset, ...open }
}

/* ------------------------------------------------- a few lines of a longer note */

/** The lines of a note on one side of the lines that a step is handed, as far as that step needs to know them. */
export interface Side {
  /** How many characters these lines are as Markdown, written by themselves. */
  text: number
  /** How many blocks they are. */
  blocks: number
  /** The kind of the line that touches the step's lines; undefined where the side has no line. */
  kind: LineKind | undefined
  /** How many items the list of that line has; 0 where it is no item. */
  items: number
}

/**
 * The rest of a note around the lines that a step is handed, where it is handed the few lines near the caret of
 * a longer note (./noteDocStepsNear.ts). No picture and no block of code stands on a side or among the lines. The bounds of a note
 * are then held for the whole note, as if the step had been handed all of it.
 */
export interface Around {
  before: Side
  after: Side
}

const isItem = (kind: LineKind | undefined): boolean => kind === 'bullet' || kind === 'number'

/** How many lines of the kind of the first stand at the start of these lines. */
function sameFromStart(lines: readonly Line[]): number {
  let same = 0
  while (same < lines.length && lines[same].kind === lines[0].kind) same += 1
  return same
}

/** How many characters more the numbers of `count` items take where `ahead` items stand before them in their list. */
function numbersAfter(ahead: number, count: number): number {
  let more = 0
  for (let n = 1; ahead > 0 && n <= count; n += 1) more += String(ahead + n).length - String(n).length
  return more
}

/** The characters between a side and the lines beside it: a line break between two items of one list, a blank line too elsewhere. */
const gapAt = (side: Side, joins: boolean): number => (side.kind === undefined ? 0 : joins ? 1 : 2)

/** The lines of one side of a walk, by themselves: `touches` is the end of them that the lines near the caret stand at. */
export function sideOf(lines: readonly Line[], touches: 'last' | 'first'): Side {
  const blocks = blocksOf(lines)
  const fromThere = touches === 'last' ? [...lines].reverse() : lines
  const kind = fromThere[0]?.kind
  return { text: marksOfBlocks(blocks).length, blocks: blocks.length, kind, items: isItem(kind) ? sameFromStart(fromThere) : 0 }
}

/** A side with one line more after its last. */
export function sideWith(side: Side, line: Line): Side {
  const joins = isItem(line.kind) && side.kind === line.kind
  const text = side.text + gapAt(side, joins) + marksOfBlocks(blocksOf([line])).length + (joins && line.kind === 'number' ? numbersAfter(side.items, 1) : 0)
  return { text, blocks: side.blocks + (joins ? 0 : 1), kind: line.kind, items: joins ? side.items + 1 : isItem(line.kind) ? 1 : 0 }
}

/** What a whole note comes to: its characters as Markdown, its blocks, and the items of the longest list that the step's lines are of. */
interface Whole {
  text: number
  blocks: number
  items: number
}

/** The whole note of lines that are `text` characters as Markdown and `blocks` blocks by themselves, with what stands around them. */
function wholeOf(around: Around | undefined, lines: readonly Line[], text: number, blocks: number): Whole {
  if (!around) return { text, blocks, items: 0 }
  const { before, after } = around
  if (lines.length === 0) {
    const joins = isItem(before.kind) && before.kind === after.kind
    const numbers = joins && after.kind === 'number' ? numbersAfter(before.items, after.items) : 0
    return { text: before.text + (after.kind === undefined ? 0 : gapAt(before, joins)) + after.text + numbers, blocks: before.blocks + after.blocks - (joins ? 1 : 0), items: joins ? before.items + after.items : 0 }
  }
  const [first, last] = [lines[0].kind, lines[lines.length - 1].kind]
  const [lead, trail] = [sameFromStart(lines), sameFromStart([...lines].reverse())]
  const joinsBefore = isItem(first) && before.kind === first
  const joinsAfter = isItem(last) && after.kind === last
  // The items that stand before those of the list after: the last of these lines, and those before them where these lines are one list.
  const ahead = trail + (joinsBefore && lead === lines.length ? before.items : 0)
  const numbers = (joinsBefore && first === 'number' ? numbersAfter(before.items, lead) : 0) + (joinsAfter && last === 'number' ? numbersAfter(ahead, after.items) : 0)
  return {
    text: before.text + gapAt(before, joinsBefore) + text + gapAt(after, joinsAfter) + after.text + numbers,
    blocks: before.blocks + blocks + after.blocks - (joinsBefore ? 1 : 0) - (joinsAfter ? 1 : 0),
    items: Math.max(joinsBefore ? before.items + lead : 0, joinsAfter ? ahead + after.items : 0),
  }
}

/** What passes a bound of a note in what was read with room for one more, as a sentence; undefined where nothing does. */
function pastABound(blocks: readonly ExplanationBlock[], lines: readonly Line[], around: Around | undefined): string | undefined {
  const whole = wholeOf(around, lines, 0, blocks.length)
  if (whole.blocks > bounds.blocks) return BLOCKS_FULL
  if (whole.items > bounds.items || blocks.some((block) => block.block === 'list' && block.items.length > bounds.items)) return ITEMS_FULL
  return lines.some((line) => line.runs.length > bounds.runs) ? RUNS_FULL : undefined
}

/** How many lines of a text begin as a fence does. */
const fencesIn = (text: string): number => text.split('\n').filter(beginsAsFence).length

/** The texts of the blocks of code among these blocks, in their order. */
const codeIn = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))

/** Markdown read as the blocks of a note, with the pictures of `blocks` in hand and room for one more of each. */
const readAs = (markdown: string, blocks: readonly ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(markdown, picturesOfBlocks(blocks), ONE_MORE).blocks

/**
 * The end of every step: the lines written as Markdown and read back, within the bounds of a note, and the caret
 * carried to where it stands in what was read. With `around`, the lines are a few of a longer note.
 */
function settled(change: Laid, around?: Around): Stepped {
  const laid = withoutEmptyLines(change)
  const written = blocksOf(laid.lines.map((line) => ({ ...line, runs: joined(line.runs) })))
  const markdown = marksOfBlocks(written)
  // No step of the look gives a block of code: a line of words that would be read as a fence is not typed here.
  // The writer lays two fences round each block and the lines of the block between them, as they are: where
  // more lines of the Markdown begin as a fence than those, a line of words does.
  const code = codeIn(written)
  if (fencesIn(markdown) !== code.reduce((fences, text) => fences + 2 + fencesIn(text), 0)) return refused(NOT_SAID)
  if (wholeOf(around, laid.lines, markdown.length, written.length).text > bounds.text) return refused(NO_ROOM)
  const blocks = readAs(markdown, written)
  // Every block of code is read again as itself, or the step is not done: none is changed and none is lost here.
  const read = codeIn(blocks)
  if (read.length !== code.length || read.some((text, nth) => text !== code[nth])) return refused(NOT_SAID)
  const lines = linesOf(blocks)
  const over = pastABound(blocks, lines, around)
  if (over !== undefined) return refused(over)
  // What was read is what a note keeps: its own Markdown fits a label and is read as the same blocks, or the
  // step is not done. The reader reads stars inside strong words that the writer has no way to write again.
  const kept = marksOfBlocks(blocks)
  if (wholeOf(around, lines, kept.length, blocks.length).text > bounds.text) return refused(NO_ROOM)
  if (kept !== markdown && !sameBlocks(readAs(kept, blocks), blocks)) return refused(NOT_SAID)
  if (laid.opens === undefined && laid.line >= 0 && standsWhole(laid.lines[laid.line])) {
    // Beside a line that stands whole: the same line of what was read, counted among those that stand whole.
    const nth = wholeBefore(laid.lines, laid.line)
    const line = lines.findIndex((one, at) => standsWhole(one) && wholeBefore(lines, at) === nth)
    return line < 0 ? refused(NOT_SAID) : { ok: true, blocks, caret: { ...homesOf(blocks)[line], offset: laid.offset } }
  }
  const before = wordsOfLines(laid.lines)
  const end = laid.line < 0 ? 0 : startOf(laid.lines, laid.line) + (laid.opens === undefined ? laid.offset : lengthOf(laid.lines[laid.line]))
  const moved = carried(before, wordsOfLines(lines), end)
  if (!moved) return refused(NOT_SAID)
  const stood = laid.line < 0 ? { line: -1, offset: 0 } : standingAt(lines, moved.at)
  if (stood.line < 0) return { ok: true, blocks, caret: { block: -1, item: 0, offset: 0, ...(laid.opens === undefined ? { opens: laid.lines[laid.line].kind } : openAs(laid.opens, laid.level)) } }
  const words = wordsOfRuns(lines[stood.line].runs)
  const caret: Caret = { ...homesOf(blocks)[stood.line], offset: laid.opens === undefined ? stood.offset : words.length }
  if (laid.opens !== undefined) Object.assign(caret, openAs(laid.opens, laid.level))
  else if (caret.offset > 0 && caret.offset === words.length && (laid.space || moved.spaceWent)) caret.space = true
  return { ok: true, blocks, caret }
}

/* ------------------------------------------------------------------ the steps */

/**
 * Takes what stands from one place to another out of the lines, the pictures and the blocks of code between them
 * with the words: what is left of the words of the two lines is one line of the first's kind, and the caret
 * stands where they stood. A line that stands whole and that an end stands beside, on the side away from the
 * other end, stays. Where nothing is left between the two ends, the line with no words yet stands open there.
 */
function cutOut(lines: Line[], from: Stood, to: Stood): Laid {
  const [first, last] = [lines[from.line], lines[to.line]]
  if (from.line === to.line && from.offset === to.offset) return { lines, ...from }
  const [firstWhole, lastWhole] = [standsWhole(first), standsWhole(last)]
  const staysBefore = firstWhole && from.offset === 1 ? [first] : []
  const staysAfter = lastWhole && to.offset === 0 ? [last] : []
  const words = firstWhole && lastWhole ? [] : [{ ...(firstWhole ? last : first), runs: [...part(first.runs, 0, from.offset), ...part(last.runs, to.offset, Number.POSITIVE_INFINITY)] }]
  lines.splice(from.line, to.line - from.line + 1, ...staysBefore, ...words, ...staysAfter)
  if (words.length > 0) return { lines, line: from.line + staysBefore.length, offset: firstWhole ? 0 : from.offset }
  if (staysBefore.length > 0) return { lines, line: from.line, offset: 1 }
  if (staysAfter.length > 0) return { lines, line: from.line, offset: 0 }
  return { lines, line: from.line - 1, offset: 0, opens: 'text' }
}

/**
 * The lines without the picture of a line, and the caret beside where it stood: at the end of the line before it
 * (`back`) or at the start of the line after it, whichever of the two the note has; in a note that held nothing
 * else, in its line with no words yet.
 */
function pictureTaken(lines: Line[], line: number, back: boolean): Laid {
  lines.splice(line, 1)
  const before = line - 1
  const stands = (back ? [before, line] : [line, before]).find((one) => one >= 0 && one < lines.length)
  if (stands === undefined) return { lines, line: -1, offset: 0, opens: 'text' }
  return { lines, line: stands, offset: stands === before ? lastPlaceOf(lines[stands]) : 0 }
}

/** The lines with a run of words laid into the line of a caret. The lines it is handed stay as they are. */
function laidInto({ lines, line, offset }: Laid, run: ExplanationRun): Laid {
  const { runs } = lines[line]
  const withWords = { ...lines[line], runs: [...part(runs, 0, offset), run, ...part(runs, offset, Number.POSITIVE_INFINITY)] }
  return { lines: lines.map((one, at) => (at === line ? withWords : one)), line, offset: offset + run.text.length }
}

/**
 * Words typed where a caret stands in a line, wearing the first marks that Markdown can say there: a letter
 * typed against an emphasised word joins it, since a star says nothing against a letter. `bare`: they wear none
 * where Markdown can say them so.
 */
function typedInto(caret: Laid, words: string, around?: Around, bare = false): Stepped {
  let stepped = refused(NOT_SAID)
  const wearings = wornAt(caret.lines[caret.line].runs, caret.offset)
  for (const worn of bare ? eachOnce([BARE, ...wearings]) : wearings) {
    stepped = settled(laidInto(caret, { ...worn, text: words }), around)
    if (stepped.ok || stepped.why !== NOT_SAID) break
  }
  return stepped
}

/** A line as a line of another kind: a heading under the first size says its size, and no other line has one. A line that stands whole stays as it is. */
function lineAs(line: Line, kind: LineKind, level: HeadingDepth | undefined): Line {
  if (standsWhole(line)) return line
  const { runs } = line
  return kind === 'heading' && level !== undefined ? { kind, runs, level } : { kind, runs }
}

/**
 * Words laid where a caret stands among the lines: into the words of its line; as a line of their own in the line
 * with no words yet, and beside a picture or a block of code, under it where the caret stands after it and above
 * it where before.
 */
function wordsLaid(caret: Laid, words: string, around?: Around, bare = false): Stepped {
  const beside = caret.line >= 0 && standsWhole(caret.lines[caret.line])
  if (caret.opens === undefined && !beside) return typedInto(caret, words, around, bare)
  const line = caret.opens !== undefined || caret.offset === 1 ? caret.line + 1 : caret.line
  const lines = [...caret.lines]
  lines.splice(line, 0, lineAs({ kind: 'text', runs: [{ text: words }] }, caret.opens ?? 'text', caret.level))
  return settled({ lines, line, offset: words.length }, around)
}

/** The runs of the line of a place; none beside a picture or a block of code. */
function runsAt(blocks: readonly ExplanationBlock[], place: Place): readonly ExplanationRun[] {
  const block = blocks[place.block]
  if (block === undefined || block.block === 'picture' || block.block === 'code' || block.block === 'video') return []
  return block.block === 'list' ? (block.items[place.item] ?? []) : block.runs
}

/**
 * Words typed where a caret stands among the lines (`wordsLaid`). CODE AND A LINK THAT A PERSON CLOSES BY HAND:
 * where the words before the caret are, after the step, code or a link that ends there and that did not end
 * there before, the caret is left outside it (`bare`): what is typed next is no more of that code or that link.
 * That a mark came is seen in the runs that were read back, never in the letters that were typed.
 */
function wordsTyped(caret: Laid, words: string, around: Around | undefined, bare = false): Stepped {
  const was = caret.opens === undefined && caret.line >= 0 ? endingAt(caret.lines[caret.line].runs, caret.offset) : undefined
  const stepped = wordsLaid(caret, words, around, bare)
  if (!stepped.ok || stepped.caret.opens !== undefined) return stepped
  const now = endingAt(runsAt(stepped.blocks, stepped.caret), stepped.caret.offset)
  const closed = now !== undefined && ((now.code === true && was?.code !== true) || (now.link !== undefined && now.link !== was?.link))
  return closed ? { ...stepped, caret: { ...stepped.caret, bare: true } } : stepped
}

/** How many units the character before (`back`) or after `offset` has. */
const unitsAt = (words: string, offset: number, back: boolean): number => (splitsAPair(words, back ? offset - 1 : offset + 1) ? 2 : 1)

/**
 * Backspace (`back`) or Delete at a caret, or over a range: the character beside the caret goes, whole; at the
 * start of a line the line joins the one before it, at its end the one after joins it, and the joined line is
 * of the first's kind. A caret in an open line closes it.
 *
 * A PICTURE GOES ONLY WHERE THE CARET STANDS AT IT: by Backspace right after it and by Delete right before it,
 * with its line. From a line of words, or from the line with no words yet, the key that would reach a picture
 * takes nothing: the caret goes to stand at the picture, and the next press takes it.
 *
 * A BLOCK OF CODE NEVER GOES BY A KEY AT A CARET: beside it, and from a line that the key would join to it,
 * nothing is changed and the reason is said. Only the line with no words yet is closed beside it.
 */
export function deleted(blocks: readonly ExplanationBlock[], at: Caret | Range, toward: 'back' | 'forward'): Stepped {
  const lines = linesOf(blocks)
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    return ends ? settled(cutOut(lines, ...ends)) : refused(NO_SUCH_PLACE)
  }
  const back = toward === 'back'
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    if (after === null) return refused(NO_SUCH_PLACE)
    const line = back ? after : after + 1
    if (line < 0 || line >= lines.length) return refused(NOTHING_TO_DELETE)
    return settled({ lines, line, offset: back ? lastPlaceOf(lines[line]) : 0 })
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  if (back && at.space) return settled({ lines, ...here })
  const atPicture = lines[here.line].picture !== undefined
  const atCode = lines[here.line].code !== undefined
  const inLine = back ? here.offset > 0 : here.offset < lastPlaceOf(lines[here.line])
  if (inLine && atCode) return refused(CODE_AS_MARKDOWN)
  if (inLine && atPicture) return settled(pictureTaken(lines, here.line, back))
  const other = back ? here.line - 1 : here.line + 1
  if (!inLine && (other < 0 || other >= lines.length)) return refused(NOTHING_TO_DELETE)
  if (!inLine && (atCode || lines[other].code)) return refused(CODE_AS_MARKDOWN)
  // Between two pictures the caret stands at both: the one on the side of the key goes.
  if (!inLine && atPicture && lines[other].picture) return settled(pictureTaken(lines, other, !back))
  const words = wordsOfRuns(lines[here.line].runs)
  const far: Stood = inLine
    ? { line: here.line, offset: here.offset + (back ? -1 : 1) * unitsAt(words, here.offset, back) }
    : { line: other, offset: back ? lastPlaceOf(lines[other]) : 0 }
  if (!inLine && (atPicture || lines[other].picture)) return settled({ lines, ...far })
  return settled(back ? cutOut(lines, far, here) : cutOut(lines, here, far))
}

/**
 * Words typed at a caret, or in place of a range. They wear the marks of the word they join (`wornAt`), and the
 * caret stands outside code or a link that they closed (`wordsTyped`). With `around`, the blocks are a few lines
 * of a longer note.
 */
export function typed(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string, around?: Around): Stepped {
  if (text.length > bounds.text) return refused(NO_ROOM)
  const lines = linesOf(blocks)
  const words = asWords(text)
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    if (!ends) return refused(NO_SUCH_PLACE)
    return wordsTyped(cutOut(lines, ...ends), words, around)
  }
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    return after === null ? refused(NO_SUCH_PLACE) : wordsTyped({ lines, line: after, offset: 0, ...openAs(at.opens, at.level) }, words, around)
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  const stepped = wordsTyped({ lines, ...here }, (at.space ? ' ' : '') + words, around, at.bare)
  // A space that waits after a caret outside the marks is no word yet: the caret is outside them still.
  return at.bare && stepped.ok && stepped.caret.space ? { ...stepped, caret: { ...stepped.caret, bare: true } } : stepped
}

/** The kind of the line that Enter begins after a line of this kind: a heading is followed by a paragraph. */
const kindAfter = (kind: LineKind): LineKind => (kind === 'heading' ? 'text' : kind)

/** A line of words parted at a place inside it, as Enter parts it: the words after the place are a line of the kind that follows. */
const partedAt = (line: Line, offset: number): [Line, Line] => [
  { ...line, runs: part(line.runs, 0, offset) },
  { kind: kindAfter(line.kind), runs: part(line.runs, offset, Number.POSITIVE_INFINITY) },
]

/**
 * Enter. Inside a line: the words after the caret are a line of their own. At the end of a line: a line with no
 * words opens after it. In an open item of a list: the item becomes a paragraph, which is how a list is left.
 * Beside a picture or a block of code: a line with no words opens under it where the caret stands after it,
 * above it where before. With `around`, the blocks are a few lines of a longer note.
 */
export function newParagraph(blocks: readonly ExplanationBlock[], at: Caret, around?: Around): Stepped {
  const lines = linesOf(blocks)
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    if (after === null) return refused(NO_SUCH_PLACE)
    if (at.opens === 'text' || at.opens === 'heading') return refused(EMPTY_ALREADY)
    return settled({ lines, line: after, offset: 0, opens: 'text' }, around)
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  if (standsWhole(lines[here.line])) return settled({ lines, line: here.line + here.offset - 1, offset: 0, opens: 'text' }, around)
  if (here.offset === 0) return refused(NOTHING_ABOVE)
  if (here.offset === lengthOf(lines[here.line])) return settled({ lines, ...here, opens: kindAfter(lines[here.line].kind) }, around)
  lines.splice(here.line, 1, ...partedAt(lines[here.line], here.offset))
  return settled({ lines, line: here.line + 1, offset: 0 }, around)
}

/** The line after which a picture laid at a caret or over a range stands (-1: before the first); null or undefined where that is no place of the note. */
function lineBefore(blocks: readonly ExplanationBlock[], lines: readonly Line[], at: Caret | Range): number | null | undefined {
  if (!('from' in at) && at.opens !== undefined) return openAfter(blocks, at)
  const end = 'from' in at ? endsOf(blocks, lines, at)?.[1] : stoodAt(blocks, lines, at)
  return end && end.line - (standsWhole(lines[end.line]) && end.offset === 0 ? 1 : 0)
}

/**
 * A picture laid as a line of its own after the line of the caret, or of the last of the selected words (a caret
 * before a picture or a block of code has that line after it: the new one stands above it); after
 * the last line where `at` is no place of the note. A line with no words opens after the picture and the caret
 * is in it: what is typed next stands under the picture. What the picture shows is typed in the Markdown: here
 * it says nothing yet.
 */
export function pictureLaid(blocks: readonly ExplanationBlock[], at: Caret | Range | null, src: string): Stepped {
  const lines = linesOf(blocks)
  const after = (at && lineBefore(blocks, lines, at)) ?? lines.length - 1
  lines.splice(after + 1, 0, { kind: 'text', runs: [], picture: { block: 'picture', src, alt: '' } })
  const laid = blocksOf(lines)
  if (laid.length > bounds.blocks) return refused(BLOCKS_FULL)
  if (marksOfBlocks(laid).length > bounds.text) return refused(NO_ROOM)
  return { ok: true, blocks: laid, caret: { ...homesOf(laid)[after + 1], offset: 0, opens: 'text' } }
}

/** Where a caret stands among the lines, or where a range stood once it is taken out of them; null where that is no place of the note. */
function standingIn(blocks: readonly ExplanationBlock[], lines: Line[], at: Caret | Range): Laid | null {
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    return ends && cutOut(lines, ...ends)
  }
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    return after === null ? null : { lines, line: after, offset: 0, ...openAs(at.opens, at.level) }
  }
  const here = stoodAt(blocks, lines, at)
  return here && { lines, ...here }
}

/**
 * The lines with a block of code as a line of its own where a caret stands, and the caret after the block: in
 * the place of the line with no words yet; beside a line that stands whole, under it where the caret stands
 * after it and above it where before; above a line of words from its start, under it from its end, and from a
 * place inside it between its words, parted as Enter parts them.
 */
function codeInto(caret: Laid, code: Code): Laid {
  const whole: Line = { kind: 'text', runs: [], code }
  const lines = [...caret.lines]
  const here = caret.opens === undefined ? lines[caret.line] : undefined
  const inside = here !== undefined && !standsWhole(here) && caret.offset > 0 && caret.offset < lengthOf(here)
  const line = caret.opens !== undefined || caret.offset > 0 ? caret.line + 1 : caret.line
  if (inside) lines.splice(caret.line, 1, ...partedAt(here, caret.offset))
  lines.splice(line, 0, whole)
  return { lines, line, offset: 1 }
}

/**
 * A block of code laid as a line of its own where a caret stands, or in place of a range (`codeInto`), with its
 * text as a note keeps it (`asCode`). The caret stands after the block: what is typed next is a line under it.
 * A text of which a note keeps no block is not laid.
 */
export function codeLaid(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string): Stepped {
  if (text.length > bounds.text) return refused(NO_ROOM)
  const kept = asCode(text)
  if (kept === '') return refused(NOT_SAID)
  const caret = standingIn(blocks, linesOf(blocks), at)
  return caret ? settled(codeInto(caret, { block: 'code', text: kept })) : refused(NO_SUCH_PLACE)
}

/** A run with a mark put on or taken off. */
function withMark(run: ExplanationRun, mark: Mark, on: boolean): ExplanationRun {
  const out: ExplanationRun = { ...run }
  if (on) out[mark] = true
  else delete out[mark]
  return out
}

/**
 * The words of a range worn another way, run by run, across marks and lines. The caret stands at the later end.
 * What words wear does not move a place: the range holds the same words after.
 */
export function reworn(blocks: readonly ExplanationBlock[], range: Range, wear: (run: ExplanationRun) => ExplanationRun): Stepped {
  const lines = linesOf(blocks)
  const ends = endsOf(blocks, lines, range)
  if (!ends) return refused(NO_SUCH_PLACE)
  const [from, to] = ends
  if (from.line === to.line && from.offset === to.offset) return refused(NOTHING_SELECTED)
  for (let line = from.line; line <= to.line; line += 1) {
    const { runs } = lines[line]
    const start = line === from.line ? from.offset : 0
    const end = line === to.line ? to.offset : Number.POSITIVE_INFINITY
    lines[line] = { ...lines[line], runs: [...part(runs, 0, start), ...part(runs, start, end).map(wear), ...part(runs, end, Number.POSITIVE_INFINITY)] }
  }
  return settled({ lines, ...to })
}

/** A mark put on the words of a range, or taken off them. */
export const marked = (blocks: readonly ExplanationBlock[], range: Range, mark: Mark, on: boolean): Stepped => reworn(blocks, range, (run) => withMark(run, mark, on))

/**
 * The line of the caret, or every line of words that a range reaches, as a paragraph, a heading (of the size
 * `level`; the first without one), or an item of a list with dots or with numbers. A picture stays a picture
 * and a block of code a block of code.
 */
export function asKind(blocks: readonly ExplanationBlock[], at: Caret | Range, kind: LineKind, level?: HeadingDepth): Stepped {
  const lines = linesOf(blocks)
  if ('from' in at) {
    const ends = endsOf(blocks, lines, at)
    if (!ends) return refused(NO_SUCH_PLACE)
    const [from, to] = ends
    for (let line = from.line; line <= to.line; line += 1) lines[line] = lineAs(lines[line], kind, level)
    return settled({ lines, ...to })
  }
  if (at.opens !== undefined) {
    const after = openAfter(blocks, at)
    return after === null ? refused(NO_SUCH_PLACE) : settled({ lines, line: after, offset: 0, ...openAs(kind, level) })
  }
  const here = stoodAt(blocks, lines, at)
  if (!here) return refused(NO_SUCH_PLACE)
  lines[here.line] = lineAs(lines[here.line], kind, level)
  return settled({ lines, ...here, space: at.space })
}
