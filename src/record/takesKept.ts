import { HEAD_MOST_BYTES, NAME_MOST_LETTERS } from './keptTakeBounds'
import { TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { TAKE_MOST_BYTES, writeTake } from './takeWritten'

/**
 * The takes that the app's server keeps in the folder of recordings of the workspace, as the page asks for them:
 * the one place that asks the doors keep, list and forget of `/api/recordings` (server/recordingsRoute.ts has
 * their reference), and the writing of a take as the bytes that a keep sends. No byte of a kept take is read.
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

/**
 * Asks one door. `read` makes what a yes brings of its fields; null where they are not as the door writes them.
 * The asking is ended after `most` milliseconds, and when `signal` ends it. The one place that sends to the route.
 */
async function ask<Yes>(door: string, sent: RequestInit, read: (fields: Fields) => Yes | null, signal?: AbortSignal, most = ASKING_MOST_MS): Promise<Yes | KeptRefusal | null> {
  const bound = new AbortController()
  const end = (): void => bound.abort()
  const unanswered = (): KeptRefusal | null => (signal?.aborted ? null : { why: 'no-folder', status: 0 })
  if (signal?.aborted) return null
  signal?.addEventListener('abort', end)
  const clock = setTimeout(end, most)
  try {
    const response = await fetch(`${ROUTE}/${door}`, { ...sent, method: 'POST', signal: bound.signal })
    const body: unknown = await response.json().catch(() => null)
    if (bound.signal.aborted) return unanswered()
    const fields = typeof body === 'object' && body !== null ? (body as Fields) : null
    const { status } = response
    if (response.ok) return (fields && read(fields)) ?? { why: 'no-folder', status }
    const code = fields?.code
    return { why: typeof code === 'string' && Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : 'no-folder', status }
  } catch {
    return unanswered()
  } finally {
    clearTimeout(clock)
    signal?.removeEventListener('abort', end)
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

/** What the worker is sent. */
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

/**
 * The bytes of a take, written off the thread of the page: a long take holds whole drawings by the thousand, and
 * the page stays live while they are laid. One worker a take, ended at its answer and at `WRITING_MOST_MS`.
 * Where this realm makes no worker the take is written here.
 */
export function takeWrittenAside(asked: TakeToWrite): Promise<TakeBytes> {
  return new Promise((resolve) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./takesKept.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return resolve(bytesOfTake(asked))
    }
    const end = (bytes: TakeBytes): void => {
      clearTimeout(clock)
      worker.terminate()
      resolve(bytes)
    }
    const clock = setTimeout(() => end(NOT_WRITTEN), WRITING_MOST_MS)
    worker.addEventListener('message', (event: MessageEvent<TakeBytes>) => end(event.data))
    worker.addEventListener('error', () => end(NOT_WRITTEN))
    try {
      worker.postMessage(asked)
    } catch {
      end(NOT_WRITTEN)
    }
  })
}

/** Has the server keep a take: its bytes, with its head in the address. Answers the name that the server gave it. */
export function askKeep(bytes: Uint8Array<ArrayBuffer>, head: string, signal?: AbortSignal): Promise<{ take: string } | KeptRefusal | null> {
  const sent = { headers: { 'Content-Type': 'application/octet-stream' }, body: bytes }
  return ask(`keep?head=${encodeURIComponent(head)}`, sent, ({ take }) => {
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
