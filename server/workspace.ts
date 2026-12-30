import { randomBytes } from 'node:crypto'
import { createReadStream, existsSync, watch } from 'node:fs'
import type { FSWatcher, Stats } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PastBound, textUpTo } from '../cli/io'
import { applyOps, checkAnswer, createFromOps, summarize, withKeptRun, withKeptRunsOf } from '../src/api'
import type { CheckAnswer, CheckAsked, OpResult } from '../src/api'
import type { ApplyOptions } from '../src/api/ops'
import { isFoundId, isPlainId, LONGEST_ID, show, showId, showLines } from '../src/api/fields'
import { drawingTooLong, notWritten } from '../src/api/tooLongSaid'
import { unreadBendAnswer } from '../src/api/unreadBend'
import type { FileAsRead } from '../src/api/unreadBend'
import { flattenToRoot } from '../src/model/diagrams'
import { fileNameParts, fileNameWritten, fileNamesRead } from '../src/model/fileEnds'
import { cutTo, nameTyped } from '../src/model/line'
import type { ArchDocument, RunSummary } from '../src/model/types'
import { DocumentError, keptNamed, LIMITS, parseDocument, serializeDocument } from '../src/model/validate'
import type { KeptNamed, ParsedDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { DIAGRAM_FILE_BYTES } from './diagramBytes'
import { depth, forget, remember, saidOfAStep, stepBack, stepBackFromShut, withWayOut } from './history'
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

export type WorkspaceErrorCode = 'not-found' | 'conflict' | 'exists' | 'invalid' | 'unreadable'

/** A refusal with a message for whoever asked. `status` is the HTTP status it maps to. */
export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode
  readonly status: number
  /** For `conflict`: the revision the diagram is at. */
  readonly revision?: number
  /** For a refused op: its index in the batch. */
  readonly opIndex?: number

  /** `details.cause` is the failure of the system behind the refusal, kept as the error's cause for the log of whoever serves the workspace: no message holds it. */
  constructor(code: WorkspaceErrorCode, message: string, details: { revision?: number; opIndex?: number; cause?: unknown } = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause })
    this.name = 'WorkspaceError'
    this.code = code
    this.status = { 'not-found': 404, conflict: 409, exists: 409, invalid: 400, unreadable: 422 }[code]
    this.revision = details.revision
    this.opIndex = details.opIndex
  }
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
  /**
   * Operations: the interface the person the change is for works in, so that `connect` draws a connector as
   * that interface would (ai-factory-spec.md, 12.1). Absent: AI factory, the app's default.
   */
  interface?: 'factory' | 'basic'
}

export interface NewDiagram {
  /** The id to give it. Default: made from the name, with a number added when taken. */
  id?: string
  name?: string
  /** A full document to start from. */
  document?: unknown
  /** Operations to apply to the new (or given) document. */
  ops?: readonly unknown[]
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

/** A workspace id made from a diagram name: lower case, dashes for everything else. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return slug || 'diagram'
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

  constructor(dir: string) {
    this.dir = path.resolve(dir)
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
    if (!isSafeName(id)) throw new WorkspaceError('not-found', `There is no diagram called ${showId(id)} in the workspace.`)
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
      throw new WorkspaceError('not-found', `There is no diagram called ${showId(id)} in the workspace.`)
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
      if (isMissing(error)) throw new WorkspaceError('not-found', `There is no diagram called ${showId(id)} in the workspace.`)
      // Where the system gave no bytes nothing is kept: the next ask tries the file again.
      throw error instanceof PastBound ? await refuse(TOO_LARGE) : cannotBeOpened(id, file, whyOf(error, this.dir), error)
    }
    let parsed
    try {
      parsed = parseDocument(text)
    } catch (error) {
      throw await refuse(whyOf(error), error instanceof DocumentError && error.kind === 'too-large')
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
   * nothing is written. `undoable`: what it held is kept, so the change can be taken back.
   */
  private async store(id: string, doc: ArchDocument, revision: number, warnings: string[], { from, undoable = false }: { from?: Entry | null; undoable?: boolean } = {}): Promise<Entry> {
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
      if (from && undoable) await remember(this.dir, id, serializeDocument(flattenToRoot(from.doc)))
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

  /** Whether a file of this id lies in the folder, under any ending that is read. */
  private exists(id: string): boolean {
    return lyingIn(this.dir, id).length > 0
  }

  /** What a batch is told of this workspace: the folder of its packs, and whether it has a diagram of an id. */
  private get known(): Pick<ApplyOptions, 'packsOf' | 'hasDiagram'> {
    return { packsOf: this.dir, hasDiagram: (id) => this.exists(id) }
  }

  /** The document a create or replace request describes, with what the validator and the ops had to say. */
  private build(input: NewDiagram): { doc: ArchDocument; warnings: string[]; results?: OpResult[] } {
    // The name as a file keeps one, so that the file holds what every reader of it keeps and no reading repairs it.
    const name = typeof input.name === 'string' ? cutTo(nameTyped(input.name.replace(/\s+/g, ' ')), LIMITS.name) || undefined : undefined
    try {
      if (input.document === undefined) {
        // A blank diagram is made the way one built from ops is, so its first layer has the id ops promise (l1).
        if (input.ops === undefined) return { doc: createFromOps(name, []).doc, warnings: [] }
        const made = createFromOps(name, input.ops, this.known)
        return { doc: made.doc, warnings: made.warnings, results: made.results }
      }
      const parsed = parseDocument(input.document)
      if (name) parsed.doc.name = name
      if (input.ops === undefined) return { doc: parsed.doc, warnings: parsed.warnings }
      const applied = applyOps(parsed.doc, input.ops, this.known)
      return { doc: applied.doc, warnings: [...parsed.warnings, ...applied.warnings], results: applied.results }
    } catch (error) {
      throw Workspace.refused(error)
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
   * Adds a diagram: blank, from a full document, from ops, or from a document plus ops.
   * @throws WorkspaceError `invalid` (bad id, document or ops) or `exists` (the id is taken)
   */
  async create(input: NewDiagram = {}, by = 'api'): Promise<StoredDiagram & { results?: OpResult[] }> {
    if (input.id !== undefined && (typeof input.id !== 'string' || !isPlainId(input.id))) {
      throw new WorkspaceError('invalid', `"id" must be 1 to ${LONGEST_ID} lower-case letters, digits, "-" or "_", starting with a letter or digit; got ${showId(input.id)}.`)
    }
    const built = this.build(input)
    // One at a time, so two creations cannot settle on the same id.
    return this.turns.take('\u0000create', async () => {
      let id = input.id
      if (id !== undefined) {
        if (this.exists(id)) throw new WorkspaceError('exists', `A diagram called "${id}" already exists in the workspace. Pick another id, or replace it with PUT.`)
      } else {
        const base = slugify(built.doc.name)
        id = base
        for (let n = 2; this.exists(id); n++) id = `${base}-${n}`
      }
      const taken = id
      const entry = await this.turns.take(taken, () => this.store(taken, built.doc, 1, built.warnings))
      this.emit({ id: taken, kind: 'created', revision: entry.revision, by, modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(taken, entry), results: built.results }
    })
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
    const built = this.build({ document })
    return this.turns.take(id, async () => {
      let current: Entry | null = null
      try {
        current = await this.load(id)
      } catch (error) {
        if (!(error instanceof WorkspaceError) || error.code !== 'not-found' || options.ifRevision !== undefined) throw error
        if (!isPlainId(id)) throw new WorkspaceError('invalid', `${showId(id)} cannot be used as a new diagram id: use lower-case letters, digits, "-" and "_".`)
      }
      if (current) {
        Workspace.check(id, current, options)
        if (serializeDocument(flattenToRoot(built.doc)) === serializeDocument(current.doc)) {
          return { ...Workspace.stored(id, current), warnings: built.warnings, created: false, changed: false }
        }
      }
      const entry = await this.store(id, built.doc, current ? current.revision + 1 : 1, built.warnings, { from: current, undoable: true })
      this.emit({ id, kind: current ? 'updated' : 'created', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(id, entry), created: !current, changed: true }
    })
  }

  /**
   * Applies a batch of operations (all or nothing).
   * @throws WorkspaceError `invalid` (carries `opIndex`), `conflict` or `not-found`
   */
  applyOps(id: string, ops: readonly unknown[], options: WriteOptions = {}): Promise<StoredDiagram & { results: OpResult[]; dryRun?: true }> {
    return this.turns.take(id, async () => {
      const current = await this.load(id)
      Workspace.check(id, current, options)
      let applied
      try {
        applied = applyOps(current.doc, ops, { ...this.known, ...(options.interface === undefined ? {} : { interface: options.interface }) })
      } catch (error) {
        throw Workspace.refused(error)
      }
      // A dry run says that it is one, also where it would change nothing.
      const tried = options.dryRun ? { dryRun: true as const } : {}
      if (applied.results.length === 0) return { ...Workspace.stored(id, current), warnings: applied.warnings, results: [], ...tried }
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
          return { ...Workspace.stored(id, entry), results: bend.results }
        }
        return { ...Workspace.stored(id, current), warnings: applied.warnings, results: bend?.results ?? applied.results, ...tried }
      }
      // A dry run answers with the document as it would be, and leaves the file and the revision alone. It is
      // refused where the call in earnest would be: the reader of a file is asked of the text here too.
      if (options.dryRun) {
        Workspace.readAsWritten(text)
        return { ...Workspace.stored(id, current), document: applied.doc, warnings: applied.warnings, results: applied.results, ...tried }
      }
      const entry = await this.store(id, applied.doc, current.revision + 1, applied.warnings, { from: current, undoable: true })
      this.emit({ id, kind: 'updated', revision: entry.revision, by: options.by ?? 'api', modified: Workspace.stamp(entry) })
      return { ...Workspace.stored(id, entry), results: applied.results }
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
   * whether a drawing is sound is told what in it this build does not know.
   * @throws WorkspaceError `not-found` or `unreadable`; AskedError for a "diagram" that names none
   */
  check(id: string, asked: CheckAsked = {}): Promise<{ id: string; revision: number } & CheckAnswer & KeptNamed> {
    return this.turns.take(id, async () => {
      const entry = await this.load(id)
      return { id, revision: entry.revision, ...checkAnswer(entry.doc, asked), ...keptNamed(entry.kept) }
    })
  }

  /** @throws WorkspaceError `not-found` or `conflict` */
  remove(id: string, options: WriteOptions = {}): Promise<{ id: string; revision: number }> {
    return this.turns.take(id, async () => {
      const current = await this.load(id)
      Workspace.check(id, current, options)
      await rm(this.fileOf(id), { force: true })
      await forget(this.dir, id)
      this.entries.delete(id)
      this.emit({ id, kind: 'deleted', revision: current.revision, by: options.by ?? 'api', modified: new Date().toISOString() })
      return { id, revision: current.revision }
    })
  }
}
