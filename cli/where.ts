import { realpath, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { diagramFile, refuseLyingTwice, slugify, Workspace } from '../server'
import { brandsOf } from '../server/brands'
import { changedMeanwhile } from '../server/workspace'
import { keepReplaced, remember, saidOfAStep, stepBack, stepBackFromShut, withWayOut } from '../server/history'
import { holdPackSetsOf } from '../server/packs'
import type { ExportedFile, ExportRequestOptions } from '../server'
import { applyOps, checkAnswer, factoryReport, runScenario, scenarioList, summarize, withKeptRun, withKeptRunsOf, withLucks } from '../src/api'
import type { CheckAnswer, CheckAsked, DocumentSummary, FactoryAsked, FactoryPart, OpResult, RunReport, RunRequest, ScenarioInfo } from '../src/api'
import { readCopies, withCopies } from '../src/api/copiesCheck'
import type { CopiesBehind } from '../src/api/copiesCheck'
import { withEqualJoined } from '../src/api/equalWarnings'
import { showId } from '../src/api/fields'
import { goneWith } from '../src/api/goneWith'
import type { Gone } from '../src/api/goneWith'
import { inPlaceOf } from '../src/api/inPlaceOf'
import { noDiagramSaid } from '../src/api/missingDiagram'
import { endedWith, NONE_CHANGED } from '../src/api/refusedEnds'
import type { Originals } from '../src/api/originals'
import { unreadBendAnswer } from '../src/api/unreadBend'
import { variableSet, variableValue, variableWritten } from '../src/api/variables.mjs'
import { fileNameParts } from '../src/model/fileEnds'
import { parseDocument, serializeDocument } from '../src/model/validate'
import type { KeptNamed } from '../src/model/validate'
import { readNext } from '../src/api/next'
import type { NextFacts } from '../src/api/next'
import { NAME, TECH } from '../src/name.mjs'
import type { ArchDocument } from '../src/model/types'
import { threatModelTold } from '../src/threats/told'
import type { ThreatModelTold } from '../src/threats/told'
import { ArchClient, defaultServerUrl } from './client'
import type { Health } from './client'
import { CliError, EXIT, toCliError, UsageError } from './errors'
import { diagramFileText, readDiagramFile, sameFolder, TooLargeToOpen, writeDiagramFile, writeDiagramText } from './files'
import { keptAnswered } from './format'
import { startedInHand } from './host/found'
import { commandName } from './host/installed'
import { refuseNoId } from './idCanBe'
import type { Io } from './io'
import { placeTyped } from './many'
import { pathSaid } from './pathSaid'
import { exportLocally } from './render'
import type { LocalExports, NamesOfFolder } from './render'

/**
 * Where a command does its work, and on which diagram.
 *
 * A diagram argument is a FILE when it looks like a path (it ends in `.json`, or has a slash, or starts with
 * `.` or `~`); the command then reads and writes that file itself, and no server is involved. Anything else is
 * the ID of a diagram in a workspace: on the running server when there is one, otherwise in the workspace
 * folder directly (the folder `superglass serve` would serve), so the CLI works the same with the server down.
 *
 * Which workspace, in order: `--server`, `--dir`, `SUPERGLASS_SERVER`, the server on the default address when it
 * answers (and is someone's to share: see `resolveWhere`), the app `start` noted for a folder in hand where it
 * answers (`startedInHand` of host/found.ts: an app on another port), `SUPERGLASS_DIR`, `./diagrams`.
 *
 * The last of these depends on the folder the shell happens to be in, which an agent's shell may change
 * between two commands. So falling back to it is never silent: the command says on standard error which
 * folder it is working on and how to fix one.
 */

export interface Globals {
  /** The address of `--server`, as it is read (`normalizeServerUrl`): never the text that was typed. */
  server?: string
  dir?: string
}

export type DiagramRef = { kind: 'file'; path: string } | { kind: 'id'; id: string }

export function expandHome(written: string, home: string): string {
  return written === '~' ? home : written.startsWith('~/') || written.startsWith('~\\') ? path.join(home, written.slice(2)) : written
}

/** Tells a file path from a workspace id. Pure: nothing is looked up. */
export function parseDiagramRef(written: string, cwd: string, home: string): DiagramRef {
  const text = written.trim()
  if (text === '') throw new UsageError(`The diagram argument is empty: give a workspace id (checkout) or a file (./checkout${TECH.drawing.written}).`)
  const isPath = /\.json$/i.test(text) || /[\\/]/.test(text) || text.startsWith('.') || text.startsWith('~')
  return isPath ? { kind: 'file', path: path.resolve(cwd, expandHome(text, home)) } : { kind: 'id', id: text }
}

export type Where = { kind: 'server'; client: ArchClient; health: Health } | { kind: 'folder'; workspace: Workspace }

function clientFor(written: string, label: string): ArchClient {
  try {
    return new ArchClient(written, label)
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error))
  }
}

/** The server a command was pointed at, which must be there. */
async function mustAnswer(client: ArchClient, how: string): Promise<Where> {
  const health = await client.ask(5000)
  if (health === 'sign-in') throw new CliError(client.signInSaid(), EXIT.unavailable)
  if (!health) {
    throw new CliError(`No ${NAME.display} server is answering at ${client.url} (${how}). Start one with "${commandName()} serve --background", or work on a folder with --dir.`, EXIT.unavailable)
  }
  return { kind: 'server', client, health }
}

/** The folders that a command works on without a server. */
const folders = new WeakMap<Io, Workspace[]>()

/** At the end of a command: the copies that follow a diagram which it changed are brought up to date, as a server does it a moment after a change. */
export async function copiesFollowAtEnd(io: Io): Promise<void> {
  for (const workspace of folders.get(io) ?? []) await workspace.copiesFollowNow()
  folders.delete(io)
}

/** The same for a diagram that was changed by the path of its file. */
export async function copiesOfFileFollow(file: string): Promise<void> {
  const workspace = new Workspace(path.dirname(file))
  workspace.writtenBeside(fileStem(file), 'cli')
  await workspace.copiesFollowNow()
}

/** A folder of diagram files with no server: this process works on it itself, and holds the icon sets of its packs as a server does. */
function onFolder(folder: string, io: Io): Where {
  const workspace = new Workspace(folder)
  folders.set(io, [...(folders.get(io) ?? []), workspace])
  holdPackSetsOf(workspace.dir)
  return { kind: 'folder', workspace }
}

/** The workspace a command works in: a running server, or a folder of diagram files. */
export async function resolveWhere(globals: Globals, io: Io, label = 'cli'): Promise<Where> {
  if (globals.server !== undefined) return mustAnswer(clientFor(globals.server, label), 'given with --server')
  if (globals.dir !== undefined) return onFolder(path.resolve(io.cwd, expandHome(globals.dir, io.home)), io)
  const named = variableSet(io.env, 'SERVER')
  if (named?.value) return mustAnswer(clientFor(named.value, label), `from ${named.setAs}`)
  const client = new ArchClient(defaultServerUrl(io.env), label)
  const health = await client.health()
  const folder = path.resolve(io.cwd, expandHome(variableValue(io.env, 'DIR') || 'diagrams', io.home))
  // A server that an agent session started for itself (the MCP server does, when none is running) is that
  // session's: it is used from here only when it serves the folder this command would work on anyway.
  if (health && (health.startedBy === undefined || (await sameFolder(health.workspace, folder)))) return { kind: 'server', client, health }
  // An app `start` put on another port is the app of its folder: never missed, and never given a second server.
  const started = await startedInHand(globals, io, label)
  if (started) return { kind: 'server', ...started }
  if (health) {
    io.err(
      `Note: the ${NAME.display} server at ${client.url} belongs to an agent session and serves ${health.workspace}, so this command does not use it: ` +
        `it works on the folder ${folder}. To work on that server's diagrams instead, add --server ${client.url}.`,
    )
  } else if (!variableValue(io.env, 'DIR')) {
    io.err(
      `Note: no ${NAME.display} server is running, so this command works on the folder ${folder} (./diagrams of the current folder). ` +
        `To work on the same folder from anywhere, pass --dir <folder>, set ${variableWritten('DIR')}, or start a server on it: ${commandName()} serve --dir <folder> --background`,
    )
  }
  return onFolder(folder, io)
}

/** `http://127.0.0.1:4317` or the folder path: where the work happened, for messages. */
export function describeWhere(where: Where): string {
  return where.kind === 'server' ? where.client.url : where.workspace.dir
}

export interface ReadDiagram {
  document: ArchDocument
  /** Null without a server: revisions are counted by the server, files on their own have none. */
  revision: number | null
  /** Repairs the validator made on the way in. */
  warnings: string[]
  /** The names of the properties the drawing holds that are kept without being known: the first of them, and how many there are. */
  kept: KeptNamed
  /** Of a diagram file alone: what the file holds as it was written, before the reading left anything out; parsed anew each time it is asked. */
  written?: () => unknown
}

export interface AppliedDiagram {
  results: OpResult[]
  warnings: string[]
  /** As `ReadDiagram.kept`. */
  kept: KeptNamed
  revision: number | null
  /** Whether anything in the diagram is another than before, or would be after a dry run. Absent where a server of an earlier version does not say it. */
  changed?: boolean
  summary: DocumentSummary
  /** The step that the answer offers next; none after a dry run. */
  next?: NextFacts
  /** The diagrams of the workspace that hold a copy of this one and are behind it since this change. */
  copies?: CopiesBehind
}

export interface ApplyOptions {
  ifRevision?: number
  /** Try the operations and report what they would do; change nothing. */
  dryRun?: boolean
  /** Refuse the operations where they would leave a warning. */
  strict?: boolean
  /** Bring up to date only the copies that the workspace noted. Of a diagram of a workspace alone. */
  notedCopies?: boolean
}

/** One diagram, wherever it lives, with the things the commands do to diagrams. */
export interface DiagramHandle {
  kind: 'server' | 'folder' | 'file'
  /** The workspace id; null for a file outside a workspace. */
  id: () => string | null
  /** The file on this machine, when the CLI knows it. */
  file: () => string | null
  /** The server it is on, when there is one. */
  server: () => string | null
  /** The folder that the diagram's file lies in: its workspace's, as its server or this command names it, or, for a file that is given by its path, that file's own folder. */
  workspace: () => string
  /** For messages: `"checkout" on http://127.0.0.1:4317`, or the file path. */
  describe: () => string
  read: () => Promise<ReadDiagram>
  apply: (ops: readonly unknown[], options?: ApplyOptions) => Promise<AppliedDiagram>
  /** What the check finds, and which diagrams it looked at: every one, or the one asked for. With it `kept`, as `ReadDiagram.kept`: the check is asked of a drawing that may have been written by hand. */
  check: (asked?: CheckAsked) => Promise<CheckAnswer & { kept: KeptNamed }>
  /** How the diagram will run as a factory: shapes with their numbers, connectors with their roles, what is left to fix with its fixes by name; or the part of it that was asked for. */
  factory: (asked?: FactoryAsked) => Promise<FactoryPart>
  /** Its scenarios: its own first, then the built-in ones. */
  scenarios: () => Promise<{ scenarios: ScenarioInfo[]; text: string }>
  /** What it shows as a threat model: what was read as a trust boundary, the flows that cross one and what to look at. */
  threatModel: () => Promise<ThreatModelTold>
  /** Works a scenario out (no browser needed) and says what it came to. A run that is kept is written to the diagram. */
  run: (request: RunRequest) => Promise<RunReport>
  /**
   * Takes back the last change made through Superglass. Returns how many more steps back are kept. `note`: a
   * sentence to say with the answer, where the earlier state could not be removed or nothing was changed;
   * `unchanged`: the diagram already was as its newest earlier state, and nothing was written.
   */
  undo: () => Promise<{ summary: DocumentSummary; revision: number | null; remaining: number; note?: string; unchanged?: true }>
  /** `by`: the exports of a command that makes several files, so that one server draws them all where none is running. */
  export: (format: string, options?: ExportRequestOptions, by?: LocalExports) => Promise<ExportedFile>
  /** One picture of several diagrams of the server that this one is on; absent for a diagram that no server has. */
  sheet?: ArchClient['sheet']
  remove: (ifRevision?: number) => Promise<void>
  /** Address of the app showing the diagram; null when no server is serving it. */
  url: (mode?: '2d' | '3d') => string | null
}

function isNotFound(error: unknown): boolean {
  return toCliError(error).exit === EXIT.notFound
}

/** The way on from an id that no diagram has, as the command says it: with the place that the command line named, so that the line lists the same workspace. */
export const listsThem = (globals: Globals): string => `A "new" that was refused made none. ${commandName()} list${placeTyped(globals)} names those there are.`

/** The refusal of an id that no diagram has, with the way on. Any other failure stays as it is. */
function withTheWay(error: unknown, near: string | undefined, way: string | undefined): unknown {
  const { missing } = error as { missing?: unknown }
  return typeof missing === 'string' ? new CliError(noDiagramSaid(missing, { near, way }), EXIT.notFound, { ...toCliError(error).details, ...(near === undefined ? {} : { near }) }) : error
}

/**
 * The ids that a text is tried as, in their order. Something that already has the shape of an id is an id, and
 * nothing else is tried. Neither is a name with no letter or digit in it: there is nothing to make an id from
 * ("???" must not find a diagram called "diagram").
 */
const idsTried = (written: string): string[] => (/^[a-z0-9][a-z0-9_-]*$/.test(written) || !/[a-z0-9]/i.test(written) ? [written] : [slugify(written), written])

/** The id that a text finds among those of a workspace, as `forgivingId` tries it; undefined where it finds none. */
export const idFound = (written: string, there: ReadonlySet<string>): string | undefined => idsTried(written).find((id) => there.has(id))

/**
 * Lets a diagram be named by its name as well as by its id: "Checkout flow" finds `checkout-flow`.
 *
 * What was written is tried as the id a diagram of that name is given (ids are lower case, with dashes), and
 * then exactly as written, which is how a file that was dropped into the folder under another name is reached.
 * The id-shaped form goes first because on a file system that ignores case `Checkout` would otherwise open
 * `checkout.superglass.json` under a second id. The id that worked is used from then on.
 *
 * `way`: how the door that was asked lists the diagrams, said where none has the id.
 *
 * @throws CliError `notAnIdSaid` for a text that can be the id of no diagram, before anything is asked for it
 */
export function forgivingId(written: string, way?: string): { current: () => string; run: <T>(action: (id: string) => Promise<T>) => Promise<T> } {
  refuseNoId(written)
  const candidates = idsTried(written)
  let resolved: string | null = null
  return {
    current: () => resolved ?? candidates[0],
    run: async (action) => {
      if (resolved !== null) return action(resolved)
      let failure: unknown
      let near: string | undefined
      for (const candidate of candidates) {
        try {
          const result = await action(candidate)
          resolved = candidate
          return result
        } catch (error) {
          if (!isNotFound(error)) throw error
          failure = error
          near ??= (error as { near?: string }).near
        }
      }
      // The last one tried is the id exactly as written: its message names what the person typed.
      throw withTheWay(failure, near, way)
    },
  }
}

/** An id in hand: how it is said, and how what is asked of its diagram is asked. */
type IdInHand = ReturnType<typeof forgivingId>

/** An id out of the workspace's own list: that one to the letter, where `forgivingId` would find the diagram of a like name first. */
export const exactId = (id: string): IdInHand => ({ current: () => id, run: (action) => action(id) })

/** What a command says where the address answers as a server of the app does and hands back, for a drawing, something that is none. */
export const noDrawingSaid = (url: string): string =>
  `What answers at ${url} is not ${NAME.withArticle} server that this command can read a drawing from. Give the address of your ${NAME.display} server with --server, or work on a folder with --dir.`

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Whether what a server handed back for a drawing has the parts that every drawing has. Only the sort of each
 * part is asked and nothing inside it, so a drawing of an earlier or a later version reads as one of today.
 */
function hasThePartsOfADrawing(answer: unknown): boolean {
  if (!isObject(answer) || !isObject(answer.document)) return false
  const { settings, layers, views, nodes, edges } = answer.document
  return isObject(settings) && Array.isArray(layers) && Array.isArray(views) && isObject(nodes) && isObject(edges)
}

/** What a command says where what a server answered of a check or of operations has not the parts that this command reads. */
export const noAnswerSaid = (url: string): string =>
  `What ${url} answered cannot be read: it is no ${NAME.display} server, or one of another version. Give the address of your ${NAME.display} server with --server, or bring it to the version of this command.`

const isListOf = <One>(value: unknown, is: (one: unknown) => one is One): value is One[] => Array.isArray(value) && value.every(is)
const isText = (value: unknown): value is string => typeof value === 'string'
const isFinding = (value: unknown): value is Record<string, unknown> => isObject(value) && isText(value.message) && Array.isArray(value.shapes) && Array.isArray(value.connectors)

/** Whether what a server handed back has the parts that every check has: a list of findings, and the diagrams that were and were not looked at. */
const hasThePartsOfACheck = (answer: unknown): boolean =>
  isObject(answer) && isListOf(answer.findings, isFinding) && isListOf(answer.checked, isObject) && answer.checked.length > 0 && isListOf(answer.notChecked, isObject)

/** Whether what a server handed back answers so many operations: a result for each, and its warnings. */
const answersOperations = (answer: unknown, sent: number): boolean => isObject(answer) && isListOf(answer.results, isObject) && answer.results.length >= sent && isListOf(answer.warnings, isText)

function serverHandle(client: ArchClient, id: IdInHand, workspace: string): DiagramHandle {
  return {
    kind: 'server',
    id: id.current,
    file: () => null,
    server: () => client.url,
    workspace: () => workspace,
    describe: () => `${showId(id.current())} on ${client.url}`,
    read: () => id.run(async (name) => {
      const fetched = await client.get(name)
      if (!hasThePartsOfADrawing(fetched)) throw new CliError(noDrawingSaid(client.url), EXIT.unavailable)
      return { document: fetched.document, revision: fetched.revision, warnings: fetched.warnings, kept: keptAnswered(fetched) }
    }),
    apply: (ops, options = {}) => id.run(async (name) => {
      const applied = await client.applyOps(name, ops, options.ifRevision, options.dryRun, options.strict, options.notedCopies)
      if (!answersOperations(applied, ops.length)) throw new CliError(noAnswerSaid(client.url), EXIT.unavailable)
      return { results: applied.results, warnings: applied.warnings, kept: keptAnswered(applied), revision: applied.revision, changed: applied.changed, summary: applied.summary, next: readNext(applied.next), copies: readCopies(applied.copies) }
    }),
    check: (asked) => id.run(async (name) => {
      const answer = await client.check(name, asked)
      if (!hasThePartsOfACheck(answer)) throw new CliError(noAnswerSaid(client.url), EXIT.unavailable)
      const { keptProperties, keptPropertiesCount, ...checked } = answer
      return { ...checked, kept: keptAnswered({ keptProperties, keptPropertiesCount }) }
    }),
    factory: (asked = {}) => id.run((name) => client.factory(name, asked)),
    scenarios: () => id.run((name) => client.scenarios(name)),
    threatModel: () => id.run((name) => client.threatModel(name)),
    run: (request) => id.run((name) => client.run(name, request)),
    undo: () => id.run((name) => client.undo(name)),
    export: (format, options) => id.run((name) => client.export(name, format, options, (option) => `--${option}`)),
    sheet: (of, options) => client.sheet(of, options),
    remove: (ifRevision) => id.run(async (name) => {
      await client.remove(name, ifRevision)
    }),
    url: (mode) => client.urlOf(id.current(), mode),
  }
}

export function noRevisions(ifRevision: number | undefined): void {
  if (ifRevision !== undefined) {
    throw new UsageError('--if-revision needs a running server: revisions are counted by the server, and files on their own have none.')
  }
}

/**
 * The names of the diagrams that lie in a folder, for the picture of a shape that links to one: undefined where
 * none does, none that can be read, or a link of the disk that leads out of the folder.
 */
const namesIn = (workspace: Workspace): NamesOfFolder => ({
  folder: path.resolve(workspace.dir),
  nameOf: async (id) => {
    try {
      if (!(await sameFolder(path.dirname(await realpath(diagramFile(workspace.dir, id))), workspace.dir))) return undefined
      return (await workspace.get(id)).document.name
    } catch {
      return undefined
    }
  },
})

function folderHandle(workspace: Workspace, id: IdInHand, cwd: string): DiagramHandle {
  // The file that `remove` took away: an answer names it, and no longer finds it.
  let removed: string | undefined
  const file = (): string => removed ?? diagramFile(workspace.dir, id.current())
  return {
    kind: 'folder',
    id: id.current,
    file,
    server: () => null,
    workspace: () => workspace.dir,
    describe: () => shown(file(), cwd),
    // Revisions are counted by a running server. Here every command reads the file afresh, so there are none.
    read: () => id.run(async (name) => {
      const stored = await workspace.get(name)
      return { document: stored.document, revision: null, warnings: stored.warnings, kept: keptAnswered(stored) }
    }),
    apply: async (ops, options = {}) => {
      noRevisions(options.ifRevision)
      return id.run(async (name) => {
        const applied = await workspace.applyOps(name, ops, { by: 'cli', dryRun: options.dryRun, strict: options.strict, notedCopies: options.notedCopies })
        return { results: applied.results, warnings: applied.warnings, kept: keptAnswered(applied), revision: null, changed: applied.changed, summary: summarize(applied.document), next: applied.next, copies: applied.copies }
      })
    },
    check: (asked) => id.run(async (name) => {
      const { keptProperties, keptPropertiesCount, ...checked } = await workspace.check(name, asked)
      return { ...checked, kept: keptAnswered({ keptProperties, keptPropertiesCount }) }
    }),
    factory: (asked = {}) => id.run(async (name) => factoryReport((await workspace.get(name)).document, asked)),
    scenarios: () => id.run(async (name) => scenarioList((await workspace.get(name)).document)),
    threatModel: () => id.run(async (name) => threatModelTold((await workspace.get(name)).document)),
    run: (request) => id.run(async (name) => {
      const report = runScenario((await workspace.get(name)).document, request)
      if (report.kept) await workspace.keepRun(name, report.kept, { by: 'cli' })
      // The count over many lucks comes after the kept run is written, and writes nothing.
      return withLucks(report, request.lucks)
    }),
    undo: () => id.run(async (name) => {
      const { document, remaining, note, unchanged } = await workspace.undo(name, { by: 'cli' })
      return { summary: summarize(document), revision: null, remaining, ...(note === undefined ? {} : { note }), ...(unchanged ? { unchanged } : {}) }
    }),
    export: (format, options, by) => id.run(async (name) => (by?.export ?? exportLocally)((await workspace.get(name)).document, format, options, namesIn(workspace))),
    remove: async (ifRevision) => {
      noRevisions(ifRevision)
      return id.run(async (name) => {
        const lying = diagramFile(workspace.dir, name)
        await workspace.remove(name, { by: 'cli' })
        removed = lying
      })
    },
    url: () => null,
  }
}

/** A path as someone in `cwd` would write it: relative when the file is in or under that folder. */
export function shown(file: string, cwd: string): string {
  const relative = path.relative(cwd, file)
  return pathSaid(relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) ? relative : file)
}

/** What a diagram's file is called without its ending: the ending of a drawing's file, under today's word or an earlier one and in any capitals, or else `.json`. */
export function fileStem(file: string): string {
  const name = path.basename(file)
  return fileNameParts('drawing', name, 'in any capitals')?.stem ?? name.replace(/\.json$/i, '')
}

/** The name of the diagram that a file makes, where nobody gives it one: `software-factory.superglass.json` → `Software factory` */
export function nameFromFile(file: string): string {
  const base = fileStem(file)
    .replace(/[-_]+/g, ' ')
    .trim()
  return base === '' ? 'Untitled diagram' : base.charAt(0).toUpperCase() + base.slice(1)
}

/** The name a file's earlier states are kept under: what the file is called without its ending, so that a file renamed from one ending to another keeps them. */
function historyName(file: string): string {
  return fileStem(file) || 'diagram'
}

/** Refuses a file whose folder holds its diagram under another ending too: the earlier states of both are kept under one name, so neither is changed or undone by its path until one is renamed. */
function refuseTwin(file: string): void {
  refuseLyingTwice(path.dirname(file), historyName(file))
}

/** A file as `readDiagramFile` reads it: one that is too large to open is refused with the way out where an earlier state of it is kept. */
const readFile = (file: string): ReturnType<typeof readDiagramFile> =>
  readDiagramFile(file).catch(async (error: unknown) => {
    throw error instanceof TooLargeToOpen ? new TooLargeToOpen(await withWayOut(error.message, path.dirname(file), historyName(file)), error.exit) : error
  })

/** What tells a file as it was read from the same file as another program wrote it since. */
async function standingOf(file: string): Promise<string> {
  const found = await stat(file).catch(() => null)
  return found === null ? '' : [found.mtimeMs, found.size, found.ino, found.ctimeMs].join(' ')
}

/** Refuses a write over a file that is not as it stood when it was read. Asked last before the write. */
async function refuseChanged(file: string, stood: string, cwd: string): Promise<void> {
  if ((await standingOf(file)) !== stood) throw new CliError(changedMeanwhile(shown(file, cwd)), EXIT.refused)
}

/**
 * The undo of a file that is too large to open: the file gets a name aside among its earlier states and the newest
 * of them is written in its place, read first as every file that the command writes; `note` says so and names
 * that file. Where no earlier state is kept the refusal of the file stands, and nothing is moved.
 */
async function undoneFromShut(file: string, refusal: TooLargeToOpen): Promise<{ summary: DocumentSummary; revision: null; remaining: number; note: string }> {
  refuseTwin(file)
  const stepped = await stepBackFromShut(path.dirname(file), historyName(file), file, async (earlier) => {
    await writeDiagramFile(file, earlier)
    return earlier
  })
  if (stepped === null) throw refusal
  return { summary: summarize(stepped.written), revision: null, remaining: 0, note: stepped.note }
}

/** The diagrams that a batch for a file puts inside shapes, and the originals of the copies in `drawing`, what the file holds: those that lie in the folder of the file. */
export function originalsBeside(file: string, ops: readonly unknown[], drawing?: ArchDocument): Promise<Originals | undefined> {
  return new Workspace(path.dirname(file)).originalsFor(ops, fileStem(file), drawing)
}

/**
 * A new drawing in the place of the one that a file holds (`new --file --replace`), as the workspace lays one in
 * the place of a diagram: what the file held is kept next to it, so that an undo brings it back, and a file that
 * is this drawing already is not written. Where it cannot be kept the file stays as it is. `before`: how much it held, `gone`: what of its
 * stories and explanations is not in the new one.
 * With `dryRun` nothing is kept or written.
 * @throws CliError where what the file holds cannot be read or kept
 */
export async function replaceFile(file: string, drawing: ArchDocument, cwd: string, dryRun = false): Promise<{ doc: ArchDocument; changed: boolean; before: DocumentSummary; gone?: Gone }> {
  const stood = await standingOf(file)
  const { document: standing } = await readFile(file)
  refuseTwin(file)
  const text = diagramFileText(inPlaceOf(drawing, standing))
  const { doc } = parseDocument(text)
  const held = serializeDocument(standing)
  const changed = serializeDocument(doc) !== held
  if (changed && !dryRun) {
    await refuseChanged(file, stood, cwd)
    const notKept = await keepReplaced(path.dirname(file), historyName(file), held)
    if (notKept !== null) throw new CliError(`${notKept} Or give --force in place of --replace: it keeps nothing of the earlier drawing.`, EXIT.refused)
    await writeDiagramText(file, text)
  }
  return { doc, changed, before: summarize(standing), gone: goneWith(standing, doc) }
}

async function appliedToFile(file: string, ops: readonly unknown[], options: ApplyOptions, cwd: string): Promise<AppliedDiagram> {
  noRevisions(options.ifRevision)
  const stood = await standingOf(file)
  const { document, warnings, asRead, kept } = await readFile(file)
  const originals = await originalsBeside(file, ops, document)
  const applied = withEqualJoined(applyOps(document, ops, { originals, brands: brandsOf(path.dirname(file)), strict: options.strict }))
  // Operations that changed nothing (a layout that left a tidy diagram alone) are not written, and not a step to undo.
  const changed = serializeDocument(applied.doc) !== serializeDocument(document)
  const bend = changed ? undefined : unreadBendAnswer(ops, applied.results, asRead, options)
  if (changed) {
    // Both refusals come before anything is kept or written, and a dry run asks them as the call in earnest does:
    // it is refused with the same sentence. A drawing that is refused leaves no step to undo.
    refuseTwin(file)
    const text = diagramFileText(applied.doc)
    if (!options.dryRun) {
      await refuseChanged(file, stood, cwd)
      // What the file held is kept next to it (.history), so the change can be undone.
      await remember(path.dirname(file), historyName(file), serializeDocument(document))
      await writeDiagramText(file, text)
    }
  } else if (bend?.cleared) {
    // A bend that only the file says is not in the drawing: the drawing is written as it was read, behind the
    // refusal that every write by a path asks, in a dry run too. The state before would be the same drawing,
    // so no step to undo is kept.
    refuseTwin(file)
    if (!options.dryRun) {
      await refuseChanged(file, stood, cwd)
      await writeDiagramText(file, diagramFileText(document))
    }
  }
  const { copies } = options.dryRun ? {} : await new Workspace(path.dirname(file)).copiesAfter(fileStem(file), { before: document, after: applied.doc, originals, results: applied.results })
  if (changed && !options.dryRun) await copiesOfFileFollow(file)
  return { results: bend?.results ?? applied.results, warnings: [...warnings, ...applied.warnings], kept, revision: null, changed: changed || bend?.cleared === true, summary: summarize(applied.doc), next: options.dryRun ? undefined : applied.next, copies }
}

/** A batch that was refused for a diagram file, as a workspace refuses one: it ends with what came of it. */
function unchangedFile(error: unknown): CliError {
  const failure = toCliError(error)
  if (failure.exit === EXIT.notFound) return new CliError(failure.message, failure.exit, { ...failure.details, changed: false })
  return failure.exit === EXIT.refused ? new CliError(endedWith(failure.message, NONE_CHANGED), failure.exit, { ...failure.details, changed: false }) : failure
}

function fileHandle(file: string, cwd: string): DiagramHandle {
  return {
    kind: 'file',
    id: () => null,
    file: () => file,
    server: () => null,
    workspace: () => path.dirname(file),
    describe: () => shown(file, cwd),
    read: async () => ({ ...(await readFile(file)), revision: null }),
    apply: (ops, options = {}) => appliedToFile(file, ops, options, cwd).catch((error: unknown) => {
      throw unchangedFile(error)
    }),
    check: async (asked) => {
      const { document, kept } = await readFile(file)
      const answer = checkAnswer(document, asked)
      const copies = await new Workspace(path.dirname(file)).copiesTold(fileStem(file), document)
      return { ...(copies === undefined ? answer : withCopies(answer, document, copies, asked)), kept }
    },
    factory: async (asked = {}) => factoryReport((await readFile(file)).document, asked),
    scenarios: async () => scenarioList((await readFile(file)).document),
    threatModel: async () => threatModelTold((await readFile(file)).document),
    run: async (request) => {
      const stood = await standingOf(file)
      const { document } = await readFile(file)
      const report = runScenario(document, request)
      // A kept run is a record of what was seen, not design: it is written, and it is not a step to undo.
      if (report.kept) {
        await refuseChanged(file, stood, cwd)
        await writeDiagramFile(file, withKeptRun(document, report.kept))
      }
      // The count over many lucks comes after the kept run is written, and writes nothing.
      return withLucks(report, request.lucks)
    },
    undo: async () => {
      const stood = await standingOf(file)
      // Reading it first makes sure the file is a diagram before anything is written over it.
      const read = await readFile(file).catch((error: unknown) => {
        if (error instanceof TooLargeToOpen) return error
        throw error
      })
      if (read instanceof TooLargeToOpen) return undoneFromShut(file, read)
      const { document } = read
      refuseTwin(file)
      // The earlier state is forgotten only once the file is written: an undo that is refused can be asked again.
      const stepped = await stepBack(path.dirname(file), historyName(file), async (earlier) => {
        // The runs kept in the file stay: an earlier state from before one was kept must not take it away.
        const back = withKeptRunsOf(earlier, document)
        // A file that already is as that state (one that could not be removed after its undo) is not written again.
        if (serializeDocument(back) === serializeDocument(document)) return null
        await refuseChanged(file, stood, cwd)
        await writeDiagramFile(file, back)
        return back
      })
      if (stepped === null) throw new CliError(`There is nothing to undo for ${shown(file, cwd)}: no earlier state of it is kept (the last 50 changes made through ${NAME.display} are).`, EXIT.refused)
      const { nothingToUndo, ...said } = saidOfAStep(stepped)
      if (nothingToUndo !== undefined) throw new CliError(`There is nothing to undo for ${shown(file, cwd)}: ${nothingToUndo}`, EXIT.refused)
      await copiesOfFileFollow(file)
      return { summary: summarize(stepped.written ?? document), revision: null, remaining: 0, ...said }
    },
    export: async (format, options, by) => (by?.export ?? exportLocally)((await readFile(file)).document, format, options, namesIn(new Workspace(path.dirname(file)))),
    remove: async (ifRevision) => {
      noRevisions(ifRevision)
      // Reading it first makes sure the file is a diagram: this command must not delete anything else.
      await readFile(file)
      await rm(file)
    },
    url: () => null,
  }
}

/** A diagram of a workspace that is found already, for a command that works on several of them. */
export function inWorkspace(where: Where, id: IdInHand, cwd: string): DiagramHandle {
  return where.kind === 'server' ? serverHandle(where.client, id, where.health.workspace) : folderHandle(where.workspace, id, cwd)
}

/** The diagram a command line names: a file, or an id in the workspace the globals point at. */
export async function openDiagram(written: string, globals: Globals, io: Io): Promise<DiagramHandle> {
  const ref = parseDiagramRef(written, io.cwd, io.home)
  if (ref.kind === 'file') return fileHandle(ref.path, io.cwd)
  return inWorkspace(await resolveWhere(globals, io), forgivingId(ref.id, listsThem(globals)), io.cwd)
}
