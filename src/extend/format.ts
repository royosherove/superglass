import { fileEndWritten } from '../model/fileEnds'
import { isMark, markWritten } from '../model/formatMarks'
import { cutTo } from '../model/line'
import { NAME } from '../name.mjs'
import { isExtensionId } from './id'
import { kindOf, kinds, workAtHand } from './kinds'
import type { KindRow } from './kinds'

/**
 * An extension, and the one door every extension comes through.
 *
 * An extension is one small file of DATA that the app reads and interprets: a view that is described, a set of
 * pictures. No code of an extension ever runs. What a kind's content may hold is that kind's contract
 * (`./kinds.ts`); what every extension has, whatever its kind, is read here.
 *
 *     { "format": "superglass-extension", "version": 1,
 *       "id": "x-costs", "kind": "view", "contract": 1,
 *       "name": "Costs", "about": "What each shape costs in a run.",
 *       "by": "agent", "made": "2026-11-24T07:10:00Z", "changed": "2026-11-24T07:10:00Z",
 *       "accepted": false, "on": true,
 *       "content": { ... what the kind's contract says ... } }
 *
 * `parseExtension` trusts nothing, in the manner of `parseDocument` and `parseArtwork`: the input is made plain
 * data first, values are read as own properties, one known field at a time, and copied into fresh objects; the
 * kind reads the content the same way. It never repairs: an extension is taken as it was written or not at all,
 * and every fault is a sentence that names the field and says what is allowed.
 *
 * Pure: no React, no DOM. The tab, the server and the command line share it.
 */

export const EXTENSION_FORMAT = markWritten('extension')
export const EXTENSION_VERSION = 1
/** The ending that a new extension's file gets. Its name is the checked id and this ending. */
export const EXTENSION_SUFFIX = fileEndWritten('extension')

export { isExtensionId }

export const EXTENSION_LIMITS = {
  /** Extensions in one workspace. */
  extensions: 40,
  /** Ids that were taken out and are kept to be put back: the ones that went last. */
  takenOut: 10,
  /** A name is a tab's word and a row of a chooser. */
  name: 24,
  /** One sentence. */
  about: 120,
  /** How long an extension may be (`sizeOf`), by its kind; a kind that is not named here has `other`. */
  text: { view: 20_000, icons: 600_000 } as Readonly<Record<string, number>>,
  other: 20_000,
  /** Faults said of one extension; after them "and {n} more.". */
  problems: 12,
  /** What a kind asked to be kept for good (`Extension.remembered`), in characters of JSON. */
  remembered: 20_000,
} as const

/** The most characters an extension of this kind may be (`sizeOf`). */
function mostText(kind: string): number {
  return Object.hasOwn(EXTENSION_LIMITS.text, kind) ? EXTENSION_LIMITS.text[kind] : EXTENSION_LIMITS.other
}

const LARGEST = Math.max(EXTENSION_LIMITS.other, ...Object.values(EXTENSION_LIMITS.text))
/**
 * The most characters of text the door reads at all: four times the largest extension, the room that the
 * indentation of a file takes. A guard before any reader, never the measure of an extension (`sizeOf`).
 */
const MOST_READ = 4 * LARGEST

/** Who made what an extension holds: an agent, a person, or the app itself for what is built in. */
export type ExtensionBy = 'agent' | 'person' | 'arch3d'

export interface Extension<C = unknown> {
  format: typeof EXTENSION_FORMAT
  version: number
  id: string
  kind: string
  /** The number of the kind's contract the content was written for. */
  contract: number
  name: string
  about: string
  /** The five stamps, and `remembered` below. Whoever keeps the extension writes them; none is ever taken from what a caller sent. */
  by: ExtensionBy
  /** When the id first came and when its content was last written: ISO times, '' until it is kept. */
  made: string
  changed: string
  /** Whether a person added it to their app. Until then it is offered and shows nowhere. */
  accepted: boolean
  on: boolean
  /**
   * What the kind asked to be kept for good, across every change and every "Put back" (`KindWork.remembers`):
   * plain data that only the kind reads. A stamp like the five above: the shelf writes it, it is never taken
   * from what a caller sent, and it is no part of an extension's size. Absent where the kind asked for nothing.
   */
  remembered?: unknown
  /** What the kind's check made of the content: fresh objects, nothing of the input. */
  content: C
}

export type ParsedExtension =
  | { ok: true; extension: Extension; notes: string[] }
  /** `tooLong`: it was refused by its length, which a route answers with another status than a fault. */
  | { ok: false; problems: string[]; tooLong?: true }

export interface ParseOptions {
  /**
   * True for a file the app kept itself (the workspace's folder, the tab's own shelf): its stamps are read, and a
   * stamp that is missing or wrong is a fault. False, the default, for anything a caller sends: the stamps in it
   * are passed over without a word and the answer carries the plain ones (`by: 'person'`, no times, not
   * accepted, on), for whoever keeps it to write over.
   */
  kept?: boolean
}

type Raw = Record<string, unknown>

/** What an extension says of itself; the five stamps are what its keeper says of it. */
export const SAID = ['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'content'] as const
const KNOWN: readonly string[] = [...SAID, 'by', 'made', 'changed', 'accepted', 'on', 'remembered']
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
/**
 * What one line of plain words does not hold: a control character (a line break, an escape, the next-line of
 * the second block of controls), the two separators that break a line, and the marks that are not seen and
 * change how a line reads: a zero-width space, a byte-order mark and the marks that turn the direction of text.
 * The two joiners (U+200C, U+200D) are let through: words of Persian and Hindi and many emoji are written with
 * them.
 */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a name and a sentence must not hold
const BREAKS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/

/** True where a text is not one line of plain words (`BREAKS`): a name, an about, and whatever a kind shows as one line. */
export function breaksALine(text: string): boolean {
  return BREAKS.test(text)
}

export function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function own(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined
}

/** What a value is, in a word or two, for a sentence. */
export function describe(value: unknown): string {
  if (value === undefined) return 'not there'
  if (value === null) return 'empty (null)'
  if (Array.isArray(value)) return 'a list'
  if (typeof value === 'object') return 'an object'
  if (typeof value === 'string') return inMarks(value.length > 40 ? `${cutTo(value, 40)}…` : value)
  return String(value)
}

/**
 * A stranger's words, whole, in quotation marks that they cannot close: a mark of quotation inside becomes an
 * apostrophe, so that the words cannot leave their marks and go on as a sentence of the app's, and a mark that
 * breaks a line becomes a blank.
 */
export function inMarks(words: string): string {
  return `"${words.replace(MARKS, "'")}"`.replace(BREAKS_ALL, ' ')
}
const BREAKS_ALL = new RegExp(BREAKS.source, 'g')
/**
 * Every run of marks that could close a quotation to the eye: the straight, the typographic, the low and the
 * heavy double marks, the angle marks, the primes and the fullwidth marks, and apostrophes, backticks and single
 * marks, two of which side by side read as one double mark. A letter that only looks like one stays as it is:
 * the apostrophe of a name, the marks of Armenian and Hebrew, the corners of Chinese and Japanese.
 */
const MARKS = /["'`\u00ab\u00bb\u2018-\u201f\u2032-\u2037\u2039\u203a\u2057\u275b-\u2760\u276e\u276f\u2e42\u301d-\u301f\uff02\uff07\u{1f676}-\u{1f678}]+/gu

const number = (n: number): string => n.toLocaleString('en-US')

/** The line that stands, at the end of the faults the door lists, for the ones it leaves out. */
const moreSaid = (more: number): string => `and ${more} more.`
const MORE_SAID = /^and (\d+) more\.$/

/** The first `EXTENSION_LIMITS.problems` faults, and how many more there were. */
export function capProblems(problems: readonly string[]): string[] {
  const most = EXTENSION_LIMITS.problems
  if (problems.length <= most) return [...problems]
  return [...problems.slice(0, most), moreSaid(problems.length - most)]
}

/** How many faults the door found, of a list it answered: its last line may stand for the ones it left out. */
export function faultsIn(problems: readonly string[]): number {
  const more = MORE_SAID.exec(problems.at(-1) ?? '')
  return more ? problems.length - 1 + Number(more[1]) : problems.length
}

function refused(...problems: string[]): ParsedExtension {
  return { ok: false, problems: capProblems(problems) }
}

function refusedByLength(...problems: string[]): ParsedExtension {
  return { ok: false, problems: capProblems(problems), tooLong: true }
}

/**
 * What a text says as JSON, as the door reads every text: a byte order mark in front is no part of it, and a
 * text longer than the door reads is not parsed. Whoever asks a kept file what it says without the door reads
 * its text through this too, so that one text is one thing to both.
 */
export function textAsJson(text: string): { value: unknown } | { problem: string; tooLong?: true } {
  // A file saved with a byte order mark is the same file.
  const said = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const unread = tooLongToRead(said.length)
  if (unread) return { problem: unread, tooLong: true }
  try {
    return { value: JSON.parse(said) as unknown }
  } catch {
    return { problem: 'This is not an extension: the text is not JSON.' }
  }
}

/**
 * Makes plain data of whatever came: a text is read as JSON, anything else is written as JSON and read back, so
 * that what is looked at afterwards holds no getter, no class and nothing shared with the caller.
 */
function plain(input: unknown): { value: unknown } | { problem: string; tooLong?: true } {
  if (typeof input === 'string') return textAsJson(input)
  let text: string | undefined
  try {
    text = JSON.stringify(input)
  } catch {
    text = undefined
  }
  return text === undefined ? { problem: 'This is not an extension: it is not plain data that can be written as JSON.' } : textAsJson(text)
}

/**
 * The sentence for a text, or a file of so many bytes, that is longer than the door reads at all; null for one
 * it reads. The bounds it names are those of the kinds this app reads, as every sentence of what can be had is.
 */
export function tooLongToRead(length: number, unit: 'characters' | 'bytes' = 'characters'): string | null {
  if (length <= MOST_READ) return null
  const bounds = kinds().map((row) => `${row.name.toLowerCase()} ${number(mostText(row.id))}`)
  return `This is ${number(length)} ${unit} long, more than this app reads.${bounds.length > 0 ? ` The most an extension may be, in characters: ${bounds.join(', ')}.` : ''}`
}

/**
 * How long an extension is: the characters of what it says, written as JSON on one line. The five stamps and the
 * indentation of a file are no part of it, so one extension has one size however it was written down and
 * whoever keeps it.
 */
function sizeOf(said: Record<(typeof SAID)[number], unknown>): number {
  const { format, version, id, kind, contract, name, about, content } = said
  return JSON.stringify({ format, version, id, kind, contract, name, about, content }).length
}

/** Whether a kind's answer to "what is to be kept for good" may be kept: within its bound, as JSON. */
export function fitsRemembered(value: unknown): boolean {
  let text: string | undefined
  try {
    text = JSON.stringify(value)
  } catch {
    text = undefined
  }
  return text !== undefined && text.length <= EXTENSION_LIMITS.remembered
}

function tooLong(row: KindRow, size: number): string | null {
  const most = mostText(row.id)
  return size > most ? `This ${row.name.toLowerCase()} is ${number(size)} characters long; ${number(most)} is the most one may be.` : null
}

/** One line of plain words, 1 to `most` characters. Answers the text, or says in `problems` what is allowed. */
function line(raw: Raw, key: 'name' | 'about', most: number, what: string, problems: string[]): string {
  const value = own(raw, key)
  if (typeof value !== 'string') {
    problems.push(`"${key}" must be ${what}, a text of 1 to ${most} characters; it is ${describe(value)}.`)
    return ''
  }
  const text = value.trim()
  if (text.length === 0 || text.length > most) {
    problems.push(`"${key}" must be ${what}, a text of 1 to ${most} characters; it has ${number(text.length)}.`)
    return ''
  }
  if (breaksALine(text)) {
    problems.push(`"${key}" must be on one line, with no line break and no control character.`)
    return ''
  }
  if (/[<>]/.test(text)) {
    problems.push(`"${key}" must be plain words, with no "<" and no ">": it is shown as text, never as markup.`)
    return ''
  }
  return text
}

/** The kinds this app reads, for a sentence: "view" or "view, icons". */
function kindsSaid(): string {
  const ids = kinds().map((row) => row.id)
  return ids.length > 0 ? ids.join(', ') : 'none'
}

/**
 * The kind an extension names, read without judging anything else, or null. For whoever must load a kind's work
 * before the door can be asked (`checkExtension` in `./client.ts`).
 */
export function kindNamed(input: unknown): string | null {
  const read = plain(input)
  if ('problem' in read || !isRecord(read.value)) return null
  const kind = own(read.value, 'kind')
  return typeof kind === 'string' ? kind : null
}

/**
 * Reads one extension. `input` is its text or a value already read from JSON.
 *
 * Needs the kind's work at hand (`workAtHand`): the server and the command line register a kind with its work;
 * the tab loads it late and asks through `checkExtension`, which waits for it first.
 */
export function parseExtension(input: unknown, options: ParseOptions = {}): ParsedExtension {
  const read = plain(input)
  if ('problem' in read) return read.tooLong ? refusedByLength(read.problem) : refused(read.problem)
  const raw = read.value
  if (!isRecord(raw)) return refused(`An extension is one JSON object; this is ${describe(raw)}.`)

  const format = own(raw, 'format')
  if (!isMark('extension', format)) {
    return refused(`This is not ${NAME.withArticle} extension: "format" must be "${EXTENSION_FORMAT}"; it is ${describe(format)}.`)
  }
  const version = own(raw, 'version')
  if (typeof version === 'number' && Number.isInteger(version) && version > EXTENSION_VERSION) {
    return refused(`This extension is version ${version} of the file; this app reads version ${EXTENSION_VERSION}. Update ${NAME.display} to add it.`)
  }

  const problems: string[] = []
  const notes: string[] = []
  if (version !== EXTENSION_VERSION) problems.push(`"version" must be ${EXTENSION_VERSION}; it is ${describe(version)}.`)

  const id = own(raw, 'id')
  if (!isExtensionId(id)) {
    problems.push(
      `"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is ${describe(id)}.`,
    )
  }

  const kind = own(raw, 'kind')
  const row: KindRow | undefined = typeof kind === 'string' ? kindOf(kind) : undefined
  if (!row) problems.push(`"kind" must be a kind this app reads (${kindsSaid()}); it is ${describe(kind)}.`)

  const contract = own(raw, 'contract')
  if (typeof contract !== 'number' || !Number.isInteger(contract) || contract < 1) {
    problems.push(`"contract" must be the number of the kind's contract the content was written for (1${row && row.contract > 1 ? ` to ${row.contract}` : ''}); it is ${describe(contract)}.`)
  } else if (row && contract > row.contract) {
    problems.push(`${isExtensionId(id) ? `"${id}"` : 'This extension'} was written for contract ${contract} of ${row.plural.toLowerCase()}; this app reads contract ${row.contract}.`)
  }

  const name = line(raw, 'name', EXTENSION_LIMITS.name, 'its name', problems)
  const about = line(raw, 'about', EXTENSION_LIMITS.about, 'one sentence that says what it is', problems)

  let by: ExtensionBy = 'person'
  let made = ''
  let changed = ''
  let accepted = false
  let on = true
  let remembered: unknown
  if (options.kept) {
    const keptBy = own(raw, 'by')
    if (keptBy === 'agent' || keptBy === 'person') by = keptBy
    else problems.push(`"by" must be "agent" or "person"; it is ${describe(keptBy)}.`)
    const times: string[] = []
    for (const key of ['made', 'changed'] as const) {
      const value = own(raw, key)
      if (typeof value === 'string' && STAMP.test(value) && !Number.isNaN(Date.parse(value))) times.push(value)
      else problems.push(`"${key}" must be a time like "2026-11-24T07:10:00Z"; it is ${describe(value)}.`)
    }
    if (times.length === 2) [made, changed] = times
    for (const key of ['accepted', 'on'] as const) {
      const value = own(raw, key)
      if (typeof value !== 'boolean') problems.push(`"${key}" must be true or false; it is ${describe(value)}.`)
      else if (key === 'accepted') accepted = value
      else on = value
    }
    const kept = own(raw, 'remembered')
    if (kept !== undefined && !fitsRemembered(kept)) {
      problems.push(`"remembered" is what the kind asked to be kept for good, ${number(EXTENSION_LIMITS.remembered)} characters of JSON at the most; it has ${number(JSON.stringify(kept).length)}.`)
    } else remembered = kept
  }

  for (const key of Object.keys(raw)) {
    if (!KNOWN.includes(key)) notes.push(`Ignored the unknown property ${describe(key)}.`)
  }

  // The content is the kind's to read, and only when what came is no longer than the kind allows: something
  // that is too long is refused by its length, not by whatever a reader would make of it.
  let content: unknown = null
  let byLength = false
  if (row) {
    const raws = own(raw, 'content')
    const long = tooLong(row, sizeOf({ format, version, id, kind, contract, name: own(raw, 'name'), about: own(raw, 'about'), content: raws }))
    if (long) {
      problems.push(long)
      byLength = true
    } else if (!isRecord(raws)) {
      problems.push(`"content" must be an object with what the contract of ${row.plural.toLowerCase()} says; it is ${describe(raws)}.`)
    } else {
      const work = workAtHand(row.id)
      if (!work) {
        problems.push(`This app has not loaded what reads ${row.plural.toLowerCase()}. Ask again in a moment.`)
      } else {
        const before = problems.length
        content = work.check(raws, problems)
        if (content === null && problems.length === before) problems.push(`"content" is not what the contract of ${row.plural.toLowerCase()} says.`)
      }
    }
  }

  if (problems.length > 0 || !row || !isExtensionId(id) || typeof contract !== 'number') return byLength ? refusedByLength(...problems) : refused(...problems)
  const stamps = { by, made, changed, accepted, on, ...(remembered === undefined ? {} : { remembered }) }
  const extension: Extension = { format: EXTENSION_FORMAT, version: EXTENSION_VERSION, id, kind: row.id, contract, name, about, ...stamps, content }
  // What the kind's check made of the content is what is kept, and a check fills in what was left out: it is
  // held to the same bound, so that whatever passes here passes again when it is read back from where it is kept.
  const long = tooLong(row, sizeOf(extension))
  if (long) return refusedByLength(long)
  // As many notes as faults at the most: a file with a thousand unknown properties says so in thirteen lines.
  return { ok: true, extension, notes: capProblems(notes) }
}

/**
 * The text of an extension as it is kept: the keys in one order, two spaces, a last line break. On one line
 * where the spaces would make it longer than the door reads: what the app writes always passes its own door.
 */
export function serializeExtension(extension: Extension): string {
  const { format, version, id, kind, contract, name, about, by, made, changed, accepted, on, remembered, content } = extension
  const kept = { format, version, id, kind, contract, name, about, by, made, changed, accepted, on, ...(remembered === undefined ? {} : { remembered }), content }
  const spaced = JSON.stringify(kept, null, 2)
  return `${tooLongToRead(spaced.length + 1) ? JSON.stringify(kept) : spaced}\n`
}
