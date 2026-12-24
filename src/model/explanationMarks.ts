import { linesOf, neighbours } from './explanation'
import type { SharedMark } from './explanation'
import { AS_EXPLANATION, EXPLAIN_LIMITS, linkOf, readHeld, tooLong, typedTooLong } from './explanationRead'
import type { ReadAs, ReadExplanation } from './explanationRead'
import { videoLink, videoOfAddress } from './explanationVideo'
import { cleanerOf, cutTo } from './line'
import type { ExplanationBlock, ExplanationRun, HeadingDepth } from './types'

/**
 * A person's marks: how an explanation is typed in a plain field, and how one is laid back into the field to
 * be changed. Pure. `code`, **strong**, *emphasis* and [words](address) inside a line; "# " a heading; "- "
 * and "1. " a list; a blank line parts paragraphs, and a line begun with Enter is a new line of its paragraph.
 * One to six hashes begin a heading: they are its level where levels are read (a note), and one heading elsewhere.
 * Where blocks of code are read (a note), the lines between two fences, a line of three or more backticks or
 * tildes, are one block of code, kept to the letter: no mark is read in them. Elsewhere a fence is words.
 * Anything else, a tag of a web page among it, is the words
 * it is: a mark without its partner stays as typed, and so does a link whose address may not be opened.
 *
 * A PICTURE is megabytes and never stands in the field: the dialog keeps its pictures in its hand, and a line
 * that is only `![what it shows](picture 2)` is the second of them. A picture written by its address,
 * `![words](https://…)`, is never loaded: it is a link to the picture, which says where it goes.
 *
 * A VIDEO is a line of its own that reads `![its name](the address of a video on YouTube)`, where videos are
 * read (an explanation a person writes): the letters that name the video and its start are kept, nothing else
 * of the address (`videoOfAddress`). Nothing is loaded for it either. Such a line whose address names no
 * video reads as every other line does.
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

// A link's words may go on in the next line of their paragraph: a line break may stand among them. Sticky: it is
// asked at a bracket where the bracket stands, so the rest of the line is not cut out for every bracket.
const LINK = /\[([^\]]{1,200})\]\(([^()\s]{1,2048})\)/y
/** The most characters of a link's words, as the pattern says them. */
const LINK_WORDS = 200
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

/** What a line remembers while it is read, so that it is walked once however many marks ask. */
interface Remembered {
  /** Where the walk over strong words ended, by the star it passed: the walk from a star is the same whoever asks. */
  readonly walked: Map<number, number>
  /** The closing bracket that was last looked for: from where, and where it stands (-1: none after that place). */
  closeFrom: number
  close: number
}

const nothingYet = (): Remembered => ({ walked: new Map(), closeFrom: Number.POSITIVE_INFINITY, close: -1 })

/** Where the next closing bracket after `i` stands, or -1: looked for once for all the brackets that open before it. */
function closingBracket(line: string, i: number, at: Remembered): number {
  const known = i >= at.closeFrom && (at.close < 0 || i < at.close)
  if (!known) {
    at.closeFrom = i
    at.close = line.indexOf(']', i + 1)
  }
  return at.close
}

/**
 * Where the star stands that ends the emphasis begun at `i`: the next one that is not of strong words inside it
 * ("*one **two** three*"). Every star that the walk passes remembers where it ended (`walked`, of this line), so
 * that a line is walked once however many stars ask.
 */
function emphasisEnd(line: string, i: number, { walked }: Remembered): number {
  const passed: number[] = []
  let end = line.indexOf('*', i + 1)
  while (end > 0 && line[end + 1] === '*') {
    const known = walked.get(end)
    if (known !== undefined) {
      end = known
      break
    }
    const pair = strongPair(line, end)
    if (pair < 0) break
    passed.push(end)
    end = line.indexOf('*', pair + 2)
  }
  for (const star of passed) walked.set(star, end)
  return end
}

/** `*words*`: one star on each side of the words and none inside a word ("5*3*2" is arithmetic). */
function emphasisAt(line: string, i: number, at: Remembered): Found | null {
  const end = emphasisEnd(line, i, at)
  if (end <= i + 1 || isSpace(line[i + 1]) || isSpace(line[end - 1])) return null
  if (isWordCharacter(line[i - 1]) || isWordCharacter(line[end + 1])) return null
  return { ...marked(line.slice(i + 1, end), { em: true }), end: end + 1 }
}

/**
 * Three stars open strong words that stand out ("***both***", "***Never* merges**"), or words that stand out
 * and begin with strong words ("***Never** merges*"): the second where the first would leave a star as a word.
 */
function threeStarsAt(line: string, i: number, at: Remembered): Found | null {
  const strong = strongAt(line, i)
  const starLeft = !strong?.runs[0]?.em
  return (starLeft ? emphasisAt(line, i, at) : null) ?? strong
}

/**
 * `[words](address)`: a link where the address may be opened (`linkOf`); else the whole of it stays as typed.
 * The pattern is asked only where it can be found: where the next closing bracket ends words of a link's length
 * and a round bracket follows it.
 */
function linkAt(line: string, i: number, at: Remembered): Found | null {
  const close = closingBracket(line, i, at)
  if (close < i + 2 || close > i + 1 + LINK_WORDS || line[close + 1] !== '(') return null
  LINK.lastIndex = i
  const found = LINK.exec(line)
  if (!found) return null
  const link = linkOf(found[2])
  const end = i + found[0].length
  return link ? { ...marked(found[1], { link: link.href }), end } : { runs: [{ text: found[0] }], byAddress: false, end }
}

/** `![words](address)`: a picture by its address is never loaded. It is a link to the picture, which says where it goes. */
function pictureByAddressAt(line: string, i: number, at: Remembered): Found | null {
  const link = linkAt(line, i + 1, at)
  return link?.runs[0]?.link === undefined ? null : { ...link, byAddress: true }
}

function markAt(line: string, i: number, at: Remembered): Found | null {
  if (line[i] === '`') {
    const end = line.indexOf('`', i + 1)
    return end > i + 1 ? { runs: [{ text: line.slice(i + 1, end), code: true }], byAddress: false, end: end + 1 } : null
  }
  if (line.startsWith('![', i)) return pictureByAddressAt(line, i, at)
  if (line.startsWith('***', i)) return threeStarsAt(line, i, at)
  if (line.startsWith('**', i)) return strongAt(line, i)
  if (line[i] === '*') return emphasisAt(line, i, at)
  return line[i] === '[' ? linkAt(line, i, at) : null
}

/** One line of a person's words as it is read. A mark without its partner stays as typed. */
function readLine(line: string): Read {
  const runs: ExplanationRun[] = []
  const at = nothingYet()
  let byAddress = false
  let i = 0
  while (i < line.length) {
    const found = markAt(line, i, at)
    // One at a time: a line may hold more runs than a call takes arguments.
    if (found) for (const run of found.runs) runs.push(run)
    else runs.push({ text: line[i] })
    byAddress ||= found?.byAddress === true
    i = found ? found.end : i + 1
  }
  return { runs: joined(runs), byAddress }
}

/** One line of a person's words as runs. */
export const runsOfMarks = (line: string): ExplanationRun[] => readLine(line).runs

const HEADING = /^(#{1,6})\s+(.*)$/
/** The level that a count of hashes says: none for one hash, the first. */
const LEVELS: readonly (HeadingDepth | undefined)[] = [undefined, undefined, 2, 3, 4, 5, 6]
/** The hashes that begin a heading: as many as its level, and one for no level or for what is none (blocks that no reader read). */
const hashesOf = (level: HeadingDepth | undefined): string => '#'.repeat(level !== undefined && LEVELS.includes(level) ? level : 1)
const BULLET = /^[-*•]\s+(.*)$/
const NUMBERED = /^\d{1,3}[.)]\s+(.*)$/

/** What a row begins, by the mark it begins with, and its words after that mark (a heading with its level); null for a row of a paragraph. */
function begun(row: string): { begins: 'heading' | 'bullet' | 'number'; words: string; level?: HeadingDepth } | null {
  const heading = HEADING.exec(row)
  if (heading) return { begins: 'heading', words: heading[2], level: LEVELS[heading[1].length] }
  const bullet = BULLET.exec(row)
  if (bullet) return { begins: 'bullet', words: bullet[1] }
  const numbered = NUMBERED.exec(row)
  return numbered ? { begins: 'number', words: numbered[1] } : null
}

/** Said where a picture is written by its address: what shows it loads nothing, and says its button for the picture itself where it has one. */
const pictureByAddress = ({ shown, addPicture }: ReadAs): string =>
  `A picture by its address is shown as a link: nothing is loaded from elsewhere when ${shown} shows.${addPicture === undefined ? '' : ` To show the picture itself, use "${addPicture}".`}`
/** The same, as an explanation says it. */
export const PICTURE_BY_ADDRESS = pictureByAddress(AS_EXPLANATION)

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

/** A line that is only a picture's mark with something written as an address: the words, as many as a link's, and that address. */
const NAMED_BY_ADDRESS = /^!\[([^\]\n]{0,200})\]\(([^()\s]{1,2048})\)$/

type Video = Extract<ExplanationBlock, { block: 'video' }>

/** A line that is only the mark of a video, as that video: null where it reads otherwise, or its address names no video. One reading of an address a line at the most. */
function videoOfLine(row: string): Video | null {
  const found = NAMED_BY_ADDRESS.exec(row)
  const video = found && videoOfAddress(found[2])
  return found && video ? { block: 'video', name: found[1], ...video } : null
}

/** The line of a video: its name (a bracket would end it: it is written as a round one) and the address the app makes for it. Letters that name no video are the name alone. */
function videoMark(video: Video): string {
  const link = videoLink(video)
  return link === null ? video.name : `![${video.name.replace(/\]/g, ')')}](${link.href})`
}

/** A line that begins as a fence does: its sign, how many of it stand there, and what stands after them, the blanks at its ends cut. */
interface Fence {
  sign: string
  signs: number
  word: string
}

/** Three or more backticks, or three or more tildes, after three blanks at the most. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/

/** True for a line that begins as a fence does: where blocks of code are read, it opens one or closes one. */
export const beginsAsFence = (line: string): boolean => FENCE.test(line)

function fenceOf(line: string): Fence | null {
  const found = FENCE.exec(line)
  return found && { sign: found[1][0], signs: found[1].length, word: line.slice(found[0].length).trim() }
}

/** True where `line` ends the block of code that `opened`: at least as many of the same sign, and nothing after them but blanks. */
const closes = (line: Fence | null, opened: Fence): boolean => line !== null && line.word === '' && line.sign === opened.sign && line.signs >= opened.signs

/** What is typed with each carriage return, with its line feed or alone, written as the line feed that it is. */
const withLineFeeds = cleanerOf({ lineEnds: /\r\n?/g })

/**
 * A part of a text that may hold code between two fences: lines outside a block of code, joined as they stood,
 * or the lines of one block, and all that stood after the signs that opened it, the blanks at its ends cut:
 * one word, several, or nothing.
 */
export type FencedPart = { code: false; text: string } | { code: true; text: string; word: string }

/**
 * The parts of a text in their order, as the reader of blocks walks its lines: a line that begins as a fence
 * inside an open block closes the block or is a line of it, and a fence that no line closes takes the lines to
 * the end of the text. The signs of a fence are of no part, what stands behind those that open a block is the
 * block's `word`, and two blocks may follow each other with no lines between them. A block is said as its
 * lines were joined: what the reader keeps of them is the reader's.
 */
export function fencedParts(text: string): FencedPart[] {
  const parts: FencedPart[] = []
  let opened: Fence | null = null
  let lines: string[] = []
  const endPart = (): void => {
    if (opened) parts.push({ code: true, text: lines.join('\n'), word: opened.word })
    else if (lines.length > 0) parts.push({ code: false, text: lines.join('\n') })
    lines = []
  }
  for (const line of withLineFeeds(text).split('\n')) {
    const fence = fenceOf(line)
    if (opened ? closes(fence, opened) : fence !== null) {
      endPart()
      opened = opened ? null : fence
    } else lines.push(line)
  }
  endPart()
  return parts
}

/**
 * True where a fence that opens a block of code in a text carries a word after its signs. The reader leaves that
 * word out of the block, so the Markdown that is written from the blocks would not say it.
 */
export const fenceCarriesAWord = (text: string): boolean => fencedParts(text).some((part) => part.code && part.word !== '')

/**
 * How many fences open a block of code in a text. The reader lays no block where the lines between two fences
 * are blank or where there are none, so such a text has more of these fences than blocks of code.
 */
export const openingFences = (text: string): number => fencedParts(text).filter((part) => part.code).length

/**
 * What a person typed in the field as an explanation, through the one reader: its blocks, and a sentence for
 * whatever the reader left out or read another way than it was written (`EXPLAIN_LIMITS.notes` at the most). Lines that follow each other are the
 * lines of one paragraph; a blank line ends it. A line that is only the mark of a picture in hand (`pictures`) is that picture:
 * what is in hand came in by the rule of a picture, and is asked its head alone here (`readHeld`), at every key.
 * Where videos are read (`as.videos`), a line that is only the mark of a video is that video.
 * `as` says what was typed where it is no explanation (a note): the reader's bounds and the noun of every sentence.
 *
 * Where blocks of code are read (`as.code`), a fence opens one and its lines are kept as typed, up to the line
 * that closes it or to the end of the text: no mark, no picture and no sentence is read from them. What stands
 * after the opening signs is not a part of the block. Fences with no letter between them lay no block.
 *
 * The bound of what is typed (`bounds.typed`) is held before a mark is read: what was typed is cut to it, marks
 * and addresses counted, at a whole letter, and a sentence says so. A text of any length costs what its
 * characters within that bound cost. The words are cut by their own bound, by the one reader.
 */
export function blocksOfMarks(text: string, pictures: PicturesInHand = [], as: ReadAs = AS_EXPLANATION): ReadExplanation {
  const typed = cutTo(text, as.bounds.typed)
  const blocks: ExplanationBlock[] = []
  const said: string[] = []
  /** Each sentence once, however many lines it is true of, and no more of them than one reading says. */
  const say = (sentence: string): void => {
    if (said.length < EXPLAIN_LIMITS.notes && !said.includes(sentence)) said.push(sentence)
  }
  let paragraph: string[] = []
  const runsOf = (words: string): ExplanationRun[] => {
    const read = readLine(words)
    if (read.byAddress) say(pictureByAddress(as))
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
  /** The fence that opened the block of code that is being read, and the lines of the block so far. */
  let code: { opened: Fence; lines: string[] } | null = null
  const endCode = (lines: readonly string[]): void => {
    const text = lines.join('\n')
    if (text.trim() !== '') blocks.push({ block: 'code', text })
    code = null
  }
  for (const line of withLineFeeds(typed).split('\n')) {
    const fence = as.code ? fenceOf(line) : null
    if (code) {
      if (closes(fence, code.opened)) endCode(code.lines)
      else code.lines.push(line)
      continue
    }
    if (fence) {
      endParagraph()
      code = { opened: fence, lines: [] }
      continue
    }
    const row = line.trim()
    const mark = begun(row)
    const picture = PICTURE.exec(row)
    const video = as.videos && !picture ? videoOfLine(row) : null
    if (!picture && NEARLY_PICTURE.test(row)) say(NOT_A_PICTURE_LINE)
    if (row === '') endParagraph()
    else if (picture) addPicture(row, picture[1], Number(picture[2]))
    else if (video) {
      endParagraph()
      blocks.push(video)
    }
    else if (!mark) paragraph.push(row)
    else if (mark.begins === 'heading') {
      endParagraph()
      const runs = runsOf(mark.words)
      blocks.push(as.levels && mark.level !== undefined ? { block: 'heading', runs, level: mark.level } : { block: 'heading', runs })
    } else addItem(mark.begins === 'number', mark.words)
  }
  if (code) endCode(code.lines)
  endParagraph()
  const read = readHeld(blocks, as)
  const cut = typed.length < text.length && !read.notes.includes(tooLong(as)) ? [typedTooLong(as)] : []
  // One bound for the sentences of one reading: those of the words first, then those of the marks.
  return cut.length + said.length === 0 ? read : { ...read, notes: [...cut, ...read.notes, ...said].slice(0, EXPLAIN_LIMITS.notes) }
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

/** A block of code between two fences of backticks that no line of it can close: one sign longer than the longest run of backticks that begins a line of it, three at the least. */
function fencedCode(text: string): string {
  let longest = 2
  for (const [, run] of text.matchAll(/^ {0,3}(`+)/gm)) longest = Math.max(longest, run.length)
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${text}\n${fence}`
}

/**
 * An explanation as the marks a person would type for it: what `blocksOfMarks` reads back, with the pictures of
 * these blocks in hand (`picturesOfBlocks`). With `hand`, a hand that holds every picture of these blocks and
 * numbers them by their place, each picture is written by the first place that holds it: what `blocksOfMarks`
 * reads back with that hand.
 */
export function marksOfBlocks(blocks: readonly ExplanationBlock[], hand?: PicturesInHand): string {
  let pictures = 0
  return blocks
    .map((block) => {
      if (block.block === 'heading') return `${hashesOf(block.level)} ${marksOfRuns(block.runs)}`
      if (block.block === 'text') return marksOfRuns(block.runs)
      if (block.block === 'picture') return pictureMark(block.alt, hand ? hand.indexOf(block.src) + 1 : ++pictures)
      if (block.block === 'code') return fencedCode(block.text)
      if (block.block === 'video') return videoMark(block)
      return block.items.map((runs, n) => `${block.ordered ? `${n + 1}.` : '-'} ${marksOfRuns(runs)}`).join('\n')
    })
    .join('\n\n')
}

/** The kind of a block as one word: a numbered list is not a list of dashes. */
const kindOf = (block: ExplanationBlock): string => (block.block === 'list' && block.ordered ? 'numbered' : block.block)

const samePicture = (a: ExplanationBlock, b: ExplanationBlock): boolean => a.block === 'picture' && b.block === 'picture' && a.src === b.src && a.alt === b.alt

/** Two blocks of code are the same where their texts are, to the letter. */
const sameCode = (a: ExplanationBlock, b: ExplanationBlock): boolean => a.block === 'code' && b.block === 'code' && a.text === b.text

/** Two videos are the same where they name one video by one name from one second. */
const sameVideo = (a: ExplanationBlock, b: ExplanationBlock): boolean => a.block === 'video' && b.block === 'video' && a.id === b.id && a.name === b.name && a.start === b.start

function sameBlock(a: ExplanationBlock, b: ExplanationBlock): boolean {
  if (a.block === 'picture' || b.block === 'picture') return samePicture(a, b)
  if (a.block === 'video' || b.block === 'video') return sameVideo(a, b)
  if (a.block === 'code' || b.block === 'code') return sameCode(a, b)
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
