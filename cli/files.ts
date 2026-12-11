import { randomBytes } from 'node:crypto'
import { createReadStream, fstatSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isatty } from 'node:tty'
import { DEFAULT_MAX_BODY } from '../server'
import { flattenToRoot } from '../src/model/diagrams'
import type { ArchDocument } from '../src/model/types'
import { LIMITS, parseDocument, serializeDocument } from '../src/model/validate'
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
}

/**
 * A diagram's file. The model holds a diagram's text to a count of characters, and a character takes three
 * bytes of UTF-8 at the most: a file of more bytes holds no text that the model takes.
 */
const DIAGRAM_FILE: Taken = { most: LIMITS.text * 3, what: 'a diagram file', tooLargeFor: `to be ${NAME.withArticle} diagram` }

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

/**
 * What a file holds, which is looked at before a byte of it is read. Whoever runs a command names the file: a
 * folder and a device are refused in one sentence, and so is a file that holds more than its reader takes. The
 * look does not bound the read: a pipe has no size to look at, a file may grow after the look, and of some
 * files the system says no size. So whatever is read comes through the one reader that counts its bytes
 * (`upTo`: as text or as bytes), and no further than the bound.
 */
async function readOf<Read>(file: string, taken: Taken, upTo: (chunks: AsyncIterable<Buffer>, most: number) => Promise<Read>): Promise<Read> {
  try {
    const found = await stat(file)
    if (found.isDirectory()) throw new CliError(`${pathSaid(file)} is a folder, not ${taken.what}.`, EXIT.notFound)
    if (!comesAsItIsWritten(found)) {
      if (!found.isFile()) throw new CliError(`${pathSaid(file)} is a ${found.isSocket() ? 'socket' : 'device'}, not ${taken.what}.`, EXIT.notFound)
      if (found.size > taken.most) throw tooLarge(pathSaid(file), taken, found.size)
    }
    return await within(upTo(createReadStream(file), taken.most), pathSaid(file), taken)
  } catch (error) {
    if (error instanceof CliError) throw error
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new CliError(`There is no file at ${pathSaid(file)}.`, EXIT.notFound)
    throw new CliError(`${pathSaid(file)} cannot be read: ${failureSaid(error)}`)
  }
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

/** @throws CliError (exit 3) when there is no such file, (exit 4) when it is too large or not a Superglass diagram */
export async function readDiagramFile(file: string): Promise<{ document: ArchDocument; warnings: string[] }> {
  const text = await textOf(file, DIAGRAM_FILE)
  try {
    const parsed = parseDocument(text)
    return { document: parsed.doc, warnings: parsed.warnings }
  } catch (error) {
    throw new CliError(`${pathSaid(file)} cannot be opened: ${parserSaid(error)}`, EXIT.refused)
  }
}

/** Writes the document in its file form (root diagram open), creating the folder when needed. */
export async function writeDiagramFile(file: string, document: ArchDocument): Promise<void> {
  const dir = path.dirname(file)
  await mkdir(dir, { recursive: true })
  const temporary = path.join(dir, `.${path.basename(file)}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    await writeFile(temporary, serializeDocument(flattenToRoot(document)), 'utf8')
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}

/**
 * Writes exported bytes, creating the folder when needed. Returns the absolute path.
 * `replace: false` is for a name that the person did not type: the file is only ever made new.
 * @throws CliError (exit 4) when `replace` is false and something is there already: nothing is written
 */
export async function writeOutput(file: string, bytes: Uint8Array, { replace }: { replace: boolean } = { replace: true }): Promise<string> {
  const target = path.resolve(file)
  await mkdir(path.dirname(target), { recursive: true })
  try {
    // 'wx' makes the file or fails in one step, so a file that appears after any look is not written over either.
    await writeFile(target, bytes, replace ? {} : { flag: 'wx' })
  } catch (error) {
    if (replace || (error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const there = await lstat(target).then((found) => (found.isDirectory() ? 'folder' : 'file'), () => 'file')
    throw new CliError(`There is already a ${there} at ${pathSaid(target)}, so nothing was written: use --out <file> to name the file yourself (--out replaces a file that is there).`, EXIT.refused)
  }
  return target
}

/**
 * Text given as a file or, with `-`, on standard input (`--from-ops`, `superglass apply`, `view --actions`).
 * `label` is for messages.
 * @throws CliError (exit 3) when neither a plain file nor a pipe is there, (exit 4) when the text is larger than the server takes as one request
 */
export async function readSource(io: Io, source: string): Promise<{ text: string; label: string }> {
  if (source === '-') return { text: await within(io.readStdin(SOURCE.most), 'Standard input', SOURCE), label: 'Standard input' }
  const file = path.resolve(io.cwd, source === '~' || source.startsWith('~/') ? path.join(io.home, source.slice(1)) : source)
  return { text: await textOf(file, SOURCE), label: pathSaid(file) }
}

/** True when two paths are the same folder, whatever links lead there (`/tmp` and `/private/tmp` on macOS). */
export async function sameFolder(a: string, b: string): Promise<boolean> {
  const real = (dir: string): Promise<string> => realpath(dir).catch(() => path.resolve(dir))
  return (await real(a)) === (await real(b))
}
