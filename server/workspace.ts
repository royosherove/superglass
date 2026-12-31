import { randomBytes } from 'node:crypto'
import { createReadStream, existsSync, watch } from 'node:fs'
import type { FSWatcher, Stats } from 'node:fs'
import { mkdir, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PastBound, textUpTo } from '../cli/io'
import { applyOps, checkAnswer, createFromOps, summarize, withKeptRun, withKeptRunsOf } from '../src/api'
import type { CheckAnswer, CheckAsked, OpResult } from '../src/api'
import type { ApplyOptions } from '../src/api/ops'
import type { DocumentSummary } from '../src/api'
import { withEqualJoined } from '../src/api/equalWarnings'
import { copiesByOriginal, withCopies } from '../src/api/copiesCheck'
import type { CopiesBehind, CopiesRead } from '../src/api/copiesCheck'
import { followedCopy, updateOf } from '../src/api/followLive'
import { followsOf } from '../src/api/followSaid'
import { namesOriginals, originalId, readOriginals, updatesCopies } from '../src/api/originals'
import type { Originals } from '../src/api/originals'
import { isFoundId, isPlainId, LONGEST_FOUND_ID, LONGEST_ID, show, showId, showLines, showSome } from '../src/api/fields'
import { goneWith } from '../src/api/goneWith'
import type { Gone } from '../src/api/goneWith'
import { inPlaceOf } from '../src/api/inPlaceOf'
import { aLetterAway, noDiagramSaid } from '../src/api/missingDiagram'
import type { NextFacts } from '../src/api/next'
import { endedWith, NONE_CHANGED, NONE_MADE, NONE_REPLACED } from '../src/api/refusedEnds'
import type { CameOfIt } from '../src/api/refusedEnds'
import { takenSaid } from '../src/api/takenId'
import { drawingTooLong, notWritten } from '../src/api/tooLongSaid'
import { unreadBendAnswer } from '../src/api/unreadBend'
import type { FileAsRead } from '../src/api/unreadBend'
import { flattenToRoot } from '../src/model/diagrams'
import { fileNameParts, fileNameWritten, fileNamesRead } from '../src/model/fileEnds'
import { cutTo, nameTyped } from '../src/model/line'
import { otherNameSaid, sameName } from '../src/api/otherName'
import type { OtherNamed } from '../src/api/otherName'
import type { ArchDocument, RunSummary } from '../src/model/types'
import { DocumentError, keptNamed, LIMITS, parseDocument, serializeDocument } from '../src/model/validate'
import type { KeptNamed, ParsedDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { brandsOf } from './brands'
import type { CopiesFolder } from './copies'
import { copiesBehind, followedRings, followingIn, forgetCopies, noteCopies, notNoted, originalsTold } from './copies'
import { BY_FOLLOWING, CopiesFollow } from './copiesFollow'
import type { HolderFollowed } from './copiesFollow'
import { DIAGRAM_FILE_BYTES } from './diagramBytes'
import { askToKeepReplaced, depth, forget, keepReplaced, remember, saidOfAStep, stepBack, stepBackFromShut, withWayOut } from './history'
import { failureFromWorkspaceOn } from './pathFromWorkspace'
import { TurnsByKey } from './turnsByKey'

/**
 * The workspace: a folder of files, one diagram each: its id, then the ending of a drawing's file.
 *
 * - The file is the truth. Diagrams are validated with `parseDocument` when read and written with
 *   `serializeDocument`, atomically (a temporary file, then a rename), so a reader never sees half a file.
 * - Every diagram has a revision: a counter kept in memory that goes up by one with every change, whoever
 *   made it. A file changed behind the workspace's back (an editor, git, another program) is noticed by its
 *   modification time and size, and counts as a change too.
 * - Changes are announced to listeners (`onChange`), which is what the event stream of the server sends on.
 * - Work on one diagram is done one step at a time, so two requests cannot interleave a read-modify-write.
 * - Every change made through the workspace can be taken back: what the file held before is kept in a hidden
 *   `.history` folder (see history.ts), and `undo` restores it, one step per call.
 * - A file is found under every ending that is read (src/model/fileEnds.ts) and is written back under the
 *   ending that it has; a new one gets the ending that is written. An id whose file lies under more than one
 *   ending is listed once and served under none of them: the earlier states are kept by id, so `undo` would
 *   lay the state of one file into the other.
 */

export type WorkspaceErrorCode = 'not-found' | 'conflict' | 'exists' | 'invalid' | 'unreadable' | 'not-kept'

/** A refusal with a message for whoever asked. `status` is the HTTP status it maps to. */
export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode
  readonly status: number
  /** For `conflict`: the revision the diagram is at. */
  readonly revision?: number
  /** For a refused op: its index in the batch. */
  readonly opIndex?: number
  /** For `exists`: the id that is taken, so that a door can say its own way on. */
  readonly taken?: string
  /** For `exists`, where the id was made from the name: the diagram that has it and is called otherwise, for the same end. */
  readonly standing?: OtherNamed
  /** For `not-found`: the id that no diagram has, so that a door can say its own way on, and one that a diagram has, a letter away. */
  readonly missing?: string
  readonly near?: string
  /** For a refused new diagram, `made: false`; for a refused batch, `changed: false`. */
  readonly came: CameOfIt

  /** `details.cause` is the failure of the system behind the refusal, kept as the error's cause for the log of whoever serves the workspace: no message holds it. */
  constructor(code: WorkspaceErrorCode, message: string, details: { revision?: number; opIndex?: number; taken?: string; standing?: OtherNamed; missing?: string; near?: string; came?: CameOfIt; cause?: unknown } = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause })
    this.name = 'WorkspaceError'
    this.code = code
    this.status = { 'not-found': 404, conflict: 409, exists: 409, invalid: 400, unreadable: 422, 'not-kept': 409 }[code]
    this.revision = details.revision
    this.opIndex = details.opIndex
    this.taken = details.taken
    this.standing = details.standing
    this.missing = details.missing
    this.near = details.near
    this.came = details.came ?? {}
  }

  /** This refusal with what came of it: as a field, and as its last sentence where one is given. */
  ended(came: CameOfIt, end?: string): WorkspaceError {
    return new WorkspaceError(this.code, end === undefined ? this.message : endedWith(this.message, end), { ...this, cause: this.cause, came })
  }
}

/** A drawing that was built and not written yet, with what the validator and the ops had to say. */
interface Built {
  doc: ArchDocument
  warnings: string[]
  results?: OpResult[]
  next?: NextFacts
}

/** The refusal of a diagram whose file the reader refuses as too large, with the way out where one stands (`withWayOut`): `undo` steps back from it all the same. */
class TooLargeToOpen extends WorkspaceError {
  constructor(message: string) {
    super('unreadable', message)
  }
}

export interface DiagramInfo {
  /** The diagram's name in the workspace: its file name without the ending. */
  id: string
  name: string
  /** File name inside the workspace folder. */
  file: string
  revision: number
  /** When the file last changed, ISO 8601. */
  modified: string
  layers: number
  shapes: number
  connectors: number
  subDiagrams: number
  /** Present instead of the counts when the file cannot be read as a diagram. */
  error?: string
}

export interface StoredDiagram {
  id: string
  document: ArchDocument
  revision: number
  modified: string
  /** Repairs the validator made when the file was read or the document was received. */
  warnings: string[]
  /** The names of the properties that the file holds and this build keeps without knowing them (`ParsedDocument.kept`): the first `KEPT_NAMED` of them. */
  keptProperties: string[]
  /** How many such names there are in all. */
  keptPropertiesCount: number
}

export interface ChangeEvent {
  id: string
  kind: 'created' | 'updated' | 'deleted'
  /** The revision after the change (the last one, for `deleted`). */
  revision: number
  /** Who made the change: the client label the request carried, or `file` for a change made on disk. */
  by: string
  modified: string
}

export interface WriteOptions {
  /** Refuse unless the diagram is at this revision. */
  ifRevision?: number
  /** Who is making the change (reported in the change event). */
  by?: string
  /** Work out what the change would do and report it, without changing anything. */
  dryRun?: boolean
  /** Operations: refuse them where they would leave a warning. */
  strict?: boolean
  /**
   * Operations: the interface the person the change is for works in, so that `connect` draws a connector as
   * that interface would (ai-factory-spec.md, 12.1). Absent: AI factory, the app's default.
   */
  interface?: 'factory' | 'basic'
  /**
   * Operations: bring up to date only the copies that this workspace noted (./copies.ts). A batch that goes to
   * every diagram says so: which diagrams a drawing of somebody else takes in is not for that drawing to say.
   */
  notedCopies?: boolean
}

/** What a batch came to. */
interface Applied {
  results: OpResult[]
  changed: boolean
  dryRun?: true
  next?: NextFacts
  /** The diagrams that hold a copy of this one and are behind it now. */
  copies?: CopiesBehind
}

/** Said in place of an original that is not read. */
const NOT_NOTED = 'this workspace did not put that copy there.'

/** A line for each copy that stays as it is because this workspace did not note it. */
const notNotedSaid = (drawing: ArchDocument, skipped: readonly string[]): string[] =>
  [...copiesByOriginal(drawing)].flatMap(([of, copies]) => (skipped.includes(of) ? [`${showSome(copies, ({ id }) => id)} ${copies.length === 1 ? 'says that it is a copy' : 'say that they are copies'} of ${show(of)}, and this workspace did not put ${copies.length === 1 ? 'it there: it stays as it is' : 'them there: they stay as they are'}. Taking it would put what ${show(of)} holds into this drawing: ask the person first.`] : []))

export interface NewDiagram {
  /** The id to give it. Default: made from the name, with a number added when taken. */
  id?: string
  name?: string
  /** A full document to start from. */
  document?: unknown
  /** Operations to apply to the new (or given) document. */
  ops?: readonly unknown[]
  /** Where the id is taken: put the new drawing in the place of the one that has it, as a step that `undo` takes back. */
  replace?: boolean
  /** Work out what would be made, or with `replace` what would become of the one that stands: answer that, or refuse as the call in earnest would, and write nothing. */
  dryRun?: boolean
  /** With `ops`: refuse them where they would leave a warning. */
  strict?: boolean
}

/** What became of a new drawing that was sent with `replace`. */
interface PutInPlace {
  /** No diagram had the id: this one was made. */
  created: boolean
  /** False where the diagram was this drawing already: nothing was written. */
  changed: boolean
  /** How much the drawing held that stood there. */
  before?: DocumentSummary
  /** How many of its stories and explanations are not in the new one; left out where none is missing. */
  gone?: Gone
  /** Nothing was written: the answer says what would be. */
  dryRun?: true
}

interface Entry {
  doc: ArchDocument
  revision: number
  /** The file as it was last read or written; a difference means someone else changed it. */
  mtimeMs: number
  size: number
  warnings: string[]
  /** What the reading of the file as it lies did not read as written: asked where a batch that changes nothing takes a bend off. */
  asRead: FileAsRead
  kept: string[]
}

/** The letters and digits of a text as an id has them: lower case, dashes for everything else. Empty where the text has none. */
function slugOf(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
}

/** A workspace id made from a diagram name. */
export function slugify(name: string): string {
  return slugOf(name) || 'diagram'
}

/** True for a name that is safe to use as a file name inside the workspace folder. */
export function isSafeName(id: string): boolean {
  return isFoundId(id) && path.basename(id) === id
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT'
}

/** The id of the diagram that a file of the folder holds, by the file's name: none for a name that begins with a dot, or that has no ending of a drawing's file. */
function idOfFile(name: string): string | undefined {
  return name.startsWith('.') ? undefined : fileNameParts('drawing', name)?.stem
}

/**
 * The diagrams among the names of a folder's files: each id with the names of its files as they lie, in the
 * order in which the endings are read. An id with more than one file is served under none of them.
 */
export function diagramsAmong(names: readonly string[]): Map<string, string[]> {
  const lying = new Set(names)
  const ids = new Set(names.flatMap((name) => idOfFile(name) ?? []))
  return new Map([...ids].map((id) => [id, fileNamesRead('drawing', id).filter((name) => lying.has(name))]))
}

/**
 * The names of an id's files that lie in a folder, in the order in which the endings are read. The disk is asked
 * at each call, and a name that it cannot hold, as one too long for it, is not there.
 */
const lyingIn = (dir: string, id: string): string[] => fileNamesRead('drawing', id).filter((name) => existsSync(path.join(dir, name)))

/** The file of a diagram in a folder as it lies: the first of its files that are there, else the name that a new file is written with. */
export function diagramFile(dir: string, id: string): string {
  return path.join(dir, lyingIn(dir, id)[0] ?? fileNameWritten('drawing', id))
}

export { DIAGRAM_FILE_BYTES }

/** Why a diagram's file is not opened, said of a file that holds more than `DIAGRAM_FILE_BYTES`. */
const TOO_LARGE = `it holds more than ${DIAGRAM_FILE_BYTES / 1024 / 1024} MB, too much to be ${NAME.withArticle} diagram.`

/** Why what stands under a diagram's name is not opened, by the look at it alone: a folder, what is no plain file, a file too large; nothing for a file that is read. */
function notOpened(found: Stats): string | undefined {
  if (found.isDirectory()) return 'it is a folder, not a diagram file.'
  if (!found.isFile()) return 'it is a device, a pipe or a socket, not a diagram file.'
  return found.size > DIAGRAM_FILE_BYTES ? TOO_LARGE : undefined
}

/** A diagram's file named for a message: its id on one line and in letters alone, since a file's name may hold a mark, then the ending that the file has. */
const fileSaid = (id: string, name: string): string => `${showLines(id) === id ? id : show(id)}${name.slice(id.length)}`

/** The one place of what is said of a diagram's file that cannot be opened, and why; `cause` is the failure of the system where it gave one. */
const cannotBeOpened = (id: string, file: string, why: string, cause?: unknown): WorkspaceError =>
  new WorkspaceError('unreadable', `${fileSaid(id, path.basename(file))} cannot be opened: ${why}`, { cause })

/**
 * Why an error says that a file is not read: its first line, in letters alone, since it may quote a few letters of
 * the file. Where `dir` is given the error is the system's, which names the file by its whole path: it is said from the workspace folder on.
 */
const whyOf = (error: unknown, dir?: string): string => {
  const said = dir === undefined ? (error instanceof Error ? error.message : String(error)) : failureFromWorkspaceOn(error, dir)
  return showLines(said.split('\n')[0])
}

/**
 * Why a file of the workspace that is a link to one outside it is no diagram: the sentence of the reader without the
 * letters of the file that the parser quotes. Where the parser knows the place of the mistake, that is said.
 */
function whyLinkedOf(error: DocumentError): string {
  if (error.kind !== 'not-json' && error.kind !== 'damaged') return whyOf(error)
  const place = /\(line (\d{1,9}) column (\d{1,9})\)\)\.$/.exec(error.message)
  return `This is not ${NAME.withArticle} diagram: it is not valid JSON${place ? `: the mistake is at line ${place[1]}, column ${place[2]}` : ''}. The file is a link that leads out of the workspace.`
}

/** Whether a file of this folder is, once its links are followed, one that lies outside it. */
async function leadsOut(dir: string, file: string): Promise<boolean> {
  try {
    const way = path.relative(await realpath(dir), await realpath(file))
    return way === '..' || way.startsWith(`..${path.sep}`) || path.isAbsolute(way)
  } catch {
    // Nobody can tell where it leads: it is held for one that leads out.
    return true
  }
}

/**
 * True where a file's time and size are those of the last look at it: it did not change since. Where the file's
 * number on the disk and the time at which its entry last changed are kept too, both must be those of the look:
 * another file under the same name, and the same file written with its time set back, are not as it was.
 */
const asItWas = (kept: { mtimeMs: number; size: number; ino?: number; ctimeMs?: number }, found: Stats): boolean =>
  kept.mtimeMs === found.mtimeMs &&
  kept.size === found.size &&
  (kept.ino === undefined || kept.ino === found.ino) &&
  (kept.ctimeMs === undefined || kept.ctimeMs === found.ctimeMs)

/** What is said where the file of a diagram changed between its reading and the write. `drawing`: how the sentence names it. */
export const changedMeanwhile = (drawing: string): string =>
  `${drawing} was changed by another program while this was worked out, so nothing was written. Send it again: it then works on the drawing as it is now.`

/** What is said of an id whose file lies under more than one ending: its files, and the way on. */
const liesTwice = (id: string, names: readonly string[]): string =>
  `${showId(id)} has ${names.length} files in the workspace, ${names.map((name) => fileSaid(id, name)).join(' and ')}: rename all but one, and each is then a diagram of its own.`

/**
 * Refuses an id that lies in a folder under more than one ending, as the workspace refuses it: for the command
 * line where it changes a file that is given by its path, since the earlier states of both files are kept under
 * that one id.
 * @throws WorkspaceError `unreadable`
 */
export function refuseLyingTwice(dir: string, id: string): void {
  const lying = lyingIn(dir, id)
  if (lying.length > 1) throw new WorkspaceError('unreadable', liesTwice(id, lying))
}

/** Said after a way on that names the file that is there. */
const REPLACES = ', which replaces what that file holds'

/**
 * The ways on of each door that writes where its caller says, in the words of that door: of an export, of a new
 * diagram, of a copy, and of an export that an agent asks for, which never replaces the file of a diagram.
 */
const WAYS_ON = {
  export: (there: string): string => `export to another name or folder, or to ${there}${REPLACES}`,
  new: (there: string): string => `write the new diagram to a file of another name or in another folder, or to ${there} with --force${REPLACES}`,
  copy: (there: string): string => `write the copy to another name or folder, or to ${there}${REPLACES}`,
  agentExport: (): string => 'export to another name or folder',
}

/** What is said of a path at which a new file would be an id's second one: the file that is there, and the ways on of the door that asks. */
const secondFile = (id: string, there: string, waysOn: (there: string) => string): string =>
  `${showId(id)} already has a file in the workspace, ${fileSaid(id, there)}, and the workspace opens no diagram that has two files: ${waysOn(fileSaid(id, there))}.`

/**
 * Refuses a path at which a new file would be an id's second one in a workspace's folder: for a door that writes
 * where its caller says, an export, a new diagram or a copy, asked before anything is written and answered with the ways
 * on of that door. A path that names a file that is there, a path in another folder and a name that the workspace
 * does not list are let through.
 * @throws WorkspaceError `exists`
 */
export function refuseSecondFile(dir: string, file: string, door: keyof typeof WAYS_ON = 'export'): void {
  const target = path.resolve(file)
  const id = idOfFile(path.basename(target))
  if (path.dirname(target) !== path.resolve(dir) || id === undefined || !isSafeName(id) || existsSync(target)) return
  const [there] = lyingIn(dir, id)
  if (there !== undefined) throw new WorkspaceError('exists', secondFile(id, there, WAYS_ON[door]))
}

export class Workspace {
  readonly dir: string
  private readonly entries = new Map<string, Entry>()
  /** By id, what was said of a file whose bytes came and were refused, with the file as it lay at the look before the read: its name, time, size, number on the disk and the time at which its entry last changed. */
  private readonly refusals = new Map<string, { file: string; mtimeMs: number; size: number; ino: number; ctimeMs: number; said: string; tooLarge: boolean }>()
  /** What is asked of each diagram, one after the other, by its id. */
  private readonly turns = new TurnsByKey()
  private readonly listeners = new Set<(event: ChangeEvent) => void>()
  private watcher: FSWatcher | null = null
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly copiesFollow: CopiesFollow
  /** The revision at which the copies in a diagram followed last. */
  private readonly followedAt = new Map<string, number>()

  constructor(dir: string) {
    this.dir = path.resolve(dir)
    this.copiesFollow = new CopiesFollow({ dir: this.dir, follow: (holder, originals) => this.follow(holder, originals) })
    // Beside a watched folder the copies follow by the clock, else where `copiesFollowNow` is asked.
    this.onChange((event) => this.copiesFollow.heard(event, this.watcher !== null))
  }

  /* ---------------------------------------------------------------- events */

  /** Calls `listener` after every change. Returns a function that stops it. */
  onChange(listener: (event: ChangeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: ChangeEvent): void {
    for (const listener of [...this.listeners]) listener(event)
  }

  /**
   * Starts noticing files that change on disk as it happens, so listeners hear about edits made by other
   * programs. Without it such changes are still noticed, but only when the diagram is next asked for.
   */
  async watch(): Promise<void> {
    if (this.watcher) return
    await mkdir(this.dir, { recursive: true })
    this.watcher = watch(this.dir, { persistent: false }, (_event, file) => {
      const id = typeof file === 'string' ? idOfFile(file) : undefined
      if (id === undefined) return
      // Editors write in several steps; wait for the file to settle.
      clearTimeout(this.pending.get(id))
      this.pending.set(
        id,
        setTimeout(() => {
          this.pending.delete(id)
          this.refresh(id).catch(() => undefined)
        }, 120),
      )
    })
    // A watcher that fails (the folder was removed) must not take the server down.
    this.watcher.on('error', () => this.close())
  }

  close(): void {
    this.watcher?.close()
    this.watcher = null
    for (const timer of this.pending.values()) clearTimeout(timer)
    this.pending.clear()
    this.copiesFollow.close()
  }

  /** Has the copies follow that wait for a changed original, and ends once they did: before a server or a command ends. */
  copiesFollowNow(): Promise<void> {
    return this.copiesFollow.now()
  }

  /** Tells of a change that was written to a diagram's file by its path and not through this workspace. */
  writtenBeside(id: string, by: string): void {
    this.copiesFollow.heard({ id, kind: 'updated', by }, false)
  }

  /**
   * Brings the copies in `holder` that follow one of these originals up to date, as one change like any other. Those that
   * an update would take something from stay as they are (src/api/followLive.ts). The originals are read once, and the
   * change is laid on the diagram as it was read, or tried again on what somebody wrote meanwhile.
   */
  private async follow(holder: string, from: readonly string[]): Promise<HolderFollowed> {
    for (let tries = 0; tries < 5; tries += 1) {
      const { document, revision } = await this.get(holder)
      const follows = followingIn(this.dir, holder, document)
      const copies = Object.values(document.diagrams ?? {}).filter(({ id, copyOf }) => copyOf !== undefined && follows.has(id) && from.includes(copyOf))
      if (copies.length === 0) return 'same'
      const originals = await this.originalsFor(from.map((of) => ({ op: 'updateFromOriginal', from: of })), holder, document)
      if (originals === undefined) return 'same'
      const ops: unknown[] = []
      let doc = document
      for (const { id } of copies) {
        const came = followedCopy(doc, id, originals)
        if ('doc' in came) {
          doc = came.doc
          ops.push(updateOf(id))
        }
        // Others are answered between two copies.
        await new Promise((resolve) => setImmediate(resolve))
      }
      if (ops.length === 0) return 'same'
      try {
        return (await this.applyWith(originals, holder, ops, { by: BY_FOLLOWING, ifRevision: revision }, () => undefined, true)).changed ? 'changed' : 'same'
      } catch (error) {
        if (!(error instanceof WorkspaceError) || error.code !== 'conflict') throw error
      }
    }
    return 'busy'
  }

  /* ----------------------------------------------------------------- files */

  /**
   * The file of this id as it lies: the one file among `lying`, the names of its files that are there (the disk
   * is asked where none are given); where none lies, the name that a new file is written with.
   * @throws WorkspaceError `unreadable` where more than one lies: what was held of the id is of one of them, and is dropped
   */
  private fileOf(id: string, lying: readonly string[] = lyingIn(this.dir, id)): string {
    if (lying.length > 1) {
      this.entries.delete(id)
      throw new WorkspaceError('unreadable', liesTwice(id, lying))
    }
    return path.join(this.dir, lying[0] ?? fileNameWritten('drawing', id))
  }

  private static stamp(entry: Entry): string {
    return new Date(entry.mtimeMs).toISOString()
  }

  /**
   * The diagram as it is on disk right now, reading the file only when it changed since last time: a file whose
   * bytes came and were refused is answered by what was said of it for as long as the same file lies under the
   * same name as the look found it: a change of its time, its size, its rights or its place has it read again.
   * `lying` are the names of its files that are there, where the caller has just read the folder.
   * Call inside the diagram's turn.
   */
  private async load(id: string, lying?: readonly string[]): Promise<Entry> {
    if (!isSafeName(id)) throw await this.missing(id)
    const file = this.fileOf(id, lying)
    const known = this.entries.get(id)
    let info: Stats
    try {
      info = await stat(file)
    } catch (error) {
      // What stands under the name and cannot be looked at, as a link that points at itself, is one file that cannot be opened: nothing is kept of it.
      if (!isMissing(error)) throw cannotBeOpened(id, file, whyOf(error, this.dir), error)
      this.refusals.delete(id)
      if (known) {
        this.entries.delete(id)
        this.emit({ id, kind: 'deleted', revision: known.revision, by: 'file', modified: new Date().toISOString() })
      }
      throw await this.missing(id)
    }
    // Looked at before a byte is read: a folder or a device is never opened, and a device may give bytes without end.
    const refused = notOpened(info)
    if (refused !== undefined) throw cannotBeOpened(id, file, refused)
    const refusal = this.refusals.get(id)
    if (refusal && refusal.file === file && asItWas(refusal, info)) throw refusal.tooLarge ? await this.tooLargeToOpen(id, refusal.said) : new WorkspaceError('unreadable', refusal.said)
    if (known && asItWas(known, info)) return known

    // What is said of bytes that came and were refused is kept with the file as the look found it.
    const refuse = (why: string, tooLarge = false): Promise<WorkspaceError> | WorkspaceError => {
      const { message } = cannotBeOpened(id, file, why)
      this.refusals.set(id, { file, mtimeMs: info.mtimeMs, size: info.size, ino: info.ino, ctimeMs: info.ctimeMs, said: message, tooLarge })
      return tooLarge ? this.tooLargeToOpen(id, message) : new WorkspaceError('unreadable', message)
    }
    let text: string
    try {
      // The look does not bound the read: a file may grow after it, and of some files the system says no size.
      text = await textUpTo(createReadStream(file), DIAGRAM_FILE_BYTES)
    } catch (error) {
      if (isMissing(error)) throw await this.missing(id)
      // Where the system gave no bytes nothing is kept: the next ask tries the file again.
      throw error instanceof PastBound ? await refuse(TOO_LARGE) : cannotBeOpened(id, file, whyOf(error, this.dir), error)
    }
    let parsed
    try {
      parsed = parseDocument(text)
    } catch (error) {
      const why = error instanceof DocumentError && (await leadsOut(this.dir, file)) ? whyLinkedOf(error) : whyOf(error)
      throw await refuse(why, error instanceof DocumentError && error.kind === 'too-large')
    }
    this.refusals.delete(id)
    const entry: Entry = {
      doc: parsed.doc,
      revision: known ? known.revision + 1 : 1,
      mtimeMs: info.mtimeMs,
      size: info.size,
      warnings: parsed.warnings,
      asRead: parsed,
      kept: parsed.kept,
    }
    this.entries.set(id, entry)
    if (known) this.emit({ id, kind: 'updated', revision: entry.revision, by: 'file', modified: Workspace.stamp(entry) })
    return entry
  }

  /** The refusal of a diagram whose file the reader refuses as too large: what was said of the file, and the way out where an earlier state is kept. */
  private async tooLargeToOpen(id: string, said: string): Promise<TooLargeToOpen> {
    return new TooLargeToOpen(await withWayOut(said, this.dir, id))
  }

  /**
   * Writes the document and returns what the file now holds. Call inside the diagram's turn.
   * `from` is the diagram as it was read when the document was made from it: where its file is no longer that one,
   * nothing is written. `undoable`: what it held is kept, so the change can be taken back. With `whole` another
   * drawing goes in its place, which is not done where what it held cannot be kept.
   * @throws WorkspaceError `conflict` or `not-kept`: nothing was written
   */
  private async store(
    id: string,
    doc: ArchDocument,
    revision: number,
    warnings: string[],
    { from, undoable = false, whole = false }: { from?: Entry | null; undoable?: boolean; whole?: boolean } = {},
  ): Promise<Entry> {
    await mkdir(this.dir, { recursive: true })
    // Asked before anything is kept: an id that lies twice is refused with its earlier states as they were.
    const file = this.fileOf(id)
    const text = serializeDocument(flattenToRoot(doc))
    // Read before anything is kept or written: what the reader of a file refuses is not laid where only that reader could open it.
    const reread = Workspace.readAsWritten(text)
    const temporary = path.join(this.dir, `.${id}.${randomBytes(6).toString('hex')}.tmp`)
    try {
      await writeFile(temporary, text, 'utf8')
      if (from) await this.refuseChanged(id, file, from)
      if (from && undoable && whole) {
        const notKept = await keepReplaced(this.dir, id, serializeDocument(flattenToRoot(from.doc)))
        if (notKept !== null) throw new WorkspaceError('not-kept', notKept)
      } else if (from && undoable) await remember(this.dir, id, serializeDocument(flattenToRoot(from.doc)))
      await rename(temporary, file)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined)
      throw error
    }
    const info = await stat(file)
    // What is kept is what a fresh read of the file would give: memory and disk never disagree.
    const entry: Entry = { doc: reread.doc, revision, mtimeMs: info.mtimeMs, size: info.size, warnings: [...warnings, ...reread.warnings], asRead: reread, kept: reread.kept }
    this.entries.set(id, entry)
    this.refusals.delete(id)
    return entry
  }

  /** Refuses a write over a file that another program wrote, or took away, after it was read. Asked last before the write. */
  private async refuseChanged(id: string, file: string, from: Entry): Promise<void> {
    const found = await stat(file).catch(() => null)
    if (found === null || !asItWas(from, found)) throw new WorkspaceError('conflict', changedMeanwhile(showId(id)), found === null ? {} : { revision: from.revision + 1 })
  }

  /**
   * What the reader of a file makes of the text that is about to be written, or that a dry run would write. A text
   * longer than a file may be, which is not read again, or one that the reader refuses is the caller's to mend,
   * and nothing was written.
   */
  private static readAsWritten(text: string): ParsedDocument {
    if (text.length > LIMITS.text) throw new WorkspaceError('invalid', drawingTooLong({ characters: text.length, moreThan: false }))
    try {
      return parseDocument(text)
    } catch (error) {
      throw error instanceof DocumentError ? new WorkspaceError('invalid', notWritten(error.message)) : error
    }
  }

  /** A drawing that no file holds, as it would be read back: refused where the reader of its file would refuse it. */
  private static unwritten({ doc, warnings }: Pick<Built, 'doc' | 'warnings'>): Entry {
    const reread = Workspace.readAsWritten(serializeDocument(flattenToRoot(doc)))
    return { doc: reread.doc, revision: 0, mtimeMs: Date.now(), size: 0, warnings: [...warnings, ...reread.warnings], asRead: reread, kept: reread.kept }
  }

  private static stored(id: string, entry: Entry): StoredDiagram {
    return { id, document: entry.doc, revision: entry.revision, modified: Workspace.stamp(entry), warnings: entry.warnings, ...keptNamed(entry.kept) }
  }

  /** Looks at the file again and announces a change made on disk. Used by the watcher. */
  private refresh(id: string): Promise<void> {
    return this.turns.take(id, async () => {
      const known = this.entries.has(id)
      try {
        const entry = await this.load(id)
        if (!known) this.emit({ id, kind: 'created', revision: entry.revision, by: 'file', modified: Workspace.stamp(entry) })
      } catch (error) {
        if (!(error instanceof WorkspaceError)) throw error
      }
    })
  }

  /* ------------------------------------------------------------------- api */

  /** Every diagram in the folder, by id. A file that cannot be read, and an id that lies twice, is listed with its `error`. */
  async list(): Promise<DiagramInfo[]> {
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch (error) {
      if (isMissing(error)) return []
      throw error
    }
    const found = diagramsAmong(names)
    // A list asks for no id whose file is gone, so what is kept of a refused file that lies there no more is dropped here.
    for (const id of this.refusals.keys()) if (!found.has(id)) this.refusals.delete(id)
    const out: DiagramInfo[] = []
    for (const [id, files] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
      const [file] = files
      try {
        const entry = await this.turns.take(id, () => this.load(id, files))
        const counts = summarize(entry.doc)
        out.push({
          id,
          name: entry.doc.name,
          file,
          revision: entry.revision,
          modified: Workspace.stamp(entry),
          layers: counts.layers,
          shapes: counts.totalShapes,
          connectors: counts.totalConnectors,
          subDiagrams: counts.subDiagrams,
        })
      } catch (error) {
        if (!(error instanceof WorkspaceError)) throw error
        if (error.code === 'not-found') continue
        out.push({ id, name: id, file, revision: 0, modified: new Date(0).toISOString(), layers: 0, shapes: 0, connectors: 0, subDiagrams: 0, error: error.message })
      }
    }
    return out
  }

  /** @throws WorkspaceError `not-found` or `unreadable` */
  get(id: string): Promise<StoredDiagram> {
    return this.turns.take(id, async () => Workspace.stored(id, await this.load(id)))
  }

  /** The refusal of an id that no diagram has. */
  private async missing(id: string): Promise<WorkspaceError> {
    const near = aLetterAway(id, [...diagramsAmong(await readdir(this.dir).catch(() => [])).keys()].filter(isSafeName))
    return new WorkspaceError('not-found', noDiagramSaid(id, { near }), { missing: id, near })
  }

  /** Whether a file of this id lies in the folder, under any ending that is read. */
  private exists(id: string): boolean {
    return lyingIn(this.dir, id).length > 0
  }

  /**
   * The first id that no diagram has: the one asked for, then with -2, -3 and on. */
  private freeId(base: string): string {
    let id = base
    for (let n = 2; this.exists(id); n++) id = `${base}-${n}`
    return id
  }

  /**
   * What the refusal of an id for a new diagram ends with: the id made of the same letters that would pass, and
   * nothing where the text has no letter or digit, or is longer than any id. `replace`: that one may be taken.
   */
  private wouldPass(sent: unknown, replace = false): string {
    const id = typeof sent === 'string' && sent.length <= LONGEST_FOUND_ID ? slugOf(sent) : ''
    if (id === '') return ''
    const free = replace ? id : this.freeId(id)
    return free === id ? ` Use "${id}".` : ` Use "${free}": "${id}" is taken.`
  }

  /** The refusal of an id that a new diagram cannot have, with one that it can. */
  notAnIdSaid(sent: unknown, replace = false): string {
    return `"id" must be 1 to ${LONGEST_ID} lower-case letters, digits, "-" or "_", starting with a letter or digit; got ${showId(sent)}.${this.wouldPass(sent, replace)}`
  }

  /** What a batch for the diagram `itself` is told of this workspace: the folder of its packs, whether it has a diagram of an
   * id, which other diagram a text is the id or the name of, the diagrams that the batch puts inside shapes, and
   * the brands that it can name.
   */
  private known(itself: string | null, originals?: Originals): Pick<ApplyOptions, 'packsOf' | 'hasDiagram' | 'diagramCalled' | 'originals' | 'brands'> {
    return { packsOf: this.dir, hasDiagram: (id) => this.exists(id), diagramCalled: (text) => this.otherCalled(text, itself), originals, brands: brandsOf(this.dir) }
  }

  /** The id of the other diagram that a text is the id of, the file of, or the name that such an id is made from. */
  private otherCalled(text: string, itself: string | null): string | undefined {
    const byName = /[a-z0-9]/i.test(text) ? slugify(text) : null
    return [originalId(text), byName].find((id): id is string => id !== null && id !== itself && isFoundId(id) && this.exists(id))
  }

  /**
   * The diagrams of this workspace that a batch for the diagram `itself` (null: one that has no id yet) puts inside
   * shapes, and the originals of the copies in `drawing`, the diagram as it stands, where the batch brings copies up to
   * date: each read once and in its own turn. Asked before that diagram takes its turn, never within it: two
   * batches that put each other's diagram in would wait for each other.
   * `skip`: those that are not read.
   * @throws WorkspaceError `invalid` for operations that name more of them than one batch may
   */
  async originalsFor(ops: unknown, itself: string | null, drawing?: ArchDocument, skip: readonly string[] = []): Promise<Originals | undefined> {
    try {
      const originals = await readOriginals(ops, itself, {
        read: async (id) => (skip.includes(id) ? { unreadable: NOT_NOTED } : await this.readOne(id)),
        list: () => this.list(),
      }, drawing)
      return originals && itself !== null ? { ...originals, ring: followedRings(this.dir, itself) } : originals
    } catch (error) {
      throw Workspace.refused(error)
    }
  }

  /** One diagram for whoever asks in the turn of none: null where there is none of that id. */
  async readOne(id: string): Promise<{ doc: ArchDocument } | { unreadable: string } | null> {
    try {
      return { doc: (await this.get(id)).document }
    } catch (error) {
      if (!(error instanceof WorkspaceError)) throw error
      return error.code === 'not-found' ? null : { unreadable: error.message }
    }
  }

  /** The folder as a look at the copies in it reads it. */
  private copiesFolder(): CopiesFolder {
    return {
      list: async () => diagramsAmong(await readdir(this.dir).catch(() => [])),
      read: (id) => this.readOne(id),
      // A file that is too large to be a diagram is not opened.
      bytes: (id) => stat(diagramFile(this.dir, id)).then(({ size }) => (size > DIAGRAM_FILE_BYTES ? 0 : size), () => 0),
    }
  }

  /** The originals of the copies in a drawing that its check tells of; undefined where it tells of none. */
  copiesTold(id: string, drawing: ArchDocument): Promise<CopiesRead | undefined> {
    return originalsTold(this.dir, id, drawing, this.copiesFolder())
  }

  /**
   * After a diagram was written: notes the copies that it took of `originals`, and answers the diagrams whose copies
   * of it are behind since then. The change is written: what cannot be found out is not said, and fails nothing.
   * `anew`: the drawing is no change of the one that had this id.
   */
  async copiesAfter(id: string, { before, after, originals, anew, results = [] }: { before?: ArchDocument; after: ArchDocument; originals?: Originals; anew?: boolean; results?: readonly OpResult[] }): Promise<{ copies?: CopiesBehind }> {
    noteCopies(this.dir, id, after, originals, { anew, follows: followsOf(results) })
    const copies = await copiesBehind(this.dir, id, before, after, this.copiesFolder()).catch(() => undefined)
    return copies === undefined ? {} : { copies }
  }

  /** The document a create or replace request describes, with what the validator and the ops had to say. */
  private build(input: NewDiagram, originals?: Originals): Built {
    // The name as a file keeps one, so that the file holds what every reader of it keeps and no reading repairs it.
    const name = typeof input.name === 'string' ? cutTo(nameTyped(input.name.replace(/\s+/g, ' ')), LIMITS.name) || undefined : undefined
    const known = { ...this.known(input.id ?? null, originals), strict: input.strict }
    try {
      if (input.document === undefined) {
        // A blank diagram is made the way one built from ops is, so its first layer has the id ops promise (l1).
        if (input.ops === undefined) return { doc: createFromOps(name, []).doc, warnings: [] }
        const made = withEqualJoined(createFromOps(name, input.ops, known))
        return { doc: made.doc, warnings: made.warnings, results: made.results, next: made.next }
      }
      const parsed = parseDocument(input.document)
      if (name) parsed.doc.name = name
      if (input.ops === undefined) return { doc: parsed.doc, warnings: parsed.warnings }
      const applied = withEqualJoined(applyOps(parsed.doc, input.ops, known))
      return { doc: applied.doc, warnings: [...parsed.warnings, ...applied.warnings], results: applied.results, next: applied.next }
    } catch (error) {
      throw Workspace.refused(error)
    }
  }

  /** The drawing that was sent with operations, for the originals of its copies; undefined for none, and for one that is refused where it is built. */
  private static sent(document: unknown): ArchDocument | undefined {
    try {
      return document === undefined ? undefined : parseDocument(document).doc
    } catch (error) {
      if (!(error instanceof DocumentError)) throw error
      return undefined
    }
  }

  /** A document or a batch of ops that was refused, as a `WorkspaceError`. Anything else is passed through. */
  private static refused(error: unknown): unknown {
    if (!(error instanceof Error)) return error
    if (error.name === 'OpError') return new WorkspaceError('invalid', error.message, { opIndex: (error as Error & { index?: number }).index })
    if (error.name === 'DocumentError') return new WorkspaceError('invalid', error.message)
    return error
  }

  /**
   * Adds a diagram: blank, from a full document, from ops, or from a document plus ops. With `replace` it goes in
   * the place of the diagram that has its id, given or made from its name (`putInPlace`); `ifRevision` is asked of
   * that one. By its name alone it replaces only a diagram that is called the same. `taken` of the answer: the id
   * made from the name, where another diagram has it and this one got the next. With `dryRun` nothing is written.
   * @throws WorkspaceError `invalid` (bad id, document or ops) or `exists` (the id is taken, or with `replace` and no
   *   id is that of a diagram of another name); with `replace` also those of `replace`, and `not-kept` where the
   *   drawing that stands cannot be kept for an undo
   */
  async create(input: NewDiagram = {}, by = 'api', ifRevision?: number): Promise<StoredDiagram & { results?: OpResult[]; taken?: string; next?: NextFacts; copies?: CopiesBehind } & Partial<PutInPlace>> {
    return this.made(input, by, ifRevision).catch((error: unknown) => {
      throw error instanceof WorkspaceError ? error.ended({ made: false }, input.replace ? NONE_REPLACED : NONE_MADE) : error
    })
  }

  private async made(input: NewDiagram, by: string, ifRevision?: number): Promise<StoredDiagram & { results?: OpResult[]; taken?: string; next?: NextFacts; copies?: CopiesBehind } & Partial<PutInPlace>> {
    if (input.id !== undefined && (typeof input.id !== 'string' || !isPlainId(input.id))) {
      throw new WorkspaceError('invalid', this.notAnIdSaid(input.id, input.replace))
    }
    const originals = namesOriginals(input.ops) ? await this.originalsFor(input.ops, input.id ?? null, updatesCopies(input.ops) ? Workspace.sent(input.document) : undefined) : undefined
    const built = this.build(input, originals)
    let stood: ArchDocument | undefined
    // One at a time, so two creations cannot settle on the same id.
    const answer = await this.turns.take('\u0000create', async () => {
      if (input.replace) {
        const put = await this.putInPlace(input.id, built, { by, ifRevision, dryRun: input.dryRun }, (current) => {
          stood = current
        })
        // A dry run offers no next step, and neither does a drawing that stood there already.
        return { ...put, results: built.results, next: input.dryRun || put.changed === false ? undefined : built.next }
      }
      let id = input.id
      if (id !== undefined) {
        if (this.exists(id)) throw new WorkspaceError('exists', takenSaid(id), { taken: id })
      } else {
        id = this.freeId(slugify(built.doc.name))
      }
      const given = id
      if (input.dryRun) return { ...Workspace.stored(given, Workspace.unwritten(built)), results: built.results, dryRun: true as const, ...this.takenBy(input, built, given) }
      const entry = await this.turns.take(given, () => this.store(given, built.doc, 1, built.warnings))
      forgetCopies(this.dir, given)
      this.emit({ id: given, kind: 'created', revision: entry.revision, by, modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(given, entry), results: built.results, next: built.next, ...this.takenBy(input, built, given) }
    })
    if ('dryRun' in answer || ('changed' in answer && !answer.changed)) return answer
    return { ...answer, ...(await this.copiesAfter(answer.id, { before: stood, after: answer.document, originals, anew: true, results: answer.results })) }
  }

  /** The id made from the name of a new diagram, where another diagram has it and this one got the next. */
  private takenBy(input: NewDiagram, built: Built, given: string): { taken?: string } {
    const asked = input.id ?? slugify(built.doc.name)
    return asked === given ? {} : { taken: asked }
  }

  private static check(id: string, entry: Entry, options: WriteOptions): void {
    if (options.ifRevision === undefined || options.ifRevision === entry.revision) return
    throw new WorkspaceError(
      'conflict',
      `${showId(id)} has changed since revision ${options.ifRevision}: it is at revision ${entry.revision} now. Read it again and reapply your change.`,
      { revision: entry.revision },
    )
  }

  /**
   * Replaces a diagram with the given document. Without `ifRevision`, a diagram that does not exist yet is
   * created under that id. Sending a document identical to what is stored changes nothing; the answer's
   * warnings are still those of the document that was sent, for an answer speaks of its own save.
   * @throws WorkspaceError `invalid`, `conflict` (carries the current revision) or `not-found`
   */
  async replace(id: string, document: unknown, options: WriteOptions = {}): Promise<StoredDiagram & { created: boolean; changed: boolean }> {
    return this.put(id, this.build({ document }), options)
  }

  /**
   * A new drawing in the place of the one that has the id (`inPlaceOf`), and a new diagram where none has. With no
   * id given it is the one made from the name, and only a diagram of that name gives way. `stood`: is handed the drawing that has the id.
   */
  private async putInPlace(given: string | undefined, built: Built, options: WriteOptions, stood: (current: ArchDocument) => void): Promise<StoredDiagram & PutInPlace> {
    const id = given ?? slugify(built.doc.name)
    let before: DocumentSummary | undefined
    let gone: Gone | undefined
    const put = await this.put(id, built, options, (current) => {
      before = summarize(current)
      stood(current)
      // As the reader of its file will make it, so that a drawing that is sent again is known as the one that stands.
      const read = Workspace.readAsWritten(serializeDocument(flattenToRoot(inPlaceOf(built.doc, current))))
      if (given === undefined && !sameName(read.doc.name, current.name)) {
        const standing = { id, name: current.name, freeId: this.freeId(id) }
        throw new WorkspaceError('exists', otherNameSaid(standing), { standing })
      }
      gone = goneWith(current, read.doc)
      return { doc: read.doc, warnings: [...built.warnings, ...read.warnings] }
    })
    return before === undefined ? put : { ...put, before, ...(gone && { gone }) }
  }

  /** Puts a drawing that was built into the diagram's file. `placed`: that drawing as it is laid over the one that stands, which must then be kept. */
  private put(id: string, built: Built, options: WriteOptions, placed?: (current: ArchDocument) => Built): Promise<StoredDiagram & PutInPlace> {
    return this.turns.take(id, async () => {
      let current: Entry | null = null
      try {
        current = await this.load(id)
      } catch (error) {
        if (!(error instanceof WorkspaceError) || error.code !== 'not-found' || options.ifRevision !== undefined) throw error
        if (!isPlainId(id)) throw new WorkspaceError('invalid', `${showId(id)} cannot be used as a new diagram id: use lower-case letters, digits, "-" and "_".${this.wouldPass(id)}`)
      }
      if (current) Workspace.check(id, current, options)
      const { doc, warnings } = current && placed ? placed(current.doc) : built
      const tried = options.dryRun ? { dryRun: true as const } : {}
      if (current && serializeDocument(flattenToRoot(doc)) === serializeDocument(current.doc)) {
        return { ...Workspace.stored(id, current), warnings, created: false, changed: false, ...tried }
      }
      if (options.dryRun) {
        const reread = Workspace.readAsWritten(serializeDocument(flattenToRoot(doc)))
        const notKept = current && (await askToKeepReplaced(this.dir, id, serializeDocument(flattenToRoot(current.doc))))
        if (notKept) throw new WorkspaceError('not-kept', notKept)
        const at: Entry = current ?? { doc, revision: 0, mtimeMs: Date.now(), size: 0, warnings, asRead: reread, kept: reread.kept }
        return { ...Workspace.stored(id, at), document: doc, warnings, created: !current, changed: true, ...tried }
      }
      const entry = await this.store(id, doc, current ? current.revision + 1 : 1, warnings, { from: current, undoable: true, whole: placed !== undefined })
      // What was noted of an earlier diagram of this id is not of this one.
      if (!current) forgetCopies(this.dir, id)
      this.emit({ id, kind: current ? 'updated' : 'created', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(id, entry), created: !current, changed: true }
    })
  }

  /**
   * Applies a batch of operations (all or nothing).
   * @throws WorkspaceError `invalid` (carries `opIndex`), `conflict` or `not-found`
   */
  async applyOps(id: string, ops: readonly unknown[], options: WriteOptions = {}): Promise<StoredDiagram & Applied> {
    return this.applied(id, ops, options).catch((error: unknown) => {
      if (!(error instanceof WorkspaceError)) throw error
      // Where there is no such diagram, there is nothing to say of what stands in it.
      throw error.ended({ changed: false }, error.code === 'not-found' ? undefined : NONE_CHANGED)
    })
  }

  private async applied(id: string, ops: readonly unknown[], options: WriteOptions): Promise<StoredDiagram & Applied> {
    // Which originals the copies have is said by the diagram itself, read before its turn: a turn within another would wait for itself.
    const drawing = updatesCopies(ops) ? (await this.get(id)).document : undefined
    const skip = drawing && options.notedCopies ? notNoted(this.dir, id, drawing) : []
    const originals = namesOriginals(ops) ? await this.originalsFor(ops, id, drawing, skip) : undefined
    let before: ArchDocument | undefined
    const applied = await this.applyWith(originals, id, ops, options, (current) => {
      before = current
    })
    const kept = drawing && skip.length > 0 ? { ...applied, warnings: [...applied.warnings, ...notNotedSaid(drawing, skip)] } : applied
    return applied.dryRun ? kept : { ...kept, ...(await this.copiesAfter(id, { before, after: applied.document, originals, results: applied.results })) }
  }

  /**
   * Applies a batch in the turn of its diagram, with the diagrams that it puts inside shapes read before. `stood`: is
   * handed the drawing as it is before the batch. `following`: its copies follow their originals. Where that was the
   * last change too, no further state is kept, so that such updates do not push out those of the person.
   */
  private applyWith(originals: Originals | undefined, id: string, ops: readonly unknown[], options: WriteOptions, stood: (current: ArchDocument) => void, following = false): Promise<StoredDiagram & Applied> {
    return this.turns.take(id, async () => {
      const current = await this.load(id)
      stood(current.doc)
      Workspace.check(id, current, options)
      let applied
      try {
        applied = withEqualJoined(applyOps(current.doc, ops, { ...this.known(id, originals), strict: options.strict, ...(options.interface === undefined ? {} : { interface: options.interface }) }))
      } catch (error) {
        throw Workspace.refused(error)
      }
      // A dry run says that it is one, also where it would change nothing.
      const tried = options.dryRun ? { dryRun: true as const } : {}
      if (applied.results.length === 0) return { ...Workspace.stored(id, current), warnings: applied.warnings, results: [], changed: false, ...tried }
      // Operations that changed nothing (a layout that left a tidy diagram alone) are not a new revision, and
      // not a step to undo.
      const text = serializeDocument(flattenToRoot(applied.doc))
      if (text === serializeDocument(flattenToRoot(current.doc))) {
        // A bend that only the file says is not in the drawing. Where the batch clears it, the drawing is written
        // as it was read, once; the state before would be the same drawing, so no step to undo is kept.
        const bend = unreadBendAnswer(ops, applied.results, current.asRead, options)
        if (bend?.cleared && !options.dryRun) {
          const entry = await this.store(id, current.doc, current.revision + 1, applied.warnings, { from: current })
          this.emit({ id, kind: 'updated', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
          return { ...Workspace.stored(id, entry), results: bend.results, changed: true }
        }
        return { ...Workspace.stored(id, current), warnings: applied.warnings, results: bend?.results ?? applied.results, changed: bend?.cleared === true, ...tried, next: options.dryRun ? undefined : applied.next }
      }
      // A dry run answers with the document as it would be, and leaves the file and the revision alone. It is
      // refused where the call in earnest would be: the reader of a file is asked of the text here too.
      if (options.dryRun) {
        Workspace.readAsWritten(text)
        return { ...Workspace.stored(id, current), document: applied.doc, warnings: applied.warnings, results: applied.results, changed: true, ...tried }
      }
      const entry = await this.store(id, applied.doc, current.revision + 1, applied.warnings, { from: current, undoable: !following || this.followedAt.get(id) !== current.revision })
      if (following) this.followedAt.set(id, entry.revision)
      this.emit({ id, kind: 'updated', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(id, entry), results: applied.results, changed: true, next: applied.next }
    })
  }

  /**
   * Takes back the last change made through the workspace: the diagram becomes what it was before it. Calling
   * it again goes one more step back. Undoing is itself not kept, so there is no redo. The runs kept in the
   * diagram stay as they are now (see `keepRun`): an earlier state that was saved before a run was kept would
   * otherwise take that run away with it.
   *
   * Where the earlier state cannot be removed once the diagram is stored, the undo is done and `note` says so.
   * The undo after it finds the diagram already as its newest earlier state and stores nothing: where it can
   * remove that state now, it answers the diagram as it is with `unchanged` and a `note`; where it cannot, it
   * is refused.
   *
   * A diagram whose file the reader refuses as too large is stepped back from all the same (`undoneFromShut`).
   * @throws WorkspaceError `not-found`, `conflict`, or `invalid` when there is nothing to undo or the newest earlier
   *   state cannot be read as a drawing
   */
  undo(id: string, options: WriteOptions = {}): Promise<StoredDiagram & { remaining: number; note?: string; unchanged?: true }> {
    return this.turns.take(id, async () => {
      const current = await this.load(id).catch((error: unknown) => {
        if (error instanceof TooLargeToOpen) return error
        throw error
      })
      if (current instanceof TooLargeToOpen) return this.undoneFromShut(id, options, current)
      Workspace.check(id, current, options)
      // The earlier state is forgotten only once the diagram is stored: an undo that is refused can be asked again.
      const stepped = await stepBack(this.dir, id, async (earlier) => {
        const back = withKeptRunsOf(earlier, current.doc)
        // A diagram that already is as that state (one that could not be removed after its undo) is not stored again.
        if (serializeDocument(flattenToRoot(back)) === serializeDocument(flattenToRoot(current.doc))) return null
        return this.store(id, back, current.revision + 1, [], { from: current })
      }).catch((error: unknown) => {
        throw Workspace.refused(error)
      })
      if (stepped === null) {
        throw new WorkspaceError('invalid', `There is nothing to undo for ${showId(id)}: no earlier state of it is kept (the last 50 changes made through ${NAME.display} are).`)
      }
      const { nothingToUndo, ...said } = saidOfAStep(stepped)
      if (nothingToUndo !== undefined) throw new WorkspaceError('invalid', `There is nothing to undo for ${showId(id)}: ${nothingToUndo}`)
      const entry = stepped.written ?? current
      // Told to who listens only where the diagram was stored: one that is as it was is at the revision it had.
      if (stepped.written !== null) this.emit({ id, kind: 'updated', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(id, entry), remaining: await depth(this.dir, id), ...said }
    })
  }

  /**
   * The undo of a diagram whose file is too large to open: the file gets a name aside among the earlier states and
   * the newest of them is stored in its place; `note` says so and names that file. The runs kept in the file that
   * was too large stay in it. Where no earlier state is kept, or the caller names a revision, which a diagram
   * that cannot be read has none of, the refusal of the diagram stands and nothing is moved.
   * Call inside the diagram's turn.
   */
  private async undoneFromShut(id: string, options: WriteOptions, refusal: TooLargeToOpen): Promise<StoredDiagram & { remaining: number; note: string }> {
    if (options.ifRevision !== undefined) throw refusal
    const known = this.entries.get(id)
    const stepped = await stepBackFromShut(this.dir, id, this.fileOf(id), (earlier) => this.store(id, earlier, (known?.revision ?? 0) + 1, [])).catch((error: unknown) => {
      throw Workspace.refused(error)
    })
    if (stepped === null) throw refusal
    const entry = stepped.written
    this.emit({ id, kind: known ? 'updated' : 'created', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
    return { ...Workspace.stored(id, entry), remaining: await depth(this.dir, id), note: stepped.note }
  }

  /**
   * Keeps the summary of a run in the diagram, to compare later runs with (one of the same name is replaced;
   * past twenty the oldest goes). A kept run is a record of what was seen, not design: it is a new revision
   * like any change, and it is not a step that `undo` takes back.
   * @throws WorkspaceError `not-found` or `conflict`
   */
  keepRun(id: string, summary: RunSummary, options: WriteOptions = {}): Promise<StoredDiagram> {
    return this.turns.take(id, async () => {
      const current = await this.load(id)
      Workspace.check(id, current, options)
      const entry = await this.store(id, withKeptRun(current.doc, summary), current.revision + 1, [], { from: current })
      this.emit({ id, kind: 'updated', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return Workspace.stored(id, entry)
    })
  }

  /**
   * What the check finds in a diagram, which of its diagrams it looked at and how each finding can be cured (see
   * src/api/checkCures.ts), and the
   * names of the properties that the drawing keeps without knowing them, as `StoredDiagram` has them: who asks
   * whether a drawing is sound is told what in it this build does not know. Of the copies that this workspace noted it
   * says which are behind their originals (src/api/copiesCheck.ts).
   * @throws WorkspaceError `not-found` or `unreadable`; AskedError for a "diagram" that names none
   */
  async check(id: string, asked: CheckAsked = {}): Promise<{ id: string; revision: number } & CheckAnswer & KeptNamed> {
    const { doc, answer } = await this.turns.take(id, async () => {
      const entry = await this.load(id)
      return { doc: entry.doc, answer: { id, revision: entry.revision, ...checkAnswer(entry.doc, asked), ...keptNamed(entry.kept) } }
    })
    // The originals of its copies are read after its turn: two diagrams that hold copies of each other would wait for each other.
    const copies = await this.copiesTold(id, doc)
    return copies === undefined ? answer : { ...answer, ...withCopies(answer, doc, copies, asked) }
  }

  /** @throws WorkspaceError `not-found` or `conflict` */
  remove(id: string, options: WriteOptions = {}): Promise<{ id: string; revision: number }> {
    return this.turns.take(id, async () => {
      const current = await this.load(id)
      Workspace.check(id, current, options)
      await rm(this.fileOf(id), { force: true })
      await forget(this.dir, id)
      forgetCopies(this.dir, id)
      this.followedAt.delete(id)
      this.entries.delete(id)
      this.emit({ id, kind: 'deleted', revision: current.revision, by: options.by ?? 'api', modified: new Date().toISOString() })
      return { id, revision: current.revision }
    })
  }
}
