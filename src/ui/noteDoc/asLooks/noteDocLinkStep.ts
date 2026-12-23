import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE, linkOf } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun } from '../../../model/types'
import { ADDRESS_NOT_TAKEN, WORDS_NOT_A_LINK } from '../noteDocWords'
import { homesOf, linesOf, NO_SUCH_PLACE, NOT_SAID, reworn, standsWhole, unlinked } from './noteDocSteps'
import type { Caret, Line, Place, Range, Stepped } from './noteDocSteps'

/**
 * The address of a link put on the words of a range, changed, or taken off them: a step like a mark
 * (./noteDocSteps.ts), and the address that words in hand wear.
 *
 * WHAT A LINK IS, THE ONE READER SAYS. The address is asked of `linkOf` before it is laid; the step is done only
 * where what was read back says it: every word of the range wears one address, which `linkOf` takes again as
 * itself, and nothing else of the note changed. So the words wear the address as it was read, which is not
 * always the one that was laid: the writer writes a round bracket of an address as its percent code.
 */

/** What one character of a line wears: its address, and its other marks as one text. */
interface Worn {
  link: string | undefined
  marks: string
}

function wornByCharacter(runs: readonly ExplanationRun[]): Worn[] {
  return runs.flatMap((run) => {
    const worn: Worn = { link: run.link, marks: JSON.stringify({ ...unlinked(run), text: '' }) }
    return Array.from({ length: run.text.length }, () => worn)
  })
}

/** The part of a range that lies in one line: the line among the lines, and the first and the last place of its words. */
interface Stretch {
  line: number
  start: number
  end: number
}

/** A range line by line, the earlier end first; null where the note has no line of one of its ends. */
function stretchesOf(blocks: readonly ExplanationBlock[], lines: readonly Line[], range: Range): Stretch[] | null {
  const homes = homesOf(blocks)
  const stood = (place: Place) => ({ line: homes.findIndex((home) => home.block === place.block && home.item === place.item), offset: place.offset })
  const [from, to] = [stood(range.from), stood(range.to)].sort((one, other) => one.line - other.line || one.offset - other.offset)
  if (from.line < 0) return null
  return lines.slice(from.line, to.line + 1).map((_, at) => ({ line: from.line + at, start: at === 0 ? from.offset : 0, end: from.line + at === to.line ? to.offset : Number.POSITIVE_INFINITY }))
}

/** The words of a range, line by line, without the lines in which it holds none. */
export function wordsInHand(blocks: readonly ExplanationBlock[], range: Range): string[] {
  const lines = linesOf(blocks)
  return (stretchesOf(blocks, lines, range) ?? []).map(({ line, start, end }) => lines[line].runs.map((run) => run.text).join('').slice(start, end)).filter((words) => words !== '')
}

/** The addresses that the words of a range wear, each once; undefined among them where a word wears none. */
function addressesIn(lines: readonly Line[], stretches: readonly Stretch[]): Array<string | undefined> {
  return [...new Set(stretches.flatMap(({ line, start, end }) => wornByCharacter(lines[line].runs).slice(start, end).map((worn) => worn.link)))]
}

/** A link in hand: its address as the note holds it, and the words that wear it. */
export interface LinkInHand {
  address: string
  words: Range
}

/**
 * The address in hand. Over a range: the one address that every word of it wears. At a caret: the address of the
 * letter before it, else of the letter after it, with the stretch of words of that line that wear it. Null
 * where there is none.
 */
export function linkInHand(blocks: readonly ExplanationBlock[], at: Caret | Range): LinkInHand | null {
  const lines = linesOf(blocks)
  if ('from' in at) {
    const worn = addressesIn(lines, stretchesOf(blocks, lines, at) ?? [])
    return worn.length === 1 && worn[0] !== undefined ? { address: worn[0], words: at } : null
  }
  const home = homesOf(blocks).findIndex((one) => one.block === at.block && one.item === at.item)
  if (home < 0 || at.opens !== undefined) return null
  const worn = wornByCharacter(lines[home].runs)
  const inside = worn[at.offset - 1]?.link !== undefined ? at.offset - 1 : at.offset
  const address = worn[inside]?.link
  if (address === undefined) return null
  let [start, end] = [inside, inside + 1]
  while (worn[start - 1]?.link === address) start -= 1
  while (worn[end]?.link === address) end += 1
  const place = (offset: number): Place => ({ block: at.block, item: at.item, offset })
  return { address, words: { from: place(start), to: place(end) } }
}

/**
 * True where the note that was read back is the note of before but for the address of the words of the range:
 * those wear `address` (none, where it is undefined), the words of every line are the same to the letter, and no
 * word changed a mark or, outside the range, an address.
 */
function onlyTheAddressChanged(before: readonly Line[], after: readonly Line[], stretches: readonly Stretch[], address: string | undefined): boolean {
  if (before.length !== after.length) return false
  return before.every((line, at) => {
    const stretch = stretches.find((one) => one.line === at)
    const [was, is] = [wornByCharacter(line.runs), wornByCharacter(after[at].runs)]
    const sameWords = line.runs.map((run) => run.text).join('') === after[at].runs.map((run) => run.text).join('') && standsWhole(line) === standsWhole(after[at])
    return sameWords && was.every((worn, i) => worn.marks === is[i].marks && is[i].link === (stretch && i >= stretch.start && i < stretch.end ? address : worn.link))
  })
}

/** Words that wear an address and nothing else, written and read as a note: the address that they wear then, if they wear one whole. */
function readBackOn(words: string, address: string): string | undefined {
  const [block] = blocksOfMarks(marksOfBlocks([{ block: 'text', runs: [{ text: words, link: address }] }]), [], AS_NOTE).blocks
  const [run, ...more] = block?.block === 'text' ? block.runs : []
  return more.length === 0 && run?.text === words ? run.link : undefined
}

/** Why an address that the one rule takes was not laid: the address is no link once it is written, the words cannot be those of a link, or Markdown cannot say the two together. */
function whyNotLaid(lines: readonly Line[], stretches: readonly Stretch[], address: string): string {
  if (readBackOn('a', address) === undefined) return ADDRESS_NOT_TAKEN
  const words = stretches.map(({ line, start, end }) => lines[line].runs.map((run) => run.text).join('').slice(start, end)).filter((one) => one !== '')
  return words.length > 0 && words.every((one) => readBackOn(one, address) !== undefined) ? NOT_SAID : WORDS_NOT_A_LINK
}

/**
 * An address put on the words of a range (each line of words gets its own link; a picture and a block of code stay as they are), or
 * taken off them where it is null. The caret stands at the later end and the range holds the same words after.
 * Where what was read back does not say exactly that, nothing is laid and the reason is said.
 */
export function linked(blocks: readonly ExplanationBlock[], range: Range, address: string | null): Stepped {
  const href = address === null ? undefined : linkOf(address)?.href
  if (address !== null && (href === undefined || linkOf(href)?.href !== href)) return { ok: false, why: ADDRESS_NOT_TAKEN }
  const lines = linesOf(blocks)
  const stretches = stretchesOf(blocks, lines, range)
  if (!stretches) return { ok: false, why: NO_SUCH_PLACE }
  const stepped = reworn(blocks, range, (run) => (href === undefined ? unlinked(run) : { ...run, link: href }))
  if (!stepped.ok) return stepped.why === NOT_SAID && href !== undefined ? { ok: false, why: whyNotLaid(lines, stretches, href) } : stepped
  const after = linesOf(stepped.blocks)
  const [worn, ...others] = addressesIn(after, stretches)
  const asRead = others.length === 0 && (href === undefined ? worn === undefined : worn !== undefined && linkOf(worn)?.href === worn)
  if (asRead && onlyTheAddressChanged(lines, after, stretches, worn)) return stepped
  return { ok: false, why: href === undefined ? NOT_SAID : whyNotLaid(lines, stretches, href) }
}
