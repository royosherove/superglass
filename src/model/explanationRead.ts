import { cleanerOf, cutTo } from './line'
import type { Explanation, ExplanationBlock, ExplanationRun, ID } from './types'
import { isEmbeddedImage } from './validate'

/**
 * How an explanation is read from outside: a file, an operation, the clipboard, the dialog. Pure: the one
 * reader of what comes from outside (`readExplanation`) with its limits, the one rule of a link (`linkOf`)
 * and the one rule of a picture (`pictureOf`). What an explanation is in a document, which items show it and
 * how long it lives is `explanation.ts`.
 *
 * Nothing here keeps what it was handed: every block and run is a fresh object of the known fields, in the
 * order a file writes them.
 */

export const EXPLAIN_LIMITS = {
  /** Blocks in one explanation. */
  blocks: 40,
  /** Characters of words in one explanation, every run of every block together. */
  text: 4_000,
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

/** Words cut to `max` characters. */
function cutWords(words: string, max: number): string {
  const cut = cutTo(words, max)
  // Never half of a pair at the end: it would be drawn as a broken character.
  const last = cut.charCodeAt(cut.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut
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

/** A `mailto:` is its one mailbox alone: no query rides behind it (a hidden "bcc" or "body"), and a broken escape is no address. */
function mailbox(url: URL): Link | null {
  const address = url.pathname
  if (!MAILBOX.test(address)) return null
  decodeURIComponent(address)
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

/**
 * A picture an explanation may hold, or null. It never throws. The app's rule for an embedded picture
 * (`isEmbeddedImage`), and narrower: one of four kinds named plainly, whose first bytes are that kind's, and no
 * longer than the bound. Never an address of any server (https, http, a path of this one, "//", "file:"):
 * nothing is asked of anybody when a card shows.
 */
export function pictureOf(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > EXPLAIN_LIMITS.picture) return null
  const named = PICTURE_HEADER.exec(value)
  if (!named || !PICTURE_KINDS[named[1]].test(value.slice(named[0].length, named[0].length + KIND_SAID_IN))) return null
  return isEmbeddedImage(value) ? value : null
}

/** The button of the dialog that adds a picture: said here, where the marks' reader can name it in a sentence of its own. */
export const ADD_PICTURE = 'Add a picture'
/** What is said where an explanation is given more pictures than it may hold: by the reader, and by the dialog, which lays no line for a picture that would not be kept. */
export const PICTURES_AT_MOST = `An explanation has ${EXPLAIN_LIMITS.pictures} pictures at most: the rest were left out.`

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
export type UnknownOn = 'an explanation' | 'a block of an explanation' | 'a run of an explanation'

export interface ReadExplanation {
  /** What can be shown: fresh blocks of known fields. Empty when nothing can: then there is no explanation. */
  blocks: ExplanationBlock[]
  /** One sentence for each thing that was left out or read another way than it was written. */
  notes: string[]
  /** The properties this app does not know, which were left out: what carried one, and its name. Each pair once. */
  unknown: Array<{ on: UnknownOn; key: string }>
}

const RUN_FIELDS = ['text', 'strong', 'em', 'code', 'link']
const MARKS = ['strong', 'em', 'code'] as const
const notRead = (): ReadExplanation => ({ blocks: [], notes: ['An explanation is a list of blocks.'], unknown: [] })

/**
 * Reads an explanation as a file, an operation, the clipboard or the dialog hands it over: a list of blocks,
 * or an object with `blocks`. THE ONE READER. It never throws, whatever it is handed. Nothing of what came is
 * kept as it came, and nothing is left out without a note: a file keeps what is left (the validator repairs
 * and says so), an operation refuses with the first note.
 *
 * Where runs are expected, a bare string is one run and one run alone is a list of one, so the JSON an agent
 * writes first is read (`"items": ["one", "two"]`, `"runs": "words"`).
 */
export function readExplanation(raw: unknown): ReadExplanation {
  try {
    return read(raw)
  } catch {
    // Only reachable with what never was JSON (a getter that throws, a revoked proxy).
    return notRead()
  }
}

function read(raw: unknown): ReadExplanation {
  const list = Array.isArray(raw) ? raw : isRecord(raw) ? own(raw, 'blocks') : undefined
  if (!Array.isArray(list)) return notRead()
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
    for (const key of Object.keys(entry)) {
      if (known.includes(key) || unknown.length >= EXPLAIN_LIMITS.notes || unknown.some((one) => one.on === on && one.key === key)) continue
      unknown.push({ on, key })
    }
  }
  let left: number = EXPLAIN_LIMITS.text
  let picturesLeft: number = EXPLAIN_LIMITS.pictures
  const TOO_LONG = `An explanation has ${EXPLAIN_LIMITS.text.toLocaleString('en-US')} characters at most: the rest was left out.`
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
    unknownFields(entry, RUN_FIELDS, 'a run of an explanation')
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
    if (entries.length > EXPLAIN_LIMITS.runs) note(`${where} has more than ${EXPLAIN_LIMITS.runs} runs: the rest was left out.`)
    const runs = entries.slice(0, EXPLAIN_LIMITS.runs).flatMap((entry) => runOf(entry, where, lines) ?? [])
    if (runs.length > 0) return runs
    // Past the bound of characters every block is empty: that was said once.
    if (left > 0) note(`${where} has no words: it was left out.`)
    return null
  }

  /** What a picture shows, in a person's words: one line, with its own bound. Said in anything but text, it is not said. */
  const altOf = (said: unknown, where: string): string => {
    if (typeof said !== 'string') {
      if (said !== undefined) note(`${where} does not say what the picture shows in words: it is kept without them.`)
      return ''
    }
    if (said.search(UNSEEN) !== -1) noteOnce(UNSEEN_READ)
    return cutWords(wordsOf(said), EXPLAIN_LIMITS.alt).trim()
  }

  /**
   * A picture. One whose `src` is no picture an explanation may hold is left out; one with no `src` at all is a
   * picture that is not there, and keeps its place (the browser's copy of a large drawing is written so).
   */
  const pictureBlock = (entry: Raw, where: string): ExplanationBlock | null => {
    unknownFields(entry, ['block', 'src', 'alt'], 'a block of an explanation')
    const written = own(entry, 'src')
    const src = written === undefined ? undefined : pictureOf(written)
    if (src === null) {
      note(`${where} is not an embedded picture (a PNG, JPEG, GIF or WebP of ${EXPLAIN_LIMITS.picture.toLocaleString('en-US')} characters at most): it was left out.`)
      return null
    }
    if (picturesLeft === 0) {
      noteOnce(PICTURES_AT_MOST)
      return null
    }
    picturesLeft -= 1
    const alt = altOf(own(entry, 'alt'), where)
    return src === undefined ? { block: 'picture', alt } : { block: 'picture', src, alt }
  }

  const blockOf = (entry: unknown, where: string): ExplanationBlock | null => {
    if (!isRecord(entry)) {
      note(`${where} is no block: a block is { "block": "text", "runs": [{ "text": "words" }] }. It was left out.`)
      return null
    }
    const kind = own(entry, 'block')
    if (kind === 'text' || kind === 'heading') {
      unknownFields(entry, ['block', 'runs'], 'a block of an explanation')
      const runs = runsOf(own(entry, 'runs'), where, kind === 'text')
      return runs ? { block: kind, runs } : null
    }
    if (kind === 'list') {
      unknownFields(entry, ['block', 'ordered', 'items'], 'a block of an explanation')
      const written = own(entry, 'items')
      if (!Array.isArray(written)) {
        note(`${where} has no items: a list's words are "items", a list of lists of runs. It was left out.`)
        return null
      }
      if (written.length > EXPLAIN_LIMITS.items) note(`${where} has more than ${EXPLAIN_LIMITS.items} items: the rest was left out.`)
      const items = written
        .slice(0, EXPLAIN_LIMITS.items)
        .flatMap((item, n) => {
          const runs = runsOf(item, `${where}, item ${n + 1}`)
          return runs ? [runs] : []
        })
      return items.length > 0 ? { block: 'list', ordered: own(entry, 'ordered') === true, items } : null
    }
    if (kind === 'picture') return pictureBlock(entry, where)
    note(`${where} is of a kind this app does not know: it was left out.`)
    return null
  }

  if (isRecord(raw)) unknownFields(raw, ['id', 'blocks'], 'an explanation')
  if (list.length > EXPLAIN_LIMITS.blocks) note(`An explanation has ${EXPLAIN_LIMITS.blocks} blocks at most: the rest was left out.`)
  const blocks = list.slice(0, EXPLAIN_LIMITS.blocks).flatMap((entry, i) => blockOf(entry, `Block ${i + 1}`) ?? [])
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
