import { randomBytes } from 'node:crypto'
import { constants, createReadStream, fstatSync, rmSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { access, chmod, link, lstat, mkdir, open, readlink, realpath, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as later } from 'node:timers/promises'
import { isatty } from 'node:tty'
import { DEFAULT_MAX_BODY } from '../server'
import { DIAGRAM_FILE_BYTES } from '../server/workspace'
import { drawingTooLong, notWritten } from '../src/api/tooLongSaid'
import type { FileAsRead } from '../src/api/unreadBend'
import { flattenToRoot } from '../src/model/diagrams'
import type { ArchDocument } from '../src/model/types'
import { DocumentError, keptNamed, parseDocument, serializeDocument, writtenTooLong } from '../src/model/validate'
import type { KeptNamed } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { parserSaid } from './args'
import { CliError, EXIT } from './errors'
import type { Io } from './io'
import { bytesUpTo, PastBound, textUpTo } from './io'
import { failureSaid, pathSaid } from './pathSaid'

/**
 * Reading and writing one diagram file, for the commands that work on a file directly (no server).
 * Files are validated when read and written atomically (a temporary file, then a rename), the same way the
 * workspace does it, so a reader never sees half a file.
 */

export async function fileExists(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

/** What a reader takes of one file. */
export interface Taken {
  /** The most bytes that the file may hold. */
  most: number
  /** What the file is to be, as a refusal says it of a thing that is none: "a file". */
  what: string
  /** What a file that holds more is too large for: "to read". */
  tooLargeFor: string
  /** The sentence of a file that holds more, for a reader that has one of its own; `bytes`: its size where the look said one, null where only the count of what came did. */
  tooLarge?: (bytes: number | null) => string
  /** How long a pipe with a name is read for, in thousandths of a second, where the reader bounds that. One that is not written to its end by then is refused. */
  pipeWithin?: number
  /** How long a pipe with a name may bring no byte, in thousandths of a second, where the reader bounds its silence: one that is still written to is read to its end. It is read before `pipeWithin`. */
  pipeSilence?: number
}

/** How long a command that stores a file reads a pipe for, and how long a command that reads a list waits for the next byte of one: 30 seconds. */
export const PIPE_WITHIN = 30_000

/** The bound of a pipe in time, in thousandths of a second: of the whole reading, or, with `silence`, of the wait for each next byte. */
export interface PipeBound {
  most: number
  silence: boolean
}

/** The bound in time that a reader names for a pipe: of its silence where it names one, of the whole reading otherwise. */
function pipeBound({ pipeSilence, pipeWithin }: Taken): PipeBound | undefined {
  if (pipeSilence !== undefined) return { most: pipeSilence, silence: true }
  return pipeWithin === undefined ? undefined : { most: pipeWithin, silence: false }
}

/** A diagram's file: of as many bytes as the workspace reads of one, and no more. */
const DIAGRAM_FILE: Taken = { most: DIAGRAM_FILE_BYTES, what: 'a diagram file', tooLargeFor: `to be ${NAME.withArticle} diagram` }

/** A list of operations or of actions, a scenario, a trace, an extension: what the server takes as one request. */
const SOURCE: Taken = { most: DEFAULT_MAX_BODY, what: 'a file', tooLargeFor: 'to read' }

/** The refusal of what holds more than its reader takes; `named` is the file as a sentence names it, or "Standard input"; `bytes` as `Taken.tooLarge` takes it. */
function tooLarge(named: string, taken: Taken, bytes: number | null = null): CliError {
  return new CliError(taken.tooLarge?.(bytes) ?? `${named} is too large ${taken.tooLargeFor}: it holds more than ${taken.most / 1024 / 1024} MB.`, EXIT.refused)
}

/** What a bounded reading hands on; one that came past its bound is refused in the reader's sentence, the text named as `named`. */
async function within<Read>(reading: Promise<Read>, named: string, taken: Taken): Promise<Read> {
  try {
    return await reading
  } catch (error) {
    throw error instanceof PastBound ? tooLarge(named, taken) : error
  }
}

/**
 * Whether what stands at a path comes as it is written, as standard input does: a pipe (one with a name, the
 * shell's `<(…)`, /dev/stdin behind a pipe), or the terminal that is this process's own standard input.
 */
function comesAsItIsWritten(found: Stats): boolean {
  if (found.isFIFO()) return true
  if (!found.isCharacterDevice() || !isatty(0)) return false
  const own = fstatSync(0)
  return own.dev === found.dev && own.ino === found.ino
}

/** What `openPlain` fails with where the path holds something that is no plain file: `found` says what. */
export class NotAPlainFile extends Error {
  found: Stats

  constructor(found: Stats) {
    super('No plain file stands at the path.')
    this.found = found
  }
}

/**
 * Opens a plain file to read it, without waiting in the system: an ordinary open of a pipe that has no writer
 * does not come back until one comes. What stands at the path is asked of the open file, not of an earlier look:
 * a name that holds something else since that look is refused here and nothing of it is read.
 *
 * @throws NotAPlainFile for a pipe, a folder, a socket or a device, and what the system says where nothing opens
 */
export async function openPlain(file: string): Promise<FileHandle> {
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const found = await handle.stat()
    if (!found.isFile()) throw new NotAPlainFile(found)
    return handle
  } catch (failure) {
    await handle.close()
    throw failure
  }
}

/** The refusal of a path at which nothing stands. */
export const noFileAt = (file: string): CliError => new CliError(`There is no file at ${pathSaid(file)}.`, EXIT.notFound)

/** The refusal of what stands at a path and is not read as a file: said by its kind. */
function notAFile(file: string, found: Stats, taken: Pick<Taken, 'what'>): CliError {
  const kind = found.isDirectory() ? 'folder' : found.isFIFO() ? 'pipe' : found.isSocket() ? 'socket' : 'device'
  return new CliError(`${pathSaid(file)} is a ${kind}, not ${taken.what}.`, EXIT.notFound)
}

/** A file that the look called a plain one, opened: what holds a pipe, a socket or a device by the time it is opened is refused by its kind. */
function openedPlain(file: string, taken: Taken): Promise<FileHandle> {
  return openPlain(file).catch((failure: unknown) => {
    throw failure instanceof NotAPlainFile ? notAFile(file, failure.found, taken) : failure
  })
}

/** How often a pipe that is read for a time is asked for what came, in thousandths of a second, and for how many bytes at once. */
const PIPE_ASKED_EVERY = 10
const PIPE_CHUNK = 64 * 1024

/** What one asking of a pipe brought, of the room that was held out for it. */
export const cameOf = (room: Buffer, bytes: number): Buffer => Buffer.from(room.subarray(0, bytes))

/**
 * Whether a pipe was made with its writer: one without a name, as a shell hands it on behind `|`. No writer is
 * still to come to such a pipe. The system says so where it lists what a process holds open; where it does
 * not, a pipe is taken as one with a name.
 */
const madeWithItsWriter = (pipe: FileHandle): Promise<boolean> =>
  readlink(`/proc/self/fd/${pipe.fd}`).then(
    (held) => held.startsWith('pipe:'),
    () => false,
  )

/** An opening of a pipe with a name, as the wait for its writer holds it: it is closed and never read or written. A test hands one that keeps no file. */
type PipeOpens = (file: string, flags: number) => Promise<Pick<FileHandle, 'close'>>

/** Whether this user may write a pipe with a name. A test hands one that asks no file. */
type MayBeWritten = (file: string) => Promise<boolean>

const systemSays: MayBeWritten = (file) =>
  access(file, constants.W_OK).then(
    () => true,
    () => false,
  )

/** A writer of a pipe with a name, as a second opening of the pipe awaits it. */
interface AwaitedWriter {
  /** Whether a writer is awaited by an opening: not for a pipe that this user may not write. */
  waits: boolean
  /** Whether a writer has opened the pipe since the wait began, also one that closed it at once with no byte. */
  came: () => boolean
  /** Ends the wait, where no writer came by opening the pipe to write, with no byte, and closes the opening, then its own writer. */
  ended: () => Promise<void>
}

/**
 * Waits for a writer of a pipe with a name by an opening that the system answers once a writer has opened the
 * pipe: it tells a pipe whose writer wrote nothing and has gone from one that no writer has come to, which
 * read alike. The wait is in the system and is never awaited here: `ended` ends it. The opening is held until
 * then and never read: what a writer wrote and left stays in the pipe for the reader that opens it after.
 * No other opening of this process may be there to read before it has answered: that one would let a waiting writer
 * in, and a writer that comes and goes before this opening reaches the system is not seen.
 * The system answers an opening to read while a writer holds the pipe, whenever the opening reaches it, so
 * `ended` holds its own writer until the opening has answered. The system lets no writer in before the opening
 * has reached it: `ended` then asks again.
 *
 * Whether this user may write the pipe is asked first, once. A pipe that may not be written gets no such
 * opening, since `ended` ends the wait by a writer of its own: no writer is seen to come to it, what a writer
 * writes is read all the same, and with nothing written the pipe is given up at its bound.
 */
export async function awaitedWriter(file: string, opens: PipeOpens = open, mayBeWritten: MayBeWritten = systemSays): Promise<AwaitedWriter> {
  if (!(await mayBeWritten(file))) return { waits: false, came: () => false, ended: async () => undefined }
  let came = false
  let answered = false
  const waited = opens(file, constants.O_RDONLY)
    .then(
      (opened) => {
        came = true
        return opened
      },
      () => undefined,
    )
    .finally(() => (answered = true))
  const ownWriter = async (): Promise<Pick<FileHandle, 'close'> | undefined> => {
    while (!answered) {
      try {
        return await opens(file, constants.O_WRONLY | constants.O_NONBLOCK)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENXIO') return undefined
        await later(PIPE_ASKED_EVERY)
      }
    }
    return undefined
  }
  return {
    waits: true,
    came: () => came,
    ended: async () => {
      const own = await ownWriter()
      await (await waited)?.close()
      await own?.close()
    },
  }
}

/** A handle that names what stands at a path and opens nothing of it (O_PATH of Linux). */
const NAMES_ALONE = 0o10000000

/**
 * A name of what stands at a path that stays its own when the path comes to hold another thing: each opening
 * by it opens the same pipe, so the writer of `awaitedWriter` always meets the opening that waits. Where the
 * system has no such name, the path itself.
 */
export async function nameThatStays(file: string): Promise<{ name: string; close: () => Promise<void> }> {
  const held = process.platform === 'linux' ? await open(file, NAMES_ALONE).catch(() => undefined) : undefined
  const name = `/proc/self/fd/${held?.fd}`
  const stands = held !== undefined && (await access(name).then(() => true, () => false))
  return { name: stands ? name : file, close: async () => held?.close() }
}

/** The time that a pipe is read by. A test hands one that it steps itself. */
export interface PipeClock {
  now: () => number
  wait: (thousandths: number) => Promise<unknown>
}

const CLOCK: PipeClock = { now: Date.now, wait: later }

/**
 * What a pipe brings within its bound, asked every few thousandths of a second. `ask` hands what came: no bytes
 * where nothing came and no writer holds the pipe, null where a writer holds it and nothing has come. The pipe
 * has ended once a writer was met and no more comes: an asking met it, or `met` says so, which is asked at each
 * asking that brought nothing. A bound of
 * the whole reading counts from the first asking; a bound of silence counts anew from each byte that came, so
 * a writer that keeps writing is read to its end.
 *
 * @throws what `givenUp` makes, once the bound has passed
 */
export async function* whatComes(ask: () => Promise<Buffer | null>, met: () => boolean, bound: PipeBound, givenUp: () => CliError, clock: PipeClock = CLOCK): AsyncGenerator<Buffer> {
  for (let asked = false, until = clock.now() + bound.most; ; ) {
    if (clock.now() >= until) throw givenUp()
    const came = await ask()
    if (came !== null && came.length > 0) {
      yield came
      if (bound.silence) until = clock.now() + bound.most
    } else if (came !== null && (asked || met())) return
    else await clock.wait(PIPE_ASKED_EVERY)
    asked ||= came === null || came.length > 0
  }
}

/**
 * What comes through a pipe with a name within the bound that its reader names. The pipe is opened and asked
 * without waiting in the system: a read that waits there for a writer cannot be given up, and the command
 * would not end while it waits. So a writer is awaited first (`awaitedWriter`), and the pipe is opened to read once
 * one has come: what that one wrote is still in it. A pipe that was made with its writer has met it. One that is
 * given up is refused in the sentence that a device gets.
 */
async function* throughPipe(file: string, what: string, bound: PipeBound): AsyncGenerator<Buffer> {
  const stays = await nameThatStays(file)
  const writer = await awaitedWriter(stays.name)
  let pipe: FileHandle | undefined
  let withItsWriter = false
  try {
    // While a writer holds the pipe and nothing has come, the system says "try again"; with no writer it hands no bytes.
    const ask = async (): Promise<Buffer | null> => {
      if (writer.waits && !writer.came()) return Buffer.alloc(0)
      if (pipe === undefined) {
        pipe = await open(stays.name, constants.O_RDONLY | constants.O_NONBLOCK)
        withItsWriter = await madeWithItsWriter(pipe)
      }
      return pipe.read(Buffer.alloc(PIPE_CHUNK), 0, PIPE_CHUNK, null).then(
        ({ bytesRead, buffer }) => cameOf(buffer, bytesRead),
        (error: NodeJS.ErrnoException) => {
          if (error.code !== 'EAGAIN') throw error
          return null
        },
      )
    }
    // A writer that came after an asking which did not open the pipe has not been read.
    const met = (): boolean => pipe !== undefined && (withItsWriter || writer.came())
    const nobody = bound.silence ? 'wrote to for' : 'finished writing to within'
    yield* whatComes(ask, met, bound, () => new CliError(`${pathSaid(file)} is a pipe that nobody ${nobody} ${bound.most / 1000} seconds, not ${what}.`, EXIT.notFound))
  } finally {
    await writer.ended()
    await pipe?.close()
    await stays.close()
  }
}

/**
 * What a file holds, which is looked at before a byte of it is read. Whoever runs a command names the file: a
 * folder and a device are refused in one sentence, and so is a file that holds more than its reader takes. The
 * look does not bound the read: a pipe has no size to look at, a file may grow after the look, and of some
 * files the system says no size. So whatever is read comes through the one reader that counts its bytes
 * (`upTo`: as text or as bytes), and no further than the bound. A pipe with a name is read as it is written;
 * where the reader names a time, within that bound (`pipeBound`). A plain file is opened without waiting and
 * asked again what it is (`openPlain`). It is closed once it is read, but for one that `keep` is handed with all
 * that was read of it: whoever keeps it closes it.
 */
async function readOf<Read>(file: string, taken: Taken, upTo: (chunks: AsyncIterable<Buffer>, most: number) => Promise<Read>, keep?: (plain: FileHandle) => void): Promise<Read> {
  try {
    const found = await stat(file)
    if (found.isDirectory()) throw notAFile(file, found, taken)
    if (!comesAsItIsWritten(found)) {
      if (!found.isFile()) throw notAFile(file, found, taken)
      if (found.size > taken.most) throw tooLarge(pathSaid(file), taken, found.size)
    }
    const bound = pipeBound(taken)
    const asWritten = (): AsyncIterable<Buffer> => (found.isFIFO() && bound !== undefined ? throughPipe(file, taken.what, bound) : createReadStream(file))
    const plain = found.isFile() ? await openedPlain(file, taken) : undefined
    let kept = false
    try {
      // A plain file is read through the file that was opened and asked, never through its name a second time.
      const chunks = plain === undefined ? asWritten() : createReadStream(file, { fd: plain, autoClose: false })
      const read = await within(upTo(chunks, taken.most), pathSaid(file), taken)
      if (plain !== undefined && keep !== undefined) {
        keep(plain)
        kept = true
      }
      return read
    } finally {
      if (!kept) await plain?.close()
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw noFileAt(file)
    throw new CliError(`${pathSaid(file)} cannot be read: ${failureSaid(error)}`)
  }
}

/**
 * The look alone, for a door that refuses a file by its name and reads no byte of it: a path at which nothing
 * stands and a folder are refused in the sentences of the reader. Whatever else stands there is the door's to refuse.
 */
export async function refuseNoFile(file: string, taken: Pick<Taken, 'what'>): Promise<void> {
  const found = await stat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') throw noFileAt(file)
    return null
  })
  if (found?.isDirectory()) throw notAFile(file, found, taken)
}

/**
 * The text of a file, looked at before a byte of it is read and read no further than its bound.
 * @throws CliError (exit 3) when neither a plain file nor a pipe is there, (exit 4) when the text is too large
 */
export function textOf(file: string, taken: Taken): Promise<string> {
  return readOf(file, taken, textUpTo)
}

/**
 * The bytes of a file as they are, for a file that is stored: looked at and read as `textOf` reads a text.
 * @throws CliError (exit 3) when neither a plain file nor a pipe is there, (exit 4) when the file is too large
 */
export function bytesOf(file: string, taken: Taken): Promise<Buffer> {
  return readOf(file, taken, bytesUpTo)
}

/** The bytes of a file, and the plain file that they were read through, still open; none where they came through a pipe. */
export interface BytesStillOpen {
  bytes: Buffer
  opened?: FileHandle
}

/**
 * The bytes of a file as `bytesOf` reads them, with the file that was opened for it still open: what is asked of
 * that file is asked of the very file that the bytes came from. Whoever asks closes it.
 */
export async function bytesStillOpen(file: string, taken: Taken): Promise<BytesStillOpen> {
  const still: Pick<BytesStillOpen, 'opened'> = {}
  const bytes = await readOf(file, taken, bytesUpTo, (plain) => {
    still.opened = plain
  })
  return { bytes, ...still }
}

/** The refusal of a file that the reader of a drawing refuses as too large: an undo steps back from it all the same. */
export class TooLargeToOpen extends CliError {}

/** @throws CliError (exit 3) when there is no such file, (exit 4) when it is too large (`TooLargeToOpen` where the reader of a drawing says so) or not a Superglass diagram. `pipeWithin`: as `Taken.pipeWithin`. */
export async function readDiagramFile(file: string, pipeWithin?: number): Promise<{ document: ArchDocument; warnings: string[]; asRead: FileAsRead; kept: KeptNamed; written: () => unknown }> {
  const text = await textOf(file, { ...DIAGRAM_FILE, pipeWithin })
  try {
    const parsed = parseDocument(text)
    // The text was read as JSON a moment ago, without the byte-order mark that an editor may lead it with.
    return { document: parsed.doc, warnings: parsed.warnings, asRead: parsed, kept: keptNamed(parsed.kept), written: () => JSON.parse(text.replace(/^\uFEFF/, '')) }
  } catch (error) {
    const said = `${pathSaid(file)} cannot be opened: ${parserSaid(error)}`
    throw error instanceof DocumentError && error.kind === 'too-large' ? new TooLargeToOpen(said, EXIT.refused) : new CliError(said, EXIT.refused)
  }
}

/**
 * The text of a drawing's file (root diagram open), read by the reader of a file before it is handed on. A drawing
 * whose file would be longer than a drawing file may be, or that the reader refuses, has no text: it would not be
 * read again.
 */
export function diagramFileText(document: ArchDocument): string {
  const tooLong = writtenTooLong(document)
  if (tooLong) throw new CliError(drawingTooLong(tooLong), EXIT.refused)
  const text = serializeDocument(flattenToRoot(document))
  try {
    parseDocument(text)
  } catch (error) {
    throw error instanceof DocumentError ? new CliError(notWritten(parserSaid(error)), EXIT.refused) : error
  }
  return text
}

/** Writes the text of a drawing's file (`diagramFileText`), creating the folder when needed. */
export async function writeDiagramText(file: string, text: string): Promise<void> {
  const dir = path.dirname(file)
  await mkdir(dir, { recursive: true })
  const temporary = path.join(dir, `.${path.basename(file)}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    await writeFile(temporary, text, 'utf8')
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}

/** Writes the document in its file form. A drawing that has no text to write is refused before a folder or a file is made. */
export async function writeDiagramFile(file: string, document: ArchDocument): Promise<void> {
  await writeDiagramText(file, diagramFileText(document))
}

/** Opens a file to replace what it holds, or makes it, and follows no link at its name; a system without that flag (Windows) reads it as nothing. */
const REPLACING = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW

/** Said of an export whose file is a link, at every door that writes one to a name that was given. */
export const throughALink = (target: string): CliError =>
  new CliError(`${pathSaid(target)} is a link to another place, and an export is not written through a link, so nothing was written: give the path of the real file.`, EXIT.refused)

/** A folder that stands before a writing makes folders under it, and where it really is: `null` where the disk does not say. */
export interface Stood {
  readonly stood: string
  readonly real: string | null
}

/** The folders that a writing made under a folder that stood, the deepest last. */
export interface MadeFolders extends Stood {
  readonly folders: readonly string[]
}

/** Asks where a folder really is, before a writing makes folders under it. */
export const stoodAt = async (stood: string): Promise<Stood> => ({ stood, real: await realpath(stood).catch(() => null) })

/** Takes one folder away where its real path is `madeAt`, and returns what kept it: nothing, the code of the system, or that it is elsewhere. */
async function oneTakenAway(folder: string, madeAt: string): Promise<string | undefined> {
  try {
    if ((await realpath(folder)) !== madeAt) return 'elsewhere'
    await rmdir(folder)
    return undefined
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? 'kept'
  }
}

/**
 * Takes away folders that a writing made, the deepest first, each only while it is empty and still where the
 * writing made it: its real path is the real path of the folder that stood, asked before the making, with the
 * names below it. At the first that is elsewhere (a link stands at a name on the way), that holds anything, or
 * that may not be taken away, the walk ends. One that is gone already is passed over. Where the real path of
 * the folder that stood is not known, nothing is taken away.
 */
export async function takenAway({ folders, stood, real }: MadeFolders): Promise<void> {
  if (real === null) return
  for (const folder of [...folders].reverse()) {
    const kept = await oneTakenAway(folder, path.join(real, path.relative(stood, folder)))
    if (kept !== undefined && kept !== 'ENOENT') return
  }
}

/** The folders under `above` on the way down to `folder`, that folder last. */
function foldersBelow(above: string, folder: string): string[] {
  const names = path.relative(above, folder).split(path.sep).filter((name) => name !== '')
  return names.map((_, at) => path.join(above, ...names.slice(0, at + 1)))
}

/**
 * Makes the folders on the way to a file and returns the ones that this call made, the deepest last, with the
 * deepest folder that stood before and where it really is, asked before the making. Where the making ends
 * well, the system names the first folder that it made. Where it fails half way it names none: the folders
 * under the one that stood are then taken away again (`takenAway`), and the failure is handed on.
 */
async function foldersMadeFor(target: string): Promise<MadeFolders> {
  const folder = path.dirname(target)
  let deepest = folder
  while (deepest !== path.dirname(deepest) && !(await lstat(deepest).then(() => true, () => false))) deepest = path.dirname(deepest)
  const before = await stoodAt(deepest)
  const first = await mkdir(folder, { recursive: true }).catch(async (error: unknown) => {
    const stand: string[] = []
    for (const below of foldersBelow(deepest, folder)) if (await lstat(below).then(() => true, () => false)) stand.push(below)
    await takenAway({ ...before, folders: stand })
    throw error
  })
  return { ...before, folders: first === undefined ? [] : foldersBelow(path.dirname(first), folder) }
}

/**
 * Writes exported bytes, creating the folder when needed. Returns the absolute path.
 * `replace: false` is for a name that the person did not type: the file is only ever made new.
 * The bytes are written beside the name and laid at it when they are all there: a writing that is stopped or
 * that fails on the way leaves what stood.
 * A writing that is refused before its file is made takes the folders that it made away again (`takenAway`).
 * Where the folder is gone at the open, taken away by another writing that was refused, it is made again once.
 * @throws CliError (exit 4) when `replace` is false and something is there already, or when the name is a link, to a file, a folder or nothing: nothing is written
 */
export async function writeOutput(file: string, bytes: Uint8Array, { replace }: { replace: boolean } = { replace: true }): Promise<string> {
  const target = path.resolve(file)
  const makings = [await foldersMadeFor(target)]
  try {
    await laidAt(target, bytes, replace).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      makings.push(await foldersMadeFor(target))
      await laidAt(target, bytes, replace)
    })
  } catch (error) {
    for (const made of makings.reverse()) await takenAway(made)
    throw error
  }
  return target
}

/**
 * What a system or a disk says where a file cannot be made beside a name or laid at it from there: a folder that
 * takes no new file, a name that is a disk of its own, a disk without a second name for a file, a name too long.
 */
const NOT_FROM_BESIDE: ReadonlySet<string | undefined> = new Set(['EACCES', 'EPERM', 'EROFS', 'EBUSY', 'EXDEV', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'EMLINK', 'ENOENT', 'ENOTDIR', 'ENAMETOOLONG'])

/**
 * Writes the bytes to a file beside a name and lays that at the name in one step. False where the disk does not
 * take that. `stood`: the file that is replaced, whose rights the new one has; with none the name must be free.
 * @throws the failure of the disk, EEXIST where the name is not free; what stood is as it was
 */
async function laidFromBeside(target: string, bytes: Uint8Array, replace: boolean, stood: Stats | undefined): Promise<boolean> {
  const beside = path.join(path.dirname(target), `.${randomBytes(6).toString('hex')}.tmp`)
  // Where the command is ended in the middle, what lies beside goes with it.
  const away = (): void => rmSync(beside, { force: true })
  process.once('exit', away)
  try {
    await writeFile(beside, bytes, { flag: 'wx', mode: stood === undefined ? 0o666 : stood.mode & 0o600 })
    if (stood !== undefined) await chmod(beside, stood.mode & 0o777)
    if (replace) await rename(beside, target)
    else await link(beside, target)
    return true
  } catch (error) {
    if (NOT_FROM_BESIDE.has((error as NodeJS.ErrnoException).code)) return false
    throw error
  } finally {
    process.off('exit', away)
    await rm(beside, { force: true }).catch(() => undefined)
  }
}

/** Lays the bytes at a name whose folder stands: the one step of `writeOutput` that writes. */
async function laidAt(target: string, bytes: Uint8Array, replace: boolean): Promise<void> {
  const stood = await lstat(target).catch(() => undefined)
  // The look is all that a system without the flag has; elsewhere the open refuses a link that appears after it.
  if (replace && stood?.isSymbolicLink()) throw throughALink(target)
  // A pipe or a device is written into, and a file that may not be written to is refused by the open below.
  const takesAFile = stood === undefined || (stood.isFile() && (await access(target, constants.W_OK).then(() => true, () => false)))
  try {
    if (takesAFile && (await laidFromBeside(target, bytes, replace, stood))) return
    // 'wx' makes the file or fails in one step, so a file that appears after any look is not written over either.
    await writeFile(target, bytes, { flag: replace ? REPLACING : 'wx' })
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (replace && code === 'ELOOP') throw throughALink(target)
    if (replace || code !== 'EEXIST') throw error
    const there = await lstat(target).then((found) => (found.isDirectory() ? 'folder' : 'file'), () => 'file')
    throw new CliError(`There is already a ${there} at ${pathSaid(target)}, so nothing was written: use --out <file> to name the file yourself (--out replaces a file that is there).`, EXIT.refused)
  }
}

/**
 * Text given as a file or, with `-`, on standard input (`--from-ops`, `superglass apply`, `view --actions`).
 * `label` is for messages. A pipe with a name is given up where no byte of it came for `PIPE_WITHIN`: one that
 * is still written to is read to its end. Standard input is not bounded by time.
 * @throws CliError (exit 3) when neither a plain file nor a pipe is there or the pipe was silent for that long, (exit 4) when the text is larger than the server takes as one request
 */
export async function readSource(io: Io, source: string): Promise<{ text: string; label: string }> {
  if (source === '-') return { text: await within(io.readStdin(SOURCE.most), 'Standard input', SOURCE), label: 'Standard input' }
  const file = path.resolve(io.cwd, source === '~' || source.startsWith('~/') ? path.join(io.home, source.slice(1)) : source)
  return { text: await textOf(file, { ...SOURCE, pipeSilence: io.pipeWithin ?? PIPE_WITHIN }), label: pathSaid(file) }
}

/** True when two paths are the same folder, whatever links lead there (`/tmp` and `/private/tmp` on macOS). */
export async function sameFolder(a: string, b: string): Promise<boolean> {
  const real = (dir: string): Promise<string> => realpath(dir).catch(() => path.resolve(dir))
  return (await real(a)) === (await real(b))
}
