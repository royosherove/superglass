import { LETTERS_LIMITS, LETTERS_SAY, lettersPath, pathElements } from '../art/lettersPath'
import type { LaidLetters, LettersFrame } from '../art/lettersPath'
import { ART_LIMITS, NOTHING_DRAWN, parseArtwork, serializeArtwork, without } from '../art/parse'
import type { ArtTag } from '../art/parse'
import { LETTERS_A_STEP } from '../art/selectors'
import { apply, multiply, parseTransform, readSentSvg, svgWorkOfBatch, UNREAD_SAYS, wordsLeft } from '../art/readSvg'
import type { Matrix, SentSvg, SvgHands, SvgWork, WordsRead } from '../art/readSvg'
import { raisedParts } from '../art/relief'
import { treeOf } from '../art/svgTree'
import { SVG_SPENT as SPENT } from '../solid/words'
import type { Fields } from './fields'

/**
 * The one judge of a picture that was sent: the text an operation brings in "artSvg", for a new shape
 * (`addShape`) and for a shape that gets a new picture (`updateShape`). What the artwork format takes is
 * `src/art/parse.ts`'s to say; this says what an operation does with it: the limit, the refusal, the warnings,
 * and that the document keeps the picture as it was understood. A picture that says what only SVG has a word for (the
 * colour or the turn of a group, a style, a copy) is read as SVG and written in the format, as the page reads a file
 * that a person drops: `readSentSvg` of `src/art/readSvg.ts`, with the small tree of `src/art/svgTree.ts` for a
 * parser, in the page and out of it alike. The limit holds the text that came and the text
 * that is kept: a drawing opens a picture again only within it.
 *
 * The artwork format keeps no text. The words of the `<text>` elements of a sent picture are laid out as paths of
 * their letters (`src/art/lettersPath.ts`) before the parser reads the picture, so what is kept of a word is its
 * outline, and nothing of a `<text>` element reaches a drawing but through the parser.
 */

/** The same limit the document validator holds a shape's own artwork to. */
export const ARTWORK_MAX = 300_000

/** How many of a picture's problems an answer spells out, from the first on. */
const PROBLEMS_SAID = 4

/** The picture an operation was sent, as text; undefined when it brought none. A text over the limit is refused here. */
export function readSentArtwork(f: Fields): string | undefined {
  return f.text('artSvg', { max: ARTWORK_MAX, empty: false })
}

/** A sent picture as judged: what the document keeps and what the answer warns of, or why it cannot be used. */
export type JudgedArtwork = { artSvg: string; warnings: string[] } | { refusal: string }

/**
 * Why a picture cannot be used, in a few sentences however many problems it has: a picture may hold as many
 * as it has elements. The first of them, how many are not listed, and the last, which is the parser's reason
 * that nothing can be drawn.
 */
function whyRefused(problems: readonly string[]): string {
  const unlisted = problems.length - PROBLEMS_SAID - 1
  if (unlisted <= 0) return problems.join(' ') || 'nothing in it can be drawn.'
  return [...problems.slice(0, PROBLEMS_SAID), `${unlisted} more ${unlisted === 1 ? 'problem is' : 'problems are'} not listed.`, problems[problems.length - 1]].join(' ')
}

/** What this door says of a `<text>` element, beside the sentences of `lettersPath`. */
export const SENT_TEXT_SAYS = {
  unclosed: 'A <text> element was left out: it is never closed.',
  notDrawn: 'A <text> element was left out: it stands inside an element that is not drawn (defs, a gradient, clipPath, mask, pattern, symbol, switch, foreignObject, title or desc).',
  hidden: 'A <text> element was left out: it says display none.',
  elements: `A <text> element was left out: with its paths the picture would have more than ${ART_LIMITS.elements} elements.`,
  unkept: `A <text> element was left out: the texts before it that lie outside the frame or pass the ${ART_LIMITS.elements} elements hold ${LETTERS_LIMITS.unkept} letters or more, and no letters are laid out after that.`,
  group: 'A <text> element inside a <g> was laid as if it stood alone: what a group says of place, size or colour is not read.',
  placed: 'A <text> element inside a <g> takes its place and its turn from the group; its own tag alone says its size, colour and anchor.',
} as const

/** What became of the words of a picture, said before anything else of it. */
export function laidSentence(texts: number, paths: number, letters: number): string {
  const many = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
  return `${many(texts, '<text> element')} ${texts === 1 ? 'was' : 'were'} laid as ${many(paths, 'path')} of the outlines of ${many(letters, 'letter')} in the app's monospace font; the words are not kept as text.`
}

/**
 * Whether a sentence is about an element that was laid: every other sentence of the words says that its element
 * was left out. A function and no list made when the file loads, so that a build that never judges a picture
 * carries none of the sentences.
 */
function ofLaid(sentence: string): boolean {
  return sentence === LETTERS_SAY.cut || sentence === LETTERS_SAY.unread || sentence === SENT_TEXT_SAYS.group || sentence === SENT_TEXT_SAYS.placed
}

/** How many `<text>` elements were left out and are not among the sentences that an answer spells out. */
export function moreLeftOut(texts: number): string {
  return `${texts} more <text> ${texts === 1 ? 'element was' : 'elements were'} left out for reasons that are not listed.`
}

/** A fixed sentence about the `<text>` elements of a picture, and of how many of them it holds. */
type WordsNote = readonly [sentence: string, times: number]

/** A sent picture after the walk of its words. */
interface WordsWalked {
  /** The picture with its words as paths; as it was sent where it holds no `<text>` element or is not walked. */
  text: string
  laid: { texts: number; paths: number; letters: number }
  /** Letters that were laid out and not kept. */
  leftOut: number
  /** What was left out or not read, a sentence each, in the order of the picture. */
  notes: WordsNote[]
}

/** A note as it is said: its sentence, and of how many elements it holds where of more than one. */
export function noteSaid([sentence, times]: WordsNote): string {
  return times === 1 ? sentence : `${sentence} (${times} times)`
}

/** What the walk says of the words: first what was laid, then each of its notes. */
function saidOf({ laid, notes }: WordsWalked): string[] {
  const said = notes.map(noteSaid)
  return laid.texts > 0 ? [laidSentence(laid.texts, laid.paths, laid.letters), ...said] : said
}

/** Elements that hold nothing that is drawn, by their names in lower case: a `<text>` inside one is left out. */
const NOT_DRAWN = new Set(['defs', 'lineargradient', 'radialgradient', 'clippath', 'mask', 'pattern', 'symbol', 'switch', 'foreignobject', 'title', 'desc'])

/** The elements that the artwork format keeps: each counts towards `ART_LIMITS.elements`. */
const KEPT: Readonly<Record<ArtTag, true>> = { path: true, rect: true, circle: true, ellipse: true, polygon: true, polyline: true, line: true }

const TAG_NAME = /[A-Za-z][A-Za-z0-9:-]*/y
const TAG_REST = /[^<>]*/y
const TEXT_END = /<\/text\b[^<>]*>/gi
/** A name, and the quoted value that follows it if one does. */
const ATTRIBUTE = /([A-Za-z_:][-A-Za-z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/y

const isWordCharacter = (character: string | undefined): boolean => character !== undefined && /\w/.test(character)

/** The attributes of a tag by their names in lower case, the first of a name; read once from left to right. */
function attributesOf(inside: string): Record<string, string> {
  const attrs = Object.create(null) as Record<string, string>
  let at = 0
  while (at < inside.length) {
    ATTRIBUTE.lastIndex = at
    const found = ATTRIBUTE.exec(inside)
    if (!found) {
      at += 1
      continue
    }
    at = ATTRIBUTE.lastIndex
    const value = found[2] ?? found[3]
    const name = found[1].toLowerCase()
    if (value !== undefined && !(name in attrs)) attrs[name] = value
  }
  return attrs
}

/** One tag of a picture: where it ends, its name in lower case and what stands in it after the name. */
interface Tag {
  after: number
  name: string
  inside: string
  ends: boolean
  endsItself: boolean
}

/** The tag that opens at `open`, as the parser of artwork takes tags; null where the "<" opens none. */
function tagAt(source: string, open: number): Tag | null {
  const ends = source[open + 1] === '/'
  const nameStart = open + (ends ? 2 : 1)
  TAG_NAME.lastIndex = nameStart
  if (!TAG_NAME.exec(source)) return null
  let nameEnd = TAG_NAME.lastIndex
  while (nameEnd > nameStart && isWordCharacter(source[nameEnd - 1]) === isWordCharacter(source[nameEnd])) nameEnd--
  if (nameEnd === nameStart) return null
  TAG_REST.lastIndex = nameEnd
  TAG_REST.exec(source)
  const end = TAG_REST.lastIndex
  if (source[end] !== '>') return null
  return { after: end + 1, name: source.slice(nameStart, nameEnd).toLowerCase(), inside: source.slice(nameEnd, end), ends, endsItself: source[end - 1] === '/' }
}

/** The frame of a picture as the parser reads it from its root, asked of the parser itself; null where it takes none. */
function frameOf(root: string): LettersFrame | null {
  const { artwork } = parseArtwork(`${root}<rect width="1" height="1"/></svg>`)
  return artwork && { width: artwork.width, depth: artwork.depth }
}

/**
 * For every path of the letters of a picture (`words`, by their path data), the highest raise among the parts
 * that stand before it, as the parser reads them and the relief raises them; 0 on a bare plate. One reading of
 * the whole picture answers for all its words: what a part is stays the parser's to say. The answers of a path
 * stand in the order of the picture, one for each time that the path is in it. The letters are no parts: a word
 * stands on the picture, never on another word.
 */
function highestBeforeWords(picture: string, words: ReadonlySet<string>): Map<string, number[]> {
  const { artwork } = parseArtwork(picture)
  const before = new Map<string, number[]>()
  let highest = 0
  for (const { element, level } of artwork ? raisedParts(artwork) : []) {
    const d = element.tag === 'path' ? element.geometry.d : undefined
    if (d === undefined || !words.has(d)) highest = Math.max(highest, level)
    else if (before.has(d)) before.get(d)?.push(highest)
    else before.set(d, [highest])
  }
  return before
}

/** What the parser takes out of a picture before it reads a tag, taken out the same way: comments, processing instructions and the document type. */
function withoutAsides(text: string): string {
  return without(without(without(text, /<!--/g, '-->'), /<\?/g, '?>'), /<!doctype/gi, '>')
}

/**
 * A sent picture with the words of its `<text>` elements laid out as paths, each at the place of its element,
 * and what was done to them: first what was laid, then each sentence of what was left out, once, with how often.
 * A picture without a `<text>` element comes back as it was sent. The picture is walked once, from left to right;
 * where a word says no raise, the parser then reads the picture with its letters once, for the parts before
 * every such word.
 */
export function wordsAsPaths(sent: string): { text: string; said: string[] } {
  const walked = walkWords(sent)
  return { text: walked.text, said: saidOf(walked) }
}

/** A picture that goes on as it was sent: it holds no `<text>` element, or is not walked. */
const asSent = (sent: string): WordsWalked => ({ text: sent, laid: { texts: 0, paths: 0, letters: 0 }, leftOut: 0, notes: [] })

/** A walk of the words of a picture before a word that says no raise has its height. */
interface Walk extends Omit<WordsWalked, 'text'> {
  /** The picture as it will be written, piece by piece; a word that says no raise is written as on a bare plate. */
  written: string[]
  /** The words that say no raise, each with the place of its paths in what is written. */
  unraised: Array<{ place: number; letters: LaidLetters }>
  /** The path data of every letter that was laid. */
  words: ReadonlySet<string>
}

/** The walk of the words of a picture that an operation sends: its words as paths, each at its height, what was laid as numbers, and the notes. */
function walkWords(sent: string): WordsWalked {
  const walk = wordsWalk(sent, false)
  if (!walk) return asSent(sent)
  const { written, unraised, words, laid, leftOut, notes } = walk
  if (unraised.length > 0) {
    const before = highestBeforeWords(written.join(''), words)
    for (const { place, letters } of unraised) written[place] = pathElements(letters, () => before.get(letters.paths[0])?.shift() ?? 0)
  }
  return { text: written.join(''), laid, leftOut, notes }
}

/** A document type, up to where it ends or opens declarations of its own. */
const DOCUMENT_TYPE = /<!doctype[^>[]*(\[?)/gi

/**
 * Whether a picture holds what a parser reads and the walk of its words does not: a CDATA section, or a document
 * type with declarations of its own. Asked in one pass over the text. `walkWordsOfFile` does not ask it: whoever
 * hands that walk a picture asks first, and leaves the words of such a picture as they came.
 */
export function saysMoreThanTags(text: string): boolean {
  if (text.includes('<![CDATA[')) return true
  for (const type of text.matchAll(DOCUMENT_TYPE)) if (type[1]) return true
  return false
}

/**
 * The walk of the words of a file that a person hands in. The parser is not asked: a word that says no raise
 * stays written as on a bare plate, and `unraised` names the path data of each such word, word by word, for
 * the reader that stacks the parts of the file and gives the word its height. `letters` is the path data of
 * every letter that was laid, for the reader that says whether a letter stands in the shape it keeps.
 */
export function walkWordsOfFile(sent: string): WordsWalked & { unraised: string[][]; letters: ReadonlySet<string> } {
  const walk = wordsWalk(sent, true)
  if (!walk) return { ...asSent(sent), unraised: [], letters: new Set() }
  const unraised = walk.unraised.map(({ letters }) => [...letters.paths])
  return { text: walk.written.join(''), laid: walk.laid, leftOut: walk.leftOut, notes: walk.notes, unraised, letters: walk.words }
}

/**
 * The words of the `<text>` elements of a file laid as paths of their letters, for the reader of SVG
 * (`src/art/readSvg.ts`). That walk takes every `<text>` element out of a picture it reads, so the reader meets
 * none of them again; a picture without one comes back as it
 * came. Its notes are fixed sentences that repeat nothing of the file. Its sentence about a group is not
 * passed on: the reader places a path by what its groups say. A picture that says more than tags is
 * not handed to it: its words are left out as those of a picture for a pack.
 */
export function wordsLaid(text: string): WordsRead {
  if (saysMoreThanTags(text)) return wordsLeft(text)
  const words = walkWordsOfFile(text)
  const reasons = words.notes.filter(([sentence]) => sentence !== SENT_TEXT_SAYS.group).map(noteSaid)
  return { ...laidFor(words), told: words.laid.texts > 0 || reasons.length > 0, reasons }
}

/** The words of a walk as the reader of SVG takes them, with nothing told of them: whoever walked them says that. */
function laidFor(words: ReturnType<typeof walkWordsOfFile>): WordsRead {
  const unraised = new Map(words.unraised.flatMap((paths, word) => paths.map((d) => [d, word] as const)))
  return { text: words.text, told: false, reasons: [], unraised, letters: words.letters }
}

/**
 * The one walk of the words of a picture, from left to right; null where the picture goes on as it was sent.
 * `byGroups`: whoever takes the letters moves them as the groups around them say, so a letter is held to the
 * frame at the place where its groups set it. The artwork format reads no group: its letters stay where they are.
 */
function wordsWalk(sent: string, byGroups: boolean): Walk | null {
  if (typeof sent !== 'string' || sent.length > ART_LIMITS.text) return null
  // A text inside a comment is no text.
  const source = withoutAsides(sent)
  // The parser takes the same out of what it is handed. Where that would change the picture once more (asides
  // that nest), the walk and the parser would read two pictures: the picture goes on as it was sent, and the
  // parser says its own sentence of a text.
  if (withoutAsides(source) !== source) return null
  const root = /<svg\b/i.exec(source)
  const rootEnd = root ? source.indexOf('>', root.index) : -1
  if (rootEnd < 0) return null

  let frame: LettersFrame | null | undefined
  const written: string[] = []
  let copied = 0
  let laid = { texts: 0, paths: 0, letters: 0 }
  /** The path data of the letters laid so far. */
  const words = new Set<string>()
  /** The most elements that the parser can keep of what stands before the place of the walk. */
  let elements = 0
  let notDrawn = 0
  /** The letters that were laid out and not kept: of texts outside the frame and of texts past the elements of a picture. */
  let unkept = 0
  const unraised: Walk['unraised'] = []
  /** For each group that is open, whether it says anything, and how it and the groups around it move what is in it: null where none does. */
  const groups: Array<{ says: boolean; move: Matrix | null }> = []
  const times = new Map<string, number>()
  const say = (sentence: string): void => void times.set(sentence, (times.get(sentence) ?? 0) + 1)
  let endsFollow = true
  let met = false

  let at = rootEnd + 1
  for (let open = source.indexOf('<', at); open >= 0; open = source.indexOf('<', at)) {
    const tag = tagAt(source, open)
    if (!tag) {
      at = open + 1
      continue
    }
    at = tag.after
    if (tag.name !== 'text') {
      if (NOT_DRAWN.has(tag.name)) notDrawn = tag.ends ? Math.max(0, notDrawn - 1) : notDrawn + (tag.endsItself ? 0 : 1)
      else if (tag.name === 'g' && tag.ends) groups.pop()
      else if (tag.name === 'g' && !tag.endsItself) groups.push(groupOf(tag.inside, groups.at(-1)?.move ?? null, byGroups))
      else if (!tag.ends && Object.hasOwn(KEPT, tag.name)) elements += 1
      continue
    }
    if (tag.ends) continue
    met = true
    frame ??= frameOf(source.slice(0, rootEnd + 1))
    // A picture that the parser will not take: it says why, and nothing is laid.
    if (!frame) return null

    let inside = ''
    let closed = tag.endsItself
    if (!closed && endsFollow) {
      TEXT_END.lastIndex = at
      const end = TEXT_END.exec(source)
      if (end) {
        inside = source.slice(at, end.index)
        at = end.index + end[0].length
        closed = true
      } else {
        // No later element is closed either: none is looked for again.
        endsFollow = false
      }
    }
    written.push(source.slice(copied, open))
    copied = at
    const attrs = attributesOf(tag.inside)
    if (!closed) say(SENT_TEXT_SAYS.unclosed)
    else if (notDrawn > 0) say(SENT_TEXT_SAYS.notDrawn)
    else if (attrs.display?.trim().toLowerCase() === 'none') say(SENT_TEXT_SAYS.hidden)
    // A text is one path at the least: where the picture is full, no letter is laid out to find that.
    else if (elements >= ART_LIMITS.elements) say(SENT_TEXT_SAYS.elements)
    else if (unkept >= LETTERS_LIMITS.unkept) say(SENT_TEXT_SAYS.unkept)
    else {
      const move = groups.at(-1)?.move
      const letters = lettersPath({ attrs, inside }, frame, laid.letters, move ? (x, y) => apply(move, x, y) : undefined)
      if ('refused' in letters) {
        say(letters.refused)
        unkept += letters.letters ?? 0
      } else if (elements + letters.paths.length > ART_LIMITS.elements) {
        say(SENT_TEXT_SAYS.elements)
        unkept += letters.letters
      } else {
        if (letters.raise === null) unraised.push({ place: written.length, letters })
        written.push(pathElements(letters))
        letters.paths.forEach((d) => words.add(d))
        elements += letters.paths.length
        laid = { texts: laid.texts + 1, paths: laid.paths + letters.paths.length, letters: laid.letters + letters.letters }
        letters.said.forEach(say)
        if (groups.some(({ says }) => says)) say(SENT_TEXT_SAYS.group)
      }
    }
  }
  if (!met) return null
  written.push(source.slice(copied))
  return { written, unraised, words, laid, leftOut: unkept, notes: Array.from(times) }
}

/** A group as the walk meets it: `around` is the move of the groups around it, and its own is asked for only where the letters go by groups. */
function groupOf(inside: string, around: Matrix | null, byGroups: boolean): { says: boolean; move: Matrix | null } {
  const says = inside.includes('=')
  const own = says && byGroups ? attributesOf(inside).transform : undefined
  if (own === undefined) return { says, move: around }
  const move = parseTransform(own)
  return { says, move: around ? multiply(around, move) : move }
}

/** What a picture is that can be used, said where one cannot. */
const LIKE = 'Artwork is SVG text with a viewBox and plain shapes (path, rect, circle, ellipse, polygon, polyline, line) with fills; docs/api.md shows one.'

/** What the sentences about a picture call it: as the subject of one, and before one that has a subject of its own. */
export interface PictureNamed {
  is: string
  of: string
}
const ART_SVG: PictureNamed = { is: '"artSvg"', of: '"artSvg": ' }

const unusable = (named: PictureNamed, why: string): { refusal: string } => ({ refusal: `${named.is} cannot be used as artwork: ${why} ${LIKE}` })

/** Said where the pictures of a batch have drawn what a batch may draw. */
export const SVG_SPENT = `"artSvg": ${SPENT}`

/** Said of a picture with a group that could not be read as SVG: what its group says is then not in it. */
export const byTagsAlone = (why: string): string => `The picture was read by its tags alone, since ${why}: what a <g> says of place, size or colour is not in it.`

/** No canvas is asked for a colour here: one in a form that is not read is black, and an answer says so. */
const OWN_HANDS: SvgHands = { tree: treeOf, colour: () => null }

/** What a sent picture draws besides its reading: for being taken at all, and for each letter that was laid out, whether it is kept or not. */
const STEPS_A_PICTURE = 100
const STEPS_A_LETTER = 100
const stepsOfLetters = ({ laid, leftOut }: WordsWalked): number => (laid.letters + leftOut) * STEPS_A_LETTER

/** A sent picture read as SVG, with the walk of its words where the reading took them; null where it is the format's to judge. */
function asSvg(sent: string, work: SvgWork): { read: SentSvg; words: WordsWalked } | null {
  let walked: { words: WordsWalked; handed: WordsRead } | null = null
  const read = readSentSvg(
    sent,
    (text) => {
      if (saysMoreThanTags(text)) return wordsLeft(text)
      const words = walkWordsOfFile(text)
      work.left -= stepsOfLetters(words)
      walked = { words: { ...words, notes: words.notes.map(([said, times]) => [said === SENT_TEXT_SAYS.group ? SENT_TEXT_SAYS.placed : said, times]) }, handed: laidFor(words) }
      return walked.handed
    },
    OWN_HANDS,
    work,
  )
  if (!read) return null
  const { words, handed } = (walked as { words: WordsWalked; handed: WordsRead } | null) ?? { words: asSent(sent), handed: null }
  // Words that made no picture were left out again, and the reading says so itself.
  return { read, words: 'words' in read && read.words !== handed ? asSent(sent) : words }
}

/** The sentences of the words that an answer spells out, and how many more texts were left out. */
function wordsWarned(words: WordsWalked): { spelled: string[]; more: string[] } {
  const said = saidOf(words)
  // The sentences of the words stand first: the elements that those past the ones spelled out leave out are counted.
  const unlisted = words.notes
    .slice(Math.max(0, PROBLEMS_SAID - (said.length - words.notes.length)))
    .filter(([sentence]) => !ofLaid(sentence))
    .reduce((sum, [, times]) => sum + times, 0)
  return { spelled: said.slice(0, PROBLEMS_SAID), more: unlisted > 0 ? [moreLeftOut(unlisted)] : [] }
}

/** The picture as the document will keep it with its warnings, or the refusal of one that is too long so. */
function keptWith(named: PictureNamed, artSvg: string, warnings: readonly string[]): JudgedArtwork {
  if (artSvg.length > ARTWORK_MAX) {
    return {
      refusal:
        `${named.is} is too long as it would be kept (${artSvg.length} characters; the limit is ${ARTWORK_MAX}): ` +
        'the drawing keeps a picture written out plain, which can be longer than the text that was sent.',
    }
  }
  return { artSvg, warnings: warnings.map((problem) => `${named.of}${problem}`) }
}

/**
 * Judges a sent picture. `work` is what is left of the steps that the pictures of one batch may draw together, for a
 * picture that is read as SVG; a picture that is judged alone has a whole batch's. `named` is what the sentences call it.
 */
export function judgeSentArtwork(sent: string, work: SvgWork = svgWorkOfBatch(), named: PictureNamed = ART_SVG): JudgedArtwork {
  // A value that is no text, or a text over the limit, is refused by the parser in its own words.
  const svg = typeof sent === 'string' && sent.length <= ART_LIMITS.text ? asSvg(sent, work) : null
  work.left -= STEPS_A_PICTURE
  if (!svg) return judgedByFormat(named, sent, work)
  const { read, words } = svg
  const { spelled, more } = wordsWarned(words)
  if (!('unread' in read)) return keptWith(named, read.svg, [...spelled, ...more, ...read.problems])
  if (read.unread === 'spent') return { refusal: `${named.of}${SPENT}` }
  if (read.unread === 'empty' || read.unread === 'too-big') return unusable(named, [...spelled, ...more, ...read.problems, NOTHING_DRAWN].join(' '))
  return judgedByFormat(named, sent, work, /<g[\s>]/i.test(sent) ? byTagsAlone(UNREAD_SAYS[read.unread]) : undefined)
}

/** Judges a sent picture by the artwork format alone. `besides` is said last where the format left something out. */
function judgedByFormat(named: PictureNamed, sent: string, work: SvgWork, besides?: string): JudgedArtwork {
  const words = walkWords(sent)
  // The parser goes through the picture once more.
  if (typeof words.text === 'string') work.left -= stepsOfLetters(words) + Math.ceil(words.text.length / LETTERS_A_STEP)
  const said = saidOf(words)
  // A value that is no text has no length: the parser refuses it in its own words.
  if (typeof words.text === 'string' && words.text.length > ARTWORK_MAX) {
    return {
      refusal:
        `${named.is} is too long once the words of its <text> elements are paths (${words.text.length} characters; the limit is ${ARTWORK_MAX}): ` +
        `a letter is about 300 characters of path, and a picture takes ${LETTERS_LIMITS.picture} letters at the most.`,
    }
  }
  const parsed = parseArtwork(words.text)
  // What was done to the words is said first: it is what the sender did not write.
  const problems = [...said, ...parsed.problems]
  if (!parsed.artwork) {
    return unusable(named, whyRefused(problems))
  }
  // What is kept is the picture as it was understood, written out plain: the document holds what the answer
  // says it holds, and nothing that was ignored (a script, an event handler, a picture from elsewhere).
  const artSvg = serializeArtwork(parsed.artwork)
  const { more } = wordsWarned(words)
  return keptWith(named, artSvg, [...problems.slice(0, PROBLEMS_SAID), ...more, ...(besides && problems.length > 0 ? [besides] : [])])
}
