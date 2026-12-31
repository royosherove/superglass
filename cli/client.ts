import { maxHeaderSize, request as httpRequest } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { Catalogue, CheckAnswer, CheckAsked, DocumentSummary, FactoryAsked, FactoryPart, FactoryReport, OpResult, RunReport, RunRequest, ScenarioInfo, UiAction, ViewState } from '../src/api'
import { isRecord, OpError, show, showId } from '../src/api/fields'
import type { LivePassed } from '../src/api/liveMessage'
import { otherNamedSent, otherNameSaid } from '../src/api/otherName'
import type { OtherNamed } from '../src/api/otherName'
import { isCount } from '../src/api/next'
import { endedWith, NONE_CHANGED, NONE_MADE, NONE_REPLACED } from '../src/api/refusedEnds'
import type { CameOfIt } from '../src/api/refusedEnds'
import { GIVE_ANOTHER_ID, takenSaid } from '../src/api/takenId'
import type { ViewReport } from '../src/api/view'
import { variableValue, variableWritten } from '../src/api/variables.mjs'
import { headersSaying, isHealthName, sentHeader } from '../src/api/wire.mjs'
import type { ArchDocument } from '../src/model/types'
import { NAME } from '../src/name.mjs'
import type { ThreatModelTold } from '../src/threats/told'
import { typeOfBytes } from '../src/files/kinds'
import { EXPORT_FORMATS, isExportFormat } from '../server'
import type { DiagramInfo, ExportedFile, ExportRequestOptions, Sheet, SheetCell, SheetOptions } from '../server'
import type { ListedCopy } from '../server/linkedCopies'
import { commandName } from './host/installed'
import { commandOver } from './toCopy'
import { idAsPart } from './idCanBe'

/**
 * The local Superglass server, as functions: one per endpoint of docs/api.md. Used by the CLI when a server is
 * running and by the MCP server always (it talks to the running server or to the one it starts itself).
 *
 * Built on node:http rather than fetch, because fetch gives up after five minutes without an answer and a
 * video export may take longer than that.
 */

export const DEFAULT_SERVER_PORT = 4317

/**
 * The file's name in a `Content-Disposition` header, or undefined where the header names none. It is a name
 * and never a path: decoded once, then cut to its last part by either separator, because a server that is
 * not the person's own may send any path.
 */
export function fileNameSent(disposition: string): string | undefined {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
  let name = /filename="([^"]*)"/i.exec(disposition)?.[1]
  if (encoded) {
    try {
      name = decodeURIComponent(encoded)
    } catch {
      // A broken escape: the plain name will do.
    }
  }
  return name?.split(/[\\/]/).pop()
}

/** What a header that travels percent-encoded says; undefined where it was not sent or does not decode: such a header counts as not sent. */
function decoded(sent: string | string[] | undefined): string | undefined {
  if (typeof sent !== 'string') return undefined
  try {
    return decodeURIComponent(sent)
  } catch {
    return undefined
  }
}

/** The address the server listens on unless told otherwise (`SUPERGLASS_PORT` moves the port). */
export function defaultServerUrl(env: NodeJS.ProcessEnv = process.env): string {
  const port = Number(variableValue(env, 'PORT'))
  return `http://127.0.0.1:${Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_SERVER_PORT}`
}

/**
 * The longest address of a server, in UTF-16 units, as it is written (without the blanks around it) and as it is
 * read: short enough to be said whole wherever a server is named.
 */
export const LONGEST_ADDRESS = 200

/** `127.0.0.1:4317`, `localhost:4317/` and full addresses, all as `http://host:port` with no trailing slash. */
export function normalizeServerUrl(written: string): string {
  // The blanks around an address are not of it: they are neither counted nor said.
  const text = written.trim()
  const tooLong = (): Error => new Error(`${show(text)} is not a server address: one has ${LONGEST_ADDRESS} characters at the most.`)
  if (text.length > LONGEST_ADDRESS) throw tooLong()
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new Error(`${show(written)} is not a server address. Use something like http://127.0.0.1:4317.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${show(written)} is not a server address: only http and https are supported.`)
  }
  const read = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`
  // An address is longer as it is read where it was written in other letters: a host in its ASCII form, a path in percent signs.
  if (read.length > LONGEST_ADDRESS) throw tooLong()
  return read
}

/** What `GET /api/health` answers. */
export interface Health {
  ok: true
  /** The technical word, today's or an earlier one. */
  name: string
  api: number
  /** The workspace folder, as a path on the server's machine. */
  workspace: string
  diagrams: number
  /** Whether the built web app was found (the app itself and picture exports need it). */
  app: boolean
  /** Present when a program started the server for its own use (`mcp`); absent for one a person started. */
  startedBy?: string
  /** The server's process, to stop it with. */
  pid?: number
  /** The version that the server started as. A server of before 0.14 says none. */
  version?: string
  /** The version that the app's files on the disk are of now, only where that is another one: the server runs what it started as until it is started again. */
  filesVersion?: string
  /** When the server's own code was built, and the web app that draws the pictures (ISO 8601; null: not built). */
  built?: string | null
  appBuilt?: string | null
  /**
   * Only where the server stands behind an address with a sign-in: the address
   * people sign in at, what has come through that second door since the server started, and the cause of the
   * latest refusal there (a word, never a value).
   */
  front?: { url: string; seen: 'nothing' | 'health-only' | 'signed-in'; refused?: string }
}

/** The server answered, and the answer was a refusal. `status` is the HTTP status. */
export class ServerError extends Error {
  readonly status: number
  readonly revision?: number
  readonly opIndex?: number
  /** For a new diagram whose id is taken: that id. */
  readonly taken?: string
  /** For a new diagram that would have replaced one of another name: that one. */
  readonly standing?: OtherNamed
  /** For a step that is not there: how many steps the stage has (the run's, or those of the piece of work that is followed). */
  readonly steps?: number
  /** With `steps`, when they are the hops of a piece of work that is followed: its name. */
  readonly following?: string
  /** For an id that no diagram has: that id, and one that a diagram has, a letter away. */
  readonly missing?: string
  readonly near?: string
  /** For a refused new diagram, `made: false`; for a refused batch, `changed: false`. */
  readonly came: CameOfIt

  constructor(status: number, message: string, details: { revision?: number; opIndex?: number; taken?: string; standing?: OtherNamed; steps?: number; following?: string; missing?: string; near?: string; came?: CameOfIt } = {}) {
    super(message)
    this.name = 'ServerError'
    this.status = status
    this.revision = details.revision
    this.opIndex = details.opIndex
    this.taken = details.taken
    this.standing = details.standing
    this.steps = details.steps
    this.following = details.following
    this.missing = details.missing
    this.near = details.near
    this.came = details.came ?? {}
  }
}

/** A refusal with what came of it, also where the server is of an earlier build and does not say it, and where the batch was not sent. What a failure of the server left behind is not known here, and is not said. */
function ended(error: unknown, came: CameOfIt, end: string): unknown {
  if (!(error instanceof ServerError) || error.status >= 500) return error
  return new ServerError(error.status, came.changed === false && error.status === 404 ? error.message : endedWith(error.message, end), { ...error, came })
}

/**
 * A server did not say that it took an option of the request: it runs a build from before that option, and what
 * it answered is not handed on. `word` is the option as the door that was asked names it; `did` is what the
 * server did instead, where it did something, and `wrote` whether a drawing was written so.
 */
export class ServerOlder extends Error {
  readonly wrote: boolean

  constructor(url: string, word: string, did = '', wrote = false) {
    super(`The ${NAME.display} server at ${url} runs an older build than this command and does not know ${word}: stop it and start it again (${commandName()} stop --server ${url}, then ${commandName()} serve --background with the port and the folder it was started with).${did && ` ${did}`}`)
    this.name = 'ServerOlder'
    this.wrote = wrote
  }
}

/** An answer went past the bound that its call set: reading stopped there and the connection was closed. */
export class AnswerTooLong extends Error {
  /** The bytes that had come when reading stopped. */
  readonly read: number

  constructor(url: string, read: number) {
    super(`The answer of ${url} is longer than this call reads: reading stopped after ${read} bytes.`)
    this.name = 'AnswerTooLong'
    this.read = read
  }
}

/**
 * The most bytes of a health that are read. The longest part of an honest one is the workspace's folder: 32,767
 * letters where a system names its longest path, six bytes each where every letter is written by its number.
 */
export const MOST_HEALTH = 1_048_576

/** What the system says of a call that came to no server. */
const NOT_REACHED: ReadonlySet<string | undefined> = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'])

/** Nothing answered at the address, or what answered is not Superglass. */
export class ServerUnreachable extends Error {
  readonly url: string
  /** False where the call never came to a server, so that nothing can have been done. */
  readonly reached: boolean

  constructor(url: string, reason: string, reached = true) {
    super(`No ${NAME.display} server is answering at ${url} (${reason}). Start one with "${commandName()} serve --background".`)
    this.name = 'ServerUnreachable'
    this.url = url
    this.reached = reached
  }
}

/** A call whose address is longer than a server reads: it is not sent. */
export class AddressTooLong extends Error {
  /** What a server that read the address would answer. */
  readonly status = 414

  constructor(url: string, bytes: number) {
    super(`The address of this call is ${bytes} bytes long and a server reads ${maxHeaderSize} at the most: something that it names is too long. Nothing was sent to ${url}.`)
    this.name = 'AddressTooLong'
  }
}

export interface CreatedDiagram {
  id: string
  name: string
  revision: number
  modified: string
  warnings: string[]
  /** As `FetchedDiagram.keptProperties`. */
  keptProperties?: string[]
  keptPropertiesCount?: number
  /** Present when ops were given: one entry per op. */
  results?: OpResult[]
  summary: DocumentSummary
  /** The id made from its name, where another diagram has that one: this one got the next. */
  taken?: string
  /** True when the diagram was only tried: nothing was written. */
  dryRun?: true
  /** True when the server was asked to refuse a batch with a warning, and did look. A server of an earlier version leaves it out. */
  strict?: true
  /** The step that the answer offers next, read with `readNext`. A server of an earlier version offers none. */
  next?: unknown
  /** As `AppliedOps.copies`. */
  copies?: unknown
  /** With `replace` alone: false where a diagram had the id. A server of an earlier version does not say. */
  created?: boolean
  /** With `replace` alone: false where the diagram was this drawing already, and nothing was written. */
  changed?: boolean
  /** With `replace`: how much the drawing held in whose place this one went. */
  before?: DocumentSummary
  /** With `replace`: how much of what that drawing told is not in this one, read with `readGone`. A server of an earlier version does not say. */
  gone?: unknown
  /** How many tabs of the app were told of the new diagram; a server of an earlier version does not say. */
  tabsTold?: number
  /** Address of the app showing the diagram. */
  url: string
}

export interface FetchedDiagram {
  id: string
  name: string
  revision: number
  modified: string
  warnings: string[]
  /** The names of the properties the drawing holds that the server keeps without knowing them: the first 50, with the count of all in `keptPropertiesCount`. A server of an earlier version says none. */
  keptProperties?: string[]
  keptPropertiesCount?: number
  document: ArchDocument
}

export interface AppliedOps {
  id: string
  revision: number
  modified: string
  results: OpResult[]
  warnings: string[]
  /** As `FetchedDiagram.keptProperties`. */
  keptProperties?: string[]
  keptPropertiesCount?: number
  summary: DocumentSummary
  /** True when the operations were only tried: nothing was saved and the revision is the one before them. */
  dryRun?: true
  /** Whether anything in the diagram is another than before, or would be. A server of an earlier version does not say it. */
  changed?: boolean
  /** As `CreatedDiagram.strict`. */
  strict?: true
  /** Said by a server that kept to the copies which the workspace noted, as it was asked to. */
  notedCopies?: true
  /** As `CreatedDiagram.next`. */
  next?: unknown
  /** The diagrams that hold a copy of this one and are behind it since this change, read with `readCopies`. A server of an earlier version does not say it. */
  copies?: unknown
}

export interface CheckedDiagram extends CheckAnswer {
  id: string
  revision: number
  /** As `FetchedDiagram.keptProperties`. */
  keptProperties?: string[]
  keptPropertiesCount?: number
  /** The check as text: a line that counts the findings, one line each, then the diagrams that were looked at. */
  text: string
}

export interface UndoneDiagram {
  id: string
  revision: number
  summary: DocumentSummary
  /** How many more steps back are kept. */
  remaining: number
  /** A sentence to say with the answer: the earlier state could not be removed, or nothing was changed. */
  note?: string
  /** The diagram already was as its newest earlier state: nothing was stored, and the revision is the one it had. */
  unchanged?: true
}

/** What `GET /api/diagrams/:id/ui` answers: what a person has in front of them in the app. */
export interface DiagramView {
  id: string
  revision: number
  /** How many tabs of the app have the diagram open right now. */
  tabs: number
  /** How many tabs of the app hold the diagram in a tab behind the one in front; an earlier server does not say. */
  behind?: number
  /** What the tab that reported last shows; null when no tab has the diagram open. */
  view: ViewState | null
  /** When that was reported, ISO 8601. */
  at: string | null
  /** The same in a few plain lines, with labels next to the ids. */
  text: string
}

/** What `POST /api/diagrams/:id/ui` answers. */
export interface SentActions {
  id: string
  revision: number
  /** The actions as they were sent on: shapes and layers by id. */
  actions: UiAction[]
  /** How many tabs of the app they were sent to. 0: nobody has the diagram open, so nobody saw them. */
  tabs: number
  /** After a `follow`: the piece of work the tab follows, by its name as the run on its stage says it; null when none is followed. */
  following?: string | null
  /** With `following`, when that is not the piece of work that was asked for: why, in a sentence. */
  note?: string
  /** When the request named a diagram: the one the actions were about (a sub-diagram id, or "root"). */
  diagram?: string
  /** When the request named a diagram: true when the tab was showing another one and was taken to it first. */
  moved?: boolean
}

/** What `GET /api/diagrams/:id/factory` answers: how the diagram will run, as data and as `text`. */
export type DiagramFactory = FactoryReport & { id: string; revision: number }

/** The same where a part was asked ("only", "scenario"): the text, and as data the parts the text holds. */
export type DiagramFactoryPart = FactoryPart & { id: string; revision: number }

/** What `GET /api/diagrams/:id/threat-model` answers. */
export type DiagramThreatModel = ThreatModelTold & { id: string; revision: number }

/** What `GET /api/diagrams/:id/scenarios` answers. */
export interface DiagramScenarios {
  id: string
  revision: number
  scenarios: ScenarioInfo[]
  text: string
}

/** What `POST /api/diagrams/:id/runs` answers: what the run came to, as data and as `text`; of a picture asked for no part, the answer that holds no run. */
export type DiagramRun = RunReport & { id: string; revision: number }

export interface DiagramOutline {
  id: string
  revision: number
  outline: string
  summary: DocumentSummary
  /** As `FetchedDiagram.keptProperties`. */
  keptProperties?: string[]
  keptPropertiesCount?: number
}

interface Answer {
  status: number
  headers: IncomingHttpHeaders
  body: Buffer
}

/** Whether an answer says how much a drawing holds, in the name and the numbers that are said of one. */
const isSummary = (value: unknown): boolean => isRecord(value) && typeof value.name === 'string' && [value.layers, value.shapes, value.connectors].every((count) => typeof count === 'number')

/** A door that makes diagrams: how it names the option that replaces one, and the ways on that it says where an id is taken, and where it is that of a diagram of another name (default: by the fields that a server takes). */
export interface ReplacingDoor {
  replace: string
  taken: string
  otherName?: (standing: OtherNamed) => string
}

interface CallOptions {
  body?: unknown
  /** A body that is sent as it is, bytes and not JSON: a file for the workspace's store. */
  bytes?: Uint8Array
  headers?: Record<string, string>
  /** Whoever asked may call the request off: when this fires the connection is closed, so the server sees that nobody waits for the answer. */
  signal?: AbortSignal
  /** The most bytes of an answer that are read: past it the connection is closed and the call fails with `AnswerTooLong`. Unset, every byte is kept. */
  most?: number
}

/** The two bounds of a call whose answer may not end: of its whole wait, and of the bytes of the answer that are read. */
type Bounds = Required<Pick<CallOptions, 'signal' | 'most'>>

/** What a batch is answered where a field of an operation, named by its path inside it, holds what JSON makes of a number such as 1e999. */
export function numberTooLargeSaid(index: number, op: string, field: string): string {
  return new OpError(index, op, `${show(field)} holds a number that is too large to be a number.`).message
}

/**
 * The refusal of a batch that holds a number too large to be one: the first such place, at any depth of an
 * operation, in the form of a refusal of the server. Written into a request the number would be null, which an
 * operation reads as "back to the usual": so such a batch is not sent.
 */
function numberTooLarge(ops: readonly unknown[]): ServerError | undefined {
  for (const [index, op] of ops.entries()) {
    if (!isRecord(op)) continue
    const open: Array<[value: unknown, field: string]> = Object.entries(op).reverse().map(([key, value]) => [value, key])
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      const [value, field] = next
      if (value === Infinity || value === -Infinity) {
        return new ServerError(400, numberTooLargeSaid(index, (typeof op.op === 'string' && op.op) || 'unknown', field), { opIndex: index })
      }
      if (Array.isArray(value)) for (let at = value.length - 1; at >= 0; at -= 1) open.push([value[at], `${field}[${at}]`])
      else if (isRecord(value)) for (const key of Object.keys(value).reverse()) open.push([value[key], `${field}.${key}`])
    }
  }
  return undefined
}

/** Whether a part of an answer says of one cell of a sheet that it was drawn, or why it was not. */
const isSheetCell = (cell: unknown): cell is SheetCell =>
  isRecord(cell) && (cell.name === undefined || typeof cell.name === 'string') && ((cell.ok === true && (cell.seenFrom === undefined || typeof cell.seenFrom === 'string') && (cell.said === undefined || (Array.isArray(cell.said) && cell.said.every((sentence) => typeof sentence === 'string')))) || (cell.ok === false && typeof cell.error === 'string' && typeof cell.status === 'number'))

export class ArchClient {
  /** `http://127.0.0.1:4317` */
  readonly url: string
  private readonly label: string

  /** `label` is who the changes are reported as in the server's event stream (`X-Superglass-Client`). */
  constructor(url: string, label = 'cli') {
    this.url = normalizeServerUrl(url)
    this.label = label
  }

  private send(method: string, pathname: string, options: CallOptions = {}): Promise<Answer> {
    const target = new URL(this.url + pathname)
    // A server closes on an address that it cannot read, and a long one is then still on its way: that reads
    // here as a server that is not there. So such an address is never sent.
    const addressBytes = Buffer.byteLength(target.pathname + target.search)
    if (addressBytes > maxHeaderSize) return Promise.reject(new AddressTooLong(this.url, addressBytes))
    const payload = options.bytes ?? (options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body), 'utf8'))
    const headers: Record<string, string | number> = { Accept: 'application/json', ...headersSaying({ client: this.label }), ...options.headers }
    if (payload) {
      headers['Content-Type'] = options.bytes ? 'application/octet-stream' : 'application/json'
      headers['Content-Length'] = payload.length
    }
    return new Promise<Answer>((resolve, reject) => {
      const start = target.protocol === 'https:' ? httpsRequest : httpRequest
      let answered = false
      // A call never rides a connection kept from an earlier one: a server may close such a connection in the
      // instant a call is written into it, and a call is never sent twice.
      const req = start(target, { method, headers, signal: options.signal, agent: false }, (res) => {
        const chunks: Buffer[] = []
        let read = 0
        res.on('data', (chunk: Buffer) => {
          read += chunk.length
          if (options.most === undefined || read <= options.most) {
            chunks.push(chunk)
            return
          }
          reject(new AnswerTooLong(this.url, read))
          req.destroy()
        })
        res.on('error', (error) => reject(new ServerUnreachable(this.url, error.message)))
        res.on('end', () => {
          answered = true
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) })
        })
      })
      req.on('error', (error: NodeJS.ErrnoException) => {
        // Called off by whoever asked (`signal`): a server is there, so nobody is told that none answers.
        if (options.signal?.aborted) {
          reject(error)
          return
        }
        const reason = error.code === 'ECONNREFUSED' ? 'nothing is listening there' : error.message || String(error.code ?? 'the connection failed')
        reject(new ServerUnreachable(this.url, reason, !NOT_REACHED.has(error.code)))
      })
      // A connection may close with neither an answer nor an error (a server that changes its protocol, which
      // no call asks for): the call ends there. After an answer nothing is made here, since the error asks the
      // disk how the command is typed; after an error the call has failed already and stays as it failed.
      req.on('close', () => {
        if (!answered) reject(new ServerUnreachable(this.url, 'the connection ended without an answer'))
      })
      req.end(payload)
    })
  }

  private static refusal(answer: Answer): ServerError {
    let message = `The server answered ${answer.status}.`
    const details: { revision?: number; opIndex?: number; taken?: string; standing?: OtherNamed; steps?: number; following?: string; missing?: string; near?: string } = {}
    try {
      const body = JSON.parse(answer.body.toString('utf8')) as { error?: unknown; revision?: unknown; opIndex?: unknown; taken?: unknown; standing?: unknown; steps?: unknown; following?: unknown; missing?: unknown; near?: unknown }
      if (typeof body.error === 'string') message = body.error
      if (typeof body.revision === 'number') details.revision = body.revision
      if (typeof body.opIndex === 'number') details.opIndex = body.opIndex
      if (typeof body.taken === 'string') details.taken = body.taken
      details.standing = otherNamedSent(body.standing)
      if (typeof body.steps === 'number') details.steps = body.steps
      if (typeof body.following === 'string') details.following = body.following
      if (typeof body.missing === 'string') details.missing = body.missing
      if (typeof body.near === 'string') details.near = body.near
    } catch {
      // Not JSON: something other than Superglass answered. The status says the little there is to say.
    }
    return new ServerError(answer.status, message, details)
  }

  private async json<T>(method: string, pathname: string, options: CallOptions = {}): Promise<T> {
    const answer = await this.send(method, pathname, options)
    if (answer.status < 200 || answer.status >= 300) throw ArchClient.refusal(answer)
    try {
      return JSON.parse(answer.body.toString('utf8')) as T
    } catch {
      throw new ServerUnreachable(this.url, `what answered there is not ${NAME.withArticle} server`)
    }
  }

  /** Sends bytes as they are, as the body of a POST, and answers the JSON that came back. A refusal is thrown, as every other. */
  sendBytes<T>(pathname: string, bytes: Uint8Array): Promise<T> {
    return this.json<T>('POST', pathname, { bytes })
  }

  /**
   * One request to a route that has no function of its own here, under this client's label: the status, and
   * the answer as JSON (null where what answered is not JSON). A refusal is answered, not thrown: whoever asks
   * says it in words of their own. With `within` the whole wait ends after so many ms, and with `most` no more
   * bytes of the answer are read: at either the call throws.
   */
  async request(method: string, pathname: string, body?: unknown, within?: number, most?: number): Promise<{ status: number; body: unknown }> {
    return ArchClient.said(await this.send(method, pathname, { body, most, ...(within !== undefined && { signal: AbortSignal.timeout(within) }) }))
  }

  /** The same with bytes as they are for the body. */
  async requestBytes(method: string, pathname: string, bytes: Uint8Array, within?: number, most?: number): Promise<{ status: number; body: unknown }> {
    return ArchClient.said(await this.send(method, pathname, { bytes, most, ...(within !== undefined && { signal: AbortSignal.timeout(within) }) }))
  }

  /**
   * One question (a GET) with both bounds: `signal` ends the whole wait and `most` is the most bytes of the
   * answer that are read; the connection is closed at either. Answered as `request` answers.
   *
   * @throws AnswerTooLong for an answer of more than `most` bytes
   */
  async question(pathname: string, bounds: Bounds): Promise<{ status: number; body: unknown }> {
    return ArchClient.said(await this.send('GET', pathname, bounds))
  }

  /** The status of an answer, and the answer as JSON: null where it is none. */
  private static said(answer: Answer): { status: number; body: unknown } {
    try {
      return { status: answer.status, body: JSON.parse(answer.body.toString('utf8')) as unknown }
    } catch {
      // Not JSON: something other than Superglass answered. The status says the little there is to say.
      return { status: answer.status, body: null }
    }
  }

  /**
   * Asks the server for one trial of the agent whose id is `part`, written as one part of an address: a POST
   * with no body and no query, sent once. `signal` bounds the whole wait and `most` the bytes of the answer that
   * are read. A refusal is answered, not thrown, as `request` answers one.
   *
   * @throws AnswerTooLong for an answer of more than `most` bytes
   */
  async trial(part: string, bounds: Bounds): Promise<{ status: number; body: unknown }> {
    return ArchClient.said(await this.send('POST', `/api/agent/harnesses/${part}/trial`, bounds))
  }

  private static ifMatch(revision: number | undefined): Record<string, string> {
    return revision === undefined ? {} : { 'If-Match': `"${revision}"` }
  }

  /**
   * The address of a diagram's own route.
   *
   * @throws CliError `notAnIdSaid` for a text of dots alone and for no text at all
   */
  private static at(id: string): string {
    return `/api/diagrams/${idAsPart(id)}`
  }

  /**
   * Whether an answer is a sign-in in a browser: what an app behind an address with a sign-in
   * gives a program in the place of an answer: 401, or a redirect to another site.
   */
  private asksToSignIn(answer: Answer): boolean {
    if (answer.status === 401) return true
    const to = answer.headers.location
    return answer.status >= 300 && answer.status < 400 && to !== undefined && new URL(to, this.url).host !== new URL(this.url).host
  }

  /**
   * What answers the health question at the address: a Superglass server (its health), a sign-in in a browser,
   * null: nothing that is known, or `late`: the answer was not whole within `timeout` ms, or is longer than
   * `MOST_HEALTH` bytes. The connection is closed then.
   */
  async askInTime(timeout: number): Promise<Health | 'sign-in' | 'late' | null> {
    const signal = AbortSignal.timeout(timeout)
    try {
      const answer = await this.send('GET', '/api/health', { signal, most: MOST_HEALTH })
      if (this.asksToSignIn(answer)) return 'sign-in'
      if (answer.status !== 200) return null
      const body = JSON.parse(answer.body.toString('utf8')) as Partial<Health>
      return isHealthName(body.name) && typeof body.workspace === 'string' ? (body as Health) : null
    } catch (error) {
      return signal.aborted || error instanceof AnswerTooLong ? 'late' : null
    }
  }

  /** `askInTime`, for whoever does not tell an answer that did not come in time from none: null for both. */
  async ask(timeout = 1500): Promise<Health | 'sign-in' | null> {
    const said = await this.askInTime(timeout)
    return said === 'late' ? null : said
  }

  /** The server's health, or null when no Superglass server answers at the address within `timeout` ms. */
  async health(timeout = 1500): Promise<Health | null> {
    const said = await this.ask(timeout)
    return said === 'sign-in' ? null : said
  }

  /**
   * Said where a program was pointed at an address that asks for a sign-in: it cannot sign in by a browser,
   * and reaches such an app through its port forward, on this computer's own address.
   */
  signInSaid(): string {
    return `${this.url} asks for a sign-in in a browser, which a program cannot give. Programs reach this app through the port forward: ${variableWritten('SERVER')}=http://127.0.0.1:4417`
  }

  async list(): Promise<DiagramInfo[]> {
    return (await this.json<{ diagrams: DiagramInfo[] }>('GET', '/api/diagrams')).diagrams
  }

  /** The copies of linked diagrams that the workspace keeps, as fields and as the lines that the server says of them. It reads: nothing is downloaded, checked or removed. */
  async keptLinked(): Promise<{ copies: ListedCopy[]; more: boolean; text: string }> {
    return this.json('GET', '/api/linked')
  }

  /**
   * Makes a diagram, or puts it in the place of the one that has its id (`replace`; `ifRevision` is asked of that
   * one). `dryRun`: the server answers what would be made, or become of it, or refuses it, and writes nothing.
   * `strict`: it refuses operations that would leave a warning.
   * `door`: how the door that asks names the replace, and what it says of an id that is taken.
   * @throws ServerOlder where `replace`, `dryRun` or `strict` was sent and the server does not say that it took it
   */
  async create(
    input: { name?: string; id?: string; document?: unknown; ops?: readonly unknown[]; replace?: boolean; dryRun?: boolean; strict?: boolean },
    { ifRevision, door = { replace: '"replace"', taken: GIVE_ANOTHER_ID } }: { ifRevision?: number; door?: ReplacingDoor } = {},
  ): Promise<CreatedDiagram> {
    const end = (error: unknown): unknown => ended(error, { made: false }, input.replace ? NONE_REPLACED : NONE_MADE)
    const refused = numberTooLarge(input.ops ?? [])
    if (refused) throw end(refused)
    const created = await this.json<CreatedDiagram>('POST', '/api/diagrams', { body: input, headers: ArchClient.ifMatch(ifRevision) }).catch((error: unknown) => {
      if (error instanceof ServerError && error.taken !== undefined) throw end(new ServerError(error.status, takenSaid(error.taken, door.taken), { taken: error.taken }))
      if (error instanceof ServerError && error.standing !== undefined) throw end(new ServerError(error.status, otherNameSaid(error.standing, door.otherName?.(error.standing)), { standing: error.standing }))
      // So a server that knows no "replace" ends its refusal of a taken id.
      throw input.replace && error instanceof ServerError && error.message.endsWith('or replace it with PUT.') ? new ServerOlder(this.url, door.replace, NONE_CHANGED) : end(error)
    })
    if (!isRecord(created) || (created.taken !== undefined && typeof created.taken !== 'string') || (created.before !== undefined && !isSummary(created.before))) throw new ServerUnreachable(this.url, `what answered there is not ${NAME.withArticle} server`)
    if (input.replace && created.created === undefined) throw new ServerOlder(this.url, door.replace, `It made a new diagram instead: ${showId(created.id)}.`, true)
    if (input.dryRun && created.dryRun === undefined) throw this.wroteAllTheSame('a dry run of a new diagram', created)
    if (input.strict && created.strict === undefined) throw this.wroteAllTheSame('"strict"', created, ' whatever the warnings')
    return created
  }

  /** The refusal of an answer to `create` that passed `word` over: with what became of the diagram, and what takes it back where another drawing stood there. */
  private wroteAllTheSame(word: string, { id, created, changed }: CreatedDiagram, how = ''): ServerOlder {
    if (changed === false) return new ServerOlder(this.url, word, `Nothing was written: ${showId(id)} is this drawing already.`)
    const did = created === false ? `It replaced the diagram ${showId(id)}${how}. ${commandOver('undo', id)} --server ${this.url} takes it back.` : `It made the diagram${how}: ${showId(id)}.`
    return new ServerOlder(this.url, word, did, true)
  }

  async get(id: string): Promise<FetchedDiagram> {
    return this.json<FetchedDiagram>('GET', ArchClient.at(id))
  }

  async outline(id: string): Promise<DiagramOutline> {
    return this.json<DiagramOutline>('GET', `${ArchClient.at(id)}/outline?format=json`)
  }

  /** Whether the server keeps to the noted copies: asked once, with a batch of no operations, which changes nothing in any version. */
  private keepsToNoted = false

  private async askNotedCopies(id: string): Promise<void> {
    if (this.keepsToNoted) return
    const answer = await this.json<AppliedOps>('POST', `${ArchClient.at(id)}/ops`, { body: { ops: [], dryRun: true, notedCopies: true } })
    if (!isRecord(answer) || answer.notedCopies !== true) throw new ServerOlder(this.url, 'a batch for the copies of every diagram', NONE_CHANGED)
    this.keepsToNoted = true
  }

  /** @throws ServerOlder where `strict` was sent and the server does not say that it took it, and where `notedCopies` is asked for and the server does not know it: then before anything is sent */
  async applyOps(id: string, ops: readonly unknown[], ifRevision?: number, dryRun = false, strict = false, notedCopies = false): Promise<AppliedOps> {
    const refused = numberTooLarge(ops)
    const end = (error: unknown): never => {
      throw ended(error, { changed: false }, NONE_CHANGED)
    }
    if (refused) return end(refused)
    if (notedCopies) await this.askNotedCopies(id).catch((error: unknown) => (error instanceof ServerOlder ? Promise.reject(error) : end(error)))
    const body = { ops, ...(dryRun && { dryRun }), ...(strict && { strict }), ...(notedCopies && { notedCopies }) }
    const applied = await this.json<AppliedOps>('POST', `${ArchClient.at(id)}/ops`, { body, headers: ArchClient.ifMatch(ifRevision) }).catch(end)
    if (strict && isRecord(applied) && applied.strict === undefined) throw new ServerOlder(this.url, '"strict"', dryRun ? '' : 'It applied the operations whatever the warnings; an undo takes them back.')
    return applied
  }

  /** What the check finds, in every diagram or in the one asked for: overlaps, connectors through shapes, along each other or round on themselves, hidden labels, empty zones. */
  async check(id: string, asked: CheckAsked = {}): Promise<CheckedDiagram> {
    const query = new URLSearchParams({ ...(asked.diagram === undefined ? {} : { diagram: asked.diagram }), ...(asked.cures === undefined ? {} : { cures: String(asked.cures) }) }).toString()
    try {
      const checked = await this.json<CheckedDiagram>('GET', `${ArchClient.at(id)}/check${query === '' ? '' : `?${query}`}`)
      // It goes into the line that offers the fix: what is no count is left out, as where a server knows no cures.
      return !isRecord(checked) || [undefined, 0].includes(checked.fixable) || isCount(checked.fixable) ? checked : { ...checked, fixable: undefined }
    } catch (error) {
      // A server of an earlier version refuses the word "cures", and answers the findings alone without it.
      if (asked.cures === false && error instanceof ServerError && error.status === 400) return this.check(id, { diagram: asked.diagram })
      throw error
    }
  }

  /**
   * What a person is looking at in the app: selection, what is shown, the open inner diagram, the view.
   * `within`: the request is ended after that many ms, whatever has come of the answer by then.
   */
  async view(id: string, within?: number): Promise<DiagramView> {
    return this.json<DiagramView>('GET', `${ArchClient.at(id)}/ui`, within === undefined ? {} : { signal: AbortSignal.timeout(within) })
  }

  /**
   * Changes what the tabs that have the diagram open show (never the diagram itself): select, show only,
   * focus layers, switch view, frame, open or close an inner diagram, say something.
   * `diagram` names the inner diagram the shapes belong to; default: the one the tab has open. `report`: asks what
   * the tab did with them and what the person now sees (docs/api.md, "The view"); the answer comes when a tab has said so.
   * `chat`: the chat whose agent asks, named by the tool of the app's own agent alone: the server starts a
   * presentation for it only in a turn that the person typed.
   */
  async sendUi(id: string, actions: readonly unknown[], diagram?: string, report = false, chat?: string): Promise<SentActions & ViewReport> {
    return this.json<SentActions & ViewReport>('POST', `${ArchClient.at(id)}/ui`, { body: { actions, ...(diagram === undefined ? {} : { diagram }), ...(report ? { report: true } : {}), ...(chat === undefined ? {} : { chat }) } })
  }

  /**
   * Passes live events on to the tabs that have the diagram open (docs/live-feed.md): the shapes they name light
   * up or packets travel, for a moment. The diagram is not changed, nothing is saved and there is nothing to undo.
   */
  async sendLive(id: string, events: readonly unknown[]): Promise<LivePassed> {
    return this.json<LivePassed>('POST', `${ArchClient.at(id)}/live`, { body: events })
  }

  /** How the diagram will run: every shape that takes part with its numbers, every connector's role, the kinds, and what is left to fix with its fixes by name. */
  factory(id: string): Promise<DiagramFactory>
  /** With `asked`: the findings or the scenarios alone ("only"), one scenario told whole ("scenario"). */
  factory(id: string, asked: FactoryAsked): Promise<DiagramFactoryPart>
  async factory(id: string, asked: FactoryAsked = {}): Promise<DiagramFactoryPart> {
    const query = new URLSearchParams(Object.entries(asked).filter((word): word is [string, string] => word[1] !== undefined))
    return this.json<DiagramFactoryPart>('GET', `${ArchClient.at(id)}/factory${query.size > 0 ? `?${query}` : ''}`)
  }

  /** The scenarios of a diagram, its own first, then the built-in ones. */
  async scenarios(id: string): Promise<DiagramScenarios> {
    return this.json<DiagramScenarios>('GET', `${ArchClient.at(id)}/scenarios`)
  }

  /** What a diagram shows as a threat model: what was read as a trust boundary, the flows that cross one and what to look at. */
  async threatModel(id: string): Promise<DiagramThreatModel> {
    return this.json<DiagramThreatModel>('GET', `${ArchClient.at(id)}/threat-model`)
  }

  /**
   * Works a scenario out on the server (no browser needed) and answers with what it came to. The request goes
   * as it was written: the server reads it and says, in a sentence, what it cannot take. `signal`: whoever asked
   * may give up; the request is then closed and ends as called off (an `AbortError`), and the server calls off
   * a count over many lucks ("lucks") that nobody waits for.
   */
  async run(id: string, request: RunRequest | Record<string, unknown> = {}, signal?: AbortSignal): Promise<DiagramRun> {
    return this.json<DiagramRun>('POST', `${ArchClient.at(id)}/runs`, { body: request, signal })
  }

  /** The catalogue with the concepts sized as a shape theme draws them: a theme by id, or the theme of a diagram. */
  catalogue(of: { theme?: string; diagram?: string } = {}): Promise<Catalogue> {
    const query = of.diagram !== undefined ? `?diagram=${encodeURIComponent(of.diagram)}` : of.theme !== undefined ? `?theme=${encodeURIComponent(of.theme)}` : ''
    return this.json<Catalogue>('GET', `/api/catalogue${query}`)
  }

  /** Takes back the last change; again for the one before. */
  async undo(id: string): Promise<UndoneDiagram> {
    return this.json<UndoneDiagram>('POST', `${ArchClient.at(id)}/undo`)
  }

  async replace(id: string, document: unknown, ifRevision?: number): Promise<{ id: string; revision: number; created: boolean; changed: boolean; warnings: string[] }> {
    return this.json('PUT', ArchClient.at(id), { body: { document }, headers: ArchClient.ifMatch(ifRevision) })
  }

  async remove(id: string, ifRevision?: number): Promise<{ id: string; revision: number; deleted: true }> {
    return this.json('DELETE', ArchClient.at(id), { headers: ArchClient.ifMatch(ifRevision) })
  }

  /**
   * Renders the diagram to a file. Waits for as long as the server takes (it has its own time limit). A file
   * asked with `options.only` or `options.phase` is taken from a server that says that it took the option: how
   * many shapes the picture shows alone (the header `only` of the answer), the name of the phase that the file is
   * of (the header `phase`). A build from before an option says nothing of it, and a header that does not decode
   * counts as not sent. `named` says such an option as the door that asks names it.
   * @throws ServerOlder where one of the two was sent and the answer does not say that it was taken
   */
  async export(id: string, format: string, options: ExportRequestOptions = {}, named: (option: 'only' | 'phase') => string = (option) => `"options.${option}"`): Promise<ExportedFile> {
    const answer = await this.send('POST', `${ArchClient.at(id)}/export`, { body: { format, options }, headers: { Accept: '*/*' } })
    if (answer.status < 200 || answer.status >= 300) throw ArchClient.refusal(answer)
    const said = decoded(sentHeader(answer.headers, 'said'))
    const alone = sentHeader(answer.headers, 'only')
    const shown = typeof alone === 'string' && /^[1-9]\d*$/.test(alone) ? Number(alone) : undefined
    const phase = decoded(sentHeader(answer.headers, 'phase')) || undefined
    const camera = decoded(sentHeader(answer.headers, 'camera')) || undefined
    const seenFrom = decoded(sentHeader(answer.headers, 'seen-from')) || undefined
    const taken = { only: shown, phase }
    const untaken = (['only', 'phase'] as const).find((option) => options[option] !== undefined && taken[option] === undefined)
    if (untaken) throw new ServerOlder(this.url, named(untaken))
    return {
      bytes: new Uint8Array(answer.body),
      mime: String(answer.headers['content-type'] ?? 'application/octet-stream').split(';')[0].trim(),
      filename: fileNameSent(String(answer.headers['content-disposition'] ?? '')) ?? `diagram.${isExportFormat(format) ? EXPORT_FORMATS[format].extension : format}`,
      renderer: sentHeader(answer.headers, 'renderer') === 'browser' ? 'browser' : 'node',
      ...(said === undefined ? {} : { said }),
      ...(shown === undefined ? {} : { only: shown }),
      ...(phase === undefined ? {} : { phase }),
      ...(camera === undefined ? {} : { camera }),
      ...(seenFrom === undefined ? {} : { seenFrom }),
    }
  }

  /** The font of a brand of this workspace, by the SHA-256 of its file; null where the server has none, or no such answer yet. */
  async font(hash: string): Promise<Uint8Array | null> {
    const answer = await this.send('GET', `/api/fonts/${hash}`, { headers: { Accept: 'font/ttf' } })
    return answer.status === 200 && answer.headers['content-type'] === 'font/ttf' ? new Uint8Array(answer.body) : null
  }

  /**
   * One picture of several diagrams: a cell for each of `of`, in its order.
   * @param signal whoever asked no longer waits: the server is told, and draws no further
   * @throws ServerOlder where the server has no such answer yet
   */
  async sheet(of: ReadonlyArray<{ id: string; diagram?: string }>, options: SheetOptions, signal?: AbortSignal): Promise<Sheet> {
    const answer = await this.json<Omit<Sheet, 'bytes'> & { png: string }>('POST', '/api/sheet', { body: { of, options }, signal }).catch((error: unknown) => {
      // A diagram that is missing is said in its cell: only a server that does not know the address answers so.
      throw error instanceof ServerError && error.status === 404 ? new ServerOlder(this.url, '--sheet') : error
    })
    // Whoever asked writes it over a file: what is no picture, or says nothing of a cell, is refused first.
    const bytes = isRecord(answer) && typeof answer.png === 'string' ? new Uint8Array(Buffer.from(answer.png, 'base64')) : new Uint8Array()
    const { width, height, cells } = isRecord(answer) ? answer : ({} as Partial<Sheet>)
    if (typeOfBytes(bytes) !== 'image/png' || !Number.isFinite(width) || !Number.isFinite(height) || !Array.isArray(cells) || cells.length !== of.length || !cells.every(isSheetCell)) {
      throw new ServerUnreachable(this.url, `what answered there is not ${NAME.withArticle} server`)
    }
    return { bytes, width: Number(width), height: Number(height), cells }
  }

  /** Address of the app showing a diagram: `http://127.0.0.1:4317/?doc=checkout`. */
  urlOf(id: string, mode?: '2d' | '3d'): string {
    return `${this.url}/?doc=${encodeURIComponent(id)}${mode ? `&mode=${mode}` : ''}`
  }
}
