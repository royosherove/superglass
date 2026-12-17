import { linesOf, neighbours } from './explanation'
import type { SharedMark } from './explanation'
import { ADD_PICTURE, linkOf, readExplanation } from './explanationRead'
import type { ReadExplanation } from './explanationRead'
import { cleanerOf } from './line'
import type { ExplanationBlock, ExplanationRun } from './types'

/**
 * A person's marks: how an explanation is typed in a plain field, and how one is laid back into the field to
 * be changed. Pure. `code`, **strong**, *emphasis* and [words](address) inside a line; "# " a heading; "- "
 * and "1. " a list; a blank line parts paragraphs, and a line begun with Enter is a new line of its paragraph.
 * Anything else, a tag of a web page among it, is the words
 * it is: a mark without its partner stays as typed, and so does a link whose address may not be opened.
 *
 * A PICTURE is megabytes and never stands in the field: the dialog keeps its pictures in its hand, and a line
 * that is only `![what it shows](picture 2)` is the second of them. A picture written by its address,
 * `![words](https://…)`, is never loaded: it is a link to the picture, which says where it goes.
 *
 * The marks are the chat's (`parseSpans` of src/ui/agent/textBlocks.ts) and two more, emphasis and the link:
 * for a line with neither, `runsOfMarks` answers what `parseSpans` answers (held by a test in src/ui/explain,
 * since this folder may not import the window). Marks nest, because a run may carry several: a link's words,
 * strong words and words that stand out are read for the marks inside them.
 *
 * What a person typed is laid back as marks that are read as the same explanation (`marksOfBlocks`). There is
 * no mark for "these stars are words", so an explanation that a script or a file wrote may hold what the marks
 * cannot say: `readsBack` tells, for the dialog to say so before it is changed.
 */

/** A line, or the words inside a mark, as read. */
interface Read {
  runs: ExplanationRun[]
  /** True where a picture written by its address was read as a link to it. */
  byAddress: boolean
}

interface Found extends Read {
  /** Where the line goes on after the mark. */
  end: number
}

// A link's words may go on in the next line of their paragraph: a line break may stand among them.
const LINK = /^\[([^\]]{1,200})\]\(([^()\s]{1,2048})\)/
const isWordCharacter = (character: string | undefined): boolean => character !== undefined && /[\p{L}\p{N}]/u.test(character)
/** A star that stands against a space marks nothing, and the break between two lines is such a space. */
const isSpace = (character: string | undefined): boolean => character === ' ' || character === '\n'

const sameMarks = (a: ExplanationRun, b: ExplanationRun): boolean => a.strong === b.strong && a.em === b.em && a.code === b.code && a.link === b.link
const sameRuns = (a: readonly ExplanationRun[], b: readonly ExplanationRun[]): boolean => a.length === b.length && a.every((run, i) => run.text === b[i].text && sameMarks(run, b[i]))

/** Runs with the same marks that stand side by side are one run: nothing on the page tells them apart. */
export function joined(runs: readonly ExplanationRun[]): ExplanationRun[] {
  const out: ExplanationRun[] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && sameMarks(last, run)) last.text += run.text
    else out.push({ ...run })
  }
  return out
}

/** The words inside a mark as they are read, each run with that mark too. */
function marked(inner: string, mark: Partial<ExplanationRun>): Read {
  const read = readLine(inner)
  return { ...read, runs: read.runs.map((run) => ({ ...run, ...mark })) }
}

/** Where the two stars stand that end the strong words begun at `i`, or -1: strong wraps words, not gaps ("2 ** 3 ** 4" is arithmetic). */
function strongPair(line: string, i: number): number {
  const end = line.indexOf('**', i + 2)
  return end <= i + 2 || isSpace(line[i + 2]) || isSpace(line[end - 1]) ? -1 : end
}

/** `**words**`. Of three stars that close, the first ends the emphasis inside. */
function strongAt(line: string, i: number): Found | null {
  const pair = strongPair(line, i)
  if (pair < 0) return null
  const end = line[pair + 2] === '*' ? pair + 1 : pair
  return { ...marked(line.slice(i + 2, end), { strong: true }), end: end + 2 }
}

/** Where the star stands that ends the emphasis begun at `i`: the next one that is not of strong words inside it ("*one **two** three*"). */
function emphasisEnd(line: string, i: number): number {
  let end = line.indexOf('*', i + 1)
  while (end > 0 && line[end + 1] === '*') {
    const pair = strongPair(line, end)
    if (pair < 0) break
    end = line.indexOf('*', pair + 2)
  }
  return end
}

/** `*words*`: one star on each side of the words and none inside a word ("5*3*2" is arithmetic). */
function emphasisAt(line: string, i: number): Found | null {
  const end = emphasisEnd(line, i)
  if (end <= i + 1 || isSpace(line[i + 1]) || isSpace(line[end - 1])) return null
  if (isWordCharacter(line[i - 1]) || isWordCharacter(line[end + 1])) return null
  return { ...marked(line.slice(i + 1, end), { em: true }), end: end + 1 }
}

/**
 * Three stars open strong words that stand out ("***both***", "***Never* merges**"), or words that stand out
 * and begin with strong words ("***Never** merges*"): the second where the first would leave a star as a word.
 */
function threeStarsAt(line: string, i: number): Found | null {
  const strong = strongAt(line, i)
  const starLeft = !strong?.runs[0]?.em
  return (starLeft ? emphasisAt(line, i) : null) ?? strong
}

/** `[words](address)`: a link where the address may be opened (`linkOf`); else the whole of it stays as typed. */
function linkAt(line: string, i: number): Found | null {
  const found = LINK.exec(line.slice(i))
  if (!found) return null
  const link = linkOf(found[2])
  const end = i + found[0].length
  return link ? { ...marked(found[1], { link: link.href }), end } : { runs: [{ text: found[0] }], byAddress: false, end }
}

/** `![words](address)`: a picture by its address is never loaded. It is a link to the picture, which says where it goes. */
function pictureByAddressAt(line: string, i: number): Found | null {
  const link = linkAt(line, i + 1)
  return link?.runs[0]?.link === undefined ? null : { ...link, byAddress: true }
}

function markAt(line: string, i: number): Found | null {
  if (line[i] === '`') {
    const end = line.indexOf('`', i + 1)
    return end > i + 1 ? { runs: [{ text: line.slice(i + 1, end), code: true }], byAddress: false, end: end + 1 } : null
  }
  if (line.startsWith('![', i)) return pictureByAddressAt(line, i)
  if (line.startsWith('***', i)) return threeStarsAt(line, i)
  if (line.startsWith('**', i)) return strongAt(line, i)
  if (line[i] === '*') return emphasisAt(line, i)
  return line[i] === '[' ? linkAt(line, i) : null
}

/** One line of a person's words as it is read. A mark without its partner stays as typed. */
function readLine(line: string): Read {
  const runs: ExplanationRun[] = []
  let byAddress = false
  let i = 0
  while (i < line.length) {
    const found = markAt(line, i)
    runs.push(...(found ? found.runs : [{ text: line[i] }]))
    byAddress ||= found?.byAddress === true
    i = found ? found.end : i + 1
  }
  return { runs: joined(runs), byAddress }
}

/** One line of a person's words as runs. */
export const runsOfMarks = (line: string): ExplanationRun[] => readLine(line).runs

const HEADING = /^#{1,6}\s+(.*)$/
const BULLET = /^[-*•]\s+(.*)$/
const NUMBERED = /^\d{1,3}[.)]\s+(.*)$/

/** What a row begins, by the mark it begins with, and its words after that mark; null for a row of a paragraph. */
function begun(row: string): { begins: 'heading' | 'bullet' | 'number'; words: string } | null {
  const heading = HEADING.exec(row)
  if (heading) return { begins: 'heading', words: heading[1] }
  const bullet = BULLET.exec(row)
  if (bullet) return { begins: 'bullet', words: bullet[1] }
  const numbered = NUMBERED.exec(row)
  return numbered ? { begins: 'number', words: numbered[1] } : null
}

/** Said where a picture is written by its address. */
export const PICTURE_BY_ADDRESS = `A picture by its address is shown as a link: nothing is loaded from elsewhere when a card shows. To show the picture itself, use "${ADD_PICTURE}".`

/** Said where a line names a picture the dialog does not have in its hand. */
export const noSuchPicture = (n: number): string => `There is no picture ${n}: that line is kept as words.`

/** The pictures a dialog has in its hand, in the order they came: the n-th is "picture n". Undefined: a picture that is not there. */
export type PicturesInHand = ReadonlyArray<string | undefined>

/** A line that is only the mark of a picture in hand: what it shows, and its number. */
const PICTURE = /^!\[([^\]\n]{0,200})\]\(picture (\d{1,2})\)$/

/** A line that holds what ends a picture's mark, outside code: where it is no picture's line, it was meant as one. */
const NEARLY_PICTURE = /^[^`]*\]\(picture \d+\)/i
/** Said where such a line is kept as words: with words beside the mark, "Picture" with a capital, or too many words for what it shows. */
export const NOT_A_PICTURE_LINE = 'A picture is a line of its own that reads ![what it shows](picture 1), with 200 characters at the most for what it shows: a line that reads otherwise is kept as words.'

/** The mark of the n-th picture in hand, a line of its own. A bracket would end its words: it is written as a round one. */
export const pictureMark = (alt: string, n: number): string => `![${alt.replace(/\]/g, ')')}](picture ${n})`

/** The pictures of these blocks as a dialog takes them in its hand: the n-th is "picture n" of `marksOfBlocks`. */
export const picturesOfBlocks = (blocks: readonly ExplanationBlock[]): Array<string | undefined> => blocks.flatMap((block) => (block.block === 'picture' ? [block.src] : []))

/** What is typed with each carriage return, with its line feed or alone, written as the line feed that it is. */
const withLineFeeds = cleanerOf({ lineEnds: /\r\n?/g })

/**
 * What a person typed in the field as an explanation, through the one reader: its blocks, and a sentence for
 * whatever the reader left out or read another way than it was written. Lines that follow each other are the
 * lines of one paragraph; a blank line ends it. A line that is only the mark of a picture in hand (`pictures`) is that picture.
 */
export function blocksOfMarks(text: string, pictures: PicturesInHand = []): ReadExplanation {
  const blocks: ExplanationBlock[] = []
  const said: string[] = []
  /** Each sentence once, however many lines it is true of. */
  const say = (sentence: string): void => {
    if (!said.includes(sentence)) said.push(sentence)
  }
  let paragraph: string[] = []
  const runsOf = (words: string): ExplanationRun[] => {
    const read = readLine(words)
    if (read.byAddress) say(PICTURE_BY_ADDRESS)
    return read.runs
  }
  const endParagraph = (): void => {
    if (paragraph.length > 0) blocks.push({ block: 'text', runs: runsOf(paragraph.join('\n')) })
    paragraph = []
  }
  const addItem = (ordered: boolean, words: string): void => {
    endParagraph()
    const last = blocks[blocks.length - 1]
    if (last?.block === 'list' && last.ordered === ordered) last.items.push(runsOf(words))
    else blocks.push({ block: 'list', ordered, items: [runsOf(words)] })
  }
  /** A line that names a picture: that picture where the hand has it, else the words it is. */
  const addPicture = (row: string, alt: string, n: number): void => {
    if (n < 1 || n > pictures.length) {
      say(noSuchPicture(n))
      paragraph.push(row)
      return
    }
    endParagraph()
    const src = pictures[n - 1]
    blocks.push(src === undefined ? { block: 'picture', alt } : { block: 'picture', src, alt })
  }
  for (const typed of withLineFeeds(text).split('\n')) {
    const row = typed.trim()
    const mark = begun(row)
    const picture = PICTURE.exec(row)
    if (!picture && NEARLY_PICTURE.test(row)) say(NOT_A_PICTURE_LINE)
    if (row === '') endParagraph()
    else if (picture) addPicture(row, picture[1], Number(picture[2]))
    else if (!mark) paragraph.push(row)
    else if (mark.begins === 'heading') {
      endParagraph()
      blocks.push({ block: 'heading', runs: runsOf(mark.words) })
    } else addItem(mark.begins === 'number', mark.words)
  }
  endParagraph()
  const read = readExplanation(blocks)
  return said.length === 0 ? read : { ...read, notes: [...read.notes, ...said] }
}

/**
 * The ways the marks that runs share may stand inside each other, the likeliest first: emphasis inside strong
 * ("**Never *ever* merges**"), then strong inside emphasis ("*one **two** three*"). A link's brackets stand
 * outside the stars, so that the words of one link are written as one link; or inside them, where a star
 * would otherwise stand against a space ("**[the rules ](…)**").
 */
const NESTINGS: ReadonlyArray<readonly SharedMark[]> = [
  ['link', 'strong', 'em'],
  ['strong', 'link', 'em'],
  ['strong', 'em', 'link'],
  ['link', 'em', 'strong'],
  ['em', 'link', 'strong'],
  ['em', 'strong', 'link'],
]

const WRAPPED: Record<SharedMark, (inner: string, run: ExplanationRun) => string> = {
  strong: (inner) => `**${inner}**`,
  em: (inner) => `*${inner}*`,
  // A bracket in an address would end the mark: written as the address itself writes it.
  link: (inner, run) => `[${inner}](${(run.link ?? '').replace(/\(/g, '%28').replace(/\)/g, '%29')})`,
}

/** Runs as marks, the shared marks standing inside each other in this order: neighbours that share one are wrapped in it once. */
function nested(runs: readonly ExplanationRun[], nesting: readonly SharedMark[]): string {
  if (nesting.length === 0) return runs.map((run) => (run.code ? `\`${run.text}\`` : run.text)).join('')
  const [mark, ...inside] = nesting
  return neighbours(runs, mark)
    .map((group) => (group[0][mark] === undefined ? nested(group, inside) : WRAPPED[mark](nested(group, inside), group[0])))
    .join('')
}

/**
 * The ways a line of runs may be typed: the nestings, and then every run by itself with all of its marks, which
 * is how emphasis that ends against the next run's first letter was typed.
 */
const waysOf = (words: readonly ExplanationRun[]): string[] => [...NESTINGS.map((nesting) => nested(words, nesting)), words.map((run) => nested([run], NESTINGS[0])).join('')]

/** The marks whose stars stand against words: none is read that stands against a space. */
const STARRED = ['strong', 'em'] as const
type Starred = (typeof STARRED)[number]

/** The spaces and line breaks a run begins with, its words, and those it ends with. */
const SPACES_AT_THE_ENDS = /^([ \n]*)(.*?)([ \n]*)$/s
const isGap = (run: ExplanationRun): boolean => !run.code && run.text.trim() === ''

/** A run in up to three: the spaces it begins with, its words, the spaces it ends with. Code is written between its own marks, whole. */
function partsOf(run: ExplanationRun): ExplanationRun[] {
  if (run.code) return [run]
  const [, before, words, after] = SPACES_AT_THE_ENDS.exec(run.text) ?? ['', '', run.text, '']
  return [before, words, after].filter((text) => text !== '').map((text) => ({ ...run, text }))
}

/** The runs with `mark` taken off every gap that its marked words begin with. */
function gapsBefore(runs: readonly ExplanationRun[], mark: Starred): ExplanationRun[] {
  const out: ExplanationRun[] = []
  for (const run of runs) {
    const begins = run[mark] === true && isGap(run) && !out[out.length - 1]?.[mark]
    out.push(begins ? { ...run, [mark]: undefined } : run)
  }
  return out
}

/**
 * A line as the page shows it, with no star against a space: the spaces that strong words or emphasis begin
 * or end with carry neither mark (a strong space is a space), and neighbours with the same marks are one run.
 */
function shown(runs: readonly ExplanationRun[]): ExplanationRun[] {
  const apart = STARRED.reduce<ExplanationRun[]>((line, mark) => {
    const parts = line.flatMap((run) => (run[mark] ? partsOf(run) : [run]))
    // The gaps the marked words end with are the ones they begin with, read from the end.
    return gapsBefore(gapsBefore(parts, mark).reverse(), mark).reverse()
  }, [...runs])
  return joined(apart)
}

/** True for words that carry none of the marks that runs share: the words between marked words. */
const isBare = (run: ExplanationRun): boolean => run.link === undefined && !run.strong && !run.em

/** A line's runs in stretches: marked words that stand side by side, and the bare words between them. */
function stretches(runs: readonly ExplanationRun[]): ExplanationRun[][] {
  const out: ExplanationRun[][] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && isBare(last[0]) === isBare(run)) last.push(run)
    else out.push([run])
  }
  return out
}

type Reads = (marks: string, runs: readonly ExplanationRun[]) => boolean
const readsAsTyped: Reads = (marks, runs) => sameRuns(runsOfMarks(marks), runs)
const readsAsShown: Reads = (marks, runs) => sameRuns(shown(runsOfMarks(marks)), runs)

/**
 * The first way of writing a line that `reads` as its runs: the whole line in one way, else each stretch of
 * marked words in its own ("*one **two*** and **three *four***" holds both nestings). Undefined where none does.
 */
function wayOf(words: readonly ExplanationRun[], reads: Reads): string | undefined {
  const first = (runs: readonly ExplanationRun[]): string | undefined => waysOf(runs).find((marks) => reads(marks, runs))
  const whole = first(words)
  if (whole !== undefined) return whole
  const parts = stretches(words).map(first)
  return parts.every((part) => part !== undefined) && reads(parts.join(''), words) ? parts.join('') : undefined
}

/**
 * A line of runs as a person would type it: the first way that is read back as these runs. Where there is
 * none (a script's strong "Note: " ends in a space), the first way that shows the same on the page, the
 * spaces at the ends of strong words and of emphasis laid outside their stars: "**Note:** use…".
 */
function marksOfRuns(runs: readonly ExplanationRun[]): string {
  const words = joined(runs)
  const typed = wayOf(words, readsAsTyped)
  if (typed !== undefined) return typed
  const apart = shown(words)
  return wayOf(apart, readsAsShown) ?? waysOf(apart)[0]
}

/**
 * An explanation as the marks a person would type for it: what `blocksOfMarks` reads back, with the pictures of
 * these blocks in hand (`picturesOfBlocks`).
 */
export function marksOfBlocks(blocks: readonly ExplanationBlock[]): string {
  let pictures = 0
  return blocks
    .map((block) => {
      if (block.block === 'heading') return `# ${marksOfRuns(block.runs)}`
      if (block.block === 'text') return marksOfRuns(block.runs)
      if (block.block === 'picture') return pictureMark(block.alt, ++pictures)
      return block.items.map((runs, n) => `${block.ordered ? `${n + 1}.` : '-'} ${marksOfRuns(runs)}`).join('\n')
    })
    .join('\n\n')
}

/** The kind of a block as one word: a numbered list is not a list of dashes. */
const kindOf = (block: ExplanationBlock): string => (block.block === 'list' && block.ordered ? 'numbered' : block.block)

const samePicture = (a: ExplanationBlock, b: ExplanationBlock): boolean => a.block === 'picture' && b.block === 'picture' && a.src === b.src && a.alt === b.alt

function sameBlock(a: ExplanationBlock, b: ExplanationBlock): boolean {
  if (a.block === 'picture' || b.block === 'picture') return samePicture(a, b)
  const [ours, theirs] = [linesOf(a), linesOf(b)]
  return kindOf(a) === kindOf(b) && ours.length === theirs.length && ours.every((runs, i) => sameRuns(shown(runs), shown(theirs[i])))
}

/**
 * True where the marks of these blocks are read back as the page shows these blocks: the same words with the
 * same marks, block for block. So it is for whatever a person typed in the field. It is not for what the
 * marks cannot say: stars that are words, a bracket in a link's words, two lists with nothing between them, a
 * line of a paragraph that begins as a list or a heading does.
 */
export function readsBack(blocks: readonly ExplanationBlock[]): boolean {
  const back = blocksOfMarks(marksOfBlocks(blocks), picturesOfBlocks(blocks)).blocks
  return back.length === blocks.length && blocks.every((block, i) => sameBlock(block, back[i]))
}
