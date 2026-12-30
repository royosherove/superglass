import { cleanerOf, cutTo } from './line'
import type { Explanation, ExplanationBlock, ExplanationRun, HeadingDepth, ID } from './types'
import { isEmbeddedImage } from './embeddedImage'

/**
 * How an explanation is read from outside: a file, an operation, the clipboard, the dialog. Pure: the one
 * reader of what comes from outside (`readExplanation`) with its limits, the one rule of a link (`linkOf`),
 * the one rule of a picture (`pictureOf`) and the rule of the letters that name a video (`videoIdOf`). What an explanation is in a document, which items show it and
 * how long it lives is `explanation.ts`. The same reader reads the words of a note, by a note's bounds and in
 * a note's sentences (`ReadAs`), and reads again what the app holds already (`readHeld`).
 *
 * Nothing here keeps what it was handed: every block and run is a fresh object of the known fields, in the
 * order a file writes them.
 */

export const EXPLAIN_LIMITS = {
  /** Blocks in one explanation. */
  blocks: 40,
  /** Characters of words in one explanation, every run of every block together. */
  text: 4_000,
  /**
   * Characters of one explanation as it is typed, marks and addresses counted: twenty-five times its words, so
   * that the words are what cuts an explanation with long addresses: it takes forty-nine addresses of the
   * longest kind to pass it. Past it, what is typed is cut before a mark is read: the dialog reads again
   * after every key.
   */
  typed: 100_000,
  /** Runs in one paragraph, heading or list item. */
  runs: 80,
  /** Items in one list. */
  items: 30,
  /** Characters of a link's address. */
  address: 2_048,
  /** Sentences about what was left out of one explanation; what is left out beyond them is left out all the same. */
  notes: 20,
  /** Pictures in one explanation. */
  pictures: 4,
  /** Characters of one picture as it is embedded: about 1.1 MB of picture. */
  picture: 1_500_000,
  /** Characters that say what a picture shows. */
  alt: 200,
  /** Characters of the name of a property this app does not know, as it is said. */
  key: 60,
  /** Videos in one explanation. */
  videos: 2,
  /** Characters of the name a person gives a video. */
  videoName: 120,
} as const

/* ------------------------------------------------------------------- words */

// What is not seen in a line of words and changes how it reads: controls, the separators that break a line, a
// zero-width space, the word joiner and the unseen signs of mathematics (U+2060 to U+2064), the withdrawn format
// marks (U+206A to U+206F), a byte-order mark and every mark that turns the direction of text. The two joiners
// (U+200C, U+200D) stay: words of Persian and Hindi and many emoji are written with them. Asked through `search`
// alone, which begins at the start whatever was asked before.
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a run of words must not hold
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\u206a-\u206f\ufeff\ufffe\uffff]/g

/** What is not seen, but for the line break that a paragraph keeps. */
const UNSEEN_IN_LINES = new RegExp(`(?!\\n)${UNSEEN.source}`)

/** What is not seen is a space, as a space is: the marks of the tag block go (two halves cannot meet: a space stands where a mark stood), and several spaces are one. */
const BLANKS = new RegExp(`${UNSEEN.source}| `)
const spaced = cleanerOf({ blanks: BLANKS, tagBlock: true })

/** The same for the words of a paragraph: a line break with the spaces and the breaks beside it, however many, is one break between two lines. */
const spacedLines = cleanerOf({ blanks: BLANKS, tagBlock: true, lineFeedsStay: true })

/**
 * Words as a run keeps them, before they are cut: what is not seen is a space and several spaces are one. The
 * words of a paragraph (`lines`) keep their line breaks: a line a person began with Enter is a line wherever
 * the explanation is shown.
 */
const wordsOf = (value: string, lines = false): string => (lines ? spacedLines(value) : spaced(value))

/** What is not seen in a block of code: as in words, but for the tab and the line feed, which are its columns and its lines. */
const UNSEEN_IN_CODE = new RegExp(`(?![\\t\\n])${UNSEEN.source}`, 'g')

/** The lines of a block of code as they end and without the marks of the tag block: every other letter, blank and tab as it came. */
const codeLines = cleanerOf({ lineEnds: /\r\n?/g, tagBlock: true })

const isFirstHalf = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

/** Words cut to `max` characters. */
function cutWords(words: string, max: number): string {
  const cut = cutTo(words, max)
  // Never the first half of a pair at the end, however many stand there: it would be drawn as a broken
  // character, and what was read once must be read again as itself.
  let end = cut.length
  while (end > 0 && isFirstHalf(cut.charCodeAt(end - 1))) end -= 1
  return end === cut.length ? cut : cut.slice(0, end)
}

type Raw = Record<string, unknown>

const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
/** A field of what was handed over, read as its own property: nothing is ever read through a prototype. */
const own = (raw: Raw, key: string): unknown => (Object.hasOwn(raw, key) && raw[key] !== null ? raw[key] : undefined)

/* ------------------------------------------------------------------- links */

/** An address an explanation may open, in the browser's own spelling, and what is shown of where it goes. */
export interface Link {
  href: string
  /** The host of a web address ("wiki.example.com", or "xn--…" for look-alike letters); a mailbox as it was written. */
  host: string
}

export const TYPED_SCHEME = /^(https?:\/\/|mailto:)/i
const MAILBOX = /^[^\s@?#,;]+@[^\s@?#,;]+$/

/**
 * A `mailto:` is its one mailbox alone: no query rides behind it (a hidden "bcc" or "body"), and a broken escape
 * is no address. A mail program reads the escapes of an address before it reads the address, so the address
 * with its escapes read is held to one mailbox too, with nothing unseen in it: an escaped comma, at sign,
 * question mark, space or line break names no second mailbox and no header.
 */
function mailbox(url: URL): Link | null {
  const address = url.pathname
  if (!MAILBOX.test(address)) return null
  const read = decodeURIComponent(address)
  if (!MAILBOX.test(read) || read.search(UNSEEN) !== -1) return null
  return { href: `mailto:${address}`, host: address }
}

/**
 * A link's address as an explanation may open it, or null. It never throws. Three schemes (http, https,
 * mailto), typed as such before any parser reads the text, so "https:\\host", "java\tscript:" and a leading
 * space are no address; nothing unseen and no space in it; no name and password before the host
 * ("https://bank.example@evil.example" goes to evil.example); a host. The answer is the parser's own spelling,
 * never the text that was sent.
 */
export function linkOf(value: unknown): Link | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > EXPLAIN_LIMITS.address) return null
  if (/\s/.test(value) || value.search(UNSEEN) !== -1 || !TYPED_SCHEME.test(value)) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'mailto:') return mailbox(url)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username !== '' || url.password !== '' || url.hostname === '') return null
    return { href: url.href, host: url.hostname }
  } catch {
    return null
  }
}

/** True for words that read as an address themselves: "paypal.com", "www.x.org/a", "https://…". */
const readsAsAddress = (words: string): boolean => /^\s*(https?:\/\/|www\.)/i.test(words) || /^\s*[^\s/@]+\.[a-z]{2,}(\/\S*)?\s*$/i.test(words)

/** The longest address shown in the place of words that read as one. */
const SHOWN_ADDRESS = 60

/**
 * What a link that can be pressed shows. Words that read as an address are not trusted to be the address: the
 * true one is shown in their place. Any other words are followed by where they lead (`host`): a link always
 * says where it goes.
 */
export function linkWords(words: string, link: Link): { words: string; host: string | null } {
  if (words.trim() !== '' && !readsAsAddress(words)) return { words, host: link.host }
  const address = link.href.replace(/^https?:\/\//i, '').replace(/^mailto:/i, '').replace(/\/$/, '')
  return { words: address.length > SHOWN_ADDRESS ? `${address.slice(0, SHOWN_ADDRESS - 1)}…` : address, host: null }
}

/* ---------------------------------------------------------------- pictures */

/**
 * The four kinds of picture an explanation may hold, each with how its first bytes read in base64 (a WebP is
 * "RIFF", four bytes of its size, then "WEBP": a sound has the same wrapping). No SVG: it is text, and text can
 * hold a script.
 */
const PICTURE_KINDS: Readonly<Record<string, RegExp>> = { png: /^iVBORw0KGgo/, jpeg: /^\/9j\//, gif: /^R0lGOD/, webp: /^UklGR.{6}XRUJQ/ }
export const PICTURE_HEADER = /^data:image\/(png|jpeg|gif|webp);base64,/
/** As many characters of a picture as say its kind, after its header. */
const KIND_SAID_IN = 16
/** As many characters as the head of a picture is read in: more than the longest header with the kind after it. */
const HEAD_READ_IN = 64

/** How a reader asks whether a value is a picture it may keep: the picture, or null. */
type PictureRule = (value: unknown) => string | null

/**
 * A picture by its head, or null: no longer than the bound, one of four kinds named plainly, whose first bytes
 * are that kind's. Never an address of any server. It reads the same few characters whatever the picture
 * weighs, and nothing of what follows them: the rule for what the app holds already, which came in by `pictureOf`.
 */
const pictureByHead: PictureRule = (value) => {
  if (typeof value !== 'string' || value.length > EXPLAIN_LIMITS.picture) return null
  const head = value.slice(0, HEAD_READ_IN)
  const named = PICTURE_HEADER.exec(head)
  return named && PICTURE_KINDS[named[1]].test(head.slice(named[0].length, named[0].length + KIND_SAID_IN)) ? value : null
}

/**
 * A picture an explanation may hold, or null. It never throws. The app's rule for an embedded picture
 * (`isEmbeddedImage`), and narrower: one of four kinds named plainly, whose first bytes are that kind's, and no
 * longer than the bound. Never an address of any server (https, http, a path of this one, "//", "file:"):
 * nothing is asked of anybody when a card shows. THE RULE WHERE A PICTURE COMES IN (a file, an operation, the
 * clipboard, a picture that is added) and where one is written out: every letter of it is read.
 */
export function pictureOf(value: unknown): string | null {
  const picture = pictureByHead(value)
  return picture !== null && isEmbeddedImage(picture) ? picture : null
}

/** The button of the dialog that adds a picture: said here, where the marks' reader can name it in a sentence of its own. */
export const ADD_PICTURE = 'Add a picture'

/* ------------------------------------------------------------------ videos */

/** How YouTube names a video: eleven letters of A to Z, a to z, 0 to 9, underscore and hyphen. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
/** The last second a video may start at: a day. */
const VIDEO_START_MOST = 86_400

/** The letters that name a video, or null: a text of exactly the eleven. It never throws. */
export const videoIdOf = (value: unknown): string | null => (typeof value === 'string' && VIDEO_ID.test(value) ? value : null)

/** The second a video starts at, or null: a whole number from 1 to a day. It never throws. */
export const videoStartOf = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= VIDEO_START_MOST ? value : null)

/* ------------------------------------------------------------ what is read */

/** The bounds that differ by what is read. A link's address and a picture have one rule for all (`linkOf`, `pictureOf`). */
interface ReadBounds {
  /** Characters of words, every run of every block together. */
  readonly text: number
  /** Characters of what is typed, marks and addresses counted: what the reader of marks reads at the most. A bound of what one reading costs. */
  readonly typed: number
  readonly blocks: number
  /** Items in one list. */
  readonly items: number
  /** Runs in one paragraph, heading or list item. */
  readonly runs: number
}

/** What is read, as a sentence names it after its first word. */
type Named = 'an explanation' | 'a note'

/** What the one reader is asked to read: its bounds, and how the sentences about what was left out name it. */
export interface ReadAs {
  /** What is read, as a sentence begins with it. */
  readonly noun: string
  /** What is read, as a sentence ends with it: what carries a property this app does not know. */
  readonly named: Named
  /** Where it is shown, as a sentence names it. */
  readonly shown: string
  /** The button that adds a picture itself, where what shows it has one. */
  readonly addPicture?: string
  /**
   * True where a heading says its level, from 1 to 6. Left out: every heading is one heading, and a level in
   * what is read is a property this app does not know.
   */
  readonly levels?: true
  /**
   * True where a block of code is read: the lines between two fences of what is typed, and a block of the kind
   * in what is read. Left out: a fence is the words it is, and such a block is of a kind this app does not know.
   */
  readonly code?: true
  /**
   * True where a video is read: a line of its own that names one by its address in what is typed, and a block of
   * the kind in what is read. Left out: such a line is the words and the link it is, and such a block is of a
   * kind this app does not know.
   */
  readonly videos?: true
  readonly bounds: ReadBounds
}

/** What is read as it stays while the app runs: nothing can change it or its bounds. */
const asRead = (as: ReadAs): ReadAs => Object.freeze({ ...as, bounds: Object.freeze({ ...as.bounds }) })

/** The bounds and the sentences of an explanation, whoever writes it. */
const EXPLANATION_READ: ReadAs = {
  noun: 'An explanation',
  named: 'an explanation',
  shown: 'a card',
  addPicture: ADD_PICTURE,
  bounds: { text: EXPLAIN_LIMITS.text, typed: EXPLAIN_LIMITS.typed, blocks: EXPLAIN_LIMITS.blocks, items: EXPLAIN_LIMITS.items, runs: EXPLAIN_LIMITS.runs },
}

/** An explanation: what the reader reads for whoever does not say. A person's explanation holds videos. */
export const AS_EXPLANATION: ReadAs = asRead({ ...EXPLANATION_READ, videos: true })

/** An explanation as an operation writes it: no video is read, so that every line an operation sends stays the words it is. */
export const AS_WRITTEN_BY_OPERATION: ReadAs = asRead(EXPLANATION_READ)

/**
 * The words of a sticky note. As many characters as a label holds (`LIMITS.label` of validate.ts, which reads
 * this file as it loads: the number is said here a second time and a test holds the two equal), and more of
 * what is drawn than a card has room for. What is typed in a note is the label itself, marks and all: one
 * number bounds both. A note's headings say their levels, and a note holds blocks of code.
 */
export const AS_NOTE: ReadAs = asRead({ noun: 'A note', named: 'a note', shown: 'a note', levels: true, code: true, bounds: { text: 10_000, typed: 10_000, blocks: 200, items: 100, runs: EXPLAIN_LIMITS.runs } })

/** Said by the reader of words where what is read holds more characters of words than its bound. */
export const tooLong = (as: ReadAs): string => `${as.noun} has ${as.bounds.text.toLocaleString('en-US')} characters at most: the rest was left out.`

/**
 * Said by the reader of marks where it cut what was typed before it read a mark, and the words did not say so
 * themselves. Where one number bounds the words and what is typed, it is the sentence of the words.
 */
export const typedTooLong = (as: ReadAs): string =>
  as.bounds.typed === as.bounds.text ? tooLong(as) : `${as.noun} is read up to ${as.bounds.typed.toLocaleString('en-US')} typed characters: the rest was left out.`

const picturesAtMost = (as: ReadAs): string => `${as.noun} has ${EXPLAIN_LIMITS.pictures} pictures at most: the rest were left out.`
/** What is said where an explanation is given more pictures than it may hold: by the reader, and by the dialog, which lays no line for a picture that would not be kept. */
export const PICTURES_AT_MOST = picturesAtMost(AS_EXPLANATION)

const videosAtMost = (as: ReadAs): string => `${as.noun} has ${EXPLAIN_LIMITS.videos} videos at most: the rest were left out.`
/** What is said where an explanation is given more videos than it may hold: by the reader, and by the dialog, which lays no line for a video that would not be kept. */
export const VIDEOS_AT_MOST = videosAtMost(AS_EXPLANATION)

/** What is said where the name of a video was cut at its bound. No letter of the name is in it. */
const VIDEO_NAME_AT_MOST = `The name of a video has ${EXPLAIN_LIMITS.videoName} characters at most: the rest was left out.`

/** The drawing's allowance for the pictures of its explanations, held in the order the explanations are read. */
export interface PictureAllowance {
  /** These blocks without the pictures that are past the allowance. The same list back where none is. */
  within: (blocks: ExplanationBlock[]) => ExplanationBlock[]
  /** How many pictures were left out so far. */
  leftOut: () => number
}

/**
 * Holds the pictures of all explanations of one drawing to so many characters together, as they are embedded.
 * A picture past the allowance is left out, block and all, and the next smaller one may still fit. Never a
 * refusal: a picture in an explanation must not make a drawing impossible to open.
 */
export function pictureAllowance(characters: number): PictureAllowance {
  let left = characters
  let leftOut = 0
  const fits = (block: ExplanationBlock): boolean => {
    if (block.block !== 'picture' || block.src === undefined) return true
    if (block.src.length > left) {
      leftOut += 1
      return false
    }
    left -= block.src.length
    return true
  }
  return {
    within: (blocks) => {
      const kept = blocks.filter(fits)
      return kept.length === blocks.length ? blocks : kept
    },
    leftOut: () => leftOut,
  }
}

/* -------------------------------------------------------------- the reader */

/** What can carry a property this app does not know, in the words a warning ends with. */
export type UnknownOn = Named | `a block of ${Named}` | `a run of ${Named}`

export interface ReadExplanation {
  /** What can be shown: fresh blocks of known fields. Empty when nothing can: then there is no explanation. */
  blocks: ExplanationBlock[]
  /** One sentence for each thing that was left out or read another way than it was written. */
  notes: string[]
  /**
   * The properties this app does not know, which were left out: what carried one, and its name as it is said
   * (cleaned as words are, `EXPLAIN_LIMITS.key` characters at the most: a name is a stranger's text). Each pair once.
   */
  unknown: Array<{ on: UnknownOn; key: string }>
}

/** The name of a property as it is said: what is not seen in it is a space, and it is cut as words are. */
const keySaid = (key: string): string => cutWords(wordsOf(key.slice(0, 2 * EXPLAIN_LIMITS.key)).trim(), EXPLAIN_LIMITS.key)

const RUN_FIELDS = ['text', 'strong', 'em', 'code', 'link']
const MARKS = ['strong', 'em', 'code'] as const
const notRead = (as: ReadAs): ReadExplanation => ({ blocks: [], notes: [`${as.noun} is a list of blocks.`], unknown: [] })

/**
 * Reads an explanation as a file, an operation, the clipboard or the dialog hands it over: a list of blocks,
 * or an object with `blocks`. THE ONE READER. It never throws, whatever it is handed. Nothing of what came is
 * kept as it came, and nothing is left out without a note: a file keeps what is left (the validator repairs
 * and says so), an operation refuses with the first note.
 *
 * Where runs are expected, a bare string is one run and one run alone is a list of one, so the JSON an agent
 * writes first is read (`"items": ["one", "two"]`, `"runs": "words"`).
 *
 * `as` says what is read where it is no explanation: its bounds, and the noun of its sentences.
 */
export function readExplanation(raw: unknown, as: ReadAs = AS_EXPLANATION): ReadExplanation {
  return readBy(pictureOf, raw, as)
}

/**
 * Reads again what the app holds already: the blocks of a drawing that is open, the pictures a dialog has in
 * its hand. As `readExplanation` reads, to the word, but for a picture, which is asked its head alone
 * (`pictureByHead`): each came in by the whole rule, so that reading it again at every key costs the same
 * whatever it weighs. NEVER for what comes from outside.
 */
export function readHeld(raw: unknown, as: ReadAs = AS_EXPLANATION): ReadExplanation {
  return readBy(pictureByHead, raw, as)
}

function readBy(picture: PictureRule, raw: unknown, as: ReadAs): ReadExplanation {
  try {
    return read(raw, as, picture)
  } catch {
    // Only reachable with what never was JSON (a getter that throws, a revoked proxy).
    return notRead(as)
  }
}

function read(raw: unknown, as: ReadAs, picture: PictureRule): ReadExplanation {
  const list = Array.isArray(raw) ? raw : isRecord(raw) ? own(raw, 'blocks') : undefined
  if (!Array.isArray(list)) return notRead(as)
  const { bounds } = as
  const notes: string[] = []
  const unknown: ReadExplanation['unknown'] = []
  const note = (sentence: string): void => {
    if (notes.length < EXPLAIN_LIMITS.notes) notes.push(sentence)
  }
  /** Said once, however often it happens in one explanation. */
  const once = new Set<string>()
  const noteOnce = (sentence: string): void => {
    if (!once.has(sentence)) note(sentence)
    once.add(sentence)
  }
  const unknownFields = (entry: Raw, known: readonly string[], on: UnknownOn): void => {
    for (const name of Object.keys(entry)) {
      if (known.includes(name) || unknown.length >= EXPLAIN_LIMITS.notes) continue
      const key = keySaid(name)
      if (!unknown.some((one) => one.on === on && one.key === key)) unknown.push({ on, key })
    }
  }
  let left = bounds.text
  let picturesLeft: number = EXPLAIN_LIMITS.pictures
  let videosLeft: number = EXPLAIN_LIMITS.videos
  const TOO_LONG = tooLong(as)
  const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'

  const runOf = (entry: unknown, where: string, lines: boolean): ExplanationRun | null => {
    const said = typeof entry === 'string' ? entry : isRecord(entry) ? own(entry, 'text') : undefined
    if (typeof said !== 'string') {
      note(`${where} has a run with no "text": a run is { "text": "words" }, or the words alone. It was left out.`)
      return null
    }
    // A paragraph keeps its line breaks: there, only what else is not seen was read as a space.
    if (said.search(lines ? UNSEEN_IN_LINES : UNSEEN) !== -1) noteOnce(UNSEEN_READ)
    const whole = wordsOf(said, lines)
    const words = cutWords(whole, left)
    if (words.length < cutWords(whole, said.length).length) noteOnce(TOO_LONG)
    if (words === '') return null
    left -= words.length
    const run: ExplanationRun = { text: words }
    if (!isRecord(entry)) return run
    unknownFields(entry, RUN_FIELDS, `a run of ${as.named}`)
    for (const mark of MARKS) {
      const value = own(entry, mark)
      if (value === true) run[mark] = true
      else if (value !== undefined && value !== false) note(`${where}: "${mark}" is true or left out. It was read as left out.`)
    }
    const address = own(entry, 'link')
    if (address !== undefined) {
      const link = linkOf(address)
      if (link) run.link = link.href
      else note(`${where} has a link that is no http, https or mailto address: its words were kept, the link was not.`)
    }
    return run
  }

  /** A block or an item with no words to keep is left out and said. Past the bound of characters every block is empty: that was said once. */
  const noWords = (where: string): null => {
    if (left > 0) note(`${where} has no words: it was left out.`)
    return null
  }

  /**
   * The runs of a paragraph, a heading or a list item; null, with a note, where it has no words to keep. Those
   * of a paragraph (`lines`) keep their line breaks.
   */
  const runsOf = (value: unknown, where: string, lines = false): ExplanationRun[] | null => {
    // What an agent writes first: the words alone, or one run alone.
    const entries = Array.isArray(value) ? value : typeof value === 'string' || isRecord(value) ? [value] : null
    if (entries === null) {
      note(`${where} has no runs: its words are "runs", a list of { "text": "words" }. It was left out.`)
      return null
    }
    if (entries.length > bounds.runs) note(`${where} has more than ${bounds.runs} runs: the rest was left out.`)
    const runs = entries.slice(0, bounds.runs).flatMap((entry) => runOf(entry, where, lines) ?? [])
    return runs.length > 0 ? runs : noWords(where)
  }

  /**
   * A person's words about a picture or a video: one line, with its own bound. Said in anything but text, they
   * are not said, and `otherwise` says so. Where the bound left more than blanks out, `cut` is said, once.
   */
  const lineAbout = (said: unknown, most: number, otherwise: string, cut?: string): string => {
    if (typeof said !== 'string') {
      if (said !== undefined) note(otherwise)
      return ''
    }
    if (said.search(UNSEEN) !== -1) noteOnce(UNSEEN_READ)
    const whole = wordsOf(said)
    const kept = cutWords(whole, most)
    if (cut !== undefined && whole.slice(kept.length).trim() !== '') noteOnce(cut)
    return kept.trim()
  }

  /** What a picture shows, in a person's words. */
  const altOf = (said: unknown, where: string): string => lineAbout(said, EXPLAIN_LIMITS.alt, `${where} does not say what the picture shows in words: it is kept without them.`)

  /**
   * A picture. One whose `src` is no picture an explanation may hold is left out; one with no `src` at all is a
   * picture that is not there, and keeps its place (the browser's copy of a large drawing is written so).
   */
  const pictureBlock = (entry: Raw, where: string): ExplanationBlock | null => {
    unknownFields(entry, ['block', 'src', 'alt'], `a block of ${as.named}`)
    const written = own(entry, 'src')
    const src = written === undefined ? undefined : picture(written)
    if (src === null) {
      note(`${where} is not an embedded picture (a PNG, JPEG, GIF or WebP of ${EXPLAIN_LIMITS.picture.toLocaleString('en-US')} characters at most): it was left out.`)
      return null
    }
    if (picturesLeft === 0) {
      noteOnce(picturesAtMost(as))
      return null
    }
    picturesLeft -= 1
    const alt = altOf(own(entry, 'alt'), where)
    return src === undefined ? { block: 'picture', alt } : { block: 'picture', src, alt }
  }

  /**
   * A video: the letters that name it, the name a person gave it and the second it starts at. Nothing else of
   * what was written is kept: no address stands in a block, and one that names no video is left out.
   */
  const videoBlock = (entry: Raw, where: string): ExplanationBlock | null => {
    unknownFields(entry, ['block', 'id', 'name', 'start'], `a block of ${as.named}`)
    const id = videoIdOf(own(entry, 'id'))
    if (id === null) {
      note(`${where} names no video: its "id" is the eleven letters that name a video on YouTube. It was left out.`)
      return null
    }
    if (videosLeft === 0) {
      noteOnce(videosAtMost(as))
      return null
    }
    videosLeft -= 1
    const name = lineAbout(own(entry, 'name'), EXPLAIN_LIMITS.videoName, `${where} does not name the video in words: it is kept without a name.`, VIDEO_NAME_AT_MOST)
    const written = own(entry, 'start')
    const start = videoStartOf(written)
    if (written !== undefined && start === null) note(`${where}: "start" is a whole number of seconds from 1 to ${VIDEO_START_MOST.toLocaleString('en-US')}, or left out. It was read as left out.`)
    return start === null ? { block: 'video', id, name } : { block: 'video', id, name, start }
  }

  /** The level of a heading where levels are read: the first is said by no level, and so is what is no level at all, with a note. */
  const levelOf = (said: unknown, where: string): HeadingDepth | undefined => {
    if (said === 2 || said === 3 || said === 4 || said === 5 || said === 6) return said
    if (said !== undefined && said !== 1) note(`${where}: "level" is a whole number from 1 to 6, or left out. It was read as left out.`)
    return undefined
  }

  /**
   * A block of code: one text and no runs, so nothing in it carries a mark or a link. Every letter, blank, tab
   * and line break stays; whatever else is not seen is one blank each, so that its columns stay and a line
   * shows as nothing but its letters. It counts against the bound of words.
   */
  const codeBlock = (entry: Raw, where: string): ExplanationBlock | null => {
    unknownFields(entry, ['block', 'text'], `a block of ${as.named}`)
    const said = own(entry, 'text')
    if (typeof said !== 'string') {
      note(`${where} has no "text": a block of code is { "block": "code", "text": "its lines" }. It was left out.`)
      return null
    }
    const lines = codeLines(said)
    if (lines.search(UNSEEN_IN_CODE) !== -1) noteOnce(UNSEEN_READ)
    const whole = lines.replace(UNSEEN_IN_CODE, ' ')
    const text = cutWords(whole, left)
    if (text.length < cutWords(whole, whole.length).length) noteOnce(TOO_LONG)
    if (text.trim() === '') return noWords(where)
    left -= text.length
    return { block: 'code', text }
  }

  const blockOf = (entry: unknown, where: string): ExplanationBlock | null => {
    if (!isRecord(entry)) {
      note(`${where} is no block: a block is { "block": "text", "runs": [{ "text": "words" }] }. It was left out.`)
      return null
    }
    const kind = own(entry, 'block')
    if (kind === 'text' || kind === 'heading') {
      const levelled = kind === 'heading' && as.levels === true
      unknownFields(entry, levelled ? ['block', 'runs', 'level'] : ['block', 'runs'], `a block of ${as.named}`)
      const runs = runsOf(own(entry, 'runs'), where, kind === 'text')
      if (!runs) return null
      const level = levelled ? levelOf(own(entry, 'level'), where) : undefined
      return level === undefined ? { block: kind, runs } : { block: 'heading', runs, level }
    }
    if (kind === 'list') {
      unknownFields(entry, ['block', 'ordered', 'items'], `a block of ${as.named}`)
      const written = own(entry, 'items')
      if (!Array.isArray(written)) {
        note(`${where} has no items: a list's words are "items", a list of lists of runs. It was left out.`)
        return null
      }
      if (written.length > bounds.items) note(`${where} has more than ${bounds.items} items: the rest was left out.`)
      const items = written
        .slice(0, bounds.items)
        .flatMap((item, n) => {
          const runs = runsOf(item, `${where}, item ${n + 1}`)
          return runs ? [runs] : []
        })
      return items.length > 0 ? { block: 'list', ordered: own(entry, 'ordered') === true, items } : null
    }
    if (kind === 'picture') return pictureBlock(entry, where)
    if (kind === 'code' && as.code === true) return codeBlock(entry, where)
    if (kind === 'video' && as.videos === true) return videoBlock(entry, where)
    note(`${where} is of a kind this app does not know: it was left out.`)
    return null
  }

  if (isRecord(raw)) unknownFields(raw, ['id', 'blocks'], as.named)
  if (list.length > bounds.blocks) note(`${as.noun} has ${bounds.blocks} blocks at most: the rest was left out.`)
  const blocks = list.slice(0, bounds.blocks).flatMap((entry, i) => blockOf(entry, `Block ${i + 1}`) ?? [])
  return { blocks, notes, unknown }
}

/**
 * How many of the explanations that `came` from outside, by the ids they were written under, did not come along
 * whole. Nothing is left out without a note: the reader says what it left out of one or read another way than
 * it was written, and one that is not among those that `arrived` did not come at all (nothing of it can be
 * shown, no item that came shows it, or its name cannot be kept). For a caller that has no room for the notes
 * themselves (a paste) and says the number.
 */
export function notArrivedWhole(came: Readonly<Record<string, unknown>>, arrived: Readonly<Record<ID, Explanation>>): number {
  return Object.keys(came).filter((id) => !Object.hasOwn(arrived, id) || readExplanation(came[id]).notes.length > 0).length
}
