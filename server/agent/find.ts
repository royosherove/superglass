import type { BigIntStats } from 'node:fs'
import { lstat, opendir, realpath } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { FILES_A_MESSAGE } from '../../src/api/chatFiles'
import { NAME } from '../../src/name.mjs'
import { pressRefusal } from '../ownPage'
import type { PressRefusal } from '../ownPage'
import { pathUnder } from './file'
import { CONTROL_CHARACTER } from './folder'
import type { FolderIs } from './folderRule'

/**
 * Where files lie under one folder, by name, size and time of change (docs/agent.md,
 * `POST /api/agent/file-places`).
 *
 * The folder is a person's, and the names come from a request, so:
 * - ONLY NAMES ARE READ. A folder is listed and a name is asked what it is (`lstat`): no file is opened and no
 *   byte of one is read, so nothing waits on a pipe.
 * - EVERY PATH IS A FOLDER THAT WAS LISTED AND A NAME THAT ITS LISTING GAVE, joined by `node:path`. A name of
 *   the request is compared with such names and never joined to a path.
 * - NO LINK THAT THE LOOK SEES IS FOLLOWED: a name that `lstat` says is a link is neither matched nor entered,
 *   whatever it leads to. A folder on another disk than the folder of the request, a folder whose name begins
 *   with a dot and `node_modules` are not listed.
 * - A PLACE IS ASKED ONCE MORE BEFORE IT IS ANSWERED (`placeNow`): the look asks the disk by paths, and a path
 *   leads where the disk says at that moment. So before a place is said, the real path of the found file must
 *   be that very path under the folder that was checked, and a second `lstat` must say a plain file of the
 *   asked size and time. These checks are by path too, one step after another. The answer says where a file
 *   of that name, size and time was seen, and is no promise about the file a moment later.
 * - THE LOOK HAS AN END: so many folders deep, so many names, and no new step after so long, each one constant
 *   here.
 * - NOTHING IS THROWN: a folder that cannot be listed and a name that cannot be asked about are passed over.
 *   What the disk says of a fault names a whole path, and that goes into no log and no answer.
 */

/** How many folders under the folder of the request a look goes down. */
export const DEEPEST = 8
/** How many names a look reads in all: a name read is a name that the listing of a folder gave. */
export const MOST_NAMES = 20_000
/**
 * After how long, from its first listing, a look starts no new step. A step is the listing of one folder with
 * the asking about the asked names in it, or the asking about a round of its other names; one that the disk
 * holds up ends when the disk answers.
 */
export const LONGEST_MS = 2_000
/** The largest body of a request, in bytes. */
export const MOST_PLACES_BODY = 64 * 1024

/** The longest name of a file. */
const LONGEST_NAME = 255
/** How many names are asked what they are at once. */
const AT_ONCE = 32
/** A millisecond, in the nanoseconds in which a disk says a time. */
const MILLISECOND_NS = 1_000_000n

/** One file that is looked for, as a browser says it of a file. */
export interface FileAsked {
  name: string
  size: number
  modified: number
}

export interface PlacesAsked {
  /** The folder as the body names it, whatever it is: the check of the folder of a turn holds it. */
  folder: unknown
  /** The id of an agent, as a turn names it; undefined: the default. */
  harness: string | undefined
  files: FileAsked[]
}

export interface PlacesRefusal {
  status: 400 | 403 | 409 | 413
  code: 'folder-needs-this-computer' | 'file-places-need-the-app' | 'file-places-busy' | 'file-places-too-large' | 'bad-file-places' | 'file-places-need-folder'
  error: string
}

/** Where one file lies, said from the folder; or that it was not found, and whether the whole folder was looked through. */
export type FilePlace = { place: string } | { place: null; look: 'whole' | 'part' }

/** Why a look did not go through the whole folder. */
export type CutShort = 'names' | 'time' | 'depth' | 'unread'

/** What a look came to: for each file the names from the folder down to it, or null; how many names were read; and why it was not whole, where it was not. */
export interface Look {
  found: (readonly string[] | null)[]
  names: number
  short: CutShort | null
}

/** What `lstat` says of a name, as far as a look asks. */
export type Standing = Pick<BigIntStats, 'isFile' | 'isDirectory' | 'dev' | 'size' | 'mtimeNs'>

/** How a look reads the disk and the clock. */
export interface LookParts {
  /** The names of a folder, at most `most` and one more: the one more says that the folder holds more than that. */
  list: (folder: string, most: number) => Promise<string[]>
  /** What a name is, never where a link leads. */
  what: (file: string) => Promise<Standing>
  now: () => number
}

const refused = (status: PlacesRefusal['status'], code: PlacesRefusal['code'], error: string): PlacesRefusal => ({ status, code, error })

/** Why a request gets no search, by why it does not stand for a press in the app. */
const NOT_FROM: Record<PressRefusal, PlacesRefusal> = {
  'needs-this-computer': refused(403, 'folder-needs-this-computer', 'This server can be reached from other computers, or this request came from one, so it searches no folder. Start it without --host.'),
  'needs-the-app': refused(403, 'file-places-need-the-app', `A search for files is run only for the ${NAME.display} app that this server serves: a request must say that it comes from that page.`),
}

/** What a request is answered while another search runs. */
export const SEARCH_RUNS = refused(409, 'file-places-busy', 'Another search for files is running. Ask again when it has ended.')

/** What a request that names no folder is answered. */
export const NEEDS_FOLDER = refused(400, 'file-places-need-folder', 'A search for files needs "folder": the whole path of the folder to look in.')

const NOT_THE_FORM = refused(
  400,
  'bad-file-places',
  `Send JSON with "folder" (the whole path of one folder), "files" (1 to ${FILES_A_MESSAGE} files, each with "name": the name alone, 1 to ${LONGEST_NAME} characters, with no folder in it; "size": bytes, a whole number; "modified": the time of its last change in milliseconds) and, where you choose an agent, "harness" (its id).`,
)

/** Why a request gets no search, asked before anything of it is read; null for the app's own page on a server that answers this computer alone. */
export function placesGate(req: IncomingMessage, thisComputerOnly: boolean): PlacesRefusal | null {
  const notFrom = pressRefusal(req, thisComputerOnly)
  return notFrom === null ? null : NOT_FROM[notFrom]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The body of a request, read as the server reads JSON within `most` bytes, or the refusal of a body that is
 * larger: in a sentence that names this bound, where the server's own names megabytes.
 */
export async function placesBody(req: IncomingMessage, read: (req: IncomingMessage, limit: number) => Promise<unknown>, most: number): Promise<{ sent: unknown } | PlacesRefusal> {
  const tooLarge = refused(413, 'file-places-too-large', `The request is larger than a search for files takes (${Math.round(most / 1024)} KB). Ask about fewer files.`)
  if (Number(req.headers['content-length'] ?? 0) > most) {
    // Read away, as the server reads a body it refuses: the sender would else write into a closed socket and never read the answer.
    req.resume()
    return tooLarge
  }
  try {
    return { sent: await read(req, most) }
  } catch (error) {
    if (isRecord(error) && error.status === 413) return tooLarge
    throw error
  }
}

/** True for a text that is the name of one file: no folder in it, not the folder itself or the one above, no control character and no break of the line. */
function isOneName(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= LONGEST_NAME && !/[/\\]/.test(value) && value !== '.' && value !== '..' && !CONTROL_CHARACTER.test(value)
}

function isFileAsked(value: unknown): value is FileAsked {
  return isRecord(value) && isOneName(value.name) && Number.isSafeInteger(value.size) && (value.size as number) >= 0 && typeof value.modified === 'number' && Number.isFinite(value.modified)
}

/**
 * What a request names, or the refusal of a body that is not in the form: the whole request is refused for one
 * entry out of form. The folder is handed on as it came: the check of the folder of a turn holds it.
 */
export function searchAsked(body: unknown): PlacesAsked | PlacesRefusal {
  if (!isRecord(body)) return NOT_THE_FORM
  const { folder, harness, files } = body
  if (harness !== undefined && typeof harness !== 'string') return NOT_THE_FORM
  if (!Array.isArray(files) || files.length < 1 || files.length > FILES_A_MESSAGE || !files.every(isFileAsked)) return NOT_THE_FORM
  return { folder, harness, files: files.map(({ name, size, modified }) => ({ name, size, modified })) }
}

/**
 * True where a time that a browser says of a file, in milliseconds, and the time of change that a disk keeps,
 * in nanoseconds, are less than one millisecond apart: a disk keeps a finer time than a browser says, and what
 * a browser does with the rest (cut or rounded) is not known.
 */
export function sameTime(askedMs: number, diskNs: bigint): boolean {
  const whole = Math.floor(askedMs)
  const apart = BigInt(whole) * MILLISECOND_NS + BigInt(Math.round((askedMs - whole) * 1_000_000)) - diskNs
  return -MILLISECOND_NS < apart && apart < MILLISECOND_NS
}

/** A name as it is compared: a disk and a browser may spell an accent differently. */
const spelled = (name: string): string => name.normalize('NFC')

/** True where a name of a listing is the file that is asked for: a plain file of that name, that size to the byte and that time of change. */
function isTheFile(asked: FileAsked, name: string, is: Standing): boolean {
  return is.isFile() && spelled(name) === spelled(asked.name) && is.size === BigInt(asked.size) && sameTime(asked.modified, is.mtimeNs)
}

/** The names of a folder as the disk lists them, at most `most` and one more. */
async function namesOf(folder: string, most: number): Promise<string[]> {
  const names: string[] = []
  const listing = await opendir(folder)
  try {
    for (let entry = await listing.read(); entry !== null && names.length <= most; entry = await listing.read()) names.push(entry.name)
  } finally {
    await listing.close()
  }
  return names
}

const ON_DISK: LookParts = { list: namesOf, what: (file) => lstat(file, { bigint: true }), now: () => Date.now() }

/** True for a folder that no look lists, by its name. */
const neverListed = (name: string): boolean => name.startsWith('.') || name === 'node_modules'

/** A folder that waits to be listed: its path, and the names from the folder of the request down to it. */
interface Waiting {
  at: string
  down: readonly string[]
}

/**
 * Looks for each file under `folder`, the real path that the check of the folder answered, on the device `dev`.
 *
 * Folders are listed the nearer first, the folders of one depth in the order in which they were met. The names
 * of one folder are taken sorted by their code units, so that no answer hangs on the order in which a disk
 * lists: first the names that are asked for, then the others, to learn which of them are folders. So of two
 * files that both match, the nearer is found, and of two equally deep the first in that order. A folder that
 * holds more names than the bound leaves ends the look and none of its names is taken. The look ends as soon
 * as every file is found.
 */
export async function look(folder: string, dev: bigint | undefined, files: readonly FileAsked[], parts: LookParts = ON_DISK): Promise<Look> {
  const found: (readonly string[] | null)[] = files.map(() => null)
  const wanted = new Set(files.map((file) => spelled(file.name)))
  const began = parts.now()
  let names = 0
  let short: CutShort | null = null
  /** The first reason holds: a look that ended says why it ended. */
  const cut = (why: CutShort): void => {
    short ??= why
  }
  const late = (): boolean => parts.now() - began >= LONGEST_MS
  const whatIs = (file: string): Promise<Standing | null> => parts.what(file).catch(() => null)

  let depth: Waiting[] = [{ at: folder, down: [] }]
  for (let deep = 0; depth.length > 0; deep++) {
    const under: Waiting[] = []
    for (const { at, down } of depth) {
      if (late()) return { found, names, short: 'time' }
      const left = MOST_NAMES - names
      const listed = await parts.list(at, left).catch(() => null)
      if (listed === null) {
        cut('unread')
        continue
      }
      if (listed.length > left) return { found, names: MOST_NAMES, short: 'names' }
      names += listed.length
      listed.sort()

      const known = new Map<string, Standing | null>()
      for (const name of listed.filter((entry) => wanted.has(spelled(entry)))) {
        const is = await whatIs(path.join(at, name))
        known.set(name, is)
        if (is === null) {
          cut('unread')
          continue
        }
        files.forEach((asked, index) => {
          if (found[index] === null && isTheFile(asked, name, is)) found[index] = [...down, name]
        })
      }
      if (found.every((place) => place !== null)) return { found, names, short }

      const others = listed.filter((name) => !neverListed(name))
      for (let from = 0; from < others.length; from += AT_ONCE) {
        if (late()) return { found, names, short: 'time' }
        const batch = others.slice(from, from + AT_ONCE)
        const each = await Promise.all(batch.map((name) => (known.has(name) ? (known.get(name) ?? null) : whatIs(path.join(at, name)))))
        batch.forEach((name, index) => {
          const is = each[index]
          if (is === null) return cut('unread')
          if (!is.isDirectory() || is.dev !== dev) return
          if (deep === DEEPEST) return cut('depth')
          under.push({ at: path.join(at, name), down: [...down, name] })
        })
      }
    }
    depth = under
  }
  return { found, names, short }
}

/** What the line of the log says of a look that was not whole. */
const SHORT_SAID: Record<CutShort, string> = {
  names: `; stopped at ${MOST_NAMES} names`,
  time: `; stopped after ${LONGEST_MS / 1000} s`,
  depth: `; went no deeper than ${DEEPEST} folders`,
  unread: '; passed over what it could not read',
}

/**
 * Where a file that a look found lies, said from the folder, or null where the disk does not say once more that
 * it lies there. `folder` is the real path of the folder that was checked and `down` the names from it to the
 * file, so the two joined are the real path of the file while nothing has changed. Three things are asked, and
 * each must hold:
 * - the real path of the joined path is that very path: asked step by step, the disk named no link at the
 *   folder, at a folder between or at the file;
 * - what stands there is a plain file of the asked size and time (`lstat`, as the look asked it);
 * - a folder above it is the very folder that was checked, known by what it is (`pathUnder`), and the place is
 *   said from that one.
 * The three are asked by path, one after another, each of the disk as it stands at that moment. So a place says
 * where a file of that name, size and time was seen under the folder, and nothing is promised about the file a
 * moment later.
 */
async function placeNow(folder: string, is: FolderIs, down: readonly string[], asked: FileAsked, parts: LookParts): Promise<string | null> {
  const joined = path.join(folder, ...down)
  try {
    if ((await realpath(joined)) !== joined) return null
    if (!isTheFile(asked, down[down.length - 1], await parts.what(joined))) return null
  } catch {
    return null
  }
  return pathUnder(joined, is)
}

/**
 * The answer for the files of a request under a folder that the check of the folder of a turn took: one entry
 * for each file, in the order of the request. A file that the look found is asked of the disk once more
 * (`placeNow`), each at most once: where the disk then does not say that file under that folder (the real path
 * is another, something else stands there, or the folder is not the folder that was checked), it is not found
 * and the look was not whole. One line goes to the log: counts and the time taken, never a name or a path.
 */
export async function filePlaces(folder: string, is: FolderIs, files: readonly FileAsked[], log: (line: string) => void = console.error, parts: LookParts = ON_DISK): Promise<{ files: FilePlace[] }> {
  const began = parts.now()
  const { found, names, short } = await look(folder, is.dev, files, parts)
  const places = await Promise.all(found.map((down, index) => (down === null ? null : placeNow(folder, is, down, files[index], parts))))
  log(`File search: ${files.length} asked, ${places.filter((place) => place !== null).length} found, ${names} names read, ${parts.now() - began} ms${short === null ? '' : SHORT_SAID[short]}.`)
  return { files: places.map((place, index) => (place !== null ? { place } : { place: null, look: short === null && found[index] === null ? 'whole' : 'part' })) }
}
