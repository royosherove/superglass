import { HEAD_HEADER, HEAD_MOST_BYTES, NAME_MOST_LETTERS } from './keptTakeBounds'
import { TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { readTake, TAKE_MOST_BYTES, writeTake } from './takeWritten'
import type { TakeRead } from './takeWritten'

/**
 * The takes that the app's server keeps in the folder of recordings of the workspace, as the page asks for them:
 * the one place that asks the doors keep, list, read and forget of `/api/recordings` (server/recordingsRoute.ts
 * has their reference), the writing of a take as the bytes that a keep sends, and the reading of the bytes that
 * a read hands out. Those bytes may be of anybody: they are taken by the length that the answer says, counted
 * as they come, and become a take by the reader of takes alone; they are shown, named and opened nowhere.
 *
 * Every answer is read field by field into a kind, a status and the rows, and never a sentence. No asking
 * rejects. Each ends at a bound of time, as if no answer had come, and can be ended by a signal before: it then
 * answers null.
 */

const ROUTE = '/api/recordings'

/**
 * Why a door did not do what was asked. `no-folder`: nothing keeps recordings for this page: no answer came, the
 * answer is not of the form of the doors (a host of plain files, a server from before them), or the server
 * keeps recordings for its own app on this computer alone.
 */
export type KeptWhy = 'no-folder' | 'full' | 'too-large' | 'cannot-keep' | 'no-take' | 'not-removed' | 'failed'

export interface KeptRefusal {
  why: KeptWhy
  /** The status of the answer; 0 where none came, or none before the bound of time. */
  status: number
}

/** The kinds of the doors by their codes. A code that the page asks nothing by is the fault of one of the two. */
const BY_CODE: Record<string, KeptWhy> = {
  'recordings-needs-this-computer': 'no-folder',
  'recordings-needs-the-app': 'no-folder',
  full: 'full',
  'take-too-large': 'too-large',
  'cannot-keep': 'cannot-keep',
  'no-take': 'no-take',
  'not-removed': 'not-removed',
  'no-door': 'failed',
  'needs-post': 'failed',
  'needs-bytes': 'failed',
  'no-body': 'failed',
  'bad-head': 'failed',
  'head-too-large': 'failed',
  empty: 'failed',
  busy: 'failed',
  'bad-take-name': 'failed',
  failed: 'failed',
}

type Fields = Record<string, unknown>

/** The name that the server gives a recording: 32 letters of 0 to 9 and a to f. */
const TAKE_NAME = /^[0-9a-f]{32}$/

const isTakeName = (name: unknown): name is string => typeof name === 'string' && TAKE_NAME.test(name)

/** How long the list and a forget may take to answer, in milliseconds: both are small. */
const ASKING_MOST_MS = 10_000

/** How long a keep may take to answer, in milliseconds: it sends as many bytes as the heaviest take has. */
const KEEPING_MOST_MS = 60_000

/** A signal that ends after `most` milliseconds and when `signal` ends. `done` lets the clock and `signal` go. */
function bounded(most: number, signal?: AbortSignal): { signal: AbortSignal; done: () => void } {
  const bound = new AbortController()
  const end = (): void => bound.abort()
  if (signal?.aborted) end()
  signal?.addEventListener('abort', end)
  const clock = setTimeout(end, most)
  const done = (): void => {
    clearTimeout(clock)
    signal?.removeEventListener('abort', end)
  }
  return { signal: bound.signal, done }
}

/** What an answer says in JSON, as its fields; null where it says none. */
async function fieldsOf(response: Response): Promise<Fields | null> {
  const body: unknown = await response.json().catch(() => null)
  return typeof body === 'object' && body !== null ? (body as Fields) : null
}

/** The refusal of a door, by the code among its fields. */
function refusalOf(status: number, fields: Fields | null): KeptRefusal {
  const code = fields?.code
  return { why: typeof code === 'string' && Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : 'no-folder', status }
}

/** Sends to a door of the route: the one place that does. */
const sendTo = (door: string, sent: RequestInit, signal: AbortSignal): Promise<Response> => fetch(`${ROUTE}/${door}`, { ...sent, method: 'POST', signal })

/**
 * Asks one door. `read` makes what a yes brings of its fields; null where they are not as the door writes them.
 * The asking is ended after `most` milliseconds, and when `signal` ends it.
 */
async function ask<Yes>(door: string, sent: RequestInit, read: (fields: Fields) => Yes | null, signal?: AbortSignal, most = ASKING_MOST_MS): Promise<Yes | KeptRefusal | null> {
  const unanswered = (): KeptRefusal | null => (signal?.aborted ? null : { why: 'no-folder', status: 0 })
  if (signal?.aborted) return null
  const bound = bounded(most, signal)
  try {
    const response = await sendTo(door, sent, bound.signal)
    const fields = await fieldsOf(response)
    if (bound.signal.aborted) return unanswered()
    const { status } = response
    if (response.ok) return (fields && read(fields)) ?? { why: 'no-folder', status }
    return refusalOf(status, fields)
  } catch {
    return unanswered()
  } finally {
    bound.done()
  }
}

const weighs = (text: string): number => new TextEncoder().encode(text).length

/**
 * The head that goes beside the bytes of a take: the name of its drawing, when it was made and how long it is.
 * The name is cut to the letters that the server keeps and further until the head weighs no more than the
 * server takes; the length is whole and never past the longest take.
 */
export function headOf(name: string, made: number, length: number): string {
  const letters = Array.from(name).slice(0, NAME_MOST_LETTERS)
  const rest = { made: new Date(made).toISOString(), ms: Math.min(Math.round(length), TAKE_MOST_MS) }
  for (;;) {
    const head = JSON.stringify({ name: letters.join(''), ...rest })
    if (weighs(head) <= HEAD_MOST_BYTES) return head
    letters.pop()
  }
}

/** The bytes that a keep sends, or the sentence of the writer why the take cannot be kept. */
export type TakeBytes = Uint8Array<ArrayBuffer> | { why: string }

/** What the worker is sent to write. */
export interface TakeToWrite {
  take: Take
  made: number
}

/** A take as the bytes that are kept of it. */
export function bytesOfTake({ take, made }: TakeToWrite): TakeBytes {
  const written = writeTake(take, { made })
  return written.ok ? new TextEncoder().encode(written.text) : { why: written.why }
}

/** How long a worker may write one take, in milliseconds. The heaviest take that the writer accepts took under three seconds on a busy machine. */
const WRITING_MOST_MS = 30_000

/** Said where the writing of a take came to no end. */
const NOT_WRITTEN = { why: '' }

/** The take that bytes hold, or the sentence of the reader why they hold none. Bytes that are no text read as no recording. */
export function takeOfBytes(bytes: Uint8Array<ArrayBuffer>): TakeRead {
  return readTake(new TextDecoder().decode(bytes))
}

/** What the judge of the bytes of a kept take answers: the bytes themselves where they hold a recording, else the sentence of the reader why they hold none. */
export type BytesJudged = { bytes: Uint8Array<ArrayBuffer> } | { why: string }

/** Judges bytes by reading them whole, as the reader of a take does, within every bound that it holds. */
export function bytesJudged(bytes: Uint8Array<ArrayBuffer>): BytesJudged {
  const read = takeOfBytes(bytes)
  return read.ok ? { bytes } : { why: read.why }
}

/** What the worker is sent: a take to write as its bytes, or the bytes of a kept take to judge. */
export type AsideAsked = TakeToWrite | Uint8Array<ArrayBuffer>

/**
 * One piece of work on a take off the thread of the page, in a worker of its own: it is sent `asked` (bytes
 * without a copy) and ended at its answer, after `most` milliseconds and when `signal` ends; it then answers
 * `unended`. Where this realm makes no worker, `here` does the work.
 */
function aside<Answer>(asked: AsideAsked, here: () => Answer, unended: Answer, most: number, signal?: AbortSignal): Promise<Answer> {
  return new Promise((resolve) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./takesKept.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return resolve(here())
    }
    const end = (answer: Answer): void => {
      clearTimeout(clock)
      signal?.removeEventListener('abort', overtaken)
      worker.terminate()
      resolve(answer)
    }
    const overtaken = (): void => end(unended)
    const clock = setTimeout(overtaken, most)
    signal?.addEventListener('abort', overtaken)
    worker.addEventListener('message', (event: MessageEvent<Answer>) => end(event.data))
    worker.addEventListener('error', overtaken)
    try {
      worker.postMessage(asked, asked instanceof Uint8Array ? [asked.buffer] : [])
    } catch {
      overtaken()
    }
  })
}

/**
 * The bytes of a take, written off the thread of the page: a long take holds whole drawings by the thousand, and
 * the page stays live while they are laid. One worker a take, ended at its answer and at `WRITING_MOST_MS`.
 * Where this realm makes no worker the take is written here.
 */
export function takeWrittenAside(asked: TakeToWrite): Promise<TakeBytes> {
  return aside(asked, () => bytesOfTake(asked), NOT_WRITTEN, WRITING_MOST_MS)
}

/** Has the server keep a take: its bytes, with its head in a header, so that the address is the door alone. Answers the name that the server gave it. */
export function askKeep(bytes: Uint8Array<ArrayBuffer>, head: string, signal?: AbortSignal): Promise<{ take: string } | KeptRefusal | null> {
  const sent = { headers: { 'Content-Type': 'application/octet-stream', [HEAD_HEADER]: encodeURIComponent(head) }, body: bytes }
  return ask('keep', sent, ({ take }) => {
    const name = typeof take === 'object' && take !== null ? (take as Fields).take : null
    return isTakeName(name) ? { take: name } : null
  }, signal, KEEPING_MOST_MS)
}

/**
 * Has the server remove a kept take. Of its yes the page reads that it names the take that was asked. A name
 * that the server gives no recording is asked of no door: the folder keeps no take of it. The asking outlives
 * the page, so that a take that was discarded as the page left is still forgotten.
 */
export function askForget(take: string, signal?: AbortSignal): Promise<{ forgotten: true } | KeptRefusal | null> {
  if (!isTakeName(take)) return Promise.resolve({ why: 'no-take', status: 0 })
  return ask(`forget?take=${take}`, { keepalive: true }, ({ forgotten }) => (forgotten === take ? { forgotten: true as const } : null), signal)
}

/**
 * How long the asking for a kept take and the judging of its bytes may take together, in milliseconds. The
 * heaviest take that the folder keeps was judged in under two seconds on a busy machine, and the page then
 * read it in under a second and a half.
 */
export const READING_MOST_MS = 30_000

/**
 * The length that an answer says of the bytes that it hands out to download: a whole number from 1 to the
 * heaviest take. Null where it says none, or is no such answer.
 */
function lengthSaid(response: Response): number | null {
  if (!response.headers.get('Content-Type')?.startsWith('application/octet-stream')) return null
  const said = response.headers.get('Content-Length') ?? ''
  return /^[0-9]{1,9}$/.test(said) && Number(said) >= 1 && Number(said) <= TAKE_MOST_BYTES ? Number(said) : null
}

/** The bytes of an answer, counted as they come; null where more come than `said`, or fewer. No byte past `said` is taken. */
async function bytesCounted(response: Response, said: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const bytes = new Uint8Array(said)
  let count = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return count === said ? bytes : null
    if (count + value.length > said) {
      void reader.cancel().catch(() => {})
      return null
    }
    bytes.set(value, count)
    count += value.length
  }
}

/**
 * Asks the door read for the bytes of a kept take. An answer whose length is not said as the door says it is
 * refused before one byte of it is taken. Null where `signal` ended the asking.
 */
async function askBytes(take: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer> | KeptRefusal | null> {
  try {
    const response = await sendTo(`read?take=${take}`, {}, signal)
    const { status } = response
    if (!response.ok) return refusalOf(status, await fieldsOf(response))
    const said = lengthSaid(response)
    if (said === null) void response.body?.cancel().catch(() => {})
    return (said !== null && (await bytesCounted(response, said))) || { why: 'failed', status }
  } catch {
    return signal.aborted ? null : { why: 'no-folder', status: 0 }
  }
}

/** A kept take as it was read: the take; the sentence of the reader where its bytes are no recording; why the door handed none out; null where the reading was ended. */
export type KeptRead = { take: Take } | { said: string } | KeptRefusal | null

/**
 * Reads a kept take: the door read is asked once, and its bytes are judged off the thread of the page, in one
 * worker: whether they hold a recording within every bound is a reading that nothing ends on the page. The
 * asking and the judging are ended after `READING_MOST_MS` and when `signal` ends. The page then reads what
 * was judged with its own reader, and stands still for that reading: the drawings of a take are made where
 * every icon set and every pack is known, and the build of a worker holds no picture of a shape. Where this
 * realm makes no worker the page is the judge as well. A name that the server gives no recording is asked of
 * no door.
 */
export async function readKept(take: string, signal?: AbortSignal): Promise<KeptRead> {
  if (!isTakeName(take)) return { why: 'no-take', status: 0 }
  const bound = bounded(READING_MOST_MS, signal)
  try {
    const bytes = await askBytes(take, bound.signal)
    if (bytes === null || 'why' in bytes) return bytes
    const judged = await aside<BytesJudged | null>(bytes, () => ({ bytes }), null, READING_MOST_MS, bound.signal)
    if (judged === null) return null
    if ('why' in judged) return { said: judged.why }
    const read = takeOfBytes(judged.bytes)
    return read.ok ? { take: read.take } : { said: read.why }
  } finally {
    bound.done()
  }
}

/**
 * A kept take as the list says it. The folder may have come with a workspace of somebody else, so every field
 * is held to its form, and the name is shown as text and nowhere else.
 */
export interface KeptTake {
  /** The name that the server gave it: by it the take is forgotten. */
  take: string
  /** The name of its drawing: without the letters that turn the reading order or part lines, and cut to the letters that a head keeps. Empty where nothing is left. */
  name: string
  /** When it was made, in milliseconds since 1970; null where what the folder says is no day. */
  made: number | null
  /** How long it is, in milliseconds. */
  ms: number
}

/** What the folder keeps, the take made last first. */
export interface KeptList {
  takes: KeptTake[]
  /** How many names lie in the folder that are no recordings. */
  passedOver: number
  /** True where the folder holds more than was looked at. */
  more: boolean
}

/** How many takes the page lists, whatever came: the folder keeps no more. */
export const MOST_LISTED = 100

/** The letters that turn the reading order of what stands beside them, and the separators of lines. */
const TURNS = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u2028\u2029]/g

/** The one form in which the server writes a time. */
const WRITTEN_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** A whole number from nought to a bound. */
const isCount = (count: unknown, most: number): count is number => typeof count === 'number' && Number.isInteger(count) && count >= 0 && count <= most

/** A time as the server writes one; null where it is written otherwise, or names a day that no month has (it would read as a later one). */
function timeOf(made: unknown): number | null {
  if (typeof made !== 'string' || !WRITTEN_TIME.test(made)) return null
  const at = Date.parse(made)
  return Number.isFinite(at) && new Date(at).toISOString() === made ? at : null
}

/** One row of a list; null where a field of it is not as the server writes one. */
function listedOf(row: unknown): KeptTake | null {
  if (typeof row !== 'object' || row === null) return null
  const { take, name, made, ms, bytes } = row as Fields
  if (!isTakeName(take) || typeof name !== 'string' || !isCount(ms, TAKE_MOST_MS) || !isCount(bytes, TAKE_MOST_BYTES)) return null
  return { take, name: Array.from(name.replace(TURNS, '')).slice(0, NAME_MOST_LETTERS).join(''), made: timeOf(made), ms }
}

/** Asks the server which takes the folder keeps. Nothing is changed for it. */
export function askKeptList(signal?: AbortSignal): Promise<KeptList | KeptRefusal | null> {
  return ask('list', {}, ({ takes, passedOver, more }) => {
    if (!Array.isArray(takes)) return null
    const listed = takes.slice(0, MOST_LISTED).flatMap((row: unknown) => listedOf(row) ?? [])
    return { takes: listed, passedOver: isCount(passedOver, Number.MAX_SAFE_INTEGER) ? passedOver : 0, more: more === true || takes.length > MOST_LISTED }
  }, signal)
}

/** What the list answered when this page load asked it first: whether a folder answers; null where no answer came. Null until it is asked. */
let folder: Promise<boolean | null> | null = null

/**
 * Whether a folder of recordings answers this page, as the app's server answers: the one thing that is known
 * before a take is sent anywhere. The list is asked for it once a page load, with no body, and what it answered
 * is remembered: yes for a list and for a refusal of the doors' own, no for anything else (a page, a refusal of
 * another make, a server that keeps recordings for its own app on this computer alone). Where no answer came
 * at all the answer is no, nothing is remembered, and the next one who asks asks again.
 */
export async function folderAnswers(): Promise<boolean> {
  const asked = (folder ??= askKeptList().then((listed) => {
    if (listed === null || ('why' in listed && listed.status === 0)) return null
    return !('why' in listed) || listed.why !== 'no-folder'
  }))
  const answers = await asked
  if (answers === null && folder === asked) folder = null
  return answers === true
}

/** Nothing is known of a folder, as at a page load: a row of a test stands another host behind the page. */
export function folderUnknown(): void {
  folder = null
}
