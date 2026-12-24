import type { IncomingMessage, ServerResponse } from 'node:http'
import { NAME } from '../src/name.mjs'
import { HEAD_HEADER, HEAD_MOST_WRITTEN } from '../src/record/keptTakeBounds'
import { TAKE_MOST_MS } from '../src/record/take'
import { pressRefusal } from './ownPage'
import type { PressRefusal } from './ownPage'
import { BOUNDS, HEAD_MOST_BYTES, RECORDINGS_FOLDER, forgetTake, isTakeName, keepTake, listTakes, noRoomFor, saidHeadOf, takeBytes } from './recordings'
import type { Bounds, NoRoom, SaidHead } from './recordings'

/**
 * `/api/recordings`: the recordings that the workspace keeps (./recordings.ts has what is kept, and where).
 * Four addresses, each asked with POST:
 * - `keep`: the body is the recording, as bytes (`Content-Type: application/octet-stream`). Its head comes
 *   in the header that `HEAD_HEADER` names (../src/record/keptTakeBounds.ts), written as `encodeURIComponent`
 *   writes it. The head is JSON of three fields: `name` (the drawing's name), `made` (a time such as
 *   `2026-12-22T10:00:00.000Z`) and `ms` (the length in whole milliseconds). Answered with the recording as
 *   the list says it;
 * - `list`: the kept recordings, the one made last first, from their heads alone;
 * - `read?take=…`: the bytes of one recording, by the name that the list gives it. They are answered as
 *   bytes to download, a type that no browser runs or shows, to `MOST_AT_A_TIME` readers at a time;
 * - `forget?take=…`: removes one recording.
 *
 * THE SERVER NEVER READS WHAT A RECORDING HOLDS. The bytes of a body are counted as they arrive, and the
 * request is refused the moment they pass the most that a recording may weigh: no more of the body is taken
 * then, and the connection is ended. A body whose head already says more is refused before a byte of it is
 * taken.
 *
 * A CONNECTION ON WHICH NOTHING MOVES IS ENDED (`IDLE_MS`): a recording whose sender stalls, and an answer of
 * bytes that its reader does not take, give their place back. A sender that goes on slowly is ended by the
 * bound that Node has for a whole request.
 *
 * Who may ask: the app's own page, on a server that answers this computer alone (`pressRefusal`). A program
 * names no page and is refused.
 *
 * Every answer is of the server's own words and of what it wrote itself: a refusal never repeats a word of
 * the request.
 */

const MB = 1024 * 1024

/** How many recordings are taken in at a time, and how many are handed out at a time: each is held in memory until it is written, or until its reader has it. */
export const MOST_AT_A_TIME = 2

/** How long nothing may move on a connection while a recording is taken in or handed out, in milliseconds. The connection is ended within twice as long. */
export const IDLE_MS = 30_000

/** What a refusal says, by its code. */
export const SAYS = {
  'no-door': 'Recordings are asked for at four addresses: /api/recordings/keep, list, read and forget.',
  'needs-post': 'Recordings are asked for with POST.',
  'needs-bytes': 'A recording is sent as bytes: Content-Type application/octet-stream.',
  'no-body': 'This request takes no body.',
  'bad-head': `A recording comes with a head of three fields and no other: name (a text), made (a time such as 2026-12-22T10:00:00.000Z) and ms (its length in whole milliseconds, ${TAKE_MOST_MS} at the most).`,
  'head-too-large': `The head of a recording weighs ${HEAD_MOST_BYTES} bytes at the most.`,
  'take-too-large': `A recording weighs ${BOUNDS.takeBytes / MB} MB at the most.`,
  empty: 'A recording of no bytes is not kept.',
  busy: 'The server is busy with other recordings just now. Try again in a moment.',
  full: `The folder “${RECORDINGS_FOLDER}” of the workspace keeps ${BOUNDS.takes} recordings and ${BOUNDS.folderBytes / MB} MB at the most, and it is full. To make room, forget recordings that you no longer need.`,
  'cannot-keep': `The folder “${RECORDINGS_FOLDER}” of the workspace cannot be written.`,
  'bad-take-name': 'A recording is asked for by the name that the list gives it.',
  'no-take': 'No recording of that name is kept.',
  'not-removed': `The recording could not be removed from the folder “${RECORDINGS_FOLDER}” of the workspace.`,
  failed: 'The recordings could not be asked just now.',
} as const

type Code = keyof typeof SAYS

/** What a request that is no press of the app's page is told. */
export const NEEDS: Record<PressRefusal, string> = {
  'needs-this-computer': `Recordings are kept only by a ${NAME.display} server that answers this computer alone, for a request from this computer.`,
  'needs-the-app': `Recordings are kept, listed, read and forgotten only by the ${NAME.display} app that this server serves.`,
}

const STATUS_OF: Record<NoRoom | 'not-removed', number> = { full: 507, 'cannot-keep': 507, 'not-removed': 500 }

export interface RecordingsRequest {
  req: IncomingMessage
  res: ServerResponse
  /** What the address holds after `/api/recordings`, split at its slashes. */
  parts: string[]
  query: URLSearchParams
  /** True where the server answers this computer alone. */
  thisComputerOnly: boolean
  /** The workspace's folder: the recordings are kept in a folder of it. */
  dir: string
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  /** How much the folder keeps: the app's server names none. */
  bounds?: Bounds
  /** How long nothing may move on a connection, in milliseconds: the app's server names none. */
  idleMs?: number
}

/** A request at one of the four addresses, and how it is answered. */
interface Asked extends Omit<RecordingsRequest, 'parts' | 'thisComputerOnly' | 'bounds' | 'idleMs'> {
  bounds: Bounds
  idleMs: number
  /** Answers a refusal by its code. `ends` where the body was not taken whole: the connection is ended with the answer. */
  refuse: (status: number, code: Code, ends?: 'ends') => void
}

const TOO_LARGE = Symbol('a body past the bound')
const CUT_SHORT = Symbol('a body cut short')

/** How many bytes a request says its body weighs; none where it says nothing that can be read. */
const declaredBytes = (req: IncomingMessage): number => Number(req.headers['content-length'] ?? 0) || 0

/** True where a request brings a body, or says that it does. */
const bringsBody = (req: IncomingMessage): boolean => declaredBytes(req) > 0 || req.headers['transfer-encoding'] !== undefined

/**
 * The body of a request, its bytes counted as they arrive: `TOO_LARGE` the moment they pass `most`, and no
 * more is taken then; `CUT_SHORT` where the sender ended before the body had come.
 */
function bodyTaken(req: IncomingMessage, most: number): Promise<Buffer | typeof TOO_LARGE | typeof CUT_SHORT> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    const taken = (chunk: Buffer): void => {
      size += chunk.length
      if (size <= most) return void chunks.push(chunk)
      req.pause()
      ended(TOO_LARGE)
    }
    const whole = (): void => ended(Buffer.concat(chunks, size))
    const gone = (): void => ended(CUT_SHORT)
    function ended(body: Buffer | typeof TOO_LARGE | typeof CUT_SHORT): void {
      req.off('data', taken).off('end', whole).off('error', gone).off('close', gone)
      resolve(body)
    }
    req.on('data', taken).once('end', whole).once('error', gone).once('close', gone)
  })
}

/** The one value that a request names under a key of its address; null where it names none or several. */
function oneOf(query: URLSearchParams, key: string): string | null {
  const said = query.getAll(key)
  return said.length === 1 ? said[0] : null
}

/** The name of a recording that a request asks for; null where it is not of the form that the server gives. */
function takeAsked(query: URLSearchParams): string | null {
  const take = oneOf(query, 'take')
  return take !== null && isTakeName(take) ? take : null
}

/** A header as `encodeURIComponent` writes one: its letters and no other. */
const WRITTEN = /^[\w.!~*'()%-]*$/

/** The text that the codes of a header stand for; null where one is broken or they are no text. */
function decoded(written: string): string | null {
  try {
    return decodeURIComponent(written)
  } catch {
    return null
  }
}

/**
 * The head of a keep, from the one header that holds it; what the address says of a head is not read. The
 * header is text of anybody. It is no head where it is not there, bears a letter that `encodeURIComponent`
 * does not write (a header that came twice does: Node joins the two with a comma) or decodes to no text;
 * one longer than a head can be written is `too-large` before it is decoded.
 */
function headSent(req: IncomingMessage): SaidHead | 'too-large' | null {
  const written = req.headers[HEAD_HEADER]
  if (typeof written !== 'string' || !WRITTEN.test(written)) return null
  if (written.length > HEAD_MOST_WRITTEN) return 'too-large'
  const head = decoded(written)
  return head === null ? null : saidHeadOf(head)
}

/** Ends the connection of an answer once nothing has moved on it for so long. */
const endsWhenIdle = (res: ServerResponse, ms: number): void => void res.setTimeout(ms, () => res.destroy())

let keeping = 0

async function keep({ req, res, dir, send, bounds, idleMs, refuse }: Asked): Promise<void> {
  if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/octet-stream') return refuse(415, 'needs-bytes', 'ends')
  const head = headSent(req)
  if (head === 'too-large') return refuse(413, 'head-too-large', 'ends')
  if (head === null) return refuse(400, 'bad-head', 'ends')
  if (declaredBytes(req) > bounds.takeBytes) return refuse(413, 'take-too-large', 'ends')
  if (keeping >= MOST_AT_A_TIME) return refuse(409, 'busy', 'ends')
  // Asked before the body is taken: a full folder is told at once.
  const fullAlready = noRoomFor(dir, declaredBytes(req), bounds)
  if (fullAlready) return refuse(STATUS_OF[fullAlready], fullAlready, 'ends')
  endsWhenIdle(res, idleMs)
  keeping += 1
  const body = await bodyTaken(req, bounds.takeBytes).finally(() => {
    keeping -= 1
  })
  // Nobody is left to answer.
  if (body === CUT_SHORT) return
  if (body === TOO_LARGE) return refuse(413, 'take-too-large', 'ends')
  if (body.length === 0) return refuse(400, 'empty')
  const kept = keepTake(dir, body, head, bounds)
  if (typeof kept === 'string') return refuse(STATUS_OF[kept], kept)
  send(res, 201, { take: kept })
}

function list({ res, dir, send, bounds }: Asked): void {
  send(res, 200, listTakes(dir, bounds))
}

let handing = 0

function read({ res, query, dir, idleMs, refuse }: Asked): void {
  const take = takeAsked(query)
  if (take === null) return refuse(400, 'bad-take-name')
  if (handing >= MOST_AT_A_TIME) return refuse(409, 'busy')
  const bytes = takeBytes(dir, take)
  if (bytes === null) return refuse(404, 'no-take')
  endsWhenIdle(res, idleMs)
  handing += 1
  res.once('close', () => {
    handing -= 1
  })
  // Bytes to download: a browser neither guesses a type for them nor shows them.
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment', 'Cache-Control': 'no-store' })
  res.end(bytes)
}

function forget({ res, query, dir, send, refuse }: Asked): void {
  const take = takeAsked(query)
  if (take === null) return refuse(400, 'bad-take-name')
  const left = forgetTake(dir, take)
  if (left === 'no-take') return refuse(404, 'no-take')
  if (left === 'not-removed') return refuse(STATUS_OF[left], left)
  send(res, 200, { forgotten: take })
}

const DOORS = new Map<string, (asked: Asked) => void | Promise<void>>([
  ['keep', keep],
  ['list', list],
  ['read', read],
  ['forget', forget],
])

export async function recordingsRoute({ req, res, parts, query, thisComputerOnly, dir, send, bounds = BOUNDS, idleMs = IDLE_MS }: RecordingsRequest): Promise<void> {
  const tell = (status: number, code: string, error: string, headers: Record<string, string> = {}): void => send(res, status, { error, code }, headers)
  // The body that was not taken is not read away: the connection ends with the answer.
  const refuse: Asked['refuse'] = (status, code, ends) => tell(status, code, SAYS[code], ends ? { Connection: 'close' } : {})
  const door = parts.length === 1 ? DOORS.get(parts[0]) : undefined
  if (door === undefined) return refuse(404, 'no-door', 'ends')
  const notPressed = pressRefusal(req, thisComputerOnly)
  if (notPressed) return tell(403, `recordings-${notPressed}`, NEEDS[notPressed], { Connection: 'close' })
  if (req.method !== 'POST') return tell(405, 'needs-post', SAYS['needs-post'], { Allow: 'POST', Connection: 'close' })
  if (door !== keep && bringsBody(req)) return refuse(400, 'no-body', 'ends')
  try {
    await door({ req, res, query, dir, send, bounds, idleMs, refuse })
  } catch (error) {
    // What the disk makes of a folder is not foreseen in every case: the log says the kind of the failure and none of its words.
    console.error(`Recordings: a request failed unexpectedly (${error instanceof Error ? error.name : 'no error'}).`)
    if (!res.headersSent) refuse(500, 'failed')
  }
}
