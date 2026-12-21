import { createHash, randomBytes } from 'node:crypto'
import { accessSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, opendirSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'
import { isHash } from '../src/files/sha256'
import { readLinkAddress } from '../src/model/linkAddress'
import type { LinkAddress } from '../src/model/linkAddress'
import { DocumentError, parseDocument, serializeDocument } from '../src/model/validate'
import type { DocumentErrorKind } from '../src/model/validate'
import { MOST_BYTES, validatorsOf } from './outside'
import type { Validators } from './outside'

/**
 * The copies of linked diagrams that the server keeps: the folder `.linked` of the workspace.
 *
 * For each address there are up to four files, named by the SHA-256 of the address and by nothing of the
 * address itself:
 * - `<hash>.json`, the copy: the diagram as the validator understood the download, written again by the server
 *   on one line, never the bytes that came;
 * - `<hash>.meta.json`, the small file: the host, when the copy was downloaded, the weight and the SHA-256 of the
 *   body as it came, what the host said so that it can be asked later whether the file has changed, and the
 *   SHA-256 of the copy as it is written; and the same of the two files below, where they are kept. It holds
 *   no address: an address can carry a token,
 *   and whoever reads the workspace can read this folder;
 * - `<hash>.next.json`, a changed file that a check found. It waits beside the copy until it is taken;
 * - `<hash>.previous.json`, the copy from before the last one was taken: one step back.
 *
 * A diagram is written first and the small file last. A file that the small file does not tell of is no copy,
 * and neither is one that does not read as the small file names it.
 *
 * A KEPT FILE IS NEVER TRUSTED. A workspace can come from somebody else with this folder in it. So every
 * diagram that is read here goes through the validator again, as a download does, and is answered as the
 * validator writes it; the small file is read field by field; and whether this server downloaded a file itself
 * is remembered by the running server and written nowhere, since a folder can bring any mark with it. For the
 * same reason a changed file waits, and a previous copy is kept, only where this running server put the file
 * there itself: one that came with the folder, or that an earlier run left, is as if none lay there, so that no
 * press takes a file from somebody else for the person's own.
 *
 * The folder is kept as the folder of the chats is (server/agent/kept.ts): a folder of its own and never a
 * link, for this user alone and out of git where the server made it; each file written to a temporary name and
 * then renamed; each file
 * read without following a link, to a bound. It is no part of the workspace's diagrams: its name begins with
 * a dot and no file in it ends as a diagram's does, so nothing that lists, reads or watches diagrams sees it.
 *
 * Only `forgetCopy` removes what is kept of an address for good, and only the route's word `forget` calls it.
 * `listCopies` says which copies the folder keeps, from its names and its small files alone: it opens no
 * diagram, and it writes, moves and makes nothing.
 */

/** The folder's name in the workspace. */
export const LINKED_FOLDER = '.linked'

/** How many addresses the folder keeps a copy of. */
export const MOST_ADDRESSES = 200

/** The most the whole folder may weigh, in bytes, whatever lies in it. */
export const MOST_FOLDER_BYTES = 500 * 1024 * 1024

/** How many names the folder may hold before it counts as full unread: many times what the server itself lays there. */
const MOST_NAMES = 10 * MOST_ADDRESSES

const VERSION = 1

/** The most a small file may weigh. */
const SMALL_BYTES = 4096

const SMALL_FILE = /^[0-9a-f]{64}\.meta\.json$/

/** How the files of an address end. */
const COPY = 'json'
const SMALL = 'meta.json'
const NEXT = 'next.json'
const PREVIOUS = 'previous.json'

/** A time as this server writes one: `2026-12-05T16:12:00.000Z`. */
const WRITTEN_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** What the small file says of a kept diagram. */
export interface CopyFacts extends Validators {
  /** When it was downloaded. */
  fetched: string
  /** The weight of the body as it came, in bytes. */
  bytes: number
  /** The SHA-256 of the body as it came. */
  sha256: string
}

/** What the small file says of one kept diagram: the facts, and the SHA-256 of the diagram as it is written. */
interface Kept {
  facts: CopyFacts
  written: string
}

/** What the small file says: of the copy, and of the two files that may lie beside it. */
interface Small {
  copy: Kept
  /** Of a changed file that a check found. */
  next?: Kept
  /** Of the copy from before the last one was taken. */
  previous?: Kept
}

/** A kept copy, read just now. */
export interface KeptCopy {
  facts: CopyFacts
  /** The diagram's name, as the validator read it. */
  name: string
  /** The diagram as the validator understood the kept file, written again on one line. */
  written: string
  /** The SHA-256 of the kept file as it lies in the folder: the small file names it, and the file read so just now. */
  writtenSha256: string
  /** True where this running server downloaded this very copy itself; false where it found it in the folder. */
  fetchedHere: boolean
  /** True where a changed file that a check found waits beside the copy. */
  changed: boolean
  /** True where the copy from before the last one was taken is kept. */
  previous: boolean
}

export const sha256Of = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex')

/** Where the files of an address lie: the folder, and their names without an ending. */
interface Place {
  folder: string
  hash: string
}

function placeOf(dir: string, target: LinkAddress): Place {
  const hash = sha256Of(target.address)
  if (!isHash(hash)) throw new Error('The name of a kept copy is a SHA-256 and nothing else.')
  return { folder: path.join(dir, LINKED_FOLDER), hash }
}

const nameOf = ({ hash }: Place, ending: string): string => `${hash}.${ending}`

const at = (place: Place, ending: string): string => path.join(place.folder, nameOf(place, ending))

/** Everything a small file says of one kept diagram, as one text. */
const saidOf = ({ facts, written }: Kept): string => JSON.stringify([written, facts.fetched, facts.bytes, facts.sha256, facts.etag ?? null, facts.lastModified ?? null])

/**
 * What this running server wrote into the folder itself: by the path of each diagram, what its small file said
 * of it then. A diagram was downloaded here only while it and what the small file says of it still read so.
 */
const wroteHere = new Map<string, string>()

/**
 * The previous copies that this running server moved into their place itself, when another file was taken as
 * the copy: by the path of each, what the small file said of it then. The server may have downloaded such a
 * copy or found it in the folder: it was the person's copy until they took another.
 */
const movedHere = new Map<string, string>()

/**
 * A text as a diagram: its name, and the diagram as the server writes it on one line. Else why it is none: the
 * validator's word, or `written-too-large` where it would be written longer than a linked diagram may weigh.
 * Every default is written out, so a short text can be written many times longer than it is.
 */
export function asDiagram(text: string): Pick<KeptCopy, 'name' | 'written'> | { not: DocumentErrorKind | 'written-too-large' } {
  try {
    const { doc } = parseDocument(text)
    const written = serializeDocument(doc, { compact: true })
    return Buffer.byteLength(written) > MOST_BYTES ? { not: 'written-too-large' } : { name: doc.name, written }
  } catch (error) {
    if (error instanceof DocumentError) return { not: error.kind }
    throw error
  }
}

/** What lies at a path, a link taken for itself and never followed; nothing where nothing lies there, and `unseen` where the path cannot be looked at. */
function seenAt(file: string): Stats | undefined | 'unseen' {
  try {
    return lstatSync(file, { throwIfNoEntry: false })
  } catch {
    return 'unseen'
  }
}

/** What lies at a path; nothing where nothing lies there or it cannot be looked at. */
function lookAt(file: string): Stats | undefined {
  const seen = seenAt(file)
  return seen === 'unseen' ? undefined : seen
}

/** True where the folder is there as a folder of its own: nothing is read or written through a link to another place. */
const isOwnFolder = (folder: string): boolean => lookAt(folder)?.isDirectory() === true

/** True for a plain file that bears one name: under a second name the folder would hold a file of another place. */
const isOwnFile = (seen: Stats | undefined): boolean => seen?.isFile() === true && seen.nlink <= 1

/**
 * Which folder of its own lies at a path, by its device and its inode number, both exact: two looks that
 * answer the same saw the same folder. Null where no folder lies there, a link does, or it cannot be looked at.
 */
function ownFolderAt(folder: string): string | null {
  try {
    const seen = lstatSync(folder, { bigint: true, throwIfNoEntry: false })
    return seen?.isDirectory() === true ? `${seen.dev}:${seen.ino}` : null
  } catch {
    return null
  }
}

/**
 * A whole file as text; null where it is no plain file of UTF-8 that bears one name and weighs `most` bytes at
 * the most. Never through a link (what lies outside the folder is not read), and never waiting for what is no
 * file. It is looked at first: not every system can refuse a link or a pipe at the open, and none refuses a
 * second name there.
 */
function textOf(file: string, most: number): string | null {
  if (!isOwnFile(lookAt(file))) return null
  let handle: number | null = null
  try {
    handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const stat = fstatSync(handle)
    if (!isOwnFile(stat) || stat.size > most) return null
    const buffer = Buffer.alloc(stat.size)
    if (readSync(handle, buffer, 0, buffer.length, 0) !== buffer.length) return null
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return null
  } finally {
    if (handle !== null) closeSync(handle)
  }
}

/**
 * The names of a folder, sorted, as far as `MOST_NAMES` and one more: no more of the folder is read than that.
 * Where the folder holds more, which of its names these are is the disk's choice. Throws where it cannot be read.
 */
function namesOf(folder: string): string[] {
  const opened = opendirSync(folder)
  try {
    const names: string[] = []
    for (let entry = opened.readSync(); entry !== null; entry = opened.readSync()) {
      if (names.push(entry.name) > MOST_NAMES) break
    }
    return names.sort()
  } finally {
    opened.closeSync()
  }
}

/** Makes the folder, for this user alone and out of git, where it is not there. False where it cannot be this server's. */
function folderMade(folder: string): boolean {
  try {
    if (lookAt(folder) !== undefined) return isOwnFolder(folder)
    mkdirSync(folder, { mode: 0o700 })
    writeFileSync(path.join(folder, '.gitignore'), '*\n', { mode: 0o600, flag: 'wx' })
    return true
  } catch {
    return false
  }
}

/** A name of the server's own beside a file of the folder, for as long as a step lasts. */
const temporaryFor = (folder: string, name: string): string => path.join(folder, `.${name}.${randomBytes(6).toString('hex')}.tmp`)

/** Writes a file of the folder whole: a temporary file of this user's alone, then a rename, so that no reader sees half of it. */
function lay(folder: string, name: string, text: string): void {
  const temporary = temporaryFor(folder, name)
  try {
    writeFileSync(temporary, text, { mode: 0o600, flag: 'wx' })
    renameSync(temporary, path.join(folder, name))
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

/** Gives a file of the folder another name, and with it what the server remembers of having written it. */
function move(from: string, to: string): void {
  renameSync(from, to)
  const mark = wroteHere.get(from)
  wroteHere.delete(from)
  if (mark !== undefined) wroteHere.set(to, mark)
}

/** A file of the folder that is given another name. */
type Move = readonly [from: string, to: string]

/**
 * Why files of the folder did not change places: `cannot-keep` where every file lies as it lay before,
 * `not-put-back` where one of them could not be moved back and lies, whole, under the name it was moved to.
 */
type NotMoved = 'cannot-keep' | 'not-put-back'

/** True where a file of the folder could be given another name. */
function moved(from: string, to: string): boolean {
  try {
    move(from, to)
    return true
  } catch {
    return false
  }
}

/**
 * Moves files of the folder back where they lay, the last that was moved first. A file that cannot be moved
 * back stays where it is, and nothing is renamed onto the place where it lies: no file is ever written over.
 * What did not go back is tried once more, since a rename can fail for a moment only. True where every file
 * lies where it lay before.
 */
function putBack(done: readonly Move[]): boolean {
  let left = [...done].reverse()
  for (let tries = 0; tries < 2 && left.length > 0; tries += 1) {
    const taken = new Set<string>()
    left = left.filter(([from, to]) => {
      if (!taken.has(from) && moved(to, from)) return false
      taken.add(to)
      return true
    })
  }
  return left.length === 0
}

/**
 * Renames files of the folder one after another, and then lays the small file that tells of them where they
 * lie now: null where that was done. Where a step fails, each file that was moved by then is moved back and
 * the small file is as it was: nothing is left half way by a full disk or by a rename that fails, unless a
 * file cannot be moved back either, and then the answer says so.
 */
function moveWhole(moves: readonly Move[], laySmallFile: () => void): NotMoved | null {
  const done: Move[] = []
  try {
    for (const [from, to] of moves) {
      move(from, to)
      done.push([from, to])
    }
    laySmallFile()
    return null
  } catch {
    return putBack(done) ? 'cannot-keep' : 'not-put-back'
  }
}

/**
 * Takes a file of the folder away, with what the server remembers of having written it. A file that cannot be
 * removed lies there untold: it is never offered or taken, it counts in the folder's weight, and a later file
 * of that name takes its place.
 */
function takeAway(file: string): void {
  wroteHere.delete(file)
  try {
    rmSync(file, { force: true })
  } catch {
    // Said above: the file lies there untold.
  }
}

/** What a small file says of one kept diagram, field by field; null where a field is missing or is not what this server writes. */
function keptOf(said: unknown): Kept | null {
  if (typeof said !== 'object' || said === null) return null
  const { fetched, bytes, sha256, etag, lastModified, written } = said as Record<string, unknown>
  if (typeof fetched !== 'string' || !WRITTEN_TIME.test(fetched) || Number.isNaN(Date.parse(fetched))) return null
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 0 || bytes > MOST_BYTES) return null
  if (!isHash(sha256) || !isHash(written)) return null
  return { facts: { fetched, bytes, sha256, ...validatorsOf({ etag, lastModified }) }, written }
}

/**
 * What the small file of an address says; null where the folder is not the server's own, where there is no
 * small file of this version for this address's host, or where it does not tell of a copy. What it says of a
 * file beside the copy counts only where every field of it is as this server writes it.
 */
function smallOf(place: Place, host: string): Small | null {
  if (!isOwnFolder(place.folder)) return null
  let kept: unknown
  try {
    kept = JSON.parse(textOf(at(place, SMALL), SMALL_BYTES) ?? '')
  } catch {
    return null
  }
  const copy = keptOf(kept)
  if (copy === null) return null
  const { version, host: named, next, previous } = kept as Record<string, unknown>
  if (version !== VERSION || named !== host) return null
  const small: Small = { copy }
  const waiting = keptOf(next)
  if (waiting) small.next = waiting
  const before = keptOf(previous)
  if (before) small.previous = before
  return small
}

/** What a small file says once it tells of no changed file any more. */
const withoutNext = ({ copy, previous }: Small): Small => ({ copy, previous })

/** Lays the small file of an address. */
function laySmall(place: Place, host: string, { copy, next, previous }: Small): void {
  const flat = ({ facts, written }: Kept): Record<string, unknown> => ({ ...facts, written })
  lay(place.folder, nameOf(place, SMALL), `${JSON.stringify({ version: VERSION, host, ...flat(copy), next: next && flat(next), previous: previous && flat(previous) })}\n`)
}

/** The text of a diagram of the folder; null where the file does not read as the small file names it. */
function textAt(file: string, kept: Kept): string | null {
  const text = textOf(file, MOST_BYTES)
  return text !== null && sha256Of(text) === kept.written ? text : null
}

/**
 * A diagram of the folder as the validator understands it now; null where the file does not read as the small
 * file names it, or is no diagram.
 */
function diagramAt(file: string, kept: Kept): Pick<KeptCopy, 'name' | 'written'> | null {
  const text = textAt(file, kept)
  const diagram = text === null ? null : asDiagram(text)
  return diagram === null || 'not' in diagram ? null : diagram
}

/**
 * True where the small file tells of a file beside the copy as this running server remembers having put it
 * there. `marks` is the memory that is asked: a changed file waits only where a check of this server
 * downloaded it, and a previous copy is kept only where this server moved it there.
 */
function toldAsLeft(marks: ReadonlyMap<string, string>, file: string, kept: Kept | undefined): kept is Kept {
  return kept !== undefined && marks.get(file) === saidOf(kept)
}

/**
 * True where a file lies beside the copy as this running server left it there: told of so, and still read as
 * it was written then. A file that another hand has written over since is as if none lay there.
 */
const liesAsLeft = (marks: ReadonlyMap<string, string>, file: string, kept: Kept | undefined): boolean => toldAsLeft(marks, file, kept) && textAt(file, kept) !== null

/** The copy as it is answered: a diagram that lies in the copy's place, with what the small file says of the address. */
function copyOf(place: Place, small: Small, diagram: Pick<KeptCopy, 'name' | 'written'>): KeptCopy {
  return {
    facts: small.copy.facts,
    ...diagram,
    writtenSha256: small.copy.written,
    fetchedHere: wroteHere.get(at(place, COPY)) === saidOf(small.copy),
    changed: liesAsLeft(wroteHere, at(place, NEXT), small.next),
    previous: liesAsLeft(movedHere, at(place, PREVIOUS), small.previous),
  }
}

/**
 * The copy that is kept of an address; null where none is: no folder of the server's own, no small file for
 * this address's host, no copy that reads as that small file names it, or a copy that the validator does not
 * take.
 */
export function keptCopy(dir: string, target: LinkAddress): KeptCopy | null {
  const place = placeOf(dir, target)
  const small = smallOf(place, target.host)
  const copy = small && diagramAt(at(place, COPY), small.copy)
  return small && copy ? copyOf(place, small, copy) : null
}

/**
 * Why a download for an address could not be kept; null where it can. It is asked before anything goes out:
 * `full` where the folder keeps as many addresses as it may and this one is not among them, or where one more
 * file of the greatest weight would take the folder past its bound, or where it holds more names than are
 * looked at one by one; `cannot-keep` where the folder cannot be made, read or written, or where something
 * that is no plain file stands in the place of a file of this address: of the copy and its small file, or of
 * the changed file and the previous copy that a check and an update would lay.
 */
export function noRoomFor(dir: string, target: LinkAddress): 'full' | 'cannot-keep' | null {
  const place = placeOf(dir, target)
  if (!folderMade(place.folder)) return 'cannot-keep'
  let names: string[]
  try {
    accessSync(place.folder, constants.W_OK)
    names = namesOf(place.folder)
  } catch {
    return 'cannot-keep'
  }
  const inTheWay = (ending: string): boolean => {
    const there = lookAt(at(place, ending))
    return there !== undefined && !there.isFile()
  }
  if ([COPY, SMALL, NEXT, PREVIOUS].some(inTheWay)) return 'cannot-keep'
  if (names.length > MOST_NAMES) return 'full'
  const addresses = names.filter((name) => SMALL_FILE.test(name))
  if (addresses.length >= MOST_ADDRESSES && !addresses.includes(nameOf(place, SMALL))) return 'full'
  const weight = names.reduce((sum, name) => sum + (lookAt(path.join(place.folder, name))?.size ?? 0), 0)
  return weight + MOST_BYTES > MOST_FOLDER_BYTES ? 'full' : null
}

/**
 * Keeps a download as the copy of its address: the copy first, the small file last. False where the folder
 * could not be written; what was written by then is no copy.
 */
export function keepCopy(dir: string, target: LinkAddress, written: string, facts: CopyFacts): boolean {
  const place = placeOf(dir, target)
  const copy: Kept = { facts, written: sha256Of(written) }
  // A changed file and a previous copy that lie there still were kept beside another copy: they are forgotten
  // before anything is written, so that a download that cannot be kept whole leaves no memory of them either.
  wroteHere.delete(at(place, NEXT))
  movedHere.delete(at(place, PREVIOUS))
  try {
    if (!folderMade(place.folder)) return false
    lay(place.folder, nameOf(place, COPY), written)
    laySmall(place, target.host, { copy })
  } catch {
    return false
  }
  wroteHere.set(at(place, COPY), saidOf(copy))
  return true
}

/**
 * Keeps a changed file that a check found beside the copy of its address, where it waits until it is taken:
 * the file first, the small file last. Where an earlier one waits there, the small file first stops telling of
 * it, so that a file never lies under what was said of another. False where no copy is kept or the folder
 * could not be written: what waited before is then offered as it was, or no file is.
 */
export function keepNext(dir: string, target: LinkAddress, written: string, facts: CopyFacts): boolean {
  const place = placeOf(dir, target)
  const small = smallOf(place, target.host)
  if (small === null) return false
  const next: Kept = { facts, written: sha256Of(written) }
  try {
    if (small.next) laySmall(place, target.host, withoutNext(small))
    lay(place.folder, nameOf(place, NEXT), written)
    laySmall(place, target.host, { ...small, next })
  } catch {
    return false
  }
  wroteHere.set(at(place, NEXT), saidOf(next))
  return true
}

/** Takes away a changed file that waits beside the copy of an address: the host has the copy's body again. */
export function dropNext(dir: string, target: LinkAddress): void {
  const place = placeOf(dir, target)
  const small = smallOf(place, target.host)
  if (small?.next === undefined) return
  try {
    laySmall(place, target.host, withoutNext(small))
  } catch {
    // The small file cannot be written now: the changed file waits on as it was, and a later check that finds no change takes it away.
    return
  }
  takeAway(at(place, NEXT))
}

/** What stands in the way of bringing a file beside the copy into the copy's place. */
export type NotBrought = 'no-copy' | 'nothing-there' | NotMoved

/**
 * Brings a file that lies beside the copy into the copy's place, and the copy into the place of the previous
 * one. `nothing-there` where the small file tells of no such file, or this running server did not put the file
 * there itself, or the file does not read as it is named there, or the validator does not take it.
 * `cannot-keep` where the files could not change places: every file then lies as it lay before.
 * `not-put-back` where they could not all be moved back either: no file was written over or removed, and the
 * copy may lie under the name of the previous one or under a temporary name.
 */
function brought(dir: string, target: LinkAddress, from: typeof NEXT | typeof PREVIOUS): KeptCopy | NotBrought {
  const place = placeOf(dir, target)
  const small = smallOf(place, target.host)
  if (small === null || diagramAt(at(place, COPY), small.copy) === null) return 'no-copy'
  const kept = from === NEXT ? small.next : small.previous
  const coming = toldAsLeft(from === NEXT ? wroteHere : movedHere, at(place, from), kept) ? diagramAt(at(place, from), kept) : null
  if (!kept || !coming) return 'nothing-there'
  // A folder in the place of the previous copy would stop the files half way, and a place that cannot be looked
  // at may hold a previous copy that the copy would be laid onto: nothing is moved then.
  const inPlace = seenAt(at(place, PREVIOUS))
  if (inPlace === 'unseen' || inPlace?.isDirectory() === true) return 'cannot-keep'
  const then: Small = { copy: kept, previous: small.copy }
  // A changed file that waits goes on waiting while the copy and the previous one change places.
  if (from === PREVIOUS && small.next) then.next = small.next
  const aside = temporaryFor(place.folder, nameOf(place, COPY))
  // An earlier previous copy is moved aside, not written over, until the small file is laid: it too can be put back.
  const earlier = from === NEXT && inPlace !== undefined ? temporaryFor(place.folder, nameOf(place, PREVIOUS)) : null
  const moves: Move[] = [
    [at(place, COPY), aside],
    [at(place, from), at(place, COPY)],
  ]
  if (earlier !== null) moves.push([at(place, PREVIOUS), earlier])
  moves.push([aside, at(place, PREVIOUS)])
  const notMoved = moveWhole(moves, () => laySmall(place, target.host, then))
  if (notMoved) return notMoved
  if (earlier !== null) {
    // Only the previous copy that the small file told of, and that reads so, is the server's to remove. Any other
    // file that lay in its place stays in the folder under its temporary name, untold.
    if (small.previous && textAt(earlier, small.previous) !== null) takeAway(earlier)
    else wroteHere.delete(earlier)
  }
  movedHere.set(at(place, PREVIOUS), saidOf(small.copy))
  return copyOf(place, then, coming)
}

/** The changed file that waits becomes the copy, and the copy becomes the previous one. Nobody is asked. */
export const takeNext = (dir: string, target: LinkAddress): KeptCopy | NotBrought => brought(dir, target, NEXT)

/** The copy and the previous one change places: one step back, and with the same word forth again. Nobody is asked. */
export const swapPrevious = (dir: string, target: LinkAddress): KeptCopy | NotBrought => brought(dir, target, PREVIOUS)

/** What a forget left: nothing of the address; `no-copy` where nothing lay there; `not-removed` where something still lies under one of its names. */
export type Forgotten = 'forgotten' | 'no-copy' | 'not-removed'

/**
 * Removes what the folder keeps of an address: the small file first, so that no copy is told of from the first
 * step on, then the copy, a changed file that waits and the previous copy, with what this running server
 * remembers of them. Whatever lies under those four names goes, also what the small file does not tell of.
 * Each is taken for itself and never followed: a link goes and what it leads to stays, and a folder in such a
 * place stays. Nothing is removed where the folder is not the server's own.
 */
export function forgetCopy(dir: string, target: LinkAddress): Forgotten {
  const place = placeOf(dir, target)
  if (!isOwnFolder(place.folder)) return 'no-copy'
  const files = [SMALL, COPY, NEXT, PREVIOUS].map((ending) => at(place, ending))
  const lay = files.filter((file) => seenAt(file) !== undefined)
  for (const file of files) {
    takeAway(file)
    movedHere.delete(file)
  }
  if (lay.length === 0) return 'no-copy'
  return lay.some((file) => seenAt(file) !== undefined) ? 'not-removed' : 'forgotten'
}

/** What the list says of one kept copy: what the app's page shows of it, and never an address, a name or a path. */
export interface ListedCopy {
  /** The SHA-256 of the address, which names the files: by it the page holds the copy against an address that it knows. */
  hash: string
  /** The host that the small file names. */
  host: string
  /** When the small file says the copy was downloaded. */
  fetched: string
  /** What lies under the four names of the copy weighs as it lies, in bytes: plain files alone. */
  bytes: number
  /** True where this running server downloaded this very copy itself. */
  fetchedHere: boolean
}

/** The row of the copy at a place; null where its small file is not one of this version that reads as this server writes one, with a host that a link can have. */
function listedAt(place: Place): ListedCopy | null {
  let said: unknown
  try {
    said = JSON.parse(textOf(at(place, SMALL), SMALL_BYTES) ?? '')
  } catch {
    return null
  }
  const copy = keptOf(said)
  if (copy === null) return null
  const { version, host } = said as Record<string, unknown>
  const named = typeof host === 'string' ? readLinkAddress(`https://${host}/`) : null
  if (version !== VERSION || named === null || 'refused' in named || named.host !== host) return null
  const bytes = [COPY, SMALL, NEXT, PREVIOUS].reduce((sum, ending) => {
    const there = lookAt(at(place, ending))
    return there?.isFile() ? sum + there.size : sum
  }, 0)
  return { hash: place.hash, host: named.host, fetched: copy.facts.fetched, bytes, fetchedHere: wroteHere.get(at(place, COPY)) === saidOf(copy) }
}

/**
 * The copies that the folder keeps, `MOST_ADDRESSES` of them at the most, and whether it holds more than were
 * looked at. A copy is a small file of this version that reads field by field as this server writes one, and
 * whose host is a name that the host of a link can have. Only the folder's names and its small files are read,
 * each as every file here is: to its bound, never through a link, never waiting for what is no file. What a
 * copy weighs is looked at and not opened. Nothing where the folder is not the server's own: listing makes none.
 * The folder is looked at again after its names and after each small file are read: where it is no longer the
 * folder that was seen first, the list answers no copies and reads nothing more.
 */
export function listCopies(dir: string): { copies: ListedCopy[]; more: boolean } {
  const folder = path.join(dir, LINKED_FOLDER)
  const nothing = (): { copies: ListedCopy[]; more: boolean } => ({ copies: [], more: false })
  const seenFirst = ownFolderAt(folder)
  if (seenFirst === null) return nothing()
  const standsYet = (): boolean => ownFolderAt(folder) === seenFirst
  let names: string[]
  try {
    names = namesOf(folder)
  } catch {
    // A folder that cannot be read lists nothing.
    return nothing()
  }
  if (!standsYet()) return nothing()
  const smallFiles = names.slice(0, MOST_NAMES).filter((name) => SMALL_FILE.test(name))
  const copies: ListedCopy[] = []
  for (const name of smallFiles.slice(0, MOST_ADDRESSES)) {
    const listed = listedAt({ folder, hash: name.slice(0, name.indexOf('.')) })
    if (!standsYet()) return nothing()
    if (listed !== null) copies.push(listed)
  }
  return { copies, more: names.length > MOST_NAMES || smallFiles.length > MOST_ADDRESSES }
}
