import { blocksOfMarks, fencedParts, marksOfBlocks, picturesOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun, HeadingDepth } from '../../../model/types'
import { withinBound } from '../noteDocBound'
import { asCode, BLOCKS_FULL, codeLaid, deleted, EMPTY_ALREADY, homesOf, marked, newParagraph, NO_ROOM, NOT_SAID, NOTHING_ABOVE, NOTHING_SELECTED, sameBlocks, saysNoWords, typed, wordsByLine } from './noteDocSteps'
import type { Caret, LineKind, Mark, Place, Range, Stepped } from './noteDocSteps'
import { ended, walked } from './noteDocStepsNear'
import type { Walk, Walked } from './noteDocStepsNear'
import { begunAsTyped } from './noteLooksLineKinds'
import type { Stand } from './noteLooksPlaces'

/**
 * What a key, a paste and an input method mean to a sticky note that is typed as it looks, each as steps of
 * ./noteDocSteps.ts, and how the blocks are drawn around a caret. Pure: no page is read here.
 */

/** The caret of a note with no words: a paragraph stands open before the first line. */
export const IN_NO_WORDS: Caret = { block: -1, item: 0, offset: 0, opens: 'text' }

const samePlace = (a: Place, b: Place): boolean => a.block === b.block && a.item === b.item && a.offset === b.offset

/** A caret, or a range whose two ends are one place as a caret. */
export const caretOrRange = (from: Place, to: Place): Caret | Range => (samePlace(from, to) ? { block: from.block, item: from.item, offset: from.offset } : { from, to })

/** Enter that many times where a walk stands. Where it would leave a line with no words it is no line break of a laid text. */
function linesBegun(from: Walk, times: number): Walked {
  let at: Walked = { walk: from }
  for (let time = 0; time < times && at.refused === undefined; time += 1) {
    const parted = walked(at.walk, newParagraph)
    at = parted.refused === EMPTY_ALREADY || parted.refused === NOTHING_ABOVE ? { walk: parted.walk } : parted
  }
  return at
}

/** The line breaks after which one more changes nothing: the second leaves a list, and a third finds a line with no words. */
const BREAKS_THAT_COUNT = 2

type Refused = Extract<Stepped, { ok: false }>
const refused = (why: string): Refused => ({ ok: false, why })

/** The walk after a step of it, or the reason the step was not done. */
const orRefused = (stepped: Walked): Walk | Refused => (stepped.refused === undefined ? stepped.walk : refused(stepped.refused))

/**
 * The most lines with words, after the first, of a text that is laid by a step on the whole note for each. Such
 * a step writes and reads all of the note: many of them hold the page.
 */
export const LINES_BY_WHOLE_STEPS = 200
export const TOO_MANY_LINES = `A text of more than ${LINES_BY_WHOLE_STEPS} lines cannot be laid here at once: paste it in parts, or under "Markdown".`

/**
 * The steps of a text laid at a caret or in place of a range, line by line, and where they end: the first step
 * that is refused, or the walk after the last. A line with no words costs no step, however many there are: they
 * are counted, and only the line breaks that change anything are pressed before the next words, or at the end
 * of the text.
 *
 * `near`: the steps after the first that is done are taken on the lines near the caret (./noteDocStepsNear.ts).
 * `most`: a text with more lines of words than these after its first is refused where a line of it would be laid
 * by a step on the whole note.
 */
function walkOf(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string, near: boolean, most = Number.POSITIVE_INFINITY): Walk | Refused {
  if (text.length > AS_NOTE.bounds.text) return refused(NO_ROOM)
  const [first, ...rest] = text.replace(/\r\n?/g, '\n').split('\n')
  let stepped: Stepped
  if (first !== '') stepped = typed(blocks, at, first)
  else if ('from' in at) stepped = deleted(blocks, at, 'back')
  else stepped = { ok: true, blocks: [...blocks], caret: at }
  if (!stepped.ok) return stepped
  const aStepIsDone = first !== '' || 'from' in at
  return linesWalked({ whole: stepped, goes: !near ? 'whole' : aStepIsDone ? 'near' : 'whole once' }, rest, most)
}

/**
 * A walk after more lines of a text, each begun by a line break, and where they end: the first step that is
 * refused, or the walk after the last. `most`: as `walkOf` holds it.
 */
function linesWalked(from: Walk, rest: readonly string[], most = Number.POSITIVE_INFINITY): Walk | Refused {
  let walk = from
  const says = rest.map((line) => !saysNoWords(line))
  const tooMany = says.filter(Boolean).length > most
  let breaks = 0
  for (const [index, line] of rest.entries()) {
    breaks += 1
    if (!says[index]) continue
    if (tooMany && walk.goes === 'whole') return refused(TOO_MANY_LINES)
    const begun = linesBegun(walk, Math.min(breaks, BREAKS_THAT_COUNT))
    if (begun.refused !== undefined) return refused(begun.refused)
    const worded = walked(begun.walk, (some, caret, around) => typed(some, caret, line, around))
    if (worded.refused !== undefined) return refused(worded.refused)
    ;({ walk } = worded)
    breaks = 0
  }
  return orRefused(linesBegun(walk, Math.min(breaks, BREAKS_THAT_COUNT)))
}

/**
 * A text laid with every step taken on the whole note: what `laid` gives, at the cost of the whole note for
 * every line. `most`: the lines of words after the first that it lays so; a text of more is refused.
 */
export function laidByWholeSteps(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string, most?: number): Stepped {
  const walk = walkOf(blocks, at, text, false, most)
  return 'whole' in walk ? walk.whole : walk
}

/**
 * Plain text laid at a caret or in place of a range, as if typed: a line break begins a new line of the note and
 * a line with no words is none. All of it or nothing: the first step that is refused says why, and a text longer
 * than a note holds is refused before it is read.
 *
 * However many lines it has, the note is written as Markdown and read back a few times, not once a line: the
 * lines are laid near the caret and the whole note is read at the end. Where that reading is not the lines that
 * were laid, and in a note that holds a picture, the text is laid by whole steps: up to a bound of lines
 * (`LINES_BY_WHOLE_STEPS`), past which it is refused.
 */
export function laid(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string): Stepped {
  const walk = walkOf(blocks, at, text, true, LINES_BY_WHOLE_STEPS)
  return 'whole' in walk ? (ended(walk) ?? laidByWholeSteps(blocks, at, text, LINES_BY_WHOLE_STEPS)) : walk
}

/** Blanks and line breaks of every kind: a note keeps none of them where no word stands beside them. */
const BLANKS = /\s+/gu

/**
 * The mark of a picture in a line, or the end of one. A picture comes into a note by the app's own door and
 * never by pasted words: a mark that a text brings names no picture of this note, and the reader has a sentence
 * for a line that holds such a mark outside code. With a sentence of the reader a note is no longer typed as it looks.
 * Any run of blanks may stand before the number: the reader takes a run of blanks for one.
 */
const PICTURE_MARK = /(?:!?\[[^\]\n]*)?\]\(picture\s+\d+\)/gi

/**
 * A text with the marks of pictures as their letters: between backticks, the one spelling in which the Markdown
 * of a note keeps a mark as words. A line with a backtick before its first mark is as it was: the reader takes
 * such a line as words already.
 */
const picturesAsLetters = (text: string): string =>
  text.replace(/[^\r\n]+/g, (line) => {
    const first = line.search(PICTURE_MARK)
    return first < 0 || line.lastIndexOf('`', first) >= 0 ? line : line.replace(PICTURE_MARK, '`$&`')
  })

/** A piece of a text that holds code: lines outside its blocks, or the text of one block as a note keeps it. */
type Piece = { code: false; lines: string[] } | { code: true; text: string }

/** One word at the most, as the name of a language stands behind the signs that open a block: no blank and no sign of a fence in it. */
const ONE_WORD_AT_MOST = /^[^\s`~]*$/

/**
 * The pieces of a text in their order, by the one walk of its fences: the blocks of code that a note keeps of
 * it, and the lines outside them with the marks of pictures as their letters. Fences with no letter between
 * them lay nothing: the lines above and under them follow each other. A text has no pieces where more than one
 * word stands behind the signs that open a block: a block leaves out what stands there, and such words are not
 * the name of a language.
 */
function piecesOf(text: string): Piece[] {
  const parts = fencedParts(text)
  if (!parts.every((part) => !part.code || ONE_WORD_AT_MOST.test(part.word))) return []
  const pieces: Piece[] = []
  for (const part of parts) {
    const last = pieces[pieces.length - 1]
    if (part.code) {
      const kept = asCode(part.text)
      if (kept !== '') pieces.push({ code: true, text: kept })
      continue
    }
    const lines = picturesAsLetters(part.text).split('\n')
    if (last?.code === false) last.lines.push(...lines)
    else pieces.push({ code: false, lines })
  }
  return pieces
}

/** Lines without those at their end that say no words, the first `kept` of them aside: no line break is pressed between words and a block. */
function untilLastWords(lines: readonly string[], kept: number): string[] {
  let end = lines.length
  while (end > kept && saysNoWords(lines[end - 1])) end -= 1
  return lines.slice(0, end)
}

/** How many lines with words stand outside the blocks of these pieces, after the first line of the text. */
const wordedOutside = (pieces: readonly Piece[]): number =>
  pieces.reduce((count, piece, nth) => count + (piece.code ? 0 : piece.lines.filter((line, at) => (nth > 0 || at > 0) && !saysNoWords(line)).length), 0)

/** A walk after the lines that follow a block: the first with words is a line of its own under the block, as words typed there are. */
function walkedUnderCode(from: Walk, lines: readonly string[]): Walk | Refused {
  const first = lines.findIndex((line) => !saysNoWords(line))
  if (first < 0) return linesWalked(from, lines)
  const worded = orRefused(walked(from, (some, caret) => typed(some, caret, lines[first])))
  return 'whole' in worded ? linesWalked(worded, lines.slice(first + 1)) : worded
}

/** The walk that begins with a step on the whole note and goes on so, or the reason the step was not done. */
const wholeWalk = (stepped: Stepped): Walk | Refused => (stepped.ok ? { whole: stepped, goes: 'whole' } : stepped)

/**
 * A text that holds blocks of code laid at a caret or in place of a range, every step on the whole note: the
 * lines outside its blocks line by line as `laidByWholeSteps` lays them, and each block as one step, a line of
 * its own (`codeLaid`). All of it or nothing: the first step that is refused says why, and a text with more
 * blocks than a note holds, or with more lines of words than are laid by whole steps, is refused before a step.
 */
function laidInPieces(blocks: readonly ExplanationBlock[], at: Caret | Range, pieces: readonly Piece[]): Stepped {
  if (pieces.filter((piece) => piece.code).length > AS_NOTE.bounds.blocks) return refused(BLOCKS_FULL)
  if (wordedOutside(pieces) > LINES_BY_WHOLE_STEPS) return refused(TOO_MANY_LINES)
  const [first, ...rest] = pieces
  let walk = first.code ? wholeWalk(codeLaid(blocks, at, first.text)) : walkOf(blocks, at, untilLastWords(first.lines, 1).join('\n'), false)
  for (const [nth, piece] of rest.entries()) {
    if (!('whole' in walk)) return walk
    const from = walk
    if (piece.code) walk = orRefused(walked(from, (some, caret) => codeLaid(some, caret, piece.text)))
    else walk = walkedUnderCode(from, nth === rest.length - 1 ? piece.lines : untilLastWords(piece.lines, 0))
  }
  return 'whole' in walk ? walk.whole : walk
}

/** A text laid with the marks of pictures as their letters. Where it ends in such a mark, the caret is left outside its code. */
function laidAsLetters(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string): Stepped {
  const letters = picturesAsLetters(text)
  return outsideItsCode(laid(blocks, at, letters), letters, text)
}

/** A caret after a text whose last letters became the code of a picture's mark, left outside that code: what is typed next is words. */
const outsideItsCode = (laidAll: Stepped, letters: string, text: string): Stepped =>
  laidAll.ok && letters.endsWith('`') && !text.endsWith('`') && laidAll.caret.opens === undefined ? { ...laidAll, caret: { ...laidAll.caret, bare: true } } : laidAll

/**
 * A text from the clipboard or from a drag, laid as far as a note holds: `cut` where what was left out of it,
 * its blanks aside, says words as the note itself reads words. The mark of a picture is laid as its letters, and
 * a text after which the reader would still have a sentence for the note is not laid: the look stays. Where the
 * text ends in such a mark, the caret is left outside its code: what is typed next is words, not more code.
 *
 * Code between two fences comes in as a block of code, its lines to the letter, and the lines outside it as
 * words (`laidInPieces`). A text of which a note keeps no block, and one with more than one word behind the
 * signs of a fence, is laid as a text with no fence is: every word of it, or nothing.
 */
export function pasted(blocks: readonly ExplanationBlock[], at: Caret | Range, text: string): { stepped: Stepped; cut: boolean } {
  const fits = withinBound(text)
  const cut = fits.cut && !saysNoWords(text.slice(fits.text.length).replace(BLANKS, ''))
  const pieces = piecesOf(fits.text)
  const last = pieces[pieces.length - 1]
  const stepped = pieces.some((piece) => piece.code)
    ? outsideItsCode(laidInPieces(blocks, at, pieces), last.code ? '' : last.lines.join('\n'), fits.text)
    : laidAsLetters(blocks, at, fits.text)
  // A text that changed no block left the note as it was read before.
  const readsWhole = !stepped.ok || sameBlocks(stepped.blocks, blocks) || blocksOfMarks(marksOfBlocks(stepped.blocks), picturesOfBlocks(stepped.blocks), AS_NOTE).notes.length === 0
  return { stepped: readsWhole ? stepped : refused(NOT_SAID), cut }
}

/** Enter at a caret, or in place of a range: the reason is said where it is pressed at a caret and begins no line. */
export const parted = (blocks: readonly ExplanationBlock[], at: Caret | Range): Stepped => ('from' in at ? laid(blocks, at, '\n') : newParagraph(blocks, at))

/** A mark put on the words of a range; taken off them where every one of them wears it already. */
export function toggled(blocks: readonly ExplanationBlock[], range: Range, mark: Mark): Stepped {
  const on = marked(blocks, range, mark, true)
  return on.ok && sameBlocks(on.blocks, blocks) ? marked(blocks, range, mark, false) : on
}

/** A mark put on the selected words or taken off them; with a caret alone it says what to do first. */
export const pressed = (blocks: readonly ExplanationBlock[], at: Caret | Range, mark: Mark): Stepped => ('from' in at ? toggled(blocks, at, mark) : { ok: false, why: NOTHING_SELECTED })

/** The changes of a browser that are typing, a line break and a mark; every other one is cancelled and is no step. */
/** A word laid in place of others, as a spell check does: over the words that the browser names or that are selected, never at a caret alone. */
export const REPLACES = 'insertReplacementText'
const TYPES = new Set(['insertText', REPLACES])
const BREAKS = new Set(['insertParagraph', 'insertLineBreak'])
const MARKS = new Map<string, Mark>([
  ['formatBold', 'strong'],
  ['formatItalic', 'em'],
])
/**
 * The changes that are done where the caret stands; any other is done on the range that the browser names. A word
 * that a spell check replaces is such a range: the caret may stand anywhere in the word.
 */
export const AT_THE_CARET = new Set(['insertText', ...BREAKS, 'deleteContentBackward', 'deleteContentForward'])
/** The changes that take a word away. A browser may name no range for them: the step then finds the word beside the caret. */
const WORDS_AWAY = new Set(['deleteWordBackward', 'deleteWordForward'])
/**
 * The changes that take away the words from the caret to where the page wraps its line, and the way each goes.
 * Only the page knows where that is: the look asks it and hands the step those words (./NoteLooksSurface.tsx).
 */
export const SOFT_LINES = new Map<string, 'backward' | 'forward'>([
  ['deleteSoftLineBackward', 'backward'],
  ['deleteSoftLineForward', 'forward'],
])
/** The changes that take away the words from the caret to an end of its line: with a caret alone, the line of the note. */
const LINES_AWAY = new Set([...SOFT_LINES.keys(), 'deleteHardLineBackward', 'deleteHardLineForward'])

/** The Markdown and the caret before a step of the look. */
export interface Stood {
  text: string
  caret: Caret | null
  /** The caret or the selected words of the page when the step was taken: a step back puts them there again. */
  stood?: Caret | Range | null
}

/** The steps of a look that can be taken back, and those that were and can be taken again. */
export interface LookSteps {
  past: Stood[]
  ahead: Stood[]
}

export const noSteps = (): LookSteps => ({ past: [], ahead: [] })

/** The line of a place among the lines of the note; -1 where the note has no such line. */
const lineOf = (blocks: readonly ExplanationBlock[], place: Place): number => homesOf(blocks).findIndex((home) => home.block === place.block && home.item === place.item)

const SIGNS = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
/**
 * The signs of words as a person counts them: a letter with its marks is one, and so are signs that are joined
 * into one. Where the browser cannot say, every character is one.
 */
const signsOf = (words: string): string[] => (SIGNS ? Array.from(SIGNS.segment(words), (part) => part.segment) : Array.from(words))

type SignKind = 'blank' | 'letter' | 'other'
/** What a sign is, by the character it begins with. */
function kindOfSign(sign: string): SignKind {
  const [first] = sign
  return /\s/u.test(first) ? 'blank' : /[\p{L}\p{N}\p{M}_]/u.test(first) ? 'letter' : 'other'
}

/** How many units the first word of `signs` takes with the blanks before it: a word is letters and digits, or the signs between them. */
function wordLength(signs: readonly string[]): number {
  let end = 0
  while (end < signs.length && kindOfSign(signs[end]) === 'blank') end += 1
  const kind = end < signs.length ? kindOfSign(signs[end]) : undefined
  while (end < signs.length && kindOfSign(signs[end]) === kind) end += 1
  return signs.slice(0, end).join('').length
}

/** The word beside a caret with the blanks between them, as a range of the caret's line; null where the line has no word that way. */
function wordBeside(blocks: readonly ExplanationBlock[], at: Caret, toward: 'back' | 'forward'): Range | null {
  const words = at.opens === undefined ? wordsByLine(blocks)[lineOf(blocks, at)] : null
  if (words === null || words === undefined) return null
  const place: Place = { block: at.block, item: at.item, offset: at.offset }
  const back = toward === 'back'
  const length = wordLength(back ? signsOf(words.slice(0, at.offset)).reverse() : signsOf(words.slice(at.offset)))
  if (length === 0) return null
  return back ? { from: { ...place, offset: at.offset - length }, to: place } : { from: place, to: { ...place, offset: at.offset + length } }
}

/** The words from a caret to the start or the end of its line, as a range; null where it stands at that end, or in a line with no words yet. */
function lineBeside(blocks: readonly ExplanationBlock[], at: Caret, toward: 'back' | 'forward'): Range | null {
  const words = at.opens === undefined ? wordsByLine(blocks)[lineOf(blocks, at)] : null
  if (words === null || words === undefined) return null
  const place: Place = { block: at.block, item: at.item, offset: at.offset }
  const end = toward === 'back' ? 0 : words.length
  return end === at.offset ? null : { from: place, to: { ...place, offset: end } }
}

/** The way that a deleting change of a browser goes. */
const wayOf = (inputType: string): 'back' | 'forward' => (inputType.endsWith('Forward') ? 'forward' : 'back')

/**
 * The caret that a deleting change is done from where the caret of the page stands at a picture or at a block of
 * code, so that the key takes only what the caret stands at. Among the words of a plate (`inPlate`) it is the side of that plate
 * that the key comes from: the plate goes, and no picture beside it. On the side of a picture where the line
 * with no words yet is drawn (`around` is the caret that opens it), it is that line: the key closes the line
 * and takes no picture. Any other caret, and any other change, is done where it stands.
 */
export function deletesFrom(blocks: readonly ExplanationBlock[], around: Caret | null, at: Caret, inputType: string, inPlate: boolean): Caret {
  if (!inputType.startsWith('delete') || !besideAWholeLine(blocks, at)) return at
  const back = wayOf(inputType) === 'back'
  if (inPlate) return { ...at, offset: back ? 1 : 0 }
  if (around?.opens === undefined) return at
  const opened = blocks[around.block]
  const underTheLine = at.block === around.block + 1 && (opened?.block !== 'list' || around.item >= opened.items.length - 1)
  const towardTheLine = back ? at.offset === 0 && underTheLine : at.offset === 1 && at.block === around.block
  return towardTheLine ? around : at
}

/**
 * What a change that a browser is about to make to the page means as a step: `inputType` and `data` are those of
 * its `beforeinput`. Null where it means none: the page stays as it is, since the change itself is cancelled.
 */
export function inputStep(blocks: readonly ExplanationBlock[], at: Caret | Range, inputType: string, data: string): Stepped | null {
  if (BREAKS.has(inputType)) return parted(blocks, at)
  if (TYPES.has(inputType)) return data === '' ? null : (begunAsTyped(blocks, at, data) ?? laid(blocks, at, data))
  const mark = MARKS.get(inputType)
  if (mark !== undefined) return pressed(blocks, at, mark)
  if (!inputType.startsWith('delete')) return null
  if ('from' in at) return deleted(blocks, at, 'back')
  const toward = wayOf(inputType)
  if (AT_THE_CARET.has(inputType)) return deleted(blocks, at, toward)
  const beside = WORDS_AWAY.has(inputType) ? wordBeside : LINES_AWAY.has(inputType) ? lineBeside : null
  if (!beside) return null
  // At an end of a line there are no words that way: the chord is Backspace or Delete there, and joins two lines.
  const away = beside(blocks, at, toward)
  return away ? deleted(blocks, away, 'back') : deleted(blocks, at, toward)
}

/** The place of a point of the page: never past the words of its line, where a space that waits is drawn; beside a picture or a block of code, before it or after it. */
function placeOf(blocks: readonly ExplanationBlock[], stand: Stand): Place | null {
  const home = homesOf(blocks)[stand.line]
  const words = wordsByLine(blocks)[stand.line]
  return home === undefined || words === undefined ? null : { ...home, offset: Math.min(stand.offset, words === null ? 1 : words.length) }
}

/** The caret that a note is drawn around: the one a step left, or the open paragraph of a note with no words. */
const drawnAround = (blocks: readonly ExplanationBlock[], caret: Caret | null): Caret | null => caret ?? (blocks.length === 0 ? IN_NO_WORDS : null)

/**
 * What the selection of the page is to the steps: `anchor` and `focus` are its two ends as the page says them
 * (./noteLooksPlaces.ts), `caret` the one that the last step left. In the line with no words yet, after a space
 * that waits and outside the marks before it, it is that caret, which alone knows of them. Null where the
 * selection is not in the note.
 */
export function selected(blocks: readonly ExplanationBlock[], caret: Caret | null, anchor: Stand | 'open' | null, focus: Stand | 'open' | null): Caret | Range | null {
  const around = drawnAround(blocks, caret)
  if (anchor === null || focus === null) return null
  if (anchor === 'open' || focus === 'open') return around?.opens === undefined ? null : around
  const [from, to] = [placeOf(blocks, anchor), placeOf(blocks, focus)]
  if (!from || !to) return null
  const at = caretOrRange(from, to)
  if ('from' in at) return at
  const afterSpace = around?.space === true && around.opens === undefined && samePlace(around, at) && anchor.offset > at.offset
  // And at the place of a caret that a step left outside the marks before it, it is that caret.
  const outside = around?.bare === true && around.opens === undefined && samePlace(around, at)
  return afterSpace || outside ? around : at
}

/** A key as the page says it was pressed. */
type Pressed = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/**
 * The end of its line that a key goes to: 0 its start, 1 its end; null for any other key. Home and End, and on a
 * Mac the arrows with the command key.
 */
export function lineEndOf(pressed: Pressed): 0 | 1 | null {
  if (pressed.ctrlKey || pressed.altKey || pressed.shiftKey) return null
  const [start, end] = pressed.metaKey ? ['ArrowLeft', 'ArrowRight'] : ['Home', 'End']
  return pressed.key === start ? 0 : pressed.key === end ? 1 : null
}

/** True of a caret that stands before or after a picture or a block of code, where the page has no line of words of the note. */
export const besideAWholeLine = (blocks: readonly ExplanationBlock[], at: Caret | Range | null): at is Caret =>
  at !== null && !('from' in at) && at.opens === undefined && (blocks[at.block]?.block === 'picture' || blocks[at.block]?.block === 'code')

/**
 * Where a key to an end of the line puts a caret that stands beside a picture: before the picture or after it.
 * Null where the caret stands in words or at a block of code, whose lines the page knows itself.
 */
export function pictureEnd(blocks: readonly ExplanationBlock[], at: Caret | Range | null, end: 0 | 1): Caret | null {
  return besideAWholeLine(blocks, at) && blocks[at.block].block === 'picture' ? { block: at.block, item: 0, offset: end } : null
}

/** Where a place of the note stands on the page; null where the note has no such line. */
export function standOfPlace(blocks: readonly ExplanationBlock[], place: Caret): Stand | 'open' | null {
  if (place.opens !== undefined) return 'open'
  const line = lineOf(blocks, place)
  return line < 0 ? null : { line, offset: place.offset + (place.space ? 1 : 0) }
}

/** What differs between the words of one line as they were drawn and as the page holds them. */
export interface Rewritten {
  line: number
  from: number
  to: number
  words: string
}

const isFirstHalf = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

/**
 * What was written into the page itself (an input method does that) since the lines were drawn: the words of one
 * line from `from` to `to` became `words`. Null where nothing differs, and where more than one line does or a
 * line came or went: that is no typing the steps know, and the note is drawn again as it was.
 */
export function rewrittenIn(drawn: ReadonlyArray<string | null>, now: ReadonlyArray<string | null>): Rewritten | null {
  if (drawn.length !== now.length) return null
  const differ = drawn.flatMap((words, line) => (words === now[line] ? [] : [line]))
  if (differ.length !== 1) return null
  const [line] = differ
  const [was, is] = [drawn[line], now[line]]
  if (was === null || is === null) return null
  let from = 0
  while (from < was.length && from < is.length && was[from] === is[from]) from += 1
  // Never between the two units of one character.
  if (from > 0 && isFirstHalf(was.charCodeAt(from - 1))) from -= 1
  let same = 0
  while (same < was.length - from && same < is.length - from && was[was.length - 1 - same] === is[is.length - 1 - same]) same += 1
  if (same > 0 && isFirstHalf(was.charCodeAt(was.length - same - 1))) same -= 1
  return { line, from, to: was.length - same, words: is.slice(from, is.length - same) }
}

/**
 * The step of what an input method wrote into one line. A space that waits at the end of the caret's line is
 * drawn and is no word of the note yet: what was written after it is typed at that caret.
 */
export function rewritten(blocks: readonly ExplanationBlock[], caret: Caret | null, { line, from, to, words }: Rewritten): Stepped | null {
  const home = homesOf(blocks)[line]
  const length = wordsByLine(blocks)[line]?.length
  if (home === undefined || length === undefined) return null
  const afterSpace = caret?.space === true && caret.block === home.block && caret.item === home.item && from > length
  const at = afterSpace ? caret : caretOrRange({ ...home, offset: Math.min(from, length) }, { ...home, offset: Math.min(to, length) })
  if (words !== '') return typed(blocks, at, words)
  return 'from' in at ? deleted(blocks, at, 'back') : null
}

/**
 * The step of what an input method wrote into the page: `open` is what the line with no words yet holds now,
 * `change` what differs in the words of one line. Null where it wrote nothing that is typing.
 */
export function composed(blocks: readonly ExplanationBlock[], caret: Caret | null, open: string, change: Rewritten | null): Stepped | null {
  const around = drawnAround(blocks, caret)
  if (open !== '' && around?.opens !== undefined) return typed(blocks, around, open)
  return change ? rewritten(blocks, caret, change) : null
}

/** How a note is drawn around its caret: the blocks before a line with no words yet, that line, and the blocks after it. */
export interface Shown {
  before: ExplanationBlock[]
  /** The kind of the line with no words yet; undefined where none stands open. */
  open?: LineKind
  /** The size of that line where it is a heading under the first size. */
  openLevel?: HeadingDepth
  /** The number that an open item of a numbered list is drawn with. */
  openNumber: number
  after: ExplanationBlock[]
  /** How many items of a numbered list stand before the first of `after`, where the open line parts that list. */
  afterCounts?: number
}

/** The runs of a line with a space after its last word. */
const spaced = (runs: readonly ExplanationRun[]): ExplanationRun[] => runs.map((run, i) => (i === runs.length - 1 ? { ...run, text: `${run.text} ` } : run))

/** The blocks with a space at the end of the caret's line: a space that was typed and waits for its word. */
function withSpace(blocks: readonly ExplanationBlock[], caret: Caret): ExplanationBlock[] {
  return blocks.map((block, at) => {
    if (at !== caret.block || block.block === 'picture' || block.block === 'code' || block.block === 'video') return block
    return block.block === 'list' ? { ...block, items: block.items.map((item, i) => (i === caret.item ? spaced(item) : item)) } : { ...block, runs: spaced(block.runs) }
  })
}

export function shownOf(blocks: readonly ExplanationBlock[], caret: Caret | null): Shown {
  const stands = drawnAround(blocks, caret)
  if (stands?.opens === undefined) return { before: stands?.space ? withSpace(blocks, stands) : [...blocks], openNumber: 1, after: [] }
  const at = blocks[stands.block]
  const inNumbers = stands.opens === 'number' && at?.block === 'list' && at.ordered
  const openNumber = inNumbers ? stands.item + 2 : 1
  if (at?.block !== 'list' || stands.item >= at.items.length - 1) {
    const sized = stands.opens === 'heading' && stands.level !== undefined ? { openLevel: stands.level } : {}
    return { before: blocks.slice(0, stands.block + 1), open: stands.opens, ...sized, openNumber, after: blocks.slice(stands.block + 1) }
  }
  const before = [...blocks.slice(0, stands.block), { ...at, items: at.items.slice(0, stands.item + 1) }]
  const after = [{ ...at, items: at.items.slice(stands.item + 1) }, ...blocks.slice(stands.block + 1)]
  return { before, open: stands.opens, openNumber, after, ...(inNumbers ? { afterCounts: openNumber } : {}) }
}
