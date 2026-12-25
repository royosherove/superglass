import { partOfAddress } from '../api/addressPart'
import { SETUP_CAUSES, TRIAL_KINDS } from '../api/agentSetup'
import type { SetupCause } from '../api/agentSetup'
import { isRecord, showWhole } from '../api/fields'

/**
 * The trial of one agent that Settings asks the page's server for (`POST /api/agent/harnesses/:id/trial`): the
 * one request, and the reading of its answer. Every part of an answer is read anew here, as the words of a
 * stranger: nothing of it is taken for a word of the app, and the sentence that a server writes beside a
 * refusal is never read.
 */

/** How long the page waits for the answer of a trial. The server gives the agent a minute, then ends it. */
export const TRIAL_WAIT_SECONDS = 90

/** The most bytes of an answer to a trial that are read: an answer of a server is a few hundred. */
export const MOST_ANSWER_BYTES = 65_536

/** The longest id of an agent that is asked for, in UTF-16 units: the id of an agent is a short word. */
export const LONGEST_HARNESS_ID = 120

/** The most letters of the first line of the agent program that are written out, and the most letters that they come to as written. */
const MOST_LINE = 200
const MOST_LINE_WRITTEN = 240

/** The most letters that are quoted of a cause that is no word of the server's list. */
const MOST_CAUSE = 40

/** Why no trial was begun. */
type TrialNotBegun = 'no-part' | 'running' | 'resting' | 'closing' | 'unknown-agent'

/** Why it is not known whether the agent answers: the request left, and what came back says nothing. */
type TrialNotKnown = 'unread' | 'status' | 'silent' | 'gone'

/**
 * What a trial came to. A cause stands beside `refused` and `fault` alone: `cause` where it is a word of the
 * server's list, `causeQuoted` for any other, between quotation marks and ready to show. `line` is the first
 * line of the agent program, between quotation marks, on one line and in letters alone.
 */
export type TrialRead =
  | { kind: 'answers' | 'not-installed' | 'signed-out' | 'timed-out' }
  | { kind: 'refused'; cause?: SetupCause; causeQuoted?: string }
  | { kind: 'fault'; cause?: SetupCause; causeQuoted?: string; line?: string }
  | { kind: 'not-begun'; why: TrialNotBegun; seconds?: number }
  | { kind: 'not-known'; why: TrialNotKnown; status?: number }
  | { kind: 'stopped' }

/** The first letters of a text, at the most `most` of them. A letter of two halves is kept or left whole. */
const firstLetters = (text: string, most: number): string[] => Array.from(text.slice(0, 2 * most)).slice(0, most)

/** A cause that is no word of the list, as it is quoted: a text as it is, anything else as the answer wrote it. */
const quoted = (cause: unknown): string => showWhole(firstLetters(typeof cause === 'string' ? cause : (JSON.stringify(cause) ?? ''), MOST_CAUSE).join(''))

/** The cause of an answer: none where the answer names none. */
function causeOf(cause: unknown): { cause?: SetupCause; causeQuoted?: string } {
  if (cause === undefined) return {}
  const word = SETUP_CAUSES.find((known) => known === cause)
  return word === undefined ? { causeQuoted: quoted(cause) } : { cause: word }
}

/**
 * The first line of the agent program as it is shown: its first letters, written out, between quotation marks.
 * It ends before the first letter whose written form would pass the bound, so never inside one.
 */
function lineWritten(line: string): string {
  let written = ''
  for (const letter of firstLetters(line, MOST_LINE)) {
    const more = showWhole(letter).slice(1, -1)
    if (written.length + more.length > MOST_LINE_WRITTEN) break
    written += more
  }
  return `"${written}"`
}

/** The seconds after which to try again, where the answer names a whole number of them that is worth saying. */
const secondsLeft = (seconds: unknown): number | undefined => (typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 1 && seconds <= 3600 ? seconds : undefined)

/** An answer that is no success, by its code or its status: the four that began no trial, and every other as not known. */
function readRefusal(status: number, body: unknown): TrialRead {
  const code = isRecord(body) ? body.code : undefined
  if (status === 409 && code === 'trial-running') return { kind: 'not-begun', why: 'running' }
  if (status === 429) {
    const seconds = secondsLeft(isRecord(body) ? body.seconds : undefined)
    return { kind: 'not-begun', why: 'resting', ...(seconds === undefined ? {} : { seconds }) }
  }
  if (status === 503) return { kind: 'not-begun', why: 'closing' }
  if (status === 400 && code === 'unknown-harness') return { kind: 'not-begun', why: 'unknown-agent' }
  return { kind: 'not-known', why: 'status', status }
}

/**
 * The answer to a trial of the agent with the id `asked`. A kind that is no word of the six, or an answer about
 * another agent, is not read. Pure.
 */
export function readTrial(asked: string, status: number, body: unknown): TrialRead {
  if (status !== 200) return readRefusal(status, body)
  if (!isRecord(body) || body.harness !== asked) return { kind: 'not-known', why: 'unread' }
  const kind = TRIAL_KINDS.find((word) => word === body.kind)
  if (kind === undefined) return { kind: 'not-known', why: 'unread' }
  if (kind === 'refused') return { kind, ...causeOf(body.cause) }
  if (kind === 'fault') return { kind, ...causeOf(body.cause), ...(typeof body.line === 'string' ? { line: lineWritten(body.line) } : {}) }
  return { kind }
}

/** The id of an agent as one part of an address. None where no address holds it: no text, dots alone, a text that is not well formed, or a longer one than an id is. */
function partOfId(id: string): string | undefined {
  if (id.length > LONGEST_HARNESS_ID) return undefined
  try {
    return partOfAddress(id)
  } catch {
    return undefined
  }
}

/** The body of an answer as text, or null where it is longer than the bound: it is given up there, unread to its end. It ends with `ends`. */
async function textWithin(response: Response, ends: AbortSignal): Promise<string | null> {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const close = (): void => void reader.cancel().catch(() => undefined)
  ends.addEventListener('abort', close)
  const read = new TextDecoder()
  let text = ''
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + read.decode()
      bytes += value.byteLength
      if (bytes > MOST_ANSWER_BYTES) {
        close()
        return null
      }
      text += read.decode(value, { stream: true })
    }
  } finally {
    ends.removeEventListener('abort', close)
  }
}

/** A text as JSON, or nothing where it is none. */
function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * Asks the page's server once for a trial of the agent with the id `id`, and reads the answer: one POST with no
 * body, no query and no header of its own. Nothing is sent for an id that cannot stand in an address. The
 * request ends when `stops` ends (the trial was stopped) and after `within` thousandths of a second: the server
 * ends the program of a trial whose asker went. It never throws, and it leaves no timer behind.
 */
export async function askTrial(id: string, stops: AbortSignal, doFetch: typeof fetch = fetch, within = TRIAL_WAIT_SECONDS * 1000): Promise<TrialRead> {
  const part = partOfId(id)
  if (part === undefined) return { kind: 'not-begun', why: 'no-part' }
  const ends = new AbortController()
  const end = (): void => ends.abort()
  const timer = setTimeout(end, within)
  stops.addEventListener('abort', end)
  try {
    if (stops.aborted) return { kind: 'stopped' }
    const response = await doFetch(`/api/agent/harnesses/${part}/trial`, { method: 'POST', cache: 'no-store', redirect: 'error', signal: ends.signal })
    const text = await textWithin(response, ends.signal)
    if (ends.signal.aborted) return stops.aborted ? { kind: 'stopped' } : { kind: 'not-known', why: 'silent' }
    if (text === null) return response.status === 200 ? { kind: 'not-known', why: 'unread' } : readRefusal(response.status, undefined)
    return readTrial(id, response.status, jsonOf(text))
  } catch {
    if (stops.aborted) return { kind: 'stopped' }
    return { kind: 'not-known', why: ends.signal.aborted ? 'silent' : 'gone' }
  } finally {
    clearTimeout(timer)
    stops.removeEventListener('abort', end)
  }
}
