import { randomBytes } from 'node:crypto'
import { accessSync, constants, rmSync } from 'node:fs'
import path from 'node:path'
import { TAKE_MOST_MS } from '../src/record/take'
import { TAKE_MOST_BYTES } from '../src/record/takeWritten'
import { bytesOf, countOf, folderMade, inFolderHeld, isOwnFile, layFile, lookAt, namesOf, ownFolderAt, seenAt, textOf } from './keptFolder'
import type { FolderCount, FolderNames } from './keptFolder'

/**
 * The recordings that the server keeps: the folder `.recordings` of the workspace.
 *
 * A recording is two files. Both bear a name of 32 letters that the server draws by chance; nothing that a
 * page says ever names a file:
 * - `<name>.take`, the recording, byte for byte as it came. THE SERVER NEVER READS WHAT A RECORDING HOLDS: it
 *   counts its bytes, writes them and hands them out again;
 * - `<name>.head.json`, the head: what the list says of the recording. The server writes it itself from the
 *   three fields that came beside the bytes (the drawing's name, when it was made, how long it is) and from
 *   its own count of the bytes.
 *
 * The recording is written first and the head last. A recording that no head tells of is no recording, and
 * neither is a head whose recording does not lie there with the weight that the head names.
 *
 * WHAT LIES IN THE FOLDER IS NEVER TRUSTED. A workspace can come from somebody else with this folder in it. So
 * a head is read field by field and counts only where it is exactly what this server writes, and a name that
 * is not of the server's form is refused before the disk is looked at.
 *
 * The folder is kept by what ./keptFolder.ts has for every kept folder: a folder of its own and never a link,
 * for this user alone and out of git where the server made it; each file written to a temporary name and then
 * renamed; each file read without following a link, to a bound. A recording is kept, read and forgotten on
 * the folder held open (`held`): the files of one step all lie in the folder that was opened, and the step
 * answers that nothing was done where another folder stands under the name at its end. It is no part of the workspace's diagrams: its
 * name begins with a dot and no file in it ends as a diagram's does.
 *
 * THE BOUNDS (`BOUNDS`) hold over everything that lies there, whoever laid it. A full folder keeps nothing
 * new, and nothing is ever removed to make room: only `forgetTake` removes, one recording at a time.
 * `keepTake` counts the folder and writes in one stretch that nothing interrupts, so two recordings that
 * arrive together never pass a bound together.
 */

/** The folder's name in the workspace. */
export const RECORDINGS_FOLDER = '.recordings'

/** How much the folder keeps. */
export interface Bounds {
  /** How many recordings. */
  takes: number
  /** The most one recording may weigh, in bytes. */
  takeBytes: number
  /** The most the whole folder may weigh, in bytes, whatever lies in it. */
  folderBytes: number
}

export const BOUNDS: Bounds = { takes: 100, takeBytes: TAKE_MOST_BYTES, folderBytes: 500 * 1024 * 1024 }

/** The most the head that comes beside a recording may weigh, in bytes. */
export const HEAD_MOST_BYTES = 512

/** How many letters of a drawing's name the head keeps. */
export const NAME_MOST_LETTERS = 80

const VERSION = 1

/** The most a head file may weigh: more than the longest that this server writes. */
const HEAD_FILE_BYTES = 1024

const TAKE_NAME = /^[0-9a-f]{32}$/

/** A file of a recording: its name, and which of the two it is. */
const FILE_OF_A_TAKE = /^([0-9a-f]{32})\.(?:take|head\.json)$/

/** A time as a page writes one: `2026-12-22T10:00:00.000Z`. */
const WRITTEN_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** What a page says of a recording beside its bytes. */
export interface SaidHead {
  /** The drawing's name, for the list. */
  name: string
  /** When the recording was made. */
  made: string
  /** How long it is, in milliseconds. */
  ms: number
}

/** What the server keeps of a recording beside its bytes. */
export interface KeptHead extends SaidHead {
  /** What the recording weighs, in bytes, as the server counted it. */
  bytes: number
}

/** A kept recording as the list says it. */
export interface ListedTake extends KeptHead {
  /** The name that the server gave it: by it the recording is read and forgotten. */
  take: string
}

/** True for a name of the form that the server gives a recording. */
export const isTakeName = (name: string): boolean => TAKE_NAME.test(name)

const takeFile = (take: string): string => `${take}.take`

const headFile = (take: string): string => `${take}.head.json`

const folderOf = (dir: string): string => path.join(dir, RECORDINGS_FOLDER)

/** How many names the folder may hold before it counts as full unread: many times what the server itself lays there. */
const mostNames = ({ takes }: Bounds): number => 10 * takes

/** A drawing's name as the head keeps it: without control characters, and cut to its bound. Never refused for its letters. */
const nameKept = (name: string): string => Array.from(name.replace(/\p{Cc}/gu, '')).slice(0, NAME_MOST_LETTERS).join('')

/** True where a thing has exactly these fields and no other. */
const hasOnly = (said: object, fields: readonly string[]): boolean => Object.keys(said).length === fields.length && fields.every((field) => Object.hasOwn(said, field))

/** The three fields of a head, each held to its form; null where one is not what a head holds. */
function fieldsOf({ name, made, ms }: Record<string, unknown>): SaidHead | null {
  if (typeof name !== 'string') return null
  if (typeof made !== 'string' || !WRITTEN_TIME.test(made) || Number.isNaN(Date.parse(made))) return null
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < 0 || ms > TAKE_MOST_MS) return null
  return { name: nameKept(name), made, ms }
}

/** What was written as JSON; undefined where it is none. */
function parsed(written: string): unknown {
  try {
    return JSON.parse(written)
  } catch {
    return undefined
  }
}

/**
 * The head that a page sends beside a recording: `too-large` where it weighs more than `HEAD_MOST_BYTES`,
 * which is asked before it is read; null where it is not JSON of exactly the three fields, each in its form.
 */
export function saidHeadOf(written: string): SaidHead | 'too-large' | null {
  if (Buffer.byteLength(written) > HEAD_MOST_BYTES) return 'too-large'
  const said = parsed(written)
  if (typeof said !== 'object' || said === null || Array.isArray(said) || !hasOnly(said, ['name', 'made', 'ms'])) return null
  return fieldsOf(said as Record<string, unknown>)
}

/** The head as the server writes it into its file. */
const headWritten = (head: KeptHead): string => `${JSON.stringify({ version: VERSION, ...head })}\n`

/** A head file as the head it tells; null where it is not, letter for letter, what this server writes of that head. */
function keptHeadOf(written: string | null): KeptHead | null {
  const said = written === null ? undefined : parsed(written)
  if (typeof said !== 'object' || said === null) return null
  const fields = fieldsOf(said as Record<string, unknown>)
  const { bytes } = said as Record<string, unknown>
  if (fields === null || typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1 || bytes > TAKE_MOST_BYTES) return null
  const head = { ...fields, bytes }
  return headWritten(head) === written ? head : null
}

/** The recording of a name as the list says it; null where its head is not one that this server writes, or the recording does not lie beside it with the weight that the head names. */
function listedAt(folder: string, take: string): ListedTake | null {
  const head = keptHeadOf(textOf(folder, headFile(take), HEAD_FILE_BYTES))
  const lies = lookAt(path.join(folder, takeFile(take)))
  return head !== null && isOwnFile(lies) && lies.size === head.bytes ? { take, ...head } : null
}

/** The names of the recordings that files of the folder bear, each once, sorted. */
const takesNamed = (names: readonly string[]): string[] => [...new Set(names.flatMap((name) => FILE_OF_A_TAKE.exec(name)?.[1] ?? []))]

/** Why nothing can be kept now. */
export type NoRoom = 'full' | 'cannot-keep'

/** What a step answers on the folder of a workspace held open; `otherwise` where no folder of its own stands there, or the disk fails the step. */
function held<T>(dir: string, otherwise: T, step: (at: string, stands: () => boolean) => T): T {
  try {
    return inFolderHeld(folderOf(dir), step)
  } catch {
    return otherwise
  }
}

/** True where a folder can be written. */
function canBeWritten(folder: string): boolean {
  try {
    accessSync(folder, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** Why so many bytes more cannot be kept in the folder held at a path; null where they can. */
function noRoomIn(at: string, bytes: number, bounds: Bounds): NoRoom | null {
  if (!canBeWritten(at)) return 'cannot-keep'
  const lies: FolderCount = countOf(at, mostNames(bounds))
  if (lies.more || takesNamed(lies.names).length >= bounds.takes) return 'full'
  return lies.bytes + bytes > bounds.folderBytes ? 'full' : null
}

/**
 * Why so many bytes more cannot be kept now; null where they can. `full` where the folder holds as many
 * recordings as it may, or would weigh more than it may with these bytes, or holds more names than are looked
 * at one by one; `cannot-keep` where the folder cannot be read or written, or is not there and cannot be made.
 * A file of a recording counts as one also where its other file is gone. Nothing is made: a folder that is
 * not there has room, and is made when a recording is kept.
 */
export function noRoomFor(dir: string, bytes: number, bounds: Bounds = BOUNDS): NoRoom | null {
  if (seenAt(folderOf(dir)) === undefined) return canBeWritten(dir) ? null : 'cannot-keep'
  return held(dir, 'cannot-keep', (at) => noRoomIn(at, bytes, bounds))
}

/** Takes a file of the folder away. One that cannot be removed lies there untold and counts in the folder's weight. */
function takeAway(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    // Said above: the file lies there untold.
  }
}

/**
 * Keeps a recording: the bytes first, the head last, under a new name of the server's own. The folder is
 * made where it is not there, then held, counted and written in one stretch. Why it is not kept where it is
 * not: no file of it is left then, and no file that lay there is written over. It is not kept either where
 * another folder stands under the name once both files are written.
 */
export function keepTake(dir: string, bytes: Uint8Array, said: SaidHead, bounds: Bounds = BOUNDS): ListedTake | NoRoom {
  const head: KeptHead = { ...said, bytes: bytes.length }
  const written = headWritten(head)
  if (!folderMade(folderOf(dir))) return 'cannot-keep'
  return held<ListedTake | NoRoom>(dir, 'cannot-keep', (at, stands) => {
    const noRoom = noRoomIn(at, bytes.length + Buffer.byteLength(written), bounds)
    if (noRoom) return noRoom
    const take = randomBytes(16).toString('hex')
    const files = [takeFile(take), headFile(take)].map((name) => path.join(at, name))
    if (files.some((file) => seenAt(file) !== undefined)) return 'cannot-keep'
    try {
      layFile(at, takeFile(take), bytes)
      layFile(at, headFile(take), written)
      if (stands()) return { take, ...head }
    } catch {
      // Answered below, as a folder that no longer stands is.
    }
    files.forEach(takeAway)
    return 'cannot-keep'
  })
}

/** What the folder keeps. */
export interface Listed {
  /** The recordings, the one made last first. */
  takes: ListedTake[]
  /** How many names of recordings lie in the folder that are none: a head that this server did not write so, or one of the two files without the other. */
  passedOver: number
  /** True where the folder holds more than was looked at. */
  more: boolean
}

/**
 * The recordings that the folder keeps, from its names and its head files alone: no recording is opened, and
 * nothing is written, moved or made. Each head is read as every file here is: to its bound, never through a
 * link. Nothing where the folder is not the server's own. The folder is looked at again after its names and
 * after each head are read: where it is no longer the folder that was seen first, the list answers nothing.
 */
export function listTakes(dir: string, bounds: Bounds = BOUNDS): Listed {
  const folder = folderOf(dir)
  const nothing = (): Listed => ({ takes: [], passedOver: 0, more: false })
  const seenFirst = ownFolderAt(folder)
  if (seenFirst === null) return nothing()
  const standsYet = (): boolean => ownFolderAt(folder) === seenFirst
  let held: FolderNames
  try {
    held = namesOf(folder, mostNames(bounds))
  } catch {
    // A folder that cannot be read lists nothing.
    return nothing()
  }
  if (!standsYet()) return nothing()
  const named = takesNamed(held.names)
  const looked = named.slice(0, bounds.takes)
  const takes: ListedTake[] = []
  for (const take of looked) {
    const listed = listedAt(folder, take)
    if (!standsYet()) return nothing()
    if (listed !== null) takes.push(listed)
  }
  takes.sort((a, b) => b.made.localeCompare(a.made) || a.take.localeCompare(b.take))
  return { takes, passedOver: looked.length - takes.length, more: held.more || named.length > bounds.takes }
}

/**
 * The bytes of one kept recording; null where the name is not of the server's form (the disk is not looked
 * at then), or no recording of that name is kept as the list would say it, or its file does not read, to the
 * bound and never through a link, with the weight that its head names, or another folder stands under the
 * name once it is read.
 */
export function takeBytes(dir: string, take: string): Buffer | null {
  if (!isTakeName(take)) return null
  return held(dir, null, (at, stands) => {
    const listed = listedAt(at, take)
    const bytes = listed && bytesOf(at, takeFile(take), listed.bytes)
    return listed && bytes?.length === listed.bytes && stands() ? bytes : null
  })
}

/** What a forget left: nothing of the recording; `no-take` where nothing lay there; `not-removed` where something still lies under one of its names. */
export type Forgotten = 'forgotten' | 'no-take' | 'not-removed'

/**
 * Removes one recording: the head first, so that no recording is told of from the first step on, then the
 * bytes. Whatever lies under those two names goes, also what the list does not say. Each is taken for itself
 * and never followed: a link goes and what it leads to stays, and a folder in such a place stays. Nothing is
 * removed where the name is not of the server's form or the folder is not the server's own. `not-removed`
 * also where another folder stands under the name once the two are removed.
 */
export function forgetTake(dir: string, take: string): Forgotten {
  if (!isTakeName(take)) return 'no-take'
  return held<Forgotten>(dir, 'no-take', (at, stands) => {
    const files = [headFile(take), takeFile(take)].map((name) => path.join(at, name))
    const lay = files.filter((file) => seenAt(file) !== undefined)
    if (lay.length === 0 || !stands()) return 'no-take'
    files.forEach(takeAway)
    return !stands() || lay.some((file) => seenAt(file) !== undefined) ? 'not-removed' : 'forgotten'
  })
}
