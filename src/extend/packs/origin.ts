import { formatCount } from '../../factory/words'
import { isMark, markWritten } from '../../model/formatMarks'
import { jsonOf } from '../../model/line'
import { NAME } from '../../name.mjs'
import { capProblems, describe, inMarks, isRecord } from '../format'
import { PACK_LIMITS } from './manifest'
import type { PackFrom } from './manifest'
import { setFilesMost } from './packIconSet'
import { BYTES_MOST, onADisk, readPackPath } from './packPath'
import { isHex, readPackAddresses, readPackSource, SOURCE_SAYS, sourceSaid } from './source'
import type { PackSource } from './source'

/**
 * The note of where a pack came from: one small JSON file that the app writes BESIDE a pack it fetched, never
 * inside it. It says the repository, the folder in it, what was asked for, the commit that was read, when, and
 * every file that was written, with its bytes and their SHA-256.
 *
 * A note can come with a workspace from somebody else, so it is read as a stranger's text:
 * - ITS BYTES ARE COUNTED BEFORE JSON'S PARSER IS HANDED IT: a text past the bound is refused unread.
 * - IT IS READ STRICTLY: a value that is not as the app writes it refuses the note, with a sentence each.
 * - ONE RULE FOR EACH PART: the repository's names and what was asked are held to the rule of an address
 *   (`readPackSource`), the folder to the rule of a folder in one (`readPackAddresses`), a file's path to the
 *   rule of what the app writes into a pack (`readPackPath`).
 * - WHAT IS SAID OF IT (`originSaid`) is made of the parts that passed: no word of the pack stands in it.
 *
 * WHERE IT LIES: `packs/.origin/<id>.json` of a workspace, one folder beside the packs. A list of packs passes
 * over a name that begins with a dot, so that folder is never a pack, and no file inside a pack is ever a note.
 *
 * A note is somebody's word. It does not prove where the files came from.
 */

/** The folder of the notes, in `packs/` of a workspace. */
export const ORIGIN_FOLDER = '.origin'
/** The name of a pack's note in that folder: the pack's id, which is its folder's name. */
export const originFile = (id: string): string => `${id}.json`

const ORIGIN_FORMAT = markWritten('origin')
const ORIGIN_VERSION = 1

export const ORIGIN_LIMITS = {
  /** Rows of files beside those of an icon set: the small file, a pack's pictures, its shapes and a picture for each shape. */
  rows: 1 + PACK_LIMITS.icons + 2 * PACK_LIMITS.shapes,
  /** Bytes of the note. */
  bytes: 400_000,
} as const

/** The digits of a commit's name: 40, or 64 in a repository that counts by SHA-256. */
const COMMIT_DIGITS = [40, 64]
const SHA256_DIGITS = 64
/** A time as `Date.prototype.toISOString` writes one. */
const TIME_LIKE = '2026-12-06T08:00:00.000Z'

export interface OriginFile {
  /** Its path inside the pack's folder. */
  path: string
  bytes: number
  /** The SHA-256 of its bytes: 64 hexadecimal digits in lower case. */
  sha256: string
}

export interface PackOrigin {
  /** The repository, and what was asked for after "@". */
  from: PackSource
  /** The folder of the repository that the address named, its names with a slash between them; the empty text where it named the repository alone. */
  folder: string
  /** The commit that was read, by all its digits in lower case. */
  commit: string
  /** When it was read, as `Date.prototype.toISOString` writes a time. */
  at: string
  files: OriginFile[]
}

export type OriginRead = { ok: true; origin: PackOrigin } | { ok: false; faults: string[] }

type Raw = Record<string, unknown>

/** A value a note gives under a name of its own: never one that every object has. */
function own(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined
}

/**
 * Whether a text is `most` bytes of UTF-8 at the most. Its length is asked first, since a text of more units
 * has more bytes; one within it is walked once, and no further than the bound.
 */
function withinBytes(text: string, most: number): boolean {
  if (text.length > most) return false
  let bytes = 0
  for (let at = 0; at < text.length && bytes <= most; at += 1) {
    const unit = text.charCodeAt(at)
    const next = unit >= 0xd800 && unit <= 0xdbff ? text.charCodeAt(at + 1) : 0
    if (next >= 0xdc00 && next <= 0xdfff) {
      bytes += 4
      at += 1
    } else bytes += unit < 0x80 ? 1 : unit < 0x800 ? 2 : 3
  }
  return bytes <= most
}

/** Hexadecimal digits in lower case, as many as one of `lengths`: the length is asked before a digit is. */
function isDigits(value: unknown, lengths: readonly number[]): value is string {
  return typeof value === 'string' && lengths.includes(value.length) && isHex(value) && value === value.toLowerCase()
}

/** A time in the one form the app writes: the same text when it is read and written again. */
function isTime(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== TIME_LIKE.length) return false
  const time = Date.parse(value)
  return !Number.isNaN(time) && new Date(time).toISOString() === value
}

function commitOf(raw: Raw, faults: string[]): string | null {
  const commit = own(raw, 'commit')
  if (isDigits(commit, COMMIT_DIGITS)) return commit
  faults.push(`"commit" must be a commit's ${COMMIT_DIGITS.join(' or ')} hexadecimal digits in lower case; it is ${describe(commit)}.`)
  return null
}

function timeOf(raw: Raw, faults: string[]): string | null {
  const at = own(raw, 'at')
  if (isTime(at)) return at
  faults.push(`"at" must be a time written like ${TIME_LIKE}; it is ${describe(at)}.`)
  return null
}

/** The repository a note names, where its three parts read as an address and are written as the app writes them. */
function sourceOf(raw: Raw, faults: string[]): PackSource | null {
  const [host, owner, repo, asked] = ['host', 'owner', 'repo', 'asked'].map((key) => own(raw, key))
  if (host !== 'github.com') faults.push(`"host" must be "github.com"; it is ${describe(host)}.`)
  if (typeof owner !== 'string' || typeof repo !== 'string' || (asked !== null && typeof asked !== 'string')) {
    faults.push('"owner" and "repo" must be texts, and "asked" a text or null.')
    return null
  }
  const source = readPackSource(`${owner}/${repo}${asked === null ? '' : `@${asked}`}`)
  if ('refused' in source) faults.push(`"owner", "repo" and "asked" must name a repository on GitHub. ${SOURCE_SAYS[source.refused]}`)
  else if (source.owner !== owner || source.repo !== repo || source.ref !== asked) faults.push('"owner", "repo" and "asked" must be written as the app writes them: the two names alone, and a commit\'s digits in lower case.')
  else return source
  return null
}

/** A folder of a repository as an address names it; the repository alone for its top, which is the empty text. */
function addressNamed({ owner, repo }: Pick<PackFrom, 'owner' | 'repo'>, folder: string): string {
  return `${owner}/${repo}${folder === '' ? '' : `/${folder}`}`
}

/** The folder a note names, where an address of this repository could name it and writes it the same; the empty text where the pack came from the top of the repository. */
function folderOf(raw: Raw, source: PackSource, faults: string[]): string | null {
  const folder = own(raw, 'folder')
  const read = typeof folder === 'string' ? readPackAddresses([addressNamed(source, folder)]) : null
  if (read && !('refused' in read) && read.folders.length <= 1 && (read.folders[0] ?? '') === folder) return folder
  faults.push(`"folder" must be a folder of the repository, written as an address names one; it is ${describe(folder)}.`)
  return null
}

/** A row of the note's files, or the sentence that says why it is none. `seen` holds the rows before it, as a disk would hold them. */
function fileOf(row: unknown, seen: Set<string>): OriginFile | string {
  if (!isRecord(row)) return `A row of "files" must be like { "path": "icons/crate.svg", "bytes": 440, "sha256": … }; it is ${describe(row)}.`
  const [path, bytes, sha256] = ['path', 'bytes', 'sha256'].map((key) => own(row, key))
  const file = typeof path === 'string' ? readPackPath(path) : null
  if (typeof path !== 'string' || !file || 'left' in file || file.as !== path) return `A row of "files" names ${describe(path)}: that is no file the app writes into a pack.`
  if (seen.has(onADisk(path))) return `Two rows of "files" name ${describe(path)}, or a name that a disk holds as the same file.`
  seen.add(onADisk(path))
  const most = BYTES_MOST[file.kind]
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 0 || bytes > most) return `"bytes" of ${describe(path)} must be a whole number from 0 to ${formatCount(most)}; it is ${describe(bytes)}.`
  if (!isDigits(sha256, [SHA256_DIGITS])) return `"sha256" of ${describe(path)} must be ${SHA256_DIGITS} hexadecimal digits in lower case; it is ${describe(sha256)}.`
  return { path, bytes, sha256 }
}

/** The rows of a note's files; none of them is read where there are more than a pack has, with the files of an icon set. */
function filesOf(rows: unknown, faults: string[]): OriginFile[] {
  if (!Array.isArray(rows)) {
    faults.push(`"files" must be a list of the files that were written; it is ${describe(rows)}.`)
    return []
  }
  const most = ORIGIN_LIMITS.rows + setFilesMost()
  if (rows.length > most) {
    faults.push(`"files" has ${formatCount(rows.length)} rows; a pack is ${formatCount(most)} files at the most.`)
    return []
  }
  const seen = new Set<string>()
  const files: OriginFile[] = []
  for (const row of rows) {
    const file = fileOf(row, seen)
    if (typeof file === 'string') faults.push(file)
    else files.push(file)
  }
  return files
}

/** Where a note says its pack came from: the repository, the folder, the commit and the time, each by its rule. Null where one of them said a fault. */
function whereOf(raw: Raw, faults: string[]): Omit<PackOrigin, 'files'> | null {
  const before = faults.length
  const from = sourceOf(raw, faults)
  const folder = from && folderOf(raw, from, faults)
  const commit = commitOf(raw, faults)
  const at = timeOf(raw, faults)
  return from && folder !== null && commit && at && faults.length === before ? { from, folder, commit, at } : null
}

function refused(fault: string): OriginRead {
  return { ok: false, faults: [fault] }
}

/** Reads the text of a note. A note with a fault says each in a sentence, twelve of them at the most, and nothing of it is taken. */
export function readOrigin(text: string): OriginRead {
  if (!withinBytes(text, ORIGIN_LIMITS.bytes)) return refused(`The note of where a pack came from is more than ${formatCount(ORIGIN_LIMITS.bytes)} bytes, so it was not read.`)
  let raw: unknown
  try {
    raw = jsonOf(text)
  } catch {
    return refused('The note of where a pack came from is not JSON, so it was not read.')
  }
  if (!isRecord(raw)) return refused(`The note of where a pack came from must be one JSON object; it is ${describe(raw)}.`)
  const format = own(raw, 'format')
  if (!isMark('origin', format)) return refused(`This is not a note of where a pack came from: "format" must be "${ORIGIN_FORMAT}"; it is ${describe(format)}.`)
  const version = own(raw, 'version')
  if (typeof version === 'number' && Number.isInteger(version) && version > ORIGIN_VERSION) {
    return refused(`This note is version ${version}; this app reads version ${ORIGIN_VERSION}. Update ${NAME.display} to read it.`)
  }

  const faults: string[] = []
  if (version !== ORIGIN_VERSION) faults.push(`"version" must be ${ORIGIN_VERSION}; it is ${describe(version)}.`)
  const where = whereOf(raw, faults)
  const files = filesOf(own(raw, 'files'), faults)
  if (!where || faults.length > 0) return { ok: false, faults: capProblems(faults) }
  return { ok: true, origin: { ...where, files } }
}

/**
 * The text of a note, a row of files a line. Null where the reader would not take it back: a note is never
 * written that the app itself refuses, whether for a value that is not as it writes one or for its bytes.
 */
export function writeOrigin(origin: PackOrigin): string | null {
  const head = JSON.stringify({ format: ORIGIN_FORMAT, version: ORIGIN_VERSION, ...partsOf(origin) }, null, 2)
  const rows = origin.files.map(({ path, bytes, sha256 }) => `\n    ${JSON.stringify({ path, bytes, sha256 })}`)
  const text = `${head.slice(0, -'\n}'.length)},\n  "files": [${rows.join(',')}${rows.length > 0 ? '\n  ' : ''}]\n}\n`
  return readOrigin(text).ok ? text : null
}

/** Where a note says its pack came from, under the names that the note writes: what a pack's row answers as `from`. */
export function partsOf({ from, folder, commit, at }: Omit<PackOrigin, 'files'>): PackFrom {
  return { host: from.host, owner: from.owner, repo: from.repo, folder, asked: from.ref, commit, at }
}

/**
 * What a pack's row answers as `from`, read from a value of no known form: each of the seven parts is held to
 * the rule that the reader of a note holds it to. Null where one of them fails, so nothing of such a value is said.
 */
export function readPackFrom(value: unknown): PackFrom | null {
  const where = isRecord(value) ? whereOf(value, []) : null
  return where && partsOf(where)
}

const FROM = 'From'

/** The end of both lines: the commit by its first digits and the day it was read. */
function commitAndDay({ commit, at }: PackFrom): string {
  return `, commit ${commit.slice(0, 7)}, installed on ${at.slice(0, 10)}.`
}

/** Where a pack came from, in one line of the app's own words: the repository, the folder where one was named, the commit by its first digits and the day. */
export function originSaid(from: PackFrom): string {
  const { host, owner, repo, folder } = from
  return `${FROM} ${sourceSaid({ host, owner, repo, ref: null, refIs: 'none' })}${folder === '' ? '' : `, folder ${inMarks(folder)}`}${commitAndDay(from)}`
}

/** The same line for a page, in three: the app's word, what stands in a chip, and the app's words after it. */
export interface OriginLine {
  word: string
  /** The repository and the folder as an address names them, so typed again it reads as the same; the repository alone where the pack came from its top. */
  chip: string
  after: string
}

export function originLine(from: PackFrom): OriginLine {
  return { word: FROM, chip: addressNamed(from, from.folder), after: commitAndDay(from) }
}

/**
 * The address to write again for a pack that came from GitHub: the text of the chip, then "@" and what was asked
 * for where the note says one. The commit that was read is no part of it. Null where the reader of an install's
 * addresses would not read that text back as the same repository, the same one folder and the same thing asked:
 * the longest chip with a branch after it is past the bound of an address. Null too where a commit's digits are
 * what was asked for: written again, that address brings the same commit.
 */
export function addressAgain(from: PackFrom): string | null {
  const address = `${addressNamed(from, from.folder)}${from.asked === null ? '' : `@${from.asked}`}`
  const read = readPackAddresses([address])
  if ('refused' in read || read.refIs === 'commit') return null
  const same = read.owner === from.owner && read.repo === from.repo && (read.folders[0] ?? '') === from.folder && read.ref === from.asked
  return same ? address : null
}
