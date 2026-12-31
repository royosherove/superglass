import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  catalogue,
  AskedError,
  describeCheck,
  describeDocument,
  describeView,
  diagramNamed,
  factoryReport,
  FactoryRequestError,
  importRun,
  LineFullError,
  placeInLine,
  readCheckAsked,
  readFactoryAsked,
  readImportRequest,
  readViewState,
  resolveUiActions,
  runScenarioInSlices,
  scenarioList,
  scenarioNamed,
  summarize,
  UiActionError,
  wayToDiagram,
  withLucks,
  workAsked,
  workToFollow,
} from '../src/api'
import { REQUEST_SECONDS } from '../src/api/inTurn'
import type { Place } from '../src/api/inTurn'
import type { UiAction, UiFactoryView, UiFollow, ViewState } from '../src/api'
import { LONGEST_FOUND_ID, wellFormed } from '../src/api/fields'
import { OPEN_NAMES_NO_OTHER_DIAGRAM, SWITCH_NAMES_NO_OTHER_DIAGRAM, UI_ACTION_TYPES, addedViewPlays, addedViewRefused, asksSwitch, didSomething, goesToOnePage, innerDiagram, isAddedViewId, personNowSees, readDid } from '../src/api/view'
import { show, showBare } from '../src/api/fields'
import { copiesBehindSaid } from '../src/api/copiesCheck'
import type { CopiesBehind } from '../src/api/copiesCheck'
import { endedWith, NONE_CHANGED, NONE_MADE } from '../src/api/refusedEnds'
import { nextSaid } from '../src/api/next'
import type { Next, NextFacts } from '../src/api/next'
import { STRICT_NEEDS_OPS } from '../src/api/strictBatch'
import { takenSaid } from '../src/api/takenId'
import type { UiView } from '../src/api/view'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { variableValue } from '../src/api/variables.mjs'
import { headerNames, headersSaying, healthNameWritten, sentHeader } from '../src/api/wire.mjs'
import { hasLoad } from '../src/model/factory'
import type { ArchDocument, Scenario, WhatIf } from '../src/model/types'
import { isMark } from '../src/model/formatMarks'
import { documentAnswered } from '../src/model/validate'
import { versionOnDisk } from '../cli/paths'
import { MAX_TABS } from '../src/docTabs/tabs'
import { NAME } from '../src/name.mjs'
import { threatModelTold } from '../src/threats/told'
import { leadsNowhereSaid, noRouteSaid, whereAddressLeads } from './addressWritten'
import { createAgentService } from './agent'
import { whereFrom } from './agent/place'
import { noAgents } from './agent/none'
import { newerRelease } from './updateCheck'
import { updatePress } from './updatePress'
import type { PressParts } from './updatePress'
import type { UpdateCheck } from './updateCheck'
import { createVoiceService } from './voice'
import { NO_PAGE_SAID, createViewAnswers, keptOfSaid, keptReportStays, nowShowsSaid, onePageSaid, onePageWords, pagesSaid } from './viewReach'
import { connectRoutes } from './connect'
import { extensionRoutes, openExtensionShelf } from './extensions'
import type { ExtensionRoutes, ExtensionShelf } from './extensions'
import { factoryDoorRoute, OPEN_FACTORY_FOLDER } from './factoryDoor'
import { fileRoute } from './files'
import { linkedRoute } from './linked'
import { passLiveMessage } from './live'
import { browserSaysOwnPage, fromOwnPage, pageThatLoads } from './ownPage'
import { packInstallRoute } from './packInstall/planRoute'
import { logWithinSpan } from './logSpan'
import { failureFromWorkspaceOn, wholeForLog } from './pathFromWorkspace'
import { holdPackSetsOf, packRoute } from './packs'
import { brandRoute, fontRoute } from './brandDoor'
import { patternRoutes } from './patternRoutes'
import { NEEDS, recordingsRoute } from './recordingsRoute'
import { handOver, handOverWords, listenOn, notHandedOver, PORT_WITHIN_MS, requestsUnderWay } from './handOver'
import type { HandOverEnd, HandOverParts, Laid, StartedAs } from './handOver'
import { sheetRoute } from './sheet'
import { Exporter, ExportError, followedOn, noStepThere, RUN_NOT_HELD, runEndedEarly, stagedRunInTurn, stepsOn } from './render'
import type { ExportRequestOptions, StagedRun } from './render'
import { readRunAsked } from './runs'
import { hasApp, serveStatic } from './static'
import { ASK_AGAIN_SECONDS, updateGate, workOf } from './updateGate'
import type { UpdateGate } from './updateGate'
import { isSafeName, Workspace, WorkspaceError } from './workspace'
import type { ChangeEvent } from './workspace'

/**
 * The local Superglass server: the workspace over a small REST API, the built web app at `/`, and an event stream
 * that tells open tabs when a diagram changes. docs/api.md is the reference for every endpoint.
 *
 * It is a local tool, and is careful to stay one: it listens on 127.0.0.1 unless told otherwise, answers only
 * requests addressed to a local host name (which defeats DNS rebinding), and refuses API calls made by web
 * pages of other origins.
 */

export const DEFAULT_PORT = 4317
/** Whether a command that is given no address finds a server and works in it: the server stands where such a command asks, and no program started it for its own use. */
export const foundByItself = (address: string, startedBy?: string): boolean => address === `http://127.0.0.1:${DEFAULT_PORT}` && !startedBy
export const DEFAULT_HOST = '127.0.0.1'
/** Largest request body accepted. Diagrams may carry pictures, so this is generous. */
export const DEFAULT_MAX_BODY = 64 * 1024 * 1024
/**
 * Largest body of a request that carries no diagram: an export, whose largest field is a script of 2 MB of text,
 * and what a tab reports or is asked to show, which is lists of ids and short texts. A sender may indent either,
 * and the ids of a drawing may be long: the bound leaves room for both.
 */
export const MOST_BODY_NO_DRAWING = 16 * 1024 * 1024
/** What such a request is told when its body is larger. Raising `--max-body` would not help, so it is not named. */
export const TOO_LARGE_NO_DRAWING = `The request body is larger than an export or a view request can be (${MOST_BODY_NO_DRAWING / 1024 / 1024} MB).`
/** How long the rest of a refused body may stay away before the answer goes without it. */
export const REFUSED_BODY_WAIT_MS = 10_000
/** Version of the HTTP API described in docs/api.md. */
export const API_VERSION = 1

export interface ServerOptions {
  /** Workspace folder. Default: `SUPERGLASS_DIR`, else `./diagrams`. */
  dir?: string
  /** Default 4317 (`SUPERGLASS_PORT`); 0 picks a free port. */
  port?: number
  /** Default 127.0.0.1. */
  host?: string
  /** Folder with the built web app. Default: `dist/` next to the server. */
  appDir?: string
  /** Largest request body in bytes. */
  maxBody?: number
  /** How many bytes the workspace's store of files may hold (default: SUPERGLASS_MAX_FILES megabytes, or 2 GB). */
  maxFiles?: number
  /** Watch the workspace folder for changes made by other programs (default true). A server that watches also makes the workspace's empty folder `packs` when it starts. */
  watch?: boolean
  /**
   * The file that defines more agent harnesses for the chat (docs/agent.md). Default: `SUPERGLASS_AGENT_CONFIG`,
   * else `agent.json` in the workspace folder.
   */
  agentConfig?: string
  /**
   * False starts a server with no agents, for a program that needs a server for one job of its own (the command
   * line's export): no agent config is read, no installed agent is looked for, no program is started, and every
   * request under `/api/agent` is answered 501. Default true.
   */
  agents?: boolean
  /** Another folder whose brands hand out their fonts here too: for the server that a command starts to draw a file, whose own folder holds no brand. */
  fontsOf?: () => string | undefined
  /** True where the program that starts this server hears the stops of the process itself: see the option of the same name of `ExporterOptions` (./render.ts). */
  stopsHeard?: boolean
  /**
   * The program that started this server for its own use, when it was not a person: `mcp` for the server an
   * MCP process starts when none is running. Reported by `/api/health`, so that another such process can tell
   * a server someone runs on purpose (and wants everything drawn into) from one that belongs to another session.
   */
  startedBy?: string
  /**
   * The check for a newer release that this server makes by itself (./updateCheck.ts): the asker that it asks
   * with, or why it does not ask. Unset, the server asks nobody, ever: it has no asker of its own.
   */
  updateCheck?: UpdateCheck
  /** What a press of Update and restart in the app's page installs with (./updatePress.ts). Unset, there is no such press: this server installs nothing. */
  updatePress?: PressParts
  /** How this server was started, where the app laid it into the background: what a successor on the same port is started with (./handOver.ts). */
  startedAs?: StartedAs
  /** Notes for the command `stop` that the app of a workspace answers at `url`, with the process that hands its port over while one does. Unset: nothing is noted. */
  noteRestart?: (workspace: string, url: string, restarting?: number) => void
  /** What starts a successor, how long a hand-over may take, and how long the port is tried where it is taken back, in milliseconds. Unset: a process of its own, `WITHIN_MS` and `PORT_WITHIN_MS`; a test hands a stand-in. */
  successor?: Pick<HandOverParts, 'start' | 'within'> & { portWithin?: number }
  /** How long the port is tried where it is still taken, in milliseconds (default 0): a successor listens where another server has just stopped. */
  portWithin?: number
  /** The version that the app's files on the disk are of. Null: it cannot be read now. Default: what their package.json says; a test says another. */
  filesVersion?: () => string | null
}

export interface RunningServer {
  /** `http://127.0.0.1:4317` */
  url: string
  port: number
  host: string
  workspace: Workspace
  /** The workspace's shelf of extensions (docs/extensions.md). */
  extensions: ExtensionShelf
  exporter: Exporter
  server: Server
  /** Says what a restart would cut off now, and keeps new work from beginning while the app is updated (./updateGate.ts). */
  gate: UpdateGate
  /** Why this server cannot be updated by a press now, as a sentence: how it was started, an update that is under way, or work that a restart would cut off. Null where it can. */
  whyNotUpdated: () => string | null
  /** Lays the new files with `install` and hands the port over to them, one update at a time (./handOver.ts says in what order the parts are called). */
  update: (install: () => Promise<Laid>) => Promise<HandOverEnd>
  /**
   * Hands the port over to a new process of the app, which runs the files as they are on the disk now
   * (./handOver.ts). Where it is taken this server closes; else it goes on and says why. A route that asks for it
   * answers first: a request that is still under way holds the port. `version`: the one that
   * the new process must be of (default: the one that the files are of).
   */
  handOver: (version?: string) => Promise<HandOverEnd>
  /** Settled once the server is closed, by whoever closed it. */
  closed: Promise<void>
  /** Stops listening, ends the event streams and closes the headless browser. */
  close: () => Promise<void>
}

/** An answer that is not a success, with a message for whoever asked. */
class HttpError extends Error {
  readonly status: number
  readonly details: Record<string, unknown>

  constructor(status: number, message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.details = details
  }
}

/** The words by which an address asks for something, or says that it does not. */
const YES = ['1', 'true']
const NO = ['0', 'false']

/**
 * Whether a call that makes or changes a diagram asks for `word`, in its address or in its body.
 * @throws HttpError for any other value: passed over, a call that was only to be tried would be done
 */
function askedFor(word: 'dryRun' | 'strict' | 'notedCopies', query: URLSearchParams, body: unknown): boolean {
  const inBody = isRecord(body) ? body[word] : undefined
  if (inBody !== undefined && typeof inBody !== 'boolean') throw new HttpError(400, `"${word}" must be true or false.`)
  const inAddress = query.get(word)
  if (inAddress !== null && ![...YES, ...NO].includes(inAddress)) throw new HttpError(400, `"${word}" in the address must be 1 or 0: ?${word}=1.`)
  return inBody === true || YES.includes(inAddress ?? '')
}

/** A refusal by the route itself of a new diagram or of a batch, as the workspace ends its own: with what came of it. */
function endedByRoute(error: unknown, method: string | undefined, [first, id, action, more]: readonly string[]): unknown {
  if (!(error instanceof HttpError) || error.status >= 500 || method !== 'POST' || more !== undefined) return error
  if ((first === 'diagrams' && id === undefined) || (first === 'patterns' && action === 'make')) return new HttpError(error.status, endedWith(error.message, NONE_MADE), { ...error.details, made: false })
  return first === 'diagrams' && action === 'ops' ? new HttpError(error.status, endedWith(error.message, NONE_CHANGED), { ...error.details, changed: false }) : error
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i

/** The key `next` of an answer, where one step may be offered after it. */
const nextAnswered = (id: string, next: NextFacts | undefined): { next?: Next } => (next === undefined ? {} : { next: nextSaid(next, 'http', { diagram: encodeURIComponent(id) }) })

/** The key `copies` of an answer, where diagrams hold a copy of the one that was changed and are behind it now: which, and what is to be sent. */
const copiesAnswered = (copies: CopiesBehind | undefined): { copies?: CopiesBehind & { say: string } } => (copies === undefined ? {} : { copies: { ...copies, say: copiesBehindSaid(copies, { door: 'http' }) } })

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const text = `${JSON.stringify(body)}\n`
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store', ...headers })
  res.end(text)
}

const UNFORESEEN = `${NAME.display} server: a request failed unexpectedly`

/**
 * Says in the server's own log the failure of the system behind a diagram file that cannot be opened, whole: the
 * answer names the file from the workspace folder on, and the person at the server reads here where it lies.
 * Once a span for a file and its failure, however often the file is asked for.
 */
function causeLogger(): (refusal: WorkspaceError) => void {
  const log = logWithinSpan()
  return (refusal) => {
    if (refusal.cause !== undefined) log(`Diagram file: cannot be opened: ${wholeForLog(refusal.cause)}`)
  }
}

/**
 * The listener a server is made with: whatever its handler throws is taken here, because Node ends the
 * process on a rejection that nobody takes. The failure is said once in the log and whoever asked learns
 * nothing of it: a 500 while an answer can still begin, else the connection is ended.
 */
export function answeringAlways(handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(UNFORESEEN, error)
      if (res.headersSent) res.destroy()
      else send(res, 500, { error: 'Something went wrong on the server.' })
    })
  }
}

/**
 * Reads the rest of a body that is refused and keeps none of it: a sender writes its whole body before it reads an
 * answer. Done at the body's last byte, or once no byte has come for `REFUSED_BODY_WAIT_MS`.
 */
function readUnkept(req: IncomingMessage): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(silence)
      req.off('data', heard).off('end', done).off('close', done).off('error', done)
      resolve()
    }
    let silence = setTimeout(done, REFUSED_BODY_WAIT_MS)
    const heard = (): void => {
      clearTimeout(silence)
      silence = setTimeout(done, REFUSED_BODY_WAIT_MS)
    }
    req.on('data', heard).once('end', done).once('close', done).once('error', done)
  })
}

/**
 * The body of a request as it came. A body of more than `limit` bytes is refused by the length that it declares,
 * else as its bytes arrive; `says` is what it is told. One that declares no more than `most` bytes is read to its
 * end, unkept, before it is refused.
 */
async function readBytes(
  req: IncomingMessage,
  limit: number,
  says = `The request body is larger than this server accepts (${Math.round(limit / 1024 / 1024)} MB). Start the server with a higher --max-body to raise the limit.`,
  most = limit,
): Promise<Buffer> {
  const tooLarge = (): HttpError => new HttpError(413, says)
  const declared = Number(req.headers['content-length'] ?? 0)
  if (declared > limit) {
    if (declared <= most) await readUnkept(req)
    // Not reading it would leave the client writing into a closed socket instead of reading the answer.
    req.resume()
    throw tooLarge()
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw tooLarge()
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

/** The JSON body of a request, or undefined when there is none, held to its bytes as `readBytes` holds it and before any of it is parsed. */
async function readJson(...asked: Parameters<typeof readBytes>): Promise<unknown> {
  const bytes = await readBytes(...asked)
  if (bytes.length === 0) return undefined
  const text = bytes.toString('utf8')
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new HttpError(400, `The request body is not valid JSON (${error instanceof Error ? error.message : 'it could not be read'}).`)
  }
}

/** When a file was last written, ISO 8601, or null when it is not there. */
async function modified(file: string): Promise<string | null> {
  try {
    return (await stat(file)).mtime.toISOString()
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** How a program puts a new diagram in the place of the one whose id it asked for. */
const wayToReplace = (id: string): string =>
  `Send "replace": true to put this one in its place: POST /api/diagrams/${encodeURIComponent(id)}/undo then brings the earlier one back (PUT replaces it with a whole document). Or give another "id".`

/** The revision named by `If-Match` (`"7"`, `7` or `W/"7"`), or undefined when there is none or it is `*`. */
function ifMatch(req: IncomingMessage): number | undefined {
  const header = req.headers['if-match']
  if (header === undefined || header.trim() === '*') return undefined
  const match = /^(?:W\/)?"?(\d+)"?$/.exec(header.trim())
  if (!match || !Number.isSafeInteger(Number(match[1]))) throw new HttpError(400, `If-Match must carry a revision number, like If-Match: "7"; got ${show(header)}.`)
  return Number(match[1])
}

/** Whether a name that a caller gives itself has the form that a label is held to. */
const isLabel = (label: string): boolean => /^[\w .:@-]{1,60}$/.test(label)

/** Who is asking, for the change events: the request's label, or `api`. */
function clientOf(req: IncomingMessage): string {
  const header = sentHeader(req.headers, 'client')
  return typeof header === 'string' && isLabel(header) ? header : 'api'
}

/** Whether a label is that of a tab of the app: a tab names itself `browser`, or `browser-` and its own id. */
const ofATab = (label: string | null): boolean => label !== null && label.startsWith('browser')

/** How many seconds an asker that found the line of runs full is told to wait before it asks again (`Retry-After`). */
const LINE_ASK_AGAIN_SECONDS = 5

/**
 * How long a connection that a client keeps open may stay silent before the server closes it, in milliseconds:
 * six times the working time of a request. It outlasts any one piece of work on the thread, so a request that
 * arrives on such a connection while the thread works is read and answered once the thread is free.
 */
const KEPT_CONNECTION_SILENT_MS = 6 * REQUEST_SECONDS * 1000

/** The most bytes that a body of JSON takes for one UTF-16 unit of an id. */
const ID_UNIT_BYTES = 3

/**
 * The most that a page sends to say which diagrams stand in its tabs behind the one in front, in bytes: a list
 * with the longest id for every tab, each in its quotes and with the comma or the bracket after it, and the
 * bracket before them all.
 */
const TABS_BEHIND_BODY = 1 + MAX_TABS * (LONGEST_FOUND_ID * ID_UNIT_BYTES + 3)

/**
 * The diagrams that a page says it holds in tabs behind the one in front: a list of at most as many ids as a
 * page has tabs, each of the form of an id of the workspace, in a small body. Anything else is refused whole.
 */
async function tabsBehindSaid(req: IncomingMessage): Promise<ReadonlySet<string>> {
  const list = await readJson(req, TABS_BEHIND_BODY).catch(() => undefined)
  const ids = Array.isArray(list) && list.length <= MAX_TABS ? list.filter((id): id is string => typeof id === 'string' && isSafeName(id)) : []
  if (!Array.isArray(list) || ids.length !== list.length) throw new HttpError(400, `Send a list of at most ${MAX_TABS} ids of diagrams of the workspace.`)
  return new Set(ids)
}

/**
 * Whether a change is a diagram that an agent made: one that the workspace gained under a label that is neither
 * that of a file which appeared in its folder nor that of a tab of the app. The label is what the caller wrote:
 * a rule, not a fence.
 */
function madeByAgent(change: Pick<ChangeEvent, 'kind' | 'by'>): boolean {
  return change.kind === 'created' && change.by !== 'file' && !ofATab(change.by)
}

/**
 * The built-in view a view stands like where a list of actions is held against a run: itself for one of the
 * five; for a view that was added, the one that plays the part its description says (the load as Simulate does,
 * what is on the stage as Observe does, the lead as Build does).
 */
function standsLike(view: UiView | undefined): UiFactoryView | undefined {
  if (view === undefined || !isAddedViewId(view)) return view
  const plays = addedViewPlays(view)
  return plays === 'load' ? 'simulate' : plays === 'keep' ? 'observe' : 'build'
}

/**
 * What is asked of a run is held against that run before a tab is told. A step that is not there is
 * refused, with how many there are: the tab would stop at the last one and nobody would be told. A piece
 * of work to follow that the run does not have is refused with what it has: the tab would go on with what
 * it followed before. The run is the one the tab will have on its stage: of the scenario the list takes in
 * hand (else the one the tab says it has, else the diagram's first), of the part the list asks for (else
 * the one the view plays: Simulate and Bottleneck the load, Build and Story the lead, Observe the one the tab
 * says is on its stage) and with the what-if the list or the tab names. While a piece of work is followed the steps
 * are its own hops, as on the stage. The first step is always let through. `stagedFor` works a run out, and
 * answers null for one that the working time of the request does not reach: nothing is held against that run,
 * and the list is answered with the sentence that says so.
 */
async function heldAgainstRuns(
  document: ArchDocument,
  actions: readonly UiAction[],
  tabSays: ViewState | undefined,
  stagedFor: (scenario: Scenario, part: 'lead' | 'load', whatIf: WhatIf | null) => Promise<StagedRun | null>,
): Promise<{ name?: string | null; note?: string } | undefined> {
  let inHand = tabSays?.scenario ?? undefined
  let view = standsLike(tabSays?.factoryView)
  let part: 'lead' | 'load' | undefined
  let whatIf = tabSays?.whatIf ?? null
  // Whether the list leaves the scenario the tab says it has in hand; and the piece of work the list has asked to follow so far.
  let sameScenario = tabSays !== undefined
  let asked: UiFollow | undefined
  // What the last `follow` of the list comes to on that run: the piece of work that will be followed, and a
  // sentence when that is not what was asked for.
  let following: { name: string | null; note?: string } | undefined
  const worked = new Map<string, StagedRun | null>()
  let notHeld: string | null = null
  for (const action of actions) {
    if (action.type === 'factory') {
      // Another scenario in hand has no what-if on the stage until one is asked for.
      if (action.scenario !== undefined && action.scenario !== inHand) {
        whatIf = null
        sameScenario = false
      }
      if (action.scenario !== undefined) inHand = action.scenario
      if (action.view !== undefined) {
        // A view that was added is taken while it is added and on; the shelf's own list judges (docs/extensions.md).
        const refusal = isAddedViewId(action.view) ? addedViewRefused(action.view) : null
        if (refusal !== null) throw new HttpError(400, refusal)
        view = standsLike(action.view)
      }
      if (action.part !== undefined) part = action.part
      if (action.whatIf !== undefined) whatIf = action.whatIf
      // What was followed belongs to the scenario and the part it was followed in.
      if (action.scenario !== undefined || action.part !== undefined) asked = undefined
    }
    if (action.type !== 'playback') continue
    if (action.follow !== undefined) asked = action.follow
    const beat = action.beat ?? 0
    if (action.follow === undefined && beat === 0) continue
    let scenario
    try {
      scenario = scenarioNamed(document, inHand)
    } catch (error) {
      // What the tab last said it had in hand is no longer in the diagram: nothing to hold anything against.
      if (error instanceof FactoryRequestError) continue
      throw error
    }
    const plays = part ?? (view === 'simulate' || view === 'bottleneck' ? (hasLoad(scenario) ? 'load' : 'lead') : view === 'observe' && tabSays ? tabSays.part : 'lead')
    const tried = whatIf === null ? null : ((scenario.whatIfs ?? []).find((one) => one.id === whatIf) ?? (scenario.whatIfs ?? []).find((one) => one.name === whatIf) ?? null)
    const key = `${scenario.id} ${plays} ${tried?.id ?? ''}`
    const staged = worked.has(key) ? worked.get(key)! : await stagedFor(scenario, plays, tried)
    worked.set(key, staged)
    if (staged === null) {
      notHeld ??= RUN_NOT_HELD
      continue
    }
    // A run that ended too big at a bound of its size is held against nothing either, and says which bound.
    if (staged.run.stopped === 'tooBig') {
      notHeld ??= runEndedEarly(staged.run)
      continue
    }
    // A run too large to count here is the app's to count: it works it out in less detail.
    if (staged.light) continue
    // Which part a tab has on its stage is known when the list says it or a tab has said it. With neither,
    // a number that the lead's run does not have may well be in the load a tab shows: nothing is held then.
    if (action.follow !== undefined && (part !== undefined || tabSays !== undefined)) {
      const cases = staged.reader.cases()
      const found = workToFollow(cases, action.follow, staged.run.ended)
      const said = workAsked(staged.run, staged.reader, action.follow)
      if (found === undefined) throw new HttpError(400, `"follow" ${JSON.stringify(action.follow)} names no piece of work of this run to follow.${'none' in said ? ` ${said.none}` : ''}`)
      if (followedOn(staged, scenario, view, action.follow) === undefined) {
        following = { name: null, note: `Story follows its own telling, so no piece of work is followed there: open Simulate or Observe to follow ${show(found.name)}.` }
      } else if ('none' in said) {
        // "Failures first" goes on with what is still open, then with what was done (11.3): the tab follows that one.
        const ended = found.fate === 'open' ? 'is still open' : found.fate === 'done' ? 'was done' : `was ${found.fate}`
        following = { name: showBare(found.name), note: `Nothing failed in this run: what is followed is ${show(found.name)}, the first of the list with failures first, which ${ended}.` }
      } else following = { name: showBare(found.name) }
    }
    if (beat === 0) continue
    // The piece of work that is followed when the playhead goes there: the one the list asked for; else the
    // one the tab says it follows, while the list leaves its scenario, its view, its part and its what-if.
    // Where nobody has said which view is open, a told scenario's own steps are counted, as Story counts
    // them: a step that may be there is never refused.
    const stays = sameScenario && tabSays !== undefined && tabSays.following !== null && view === tabSays.factoryView && plays === tabSays.part && (tried?.name ?? null) === tabSays.whatIf
    const followed =
      asked !== undefined
        ? followedOn(staged, scenario, view ?? 'story', asked)
        : stays && !(view === 'story' && scenario.steps.length > 0)
          ? staged.reader.cases().find((one) => one.name === tabSays?.following)
          : undefined
    const steps = stepsOn(staged, followed)
    if (beat < steps) continue
    throw new HttpError(400, noStepThere('"beat"', beat, scenario, steps, followed), { steps, ...(followed ? { following: showBare(followed.name) } : {}) })
  }
  return notHeld === null ? following : { ...following, note: following?.note === undefined ? notHeld : `${following.note} ${notHeld}` }
}

/**
 * `heldAgainstRuns` for a request of the server: its runs are worked out as a request for a run is, in one
 * place in the line of runs with one working time for the whole list. The place is asked of `takePlace` at the
 * first run that the list needs and given back at the end: a list that needs no run waits for nothing.
 *
 * @throws LineFullError at once where the list needs a run and the line of runs is full
 */
export async function followedAfter(document: ArchDocument, actions: readonly UiAction[], tabSays: ViewState | undefined, takePlace: () => Place): Promise<{ name?: string | null; note?: string } | undefined> {
  let place: Place | undefined
  try {
    return await heldAgainstRuns(document, actions, tabSays, (scenario, part, whatIf) => stagedRunInTurn((place ??= takePlace()), document, scenario, part, whatIf))
  } finally {
    place?.leave()
  }
}

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  // Half of a pair that stands alone cannot be encoded: it is written as the replacement mark.
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename.replace(/\p{Cs}/gu, '\ufffd'))}`
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const host = options.host ?? DEFAULT_HOST
  const maxBody = options.maxBody ?? DEFAULT_MAX_BODY
  /** The body of a request that carries no diagram, under the smaller of its own bound and the server's, in the sentence of that bound. */
  const readWithoutDrawing = (req: IncomingMessage): Promise<unknown> => (maxBody <= MOST_BODY_NO_DRAWING ? readJson(req, maxBody) : readJson(req, MOST_BODY_NO_DRAWING, TOO_LARGE_NO_DRAWING, maxBody))
  const workspace = new Workspace(options.dir ?? variableValue(process.env, 'DIR') ?? 'diagrams')
  const appDir = path.resolve(options.appDir ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'))
  // Someone who binds to every interface has chosen to be reachable by name; otherwise only local names are.
  const anyHost = host === '0.0.0.0' || host === '::'
  /** The host as it appears in an address: IPv6 goes in brackets. */
  const boundName = host.includes(':') ? `[${host}]` : host
  let url = ''
  let appBuilt = await hasApp(appDir)
  const filesVersion = options.filesVersion ?? versionOnDisk
  /** The version that runs: read once, because the files of a copy can change under a server that runs. */
  const version = filesVersion()
  const gate = updateGate()
  const underWay = requestsUnderWay()
  const exporter = new Exporter({ appUrl: () => (appBuilt ? url : null), files: workspace.dir, fontsOf: () => options.fontsOf?.() ?? workspace.dir, thisComputerOnly: LOCAL_HOST.test(boundName), stopsHeard: options.stopsHeard })
  const streams = new Set<ServerResponse>()
  /** The streams that are told who is at work: those that the app's own page or a program opened, as the routes under /api/agent answer. */
  const agentStreams = new Set<ServerResponse>()
  /**
   * The tabs of the app that hear of a new diagram, by their labels, each with its streams that stand (those of
   * a diagram and that of the workspace alike) and with the workspace diagrams that its page says it holds in
   * tabs behind the one in front. A stream counts where it names itself a tab and its browser says that a page
   * of the address asked opened it. One page is one tab, however many streams it follows: it begins with
   * no tabs behind at each stream that it gains, and it is forgotten with what it said when its last stream
   * closes. Nothing of it is saved or sent to anyone.
   */
  const toldTabs = new Map<string, { streams: Set<ServerResponse>; behind: ReadonlySet<string> }>()
  /** How many tabs of the app are told of a diagram that is made under the label `by`: every such tab, and none where no agent made it. */
  const tabsTold = (by: string): number => (madeByAgent({ kind: 'created', by }) ? toldTabs.size : 0)
  /** How many tabs of the app hold the diagram `id` in a tab behind the one in front. */
  const heldBehind = (id: string): number => [...toldTabs.values()].filter((tab) => tab.behind.has(id)).length
  /**
   * The view side of a diagram (docs/api.md, "The view"): who is following its event stream, and what the tab
   * that reported last says its person is looking at. Nothing here is saved: it describes open tabs.
   */
  const followers = new Map<string, Set<{ tab: boolean; client: string | null; send: (event: string, data: unknown) => void; waiting: () => number }>>()
  const views = new Map<string, { view: ViewState; at: string; by: string }>()
  const tabsOn = (id: string): number => [...(followers.get(id) ?? [])].filter((follower) => follower.tab).length
  /**
   * The interface operations are applied for (ai-factory-spec.md, 12.1): that of the tab that last reported for
   * the diagram, so that an agent asked to draw by a person who works in Basic draws Basic's connectors. AI
   * factory, the app's default, when no tab has it open.
   */
  const interfaceOf = (id: string): 'factory' | 'basic' => (views.get(id)?.view.appMode === 'basic' ? 'basic' : 'factory')
  /**
   * Sends view actions to everyone following a diagram; returns how many of them are tabs of the app. `only`:
   * the label of the one page that is told, and the answer is then how many streams of that page were told.
   */
  const relay = (id: string, actions: UiAction[], by: string, revision: number, diagram?: string | null, request?: number, only?: string): number => {
    // `diagram` (a sub-diagram id, or null for the main one) is the diagram the actions are about, when the
    // caller named it: a tab that shows another one goes there first. `request`: the number each tab answers (./viewReach.ts).
    const numbered = request === undefined ? {} : { request }
    const told = [...(followers.get(id) ?? [])].filter((follower) => only === undefined || follower.client === only)
    for (const follower of told) follower.send('ui', diagram === undefined ? { id, actions, by, revision, ...numbered } : { id, actions, by, revision, diagram, ...numbered })
    return only === undefined ? tabsOn(id) : told.length
  }
  const viewAnswers = createViewAnswers()
  const logCause = causeLogger()
  /**
   * Refuses the last action of a list, which names a diagram that the workspace cannot give, under the head of
   * that action. One that it does not have is refused as an action that names anything that is not there, with
   * where the diagrams are listed; one whose file cannot be read keeps the status and the sentence that the
   * workspace gives of it. Any other failure is passed on as it is.
   */
  const noSuchDrawing = (actions: readonly UiAction[]) => (error: unknown): never => {
    if (!(error instanceof WorkspaceError) || (error.code !== 'not-found' && error.code !== 'unreadable')) throw error
    const head = `actions[${actions.length - 1}] (openDrawing): `
    if (error.code === 'unreadable') {
      logCause(error)
      throw new HttpError(error.status, `${head}${error.message}`)
    }
    throw new HttpError(400, `${head}${error.message} list_diagrams and GET /api/diagrams name the diagrams that it has.`)
  }
  const fail = (status: number, message: string): never => {
    throw new HttpError(status, message)
  }
  // One picture of several diagrams (POST /api/sheet) lives in ./sheet.
  const drawSheet = sheetRoute({
    exporter,
    drawing: async (id) => {
      const { document } = await workspace.get(id)
      appBuilt = await hasApp(appDir)
      return document
    },
    said: (error) => {
      if (error instanceof WorkspaceError) logCause(error)
      if (error instanceof WorkspaceError || error instanceof ExportError || error instanceof AskedError || error instanceof HttpError) return { error: error.message, status: error.status }
      console.error(UNFORESEEN, error)
      return { error: `Something went wrong on the server: ${failureFromWorkspaceOn(error, workspace.dir)}`, status: 500 }
    },
    readJson,
    send,
  })

  // The agent chat (everything under /api/agent) lives in ./agent; it is handed its requests after the checks
  // every API request goes through. A server that was started with no agents makes no such service.
  const agent = options.agents === false ? noAgents(fail) : createAgentService({
    workspace,
    serverUrl: () => url,
    // An empty name (`--agent-config=$UNSET`) names nothing: the variable, then the workspace's own file, apply.
    ...(options.agentConfig ? { configFile: path.resolve(options.agentConfig) } : {}),
    maxBody,
    send,
    readJson,
    thisComputerOnly: LOCAL_HOST.test(boundName),
    fail,
    clientOf,
    tell: (at) => {
      for (const stream of agentStreams) stream.write(`event: agents\ndata: ${JSON.stringify({ at })}\n\n`)
    },
    turnBegins: () => gate.begin('turn'),
    streams: underWay.stream,
  })

  // Speech (everything under /api/voice) lives in ./voice: the page hands over what was said, and it is passed to Whisper.
  const voice = createVoiceService({
    loopbackOnly: LOCAL_HOST.test(boundName),
    send,
    fail: (status, message) => {
      throw new HttpError(status, message)
    },
  })

  // Extensions (everything under /api/extensions) live in ./extensions: the shelf on the workspace's folder, and
  // the news of each change, which goes to every open stream, a diagram's and the workspace's alike.
  const extensions = await openExtensionShelf(workspace.dir)
  holdPackSetsOf(workspace.dir)
  const shelfTold: Pick<ExtensionRoutes, 'shelf' | 'tell'> = {
    shelf: extensions,
    tell: (news) => {
      for (const stream of streams) stream.write(`event: extensions\ndata: ${JSON.stringify(news)}\n\n`)
    },
  }
  const extensionRoute = extensionRoutes({
    ...shelfTold,
    // What a try would show is shown for the scenario the diagram's tab has in hand.
    diagram: async (id) => {
      const inHand = views.get(id)?.view.scenario
      return { document: (await workspace.get(id)).document, ...(inHand ? { scenario: inHand } : {}) }
    },
    maxBody,
    send,
    readJson,
    fail: (status, message, details) => {
      throw new HttpError(status, message, details)
    },
  })

  function events(req: IncomingMessage, res: ServerResponse, id: string | null, revision: number | null, client: string | null = null): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    const write = (event: string, data: unknown): void => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    res.write('retry: 2000\n\n')
    write('hello', id === null ? { api: API_VERSION } : { id, revision })
    // Who is at work is told by the rule of the routes under /api/agent: another page of this machine may read this stream, and hears none of it.
    const hearsAgents = fromOwnPage(req)
    // For a stream that opens while an agent runs: the news of that start came before it.
    const at = hearsAgents ? agent.atWork() : []
    if (at.length > 0) write('agents', { at })
    // And for one that opens while an update runs: the step that it is at.
    const updating = hearsAgents ? press.says() : undefined
    if (updating?.state === 'running') write('update', updating)
    const stop = workspace.onChange((change: ChangeEvent) => {
      if (id === null || change.id === id) write('change', change)
      // Every stream hears of a diagram that an agent made, after the change of the same making where it hears both.
      if (madeByAgent(change)) write('made', { id: change.id, by: change.by })
    })
    // A tab of the app says who it is (`?client=browser-…`); it is sent the view actions meant for its diagram.
    const follower = { tab: ofATab(client), client, send: write, waiting: () => res.writableLength }
    // And it counts as a tab that hears of a new diagram where its browser says so too: under its label, which is the key.
    if (id !== null) followers.set(id, (followers.get(id) ?? new Set()).add(follower))
    // Proxies drop connections that stay silent.
    const beat = setInterval(() => res.write(': keep-alive\n\n'), 20_000)
    beat.unref()
    streams.add(res)
    underWay.stream(res)
    if (hearsAgents) agentStreams.add(res)
    const told = follower.tab && client !== null && isLabel(client) && browserSaysOwnPage(req) ? client : null
    // The page says its tabs behind anew at the hello of every stream: with each stream that it gains it begins with none.
    if (told !== null) toldTabs.set(told, { streams: new Set(toldTabs.get(told)?.streams).add(res), behind: new Set() })
    req.on('close', () => {
      stop()
      clearInterval(beat)
      streams.delete(res)
      agentStreams.delete(res)
      if (told !== null) {
        toldTabs.get(told)?.streams.delete(res)
        if (toldTabs.get(told)?.streams.size === 0) toldTabs.delete(told)
      }
      if (id === null) return
      followers.get(id)?.delete(follower)
      if (followers.get(id)?.size === 0) followers.delete(id)
      // What the last tab was looking at says nothing once it is closed.
      if (tabsOn(id) === 0) views.delete(id)
    })
  }

  async function api(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams): Promise<void> {
    const method = req.method ?? 'GET'
    const [first, id, action] = parts
    const allow = (...methods: string[]): void => {
      if (!methods.includes(method)) throw new HttpError(405, `${method} is not supported here. Use ${methods.join(' or ')}.`, { allow: methods })
    }

    if (first === 'agent') return agent.handle(req, res, parts.slice(1), query)
    if (first === 'voice') return voice.handle(req, res, parts.slice(1), query)
    if (first === 'extensions') return extensionRoute(req, res, parts.slice(1), query, clientOf(req))
    if (first === 'packs') return packRoute({ req, res, parts: parts.slice(1), query, dir: workspace.dir, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })
    if (first === 'linked') return linkedRoute({ req, res, parts: parts.slice(1), thisComputerOnly: LOCAL_HOST.test(boundName), dir: workspace.dir, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })
    if (first === OPEN_FACTORY_FOLDER && factoryDoorRoute({ req, res, parts: parts.slice(1), dir: workspace.dir, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })) return
    if (first === 'recordings') return recordingsRoute({ req, res, parts: parts.slice(1), query, thisComputerOnly: LOCAL_HOST.test(boundName), dir: workspace.dir, send })
    if (first === 'pack-install') return packInstallRoute({ req, res, parts: parts.slice(1), label: clientOf(req), extensions: shelfTold, thisComputerOnly: LOCAL_HOST.test(boundName), dir: workspace.dir, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })
    if (first === 'files') return fileRoute({ req, res, parts: parts.slice(1), query, by: clientOf(req), dir: workspace.dir, limit: options.maxFiles, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })
    if (first === 'brands') return brandRoute({ req, res, parts: parts.slice(1), query, workspace, readBody: (most, says) => readJson(req, most, says), readBytes: (most, says) => readBytes(req, most, says), allow, send, fail })
    if (first === 'fonts') return fontRoute({ also: options.fontsOf?.(), req, res, parts: parts.slice(1), workspace, allow, fail: (status, message) => { throw new HttpError(status, message) } })
    if (first === 'patterns') return patternRoutes({ req, res, parts: parts.slice(1), query, by: clientOf(req), workspace, address: () => url, tabsTold, allow, send, fail: (status, message, details) => { throw new HttpError(status, message, details) } })
    if (first === 'connect' || first === 'skill') return connectRoutes(req, res, parts, query, { address: url, host, workspace, followers, tabsOn, send, live: true, byItself: foundByItself(url, options.startedBy) })

    if (first === 'sheet' && parts.length === 1) {
      allow('POST')
      return drawSheet(req, res)
    }
    if (first === 'health' && parts.length === 1) {
      allow('GET')
      appBuilt = await hasApp(appDir)
      const diagrams = await workspace.list()
      const owner = options.startedBy ? { startedBy: options.startedBy } : {}
      const onDisk = filesVersion()
      // When each half was built, so that a stale one can be told from the other: pictures are drawn by the web
      // app, everything else by this server.
      const builds = { built: await modified(fileURLToPath(import.meta.url)), appBuilt: appBuilt ? await modified(path.join(appDir, 'index.html')) : null }
      return send(res, 200, { ok: true, name: healthNameWritten(), api: API_VERSION, workspace: workspace.dir, diagrams: diagrams.length, app: appBuilt, pid: process.pid, ...(version === null ? {} : { version }), ...(version === null || onDisk === null || onDisk === version ? {} : { filesVersion: onDisk }), ...builds, ...owner })
    }
    if (first === 'update' && parts.length === 1) {
      allow('GET', 'POST')
      if (method === 'POST') return press.press(req, res)
      // From memory: no request makes the server ask. How an update by a press stands is told as who is at work is: to the app's own page and to a program.
      return send(res, 200, { ...newer.says(), press: fromOwnPage(req) ? press.says() : undefined })
    }
    if (first === 'catalogue' && parts.length === 1) {
      allow('GET')
      // Sizes are those of a shape theme: the one named, or the one a diagram is drawn in.
      const of = query.get('diagram')
      const theme = of ? summarize((await workspace.get(of)).document).shapeTheme : (query.get('theme') ?? undefined)
      return send(res, 200, catalogue(theme))
    }
    if (first === 'events' && parts.length === 1) {
      allow('GET')
      return events(req, res, null, null, query.get('client'))
    }
    if (first === 'tabs' && id === 'behind' && parts.length === 2) {
      allow('PUT')
      // The app's own page says it, by the address that its browser names: a program has no tabs to speak of.
      if (req.headers.origin === undefined || !fromOwnPage(req)) throw new HttpError(403, `Only the ${NAME.display} app that this server serves says which diagrams its tabs hold.`)
      const tab = toldTabs.get(clientOf(req))
      if (tab === undefined) throw new HttpError(409, 'No tab of the app follows this server under that name.')
      tab.behind = await tabsBehindSaid(req)
      return send(res, 200, { ok: true })
    }
    if (first !== 'diagrams' || parts.length > 3) throw new HttpError(404, noRouteSaid(method, `/api/${parts.join('/')}`))

    if (id === undefined) {
      allow('GET', 'POST')
      if (method === 'GET') return send(res, 200, { diagrams: await workspace.list() })
      const body = (await readJson(req, maxBody)) ?? {}
      if (!isRecord(body)) throw new HttpError(400, 'Send an object: { "name", "id", "document", "ops", "replace", "dryRun", "strict" }, all optional.')
      // A bare document is accepted in place of { document }.
      const input: Record<string, unknown> = isMark('drawing', body.format) ? { document: body } : body
      if (input.ops !== undefined && !Array.isArray(input.ops)) throw new HttpError(400, '"ops" must be a list of operations.')
      if (input.replace !== undefined && typeof input.replace !== 'boolean') throw new HttpError(400, '"replace" must be true or false.')
      const [dryRun, strict] = [askedFor('dryRun', query, input), askedFor('strict', query, input)]
      if (strict && input.ops === undefined) throw new HttpError(400, STRICT_NEEDS_OPS)
      const by = clientOf(req)
      const created = await workspace
        .create(
          { id: input.id as string | undefined, name: input.name as string | undefined, document: input.document, ops: input.ops as unknown[] | undefined, replace: input.replace, dryRun, strict },
          by,
          input.replace ? ifMatch(req) : undefined,
        )
        .catch((error: unknown) => {
          throw error instanceof WorkspaceError && error.taken !== undefined ? new WorkspaceError('exists', takenSaid(error.taken, wayToReplace(error.taken)), { taken: error.taken, came: error.came }) : error
        })
      const { document, next, copies, ...made } = created
      const rest = { ...made, ...copiesAnswered(copies), ...(strict && { strict }), ...nextAnswered(created.id, next) }
      if (created.dryRun) return send(res, 200, { ...rest, name: document.name, summary: summarize(document) })
      // A drawing that went in the place of another is no new diagram: no tab is told of one.
      const isNew = created.created !== false
      return send(
        res,
        isNew ? 201 : 200,
        { ...rest, name: document.name, summary: summarize(document), url: `${url}/?doc=${encodeURIComponent(created.id)}`, tabsTold: isNew ? tabsTold(by) : 0 },
        { Location: `/api/diagrams/${encodeURIComponent(created.id)}`, ETag: `"${created.revision}"` },
      )
    }

    if (action === undefined) {
      allow('GET', 'PUT', 'DELETE')
      if (method === 'GET') {
        const stored = await workspace.get(id)
        // The whole drawing leaves as an object that somebody may write down: it says what a file says (`documentAnswered`).
        return send(res, 200, { ...stored, document: documentAnswered(stored.document), name: stored.document.name }, { ETag: `"${stored.revision}"` })
      }
      if (method === 'DELETE') {
        const removed = await workspace.remove(id, { ifRevision: ifMatch(req), by: clientOf(req) })
        return send(res, 200, { ...removed, deleted: true })
      }
      const body = await readJson(req, maxBody)
      const document = isRecord(body) && !isMark('drawing', body.format) && body.document !== undefined ? body.document : body
      if (document === undefined) throw new HttpError(400, 'Send the document as the request body (or as { "document": … }).')
      const { document: saved, ...rest } = await workspace.replace(id, document, { ifRevision: ifMatch(req), by: clientOf(req) })
      return send(res, rest.created ? 201 : 200, { ...rest, name: saved.name }, { ETag: `"${rest.revision}"` })
    }

    if (action === 'outline') {
      allow('GET')
      const stored = await workspace.get(id)
      if (query.get('format') === 'json') {
        return send(res, 200, { id, revision: stored.revision, outline: describeDocument(stored.document), summary: summarize(stored.document), keptProperties: stored.keptProperties, keptPropertiesCount: stored.keptPropertiesCount }, { ETag: `"${stored.revision}"` })
      }
      const text = describeDocument(stored.document)
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': Buffer.byteLength(text),
        'Cache-Control': 'no-store',
        ETag: `"${stored.revision}"`,
        ...headersSaying({ revision: String(stored.revision) }),
      })
      res.end(text)
      return
    }

    if (action === 'ops') {
      allow('POST')
      const body = await readJson(req, maxBody)
      const ops = Array.isArray(body) ? body : isRecord(body) ? body.ops : undefined
      if (!Array.isArray(ops)) throw new HttpError(400, 'Send { "ops": [ { "op": "addShape", … }, … ] }.')
      const [dryRun, strict, notedCopies] = [askedFor('dryRun', query, body), askedFor('strict', query, body), askedFor('notedCopies', query, body)]
      const { document, next, copies, ...rest } = await workspace.applyOps(id, ops, { ifRevision: ifMatch(req), by: clientOf(req), dryRun, strict, notedCopies, interface: interfaceOf(id) })
      return send(res, 200, { ...rest, ...copiesAnswered(copies), ...(strict && { strict }), ...(notedCopies && { notedCopies }), ...nextAnswered(id, next), summary: summarize(document) }, { ETag: `"${rest.revision}"` })
    }

    if (action === 'check') {
      allow('GET')
      // What was asked goes through the one reader (src/api/asked.ts): a query word it does not know is refused, not passed over.
      try {
        const checked = await workspace.check(id, readCheckAsked(query))
        return send(res, 200, { ...checked, text: describeCheck(checked) }, { ETag: `"${checked.revision}"` })
      } catch (error) {
        if (error instanceof AskedError) throw new HttpError(400, error.message)
        throw error
      }
    }

    if (action === 'factory') {
      allow('GET')
      const stored = await workspace.get(id)
      // What was asked ("only", "scenario") goes through the one reader, as the check's does: a word it does not know is refused.
      try {
        return send(res, 200, { id, revision: stored.revision, ...factoryReport(stored.document, readFactoryAsked(query)) }, { ETag: `"${stored.revision}"` })
      } catch (error) {
        if (error instanceof AskedError || error instanceof FactoryRequestError) throw new HttpError(400, error.message)
        throw error
      }
    }

    if (action === 'scenarios') {
      allow('GET')
      const stored = await workspace.get(id)
      return send(res, 200, { id, revision: stored.revision, ...scenarioList(stored.document) }, { ETag: `"${stored.revision}"` })
    }

    if (action === 'threat-model') {
      allow('GET')
      const stored = await workspace.get(id)
      return send(res, 200, { id, revision: stored.revision, ...threatModelTold(stored.document) }, { ETag: `"${stored.revision}"` })
    }

    if (action === 'runs') {
      allow('POST')
      const body = await readJson(req, maxBody)
      const gone = (): boolean => req.socket.destroyed
      const refusedAs400 = <Made>(read: () => Made): Made => {
        try {
          return read()
        } catch (error) {
          if (error instanceof FactoryRequestError) throw new HttpError(400, error.message)
          throw error
        }
      }
      // Read at once: a request that cannot be read is refused before it waits for anything.
      const asked = refusedAs400(() => readRunAsked(body))
      // A request with "import" is a recorded run's: the text of a trace file is read here (`importRun`), nothing
      // is worked out, and every other field beside it but "trace" is refused by its name.
      const imported = refusedAs400(() => readImportRequest(asked))
      // A run holds one place in the line from here until it is answered, its count over lucks with it; a
      // recorded run waits for nothing.
      const place = imported === null ? placeInLine(gone) : null
      try {
        let stored = imported === null ? null : await workspace.get(id)
        // Worked out here, without a browser: the engine needs no geometry. A what-if is set beside the same run
        // without it unasked, as the stage does. The run is worked out a slice at a time, so that other requests
        // are answered meanwhile, and for a bounded time; the diagram is read once the request's turn has come.
        const report = await (async () => {
          try {
            if (imported !== null && stored !== null) return importRun(stored.document, imported)
            return await runScenarioInSlices(async () => (stored = await workspace.get(id)).document, asked, { gone, ...(place ? { place } : {}) })
          } catch (error) {
            if (error instanceof FactoryRequestError) throw new HttpError(400, error.message)
            throw error
          }
        })()
        // The asker hung up before the run was done: nobody reads an answer.
        if (report === null || stored === null) return
        // Keeping a run adds its summary to the document: a new revision, and not a step to undo.
        const revision = report.kept ? (await workspace.keepRun(id, report.kept, { by: clientOf(req) })).revision : stored.revision
        // A count over many runs ("lucks": 40) is worked out after the kept run is written, a slice of a run at a
        // time, so that other requests are answered meanwhile, against what is left of the working time of this
        // request; a second count waits for the first. It is of the run
        // as it was read above: a change made to the diagram meanwhile changes neither the count nor the revision
        // this answer names, and nothing of a count is written. A count whose asker has hung up is called off, so
        // that the count asked next does not wait behind one that nobody reads.
        await withLucks(report, asked.lucks, gone, place?.worked)
        return send(res, 200, { id, revision, ...report }, { ETag: `"${revision}"` })
      } finally {
        place?.leave()
      }
    }

    if (action === 'undo') {
      allow('POST')
      const { document, ...rest } = await workspace.undo(id, { ifRevision: ifMatch(req), by: clientOf(req) })
      return send(res, 200, { ...rest, summary: summarize(document) }, { ETag: `"${rest.revision}"` })
    }

    if (action === 'export') {
      allow('POST')
      const body = (await readWithoutDrawing(req)) ?? {}
      if (!isRecord(body)) throw new HttpError(400, 'Send { "format": "png", "options": { … } }.')
      // What is exported, and how, is read inside "options": a field beside it is refused, never left unread
      // (an agent that sent "what" beside "format" was answered with the diagram's own film).
      const beside = Object.keys(body).filter((key) => key !== 'format' && key !== 'options')
      if (beside.length > 0) {
        throw new HttpError(400, `An export takes "format" and "options" and nothing beside them; got ${beside.map((key) => JSON.stringify(key)).join(', ')}. What is exported and how goes inside "options", like { "format": "md", "options": { "what": "story" } }.`)
      }
      const options = (body.options ?? {}) as ExportRequestOptions
      // The list of recordings is for a program and for the page of the app: any other page is told what the addresses of the recordings tell it, before the drawing is read.
      if (options.what === 'recording' && !fromOwnPage(req)) throw new HttpError(403, NEEDS['needs-the-app'])
      const gone = (): boolean => req.socket.destroyed
      // An export that works a run out holds a place in the line of runs from here, before the diagram is read, as
      // a request for a run does; any other export waits for nothing.
      const place = Exporter.worksRun(body.format, options) ? placeInLine(gone) : undefined
      let reading: ReturnType<typeof workspace.get> | undefined
      const read = (): ReturnType<typeof workspace.get> => (reading ??= workspace.get(id))
      const drawing = async (): Promise<ArchDocument> => {
        const { document } = await read()
        appBuilt = await hasApp(appDir)
        return document
      }
      // A text of a run is written in the turn of its request, and its diagram is read in that turn; a picture is
      // drawn by a browser after the turn of its run, so its diagram is read here.
      const made = place && body.format === 'md' ? exporter.exportInTurn(drawing, body.format, options, place) : drawing().then((document) => exporter.export(document, body.format, options, gone, place))
      const file = await made.finally(() => place?.leave())
      const stored = await read()
      res.writeHead(200, {
        'Content-Type': file.mime,
        'Content-Length': file.bytes.byteLength,
        'Content-Disposition': contentDisposition(file.filename),
        'Cache-Control': 'no-store',
        // A file's name may hold letters a header cannot: the sentence travels percent-encoded, and so does the name of a phase, each made well formed first: half of a pair alone cannot be encoded.
        // A picture of some shapes alone says how many it shows: a caller reads by that header that "only" was taken.
        ...headersSaying({ revision: String(stored.revision), renderer: file.renderer, ...(file.said === undefined ? {} : { said: encodeURIComponent(wellFormed(file.said)) }), ...(file.phase === undefined ? {} : { phase: encodeURIComponent(wellFormed(file.phase)) }), ...(file.only === undefined ? {} : { only: String(file.only) }), ...(file.camera === undefined ? {} : { camera: encodeURIComponent(wellFormed(file.camera)) }), ...(file.seenFrom === undefined ? {} : { 'seen-from': encodeURIComponent(wellFormed(file.seenFrom)) }) }),
      })
      res.end(file.bytes)
      return
    }

    if (action === 'events') {
      allow('GET')
      const stored = await workspace.get(id)
      return events(req, res, id, stored.revision, query.get('client'))
    }

    if (action === 'ui') {
      allow('GET', 'POST', 'PUT')
      const stored = await workspace.get(id)
      if (method === 'GET') {
        const held = views.get(id)
        return send(res, 200, {
          id,
          revision: stored.revision,
          tabs: tabsOn(id),
          behind: heldBehind(id),
          view: held?.view ?? null,
          at: held?.at ?? null,
          text: `${describeView(held?.view ?? null, stored.document)}${held ? keptOfSaid(tabsOn(id)) : ''}`,
        })
      }
      const body = await readWithoutDrawing(req)
      if (method === 'PUT') {
        // A tab reporting what its person is looking at. The latest report is the one kept, but for one of a
        // page nobody looks at while a page that is looked at has just reported (./viewReach.ts), and for one
        // that comes while no tab has the diagram open: a view is what a tab that is there shows.
        const view = readViewState(isRecord(body) && body.view !== undefined ? body.view : body)
        if (tabsOn(id) > 0 && !keptReportStays(views.get(id), view, clientOf(req), Date.now())) views.set(id, { view, at: new Date().toISOString(), by: clientOf(req) })
        // And its last word for a numbered request: what became of each action there, each on one line, in letters alone and cut to a length.
        if (isRecord(body) && typeof body.request === 'number' && Array.isArray(body.did)) {
          viewAnswers.heard(body.request, { view, did: readDid(body.did) })
        }
        return send(res, 200, { id, ok: true })
      }
      const written = Array.isArray(body) ? body : isRecord(body) ? (body.actions ?? (body.type !== undefined ? [body] : undefined)) : undefined
      if (written === undefined) throw new HttpError(400, `Send { "actions": [ { "type": "showOnly", "shapes": ["n1", "n2"] }, … ] }. Actions: ${UI_ACTION_TYPES.join(', ')}.`)
      // Ids are those of the diagram on the tab's stage: the one named, else the one the tab last said it has open.
      const reported = views.get(id)?.view.openDiagram ?? null
      const open = reported !== null && innerDiagram(stored.document, reported) ? reported : null
      const named = isRecord(body) && typeof body.diagram === 'string' ? body.diagram : undefined
      let actions: UiAction[]
      let diagram = open
      try {
        if (named !== undefined) diagram = diagramNamed(stored.document, named)
        // A diagram that was named is one the tab is taken to, so there must be a way into it.
        if (named !== undefined && diagram !== null && wayToDiagram(stored.document, diagram) === null) {
          throw new UiActionError(0, `"diagram" ${JSON.stringify(named)} cannot be shown: no shape opens that sub-diagram.`)
        }
        // A what-if and a load that name no scenario are those of the scenario the tab says it has in hand.
        actions = resolveUiActions(stored.document, written, { diagram, scenario: views.get(id)?.view.scenario })
      } catch (error) {
        if (error instanceof UiActionError) throw new HttpError(400, error.message)
        throw error
      }
      // A window opens over the diagram that the page shows: one that names another diagram is refused, before any page is told.
      if (named !== undefined && diagram !== open && actions.some((action) => action.type === 'open')) throw new HttpError(400, OPEN_NAMES_NO_OTHER_DIAGRAM)
      // So is a switch of the page of the person, which is turned on the page as it stands.
      if (named !== undefined && diagram !== open && actions.some(asksSwitch)) throw new HttpError(400, SWITCH_NAMES_NO_OTHER_DIAGRAM)
      // A list that names a chat comes from the tool of that chat's agent: such an agent starts a presentation, opens a window of the app, and sends
      // a piece of work into a run, and turns a switch of the page, only in a turn that the person typed about this diagram (./agent/presentHold.ts). A list that names none is a person's own program.
      const chat = isRecord(body) ? body.chat : undefined
      if (chat !== undefined && typeof chat !== 'string') throw new HttpError(400, '"chat" must be the id of the chat whose agent asks.')
      const held = chat === undefined ? null : actions.some((action) => action.type === 'factory' && action.present === true) ? agent.presentRefused(chat, id) : actions.some((action) => action.type === 'open') ? agent.windowRefused(chat, id) : actions.some((action) => action.type === 'playback' && action.do === 'sendOne') ? agent.workRefused(chat, id) : actions.some(asksSwitch) ? agent.switchRefused(chat, id) : null
      if (held !== null) throw new HttpError(403, held)
      // Another diagram of the workspace, which the last action of a list may name: the workspace is asked for it by its id before any page is told.
      const last = actions.at(-1)
      const coming = last?.type === 'openDrawing' ? await workspace.get(last.drawing).catch(noSuchDrawing(actions)) : undefined
      // A breakpoint is kept by the page, and a diagram or a tab of a diagram inside a shape opens among the tabs of one: a list that holds such an action goes to the one page whose view is held here, the one that the caller was shown.
      const onePage = actions.some(goesToOnePage) ? (views.get(id)?.by ?? null) : undefined
      const onePageSays = onePageWords(coming !== undefined, actions)
      if (onePage !== undefined && (onePage === null || ![...(followers.get(id) ?? [])].some((follower) => follower.client === onePage))) throw new HttpError(409, onePageSays.none)
      const following = await followedAfter(stored.document, actions, views.get(id)?.view, () => placeInLine(() => req.socket.destroyed))
      // `"report": true`: the request is numbered, and answered when a page has said what it did (docs/api.md, "The view").
      // Only where a page that answers has reported: a page of a build before it never says what it did, and nobody waits for it.
      const request = isRecord(body) && body.report === true && views.get(id)?.view.hand !== undefined ? viewAnswers.number() : undefined
      const before = views.get(id)
      const tabs = relay(id, actions, clientOf(req), stored.revision, named === undefined ? undefined : diagram, request, onePage ?? undefined)
      const page = request === undefined ? undefined : await viewAnswers.answer(request, tabs)
      // A page that went to the diagram it was asked for says the view of that one: it is read against that diagram, and is kept no longer as the view of this one.
      // While another page still shows this one, the view from before the opening stands again: a view is forgotten with the last page that shows the diagram.
      const went = coming !== undefined && page != null && didSomething(page.did.at(-1) ?? '') ? coming : undefined
      if (went !== undefined && views.get(id)?.by === onePage) {
        const shownElsewhere = [...(followers.get(id) ?? [])].some((follower) => follower.tab && follower.client !== onePage)
        if (before !== undefined && shownElsewhere) views.set(id, before)
        else views.delete(id)
      }
      const shown = (went ?? stored).document
      const onePageEnds = went !== undefined ? '' : onePageSaid(tabsOn(id), onePageSays.why)
      const toldBack =
        page === undefined || tabs === 0
          ? {}
          : page === null
            ? { did: null, note: NO_PAGE_SAID }
            : { did: page.did, view: page.view, text: describeView(page.view, shown), sees: `${went === undefined ? '' : nowShowsSaid(went.id)}${personNowSees(page.view, shown)}${onePage === undefined ? pagesSaid(tabs) : onePageEnds}`, ...(went === undefined ? {} : { shows: went.id }) }
      // `moved`: the tab that reported last was showing another diagram and has been taken to the one named.
      const moved = named !== undefined && tabs > 0 && diagram !== open
      // `following`: the piece of work the tab follows after a `follow`, as the run says it (null: none); `note`: when that is not the one asked for.
      const follows = following === undefined ? {} : { ...(following.name === undefined ? {} : { following: following.name }), ...(following.note === undefined ? {} : { note: following.note }) }
      return send(res, 200, { id, revision: stored.revision, actions, tabs, ...follows, ...(named === undefined ? {} : { diagram: diagram ?? 'root', moved }), ...toldBack })
    }

    // Live events (./live.ts): passed on to whoever follows the diagram; nothing of them is read or kept here.
    if (action === 'live') return passLiveMessage({ req, res, id, by: clientOf(req), allow, send, fail: (status, message) => { throw new HttpError(status, message) }, workspace, followers, tabsOn })

    throw new HttpError(404, noRouteSaid(method, `/api/${parts.join('/')}`))
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const origin = req.headers.origin
    try {
      const asked = req.headers.host ?? ''
      if (!anyHost && !LOCAL_HOST.test(asked) && asked.replace(/:\d+$/, '') !== boundName) {
        throw new HttpError(403, 'This server only answers requests addressed to localhost.')
      }
      // Node passes on the address as it was written, and not every one can be read: `//` promises a host's name and gives none.
      let target: URL
      try {
        target = new URL(req.url ?? '/', 'http://localhost')
      } catch {
        throw new HttpError(400, 'The address is not valid: it cannot be read.')
      }
      // A part of dots is read as it was written and never folded away: the route that stands before it then refuses it as the name that it is.
      const leads = whereAddressLeads(req.url ?? '', target.pathname)
      if (leads.to === 'page') return await serveStatic(req, res, appDir, target.pathname, press.laying())

      const page = origin ?? pageThatLoads(req)
      if (page !== undefined && !LOCAL_ORIGIN.test(page)) throw new HttpError(403, `Requests from ${page} are not allowed: this API is for pages and programs on this machine.`)
      if (origin !== undefined) {
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Vary', 'Origin')
        res.setHeader('Access-Control-Expose-Headers', ['ETag', 'Content-Disposition', 'Location', ...headerNames('revision', 'renderer', 'said', 'only', 'phase', 'camera', 'seen-from')].join(', '))
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': ['Content-Type', 'If-Match', ...headerNames('client')].join(', '),
          'Access-Control-Max-Age': '600',
        })
        res.end()
        return
      }
      if (leads.to === 'nowhere') throw new HttpError(404, leadsNowhereSaid(req.method ?? 'GET', req.url ?? ''))
      let parts: string[]
      try {
        parts = leads.parts.map(decodeURIComponent)
      } catch {
        throw new HttpError(400, 'The address is not valid: it has a broken % escape.')
      }
      const answered = () =>
        api(req, res, parts, target.searchParams).catch((error: unknown) => {
          throw endedByRoute(error, req.method, parts)
        })
      if (clientOf(req) === AGENT_LABEL) {
        gate.agentAsked()
        agentCame = true
      }
      const work = workOf(req.method ?? 'GET', parts)
      if (work === undefined) return await answered()
      const refused = gate.refused()
      if (refused !== null) {
        // Read away, as the server reads a body it refuses: the sender would else write into a closed socket and never read the answer.
        req.resume()
        return send(res, 503, { error: refused }, { 'Retry-After': String(ASK_AGAIN_SECONDS) })
      }
      const over = gate.begin(work)
      try {
        await answered()
      } finally {
        over()
      }
    } catch (error) {
      if (res.headersSent) {
        res.destroy()
        return
      }
      // The line of runs is full: the asker is told when to ask again.
      if (error instanceof LineFullError) return send(res, 503, { error: error.message }, { 'Retry-After': String(LINE_ASK_AGAIN_SECONDS) })
      if (error instanceof HttpError) {
        const headers: Record<string, string> = Array.isArray(error.details.allow) ? { Allow: (error.details.allow as string[]).join(', ') } : {}
        const steps = typeof error.details.steps === 'number' ? { steps: error.details.steps, ...(typeof error.details.following === 'string' ? { following: error.details.following } : {}) } : {}
        const { made, changed } = error.details
        return send(res, error.status, { error: error.message, ...steps, ...(made === false ? { made } : {}), ...(changed === false ? { changed } : {}) }, headers)
      }
      if (error instanceof WorkspaceError) {
        logCause(error)
        const details: Record<string, unknown> = { ...error.came }
        if (error.revision !== undefined) details.revision = error.revision
        if (error.opIndex !== undefined) details.opIndex = error.opIndex
        if (error.taken !== undefined) details.taken = error.taken
        if (error.standing !== undefined) details.standing = error.standing
        if (error.missing !== undefined) details.missing = error.missing
        if (error.near !== undefined) details.near = error.near
        return send(res, error.status, { error: error.message, ...details }, error.revision !== undefined ? { ETag: `"${error.revision}"` } : {})
      }
      if (error instanceof ExportError) return send(res, error.status, { error: error.message, ...(error.steps === undefined ? {} : { steps: error.steps, ...(error.following === undefined ? {} : { following: error.following }) }) })
      console.error(UNFORESEEN, error)
      send(res, 500, { error: `Something went wrong on the server: ${failureFromWorkspaceOn(error, workspace.dir)}` })
    }
  }

  const standing = {
    as: options.startedAs,
    startedBy: options.startedBy,
    // A hosted server may listen on this computer alone, behind a program that others reach it through.
    thisComputerOnly: LOCAL_HOST.test(boundName) && whereFrom(process.env).place !== 'hosted',
    root: process.getuid?.() === 0,
  }
  const newer = newerRelease(options.updateCheck, (version) => press.prepare(version))
  /** An agent's tools asked this server since it started. */
  let agentCame = false
  const press = updatePress({
    parts: options.updatePress,
    check: newer.says,
    standing: () => notHandedOver(standing),
    thisComputerOnly: () => standing.thisComputerOnly,
    whyNotUpdated: () => whyNotUpdated(),
    filesVersion,
    update: (install) => update(install),
    agentCame: () => agentCame,
    tell: (said) => {
      // A stream that was ended a moment ago is on its way out of the set.
      for (const stream of agentStreams) if (!stream.writableEnded) stream.write(`event: update\ndata: ${JSON.stringify(said)}\n\n`)
    },
    send,
    readJson,
    fail,
  })
  const server = createServer(answeringAlways(underWay.counted(handle)))
  server.keepAliveTimeout = KEPT_CONNECTION_SILENT_MS
  /** The port that was asked for: the one the server listens on, and the one a refusal names. */
  const askedPort = options.port ?? Number(variableValue(process.env, 'PORT') ?? DEFAULT_PORT)
  await listenOn(server, askedPort, host, options.portWithin).catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'EADDRINUSE' ? new Error(`Port ${askedPort} is already in use on ${host}. Is ${NAME.display} already running? Pick another with --port.`, { cause: error }) : error
  })
  const { port } = server.address() as AddressInfo
  url = `http://${anyHost ? '127.0.0.1' : boundName}:${port}`
  if (options.watch !== false) await workspace.watch()
  // The server stands: the wait for its first question is begun, and nothing waits for the answer.
  newer.start()

  /** Ends the event streams and stops listening. Every request that is still under way is cut off. */
  const stopListening = async (): Promise<void> => {
    for (const stream of streams) stream.end()
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  }
  const isClosed = new AbortController()
  let sayClosed = (): void => undefined
  const closed = new Promise<void>((resolve) => (sayClosed = resolve))
  /** The hand-over that is under way: a close ends its successor with it, and waits until that is gone. */
  let handing: Promise<HandOverEnd> | null = null
  let closing: Promise<void> | null = null
  const close = (): Promise<void> => {
    closing ??= (async () => {
      isClosed.abort()
      newer.close()
      // The installer hears of it now, and is waited for at the end: its answer may be under way still.
      const pressed = press.close()
      await agent.close()
      await workspace.copiesFollowNow()
      workspace.close()
      await stopListening()
      await exporter.close()
      await handing
      await pressed
    })().finally(sayClosed)
    return closing
  }

  const handsOver = async (to: string): Promise<HandOverEnd> => {
    let noted = false
    const end = await handOver({
      ...standing,
      gate,
      version: to,
      url,
      port,
      letGo: async (within) => {
        if (!(await underWay.rest(within))) return false
        // Noted while it still listens: whoever finds nobody at the port reads why.
        noted = true
        options.noteRestart?.(workspace.dir, url, process.pid)
        await stopListening()
        // What could not be written of a chat is tried once more: the successor reads the files, and writes them from then on.
        agent.keepUnwritten()
        return true
      },
      listenAgain: async () => {
        const back = await listenOn(server, port, host, options.successor?.portWithin ?? PORT_WITHIN_MS, isClosed.signal).then(() => true, () => false)
        // Closed while it tried the port: it does not stand again.
        if (back && isClosed.signal.aborted) await stopListening()
        return back
      },
      closed: isClosed.signal,
      ...options.successor,
    })
    if (noted) options.noteRestart?.(workspace.dir, url)
    console.error(end.state === 'taken' ? handOverWords.taken(to, url, process.pid) : end.says)
    // With its port gone to another program nobody reaches this server any more.
    if (end.state === 'taken' || !server.listening) void close()
    return end
  }
  const whyNotUpdated = (): string | null => notHandedOver(standing) ?? (gate.updating() ? handOverWords.underWay : gate.blocked())
  const update = async (install: () => Promise<Laid>): Promise<HandOverEnd> => {
    const why = whyNotUpdated()
    const letWorkIn = why === null ? gate.beginUpdate() : null
    if (letWorkIn === null) return { state: 'stayed', says: why ?? handOverWords.underWay }
    try {
      const laid = await install()
      if ('says' in laid) return { state: 'stayed', says: laid.says }
      handing = handsOver(laid.version)
      return await handing
    } finally {
      handing = null
      letWorkIn()
    }
  }
  const restart = (to = filesVersion()): Promise<HandOverEnd> => update(async () => (to === null ? { says: handOverWords.unread } : { version: to }))

  return { url, port, host, workspace, extensions, exporter, server, gate, whyNotUpdated, update, handOver: restart, closed, close }
}
