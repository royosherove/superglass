import { EXPLAIN_TITLES, linesOf, neighbours, wordsOfRuns } from '../model/explanation'
import { blocksOfMarks, joined, marksOfBlocks, PICTURE_BY_ADDRESS } from '../model/explanationMarks'
import { AS_WRITTEN_BY_OPERATION, EXPLAIN_LIMITS, linkOf, readExplanation, TYPED_SCHEME } from '../model/explanationRead'
import type { ExplanationBlock, ExplanationRun } from '../model/types'
import type { Fail, Fields } from './fields'

/**
 * The field "explanation" of an operation: the words a shape's or a connector's card shows, written as a person
 * writes them in the dialog and read by the dialog's own reader (`blocksOfMarks`), so that a person can go on
 * where an operation left off. Three bounds are an operation's alone, because whoever writes it may be an agent
 * and what a drawing says goes on into its exports:
 *
 * - NO LINK. A link's words and its address are kept as plain words, "the docs (https://example.com/)". An
 *   export holds no address of anything outside but the links a PERSON wrote (src/api/document/html.ts). Laid
 *   so, the words read back the same in the dialog: a link comes only when a person types its brackets. Words
 *   that would read as one there, as they are kept or once a person changes a letter (a bracket's end before an
 *   address in a round bracket), are refused.
 * - NO VIDEO. The field is read as the dialog reads it but for the line of a video, which stays the words and
 *   the address it is (`AS_WRITTEN_BY_OPERATION`).
 * - NO PICTURE. The reader is handed none, and the mark of one ("](picture 1)") is refused: kept as words, it
 *   would be the first picture a person later adds, under the words an operation chose for what it shows.
 * - 4,000 CHARACTERS as written, the model's own bound of one explanation's words (`EXPLAIN_LIMITS.text`):
 *   what is longer is refused, where a file would cut it.
 *
 * And what is no text is refused (a number is no explanation), and a letter that is not seen is read as a space.
 *
 * WHAT THE DOOR TESTS AND RETURNS IS WHAT A FILE KEEPS: once the links are words, the blocks go through the
 * model's reader, as they do when the drawing's file is read (the server holds that reading from the first
 * moment). A test made on anything else passes words that read otherwise afterwards.
 */

/** The most characters the field may hold, as written. */
export const EXPLANATION_MOST = EXPLAIN_LIMITS.text

/** Said with an explanation in which a link was written. */
export const NO_LINK = `a link is kept as its words and its address in plain words, since an operation writes no link and no picture into an explanation: a person adds them by hand, with "${EXPLAIN_TITLES.edit}".`

/**
 * A letter that is not seen and is not on the model's own list of them (a tag character, a soft hyphen, a word
 * joiner, a variation selector): a card shows nothing of it, an outline and an export carry it. And half of a
 * pair that has no other half: nothing shows it, and the model's reader takes one off the end of a run at every
 * reading, so what stands behind several would be tested as one thing and stored as another. And what a copied
 * page leaves where it held something that words do not: the letter in the place of a picture, and the three
 * marks of an annotation between the lines, of which a field may draw nothing. The two joiners and the mark that
 * makes an emoji of a sign stay, as the model keeps them.
 */
const NOT_SEEN = /(?!\u200c|\u200d|\ufe0f)\p{Default_Ignorable_Code_Point}|[\ufff9-\ufffc]|\p{Surrogate}/gu
/** A mark the model's reader reads as a space, and says so. */
const ZERO_WIDTH_SPACE = '\u200b'

/** What the field asks: these blocks, with what to tell whoever wrote them; or null, which takes the explanation off. */
export type AskedExplanation = { blocks: ExplanationBlock[]; notes: string[] } | null

const count = (n: number): string => n.toLocaleString('en-US')

function withoutLink(run: ExplanationRun): ExplanationRun {
  const plain = { ...run }
  delete plain.link
  return plain
}

/** A line with no link in it: each link's words as they were marked, then its address, unless the words are that address. */
function unlinked(runs: readonly ExplanationRun[]): ExplanationRun[] {
  return joined(
    neighbours(runs, 'link').flatMap((words) => {
      const address = words[0].link
      if (address === undefined) return words
      const plain = words.map(withoutLink)
      return linkOf(wordsOfRuns(plain).trim())?.href === address ? plain : [...plain, { text: ` (${address})` }]
    }),
  )
}

function withoutLinks(block: ExplanationBlock): ExplanationBlock {
  if (block.block === 'list') return { ...block, items: block.items.map(unlinked) }
  return block.block === 'picture' || block.block === 'code' || block.block === 'video' ? block : { ...block, runs: unlinked(block.runs) }
}

const hasLink = (block: ExplanationBlock): boolean => linesOf(block).some((runs) => runs.some((run) => run.link !== undefined))

/** True for an explanation that holds what no operation can write: a link, a picture or a video. A person's hand laid it, and an operation that replaced it could not lay it back. */
export const heldByHandAlone = (blocks: readonly ExplanationBlock[]): boolean => blocks.some((block) => block.block === 'picture' || block.block === 'video' || hasLink(block))
const lengthOf = (blocks: readonly ExplanationBlock[]): number => blocks.reduce((sum, block) => sum + linesOf(block).reduce((line, runs) => line + wordsOfRuns(runs).length, 0), 0)

/** The words of every line, whatever their marks, a line break between two lines: a mark is one keystroke away from being none. */
const wordsIn = (blocks: readonly ExplanationBlock[]): string => blocks.flatMap(linesOf).map(wordsOfRuns).join('\n')

/**
 * White space, and what a person takes for it in the dialog's field: the two joiners and the mark that makes an
 * emoji of a sign, which are not seen there, and the blank of braille, which looks like a space. It parts
 * nothing: a person takes it out with one key, and nothing in sight changes. Read so where the end of a mark is
 * looked for, and where the words are asked for one to show; what is stored keeps them.
 */
const GAP = '[\\s\\u200c\\u200d\\ufe0f\\u2800]'
const GAPS = new RegExp(`${GAP}+`, 'gu')

/**
 * The end of a mark that is written with brackets, and its round bracket to its end: the next round bracket of
 * either kind, or the end of the words. Asked at every "]", by looking ahead: the round bracket behind one may
 * hold the "]" of the next.
 */
const BRACKETS_END = new RegExp(`\\](?=${GAP}*\\(([^()]*))`, 'gu')

/** What a round bracket that names a picture begins with, once its gaps are out. */
const NAMES_A_PICTURE = /^picture\d/i

/**
 * True for words that begin with an address a link may open, whatever follows it: a round bracket typed behind
 * the address ends a link's mark. Words that begin with no typed scheme begin with no address and are asked
 * nothing: the door's work must not grow with every round bracket of plain words.
 */
function beginsWithAddress(words: string): boolean {
  const scheme = TYPED_SCHEME.exec(words)
  if (scheme === null) return false
  for (let end = scheme[0].length + 1; end <= words.length; end++) if (linkOf(words.slice(0, end)) !== null) return true
  return false
}

/**
 * What these words would be made by a person's keystroke in the dialog, where a bracket's end stands before a
 * round bracket: a picture, a link, or neither. The round bracket is asked without its gaps, wherever they stand
 * in it.
 */
function oneKeyFrom(words: string): 'picture' | 'link' | null {
  for (const [, roundBracket] of words.matchAll(BRACKETS_END)) {
    const begun = roundBracket.replace(GAPS, '')
    if (NAMES_A_PICTURE.test(begun)) return 'picture'
    if (beginsWithAddress(begun)) return 'link'
  }
  return null
}

/** What the dialog keeps when a person changes a letter there: the words laid back as marks and read again. */
const inTheDialog = (blocks: readonly ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks)).blocks

/**
 * Reads the field "explanation" of an operation: undefined where it was not written, null where it takes the
 * explanation off, else its words as a file keeps them. Refused: what is no text, has no words to show, is
 * longer than an explanation may be, or holds what the dialog would read as a link, a picture or a video, as it
 * stands or one keystroke later.
 */
export function explanationField(f: Fields, fail: Fail): AskedExplanation | undefined {
  if (f.isNull('explanation')) return null
  const text = f.text('explanation', { max: Number.MAX_SAFE_INTEGER, asWritten: true })
  if (text === undefined) return undefined
  const name = `"${f.path('explanation')}"`
  const tooLong = (characters: number, counted = ''): never =>
    fail(`${name} is ${count(characters)} characters long${counted}, and an explanation holds ${count(EXPLANATION_MOST)} at the most: that is what a drawing keeps of one, and a longer one would be cut when its file is next read. Shorten it.`)
  const noWords = (): never => fail(`${name} has no words to show. Give the words for the card, or null to take the explanation off.`)
  if (text.length > EXPLANATION_MOST) return tooLong(text.length)
  // The reader's own road for what is not seen: read as a space, with its warning.
  const read = blocksOfMarks(text.replace(NOT_SEEN, ZERO_WIDTH_SPACE), [], AS_WRITTEN_BY_OPERATION)
  if (read.blocks.length === 0) return noWords()
  const laid = read.blocks.map(withoutLinks)
  // An address is laid as the browser spells it, which may be longer than it was written.
  if (lengthOf(laid) > EXPLANATION_MOST) return tooLong(lengthOf(laid), ' once its links are written as plain words')
  const kept = readExplanation(laid)
  const words = wordsIn(kept.blocks)
  // Letters that are not seen were read as spaces, and the gaps a file keeps are not seen alone: where nothing else stands, a card would show no word.
  if (words.replace(GAPS, '') === '') return noWords()
  const oneKeyAway = oneKeyFrom(words)
  if (oneKeyAway === 'picture') {
    return fail(`${name} holds the mark of a picture, "](picture 1)", and an operation brings no picture into an explanation: take the mark out and say in plain words what the picture shows. A person adds a picture by hand, with "${EXPLAIN_TITLES.edit}".`)
  }
  if (oneKeyAway === 'link' || heldByHandAlone(inTheDialog(kept.blocks))) {
    return fail(`${name} holds words that would read as a link in the dialog, as they stand or once a person changes a letter there, and an operation writes no link: write an address as plain words after the words it belongs to, like "the docs (https://example.com/)", with no "]" before its "(".`)
  }
  const linked = read.blocks.some(hasLink)
  // A picture by its address was read as a link to it: here it is words, as every link is.
  const notes = [...read.notes.filter((note) => note !== PICTURE_BY_ADDRESS), ...kept.notes]
  return { blocks: kept.blocks, notes: [...new Set(notes), ...(linked ? [NO_LINK] : [])] }
}
