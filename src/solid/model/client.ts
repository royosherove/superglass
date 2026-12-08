/**
 * THE PAGE'S END OF THE WORKER THAT READS MODEL FILES. It makes the one worker at the first ask and not before,
 * gives it ONE ask at a time, and ends it (`terminate()`) when an ask passes its clock or is let go: the next ask
 * makes another. A person's file goes before a picture that waits.
 *
 * THERE IS NO ROAD TO THE PAGE'S OWN THREAD. This file does not import the reader: with no `Worker`, or one that
 * cannot be made, the answer is `no-worker`, and there is no code here that could read a file instead.
 *
 * What comes back of a file is the stored form's bytes. Everything the page says of the model it reads from the
 * form's own head, by the form's own test; a picture is held against its own size before it is handed on, and
 * what is said of the files beside a file against the list that was sent.
 */
import type { Beside, BesideSaid, ModelPicture, ModelRead, ModelRefusal } from './index'
import type { Answer, Ask, NotSealed } from './jobs'
import { MODEL_LIMITS, NAME_CUT } from './limits'
import { headOfStored, trianglesOfStored } from './stored'

/** Why the page gave an ask up with no answer of the worker. */
type GaveUp = 'too-slow' | 'no-worker' | 'stopped' | 'failed'

interface Job {
  /** What to send, under the number the ask is given. */
  ask: (n: number) => Ask
  /** Its clock. */
  seconds: number
  /** Ends the ask, once: with the worker's answer, or with why there is none. */
  end: (outcome: Answer | GaveUp) => void
}

let worker: Worker | null = null
let next = 0
/** The ask the worker has, with its number and its clock. */
let inHand: { job: Job; n: number; clock: ReturnType<typeof setTimeout> } | null = null
/** The asks that wait: files that a person brought, then pictures of stored forms. */
const files: Job[] = []
const pictures: Job[] = []

function endWorker(): void {
  worker?.terminate()
  worker = null
}

/** The worker, made at the first ask; null where this realm has no `Worker`, or will not make one. */
function theWorker(): Worker | null {
  if (worker !== null) return worker
  try {
    const made = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' })
    made.addEventListener('message', (event: MessageEvent<Answer | NotSealed>) => {
      if (made !== worker) return
      // A worker that could not close its roads reads nothing: this browser gives no worker to read in, whatever the file.
      if (event.data === 'not-sealed') giveUp('no-worker')
      else take(event.data)
    })
    made.addEventListener('error', () => {
      if (made === worker) giveUp('failed')
    })
    worker = made
    return made
  } catch {
    return null
  }
}

/** The ask in hand is over: its clock stops, it is told how it ended, and the next one that waits goes to work. */
function finish(outcome: Answer | GaveUp): void {
  const hand = inHand
  if (hand === null) return
  clearTimeout(hand.clock)
  inHand = null
  try {
    hand.job.end(outcome)
  } catch {
    // What came back could not even be read: the ask has failed, and the line goes on.
    hand.job.end('failed')
  }
  pump()
}

/** The ask in hand gets no answer: the worker that has it is ended, so nothing of it goes on. */
function giveUp(why: GaveUp): void {
  if (inHand === null) return
  endWorker()
  finish(why)
}

/** An answer under any number but that of the ask in hand is thrown away. */
function take(answer: Answer): void {
  if (inHand !== null && answer.n === inHand.n) finish(answer)
}

/** The next ask that waits goes to the worker when the worker has none. */
function pump(): void {
  if (inHand !== null) return
  const job = files.shift() ?? pictures.shift()
  if (!job) return
  const to = theWorker()
  if (to === null) {
    job.end('no-worker')
    pump()
    return
  }
  const n = ++next
  inHand = { job, n, clock: setTimeout(() => giveUp('too-slow'), 1000 * job.seconds) }
  try {
    to.postMessage(job.ask(n))
  } catch {
    giveUp('failed')
  }
}

/** Lets an ask go: one that waits leaves the line; the one in hand ends the worker. */
function stop(line: Job[], job: Job): void {
  const at = line.indexOf(job)
  if (at >= 0) {
    line.splice(at, 1)
    job.end('stopped')
  } else if (inHand?.job === job) giveUp('stopped')
}

/** Puts an ask in its line; `answer` is told, once, how it ended. */
function wait(line: Job[], ask: Job['ask'], seconds: number, answer: Job['end'], signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    answer('stopped')
    return
  }
  const letGo = (): void => stop(line, job)
  const job: Job = {
    ask,
    seconds,
    end: (outcome) => {
      // A signal may live far longer than the ask: it must not keep hold of it.
      signal?.removeEventListener('abort', letGo)
      answer(outcome)
    },
  }
  signal?.addEventListener('abort', letGo, { once: true })
  line.push(job)
  pump()
}

/** Every word of a refusal, held against `ModelRefusal` by the compiler: what the worker says in any other word is not handed on. */
const REFUSALS: Record<ModelRefusal, true> = {
  'not-binary-stl': true,
  'cut-short': true,
  empty: true,
  'not-finite': true,
  'not-obj': true,
  'too-many': true,
  'too-fine': true,
  'not-3mf': true,
  'too-large': true,
  'no-faces': true,
  'not-ply': true,
  packed: true,
  elsewhere: true,
  'named-twice': true,
  'not-amf': true,
  'too-slow': true,
  'no-worker': true,
  stopped: true,
  failed: true,
}

/** A refusal as the worker said it, held to its words: a reason that is none of them has failed, a count that is no count is left out. */
function refusalOf(why: unknown, had: unknown): ModelRead {
  if (typeof why !== 'string' || !Object.hasOwn(REFUSALS, why)) return { ok: false, why: 'failed' }
  const counted = typeof had === 'number' && Number.isInteger(had) && had >= 0
  return counted ? { ok: false, why: why as ModelRefusal, had } : { ok: false, why: why as ModelRefusal }
}

/** Whether a name can be said as it came back: it has a letter and is no longer than a name is said, in the letters that are printed, after the sign of a cut where it had more. */
function isSayable(name: unknown): name is string {
  if (typeof name !== 'string') return false
  const letters = name.startsWith(NAME_CUT) ? name.slice(NAME_CUT.length) : name
  return letters.length > 0 && letters.length <= MODEL_LIMITS.nameLetters && Array.from(letters).every((letter) => letter >= ' ' && letter <= '~')
}

/** What the worker said of the files beside a file, held to its form: places of the list of `count` files that was sent, and a few names that can be said. */
function besideSaid(said: BesideSaid, count: number): BesideSaid {
  const took = Array.isArray(said.took) ? Array.from(new Set(said.took.filter((at) => Number.isInteger(at) && at >= 0 && at < count))) : []
  const [missed, twice] = [said.missed, said.twice].map((names) => (Array.isArray(names) ? names.filter(isSayable).slice(0, MODEL_LIMITS.namesMissed) : []))
  return { ...(took.length > 0 ? { took } : {}), ...(missed.length > 0 ? { missed } : {}), ...(twice.length > 0 ? { twice } : {}) }
}

/** What a file gave: the form the worker handed back, with what the form's own head says of it. `beside`: how many files were sent with it. */
function readOf(outcome: Answer | GaveUp, beside: number): ModelRead {
  if (typeof outcome === 'string') return { ok: false, why: outcome }
  if ('picture' in outcome) return { ok: false, why: 'failed' }
  const said = besideSaid(outcome, beside)
  if ('why' in outcome) return { ...refusalOf(outcome.why, outcome.had), ...said }
  const head = outcome.stored instanceof Uint8Array ? headOfStored(outcome.stored) : null
  return head ? { ok: true, stored: outcome.stored, ...head, ...said } : { ok: false, why: 'failed' }
}

/** The picture the worker handed back, where it is what a picture must be: no larger than asked and exactly as long as its sides say. */
function pictureOf(outcome: Answer | GaveUp): ModelPicture | null {
  if (typeof outcome === 'string' || !('picture' in outcome) || outcome.picture === null) return null
  const { width, height, rgba, seen } = outcome.picture
  const side = (pixels: number): boolean => Number.isInteger(pixels) && pixels >= 1 && pixels <= MODEL_LIMITS.pictureSide
  const whole = side(width) && side(height) && rgba instanceof Uint8ClampedArray && rgba.length === 4 * width * height
  return whole && (seen === 'front' || seen === 'above') ? { width, height, rgba, seen } : null
}

export function askToRead(file: Blob, signal?: AbortSignal, beside: readonly Beside[] = []): Promise<ModelRead> {
  // A file that came alone is asked for as it always was.
  const ask = (n: number): Ask => (beside.length > 0 ? { n, ask: 'read', file, beside } : { n, ask: 'read', file })
  return new Promise((resolve) => {
    wait(files, ask, MODEL_LIMITS.secondsToRead, (outcome) => resolve(readOf(outcome, beside.length)), signal)
  })
}

export function askForPicture(stored: Uint8Array, signal?: AbortSignal): Promise<ModelPicture | null> {
  // Bytes that are as long as no form is are not sent at all.
  if (trianglesOfStored(stored.byteLength) === null) return Promise.resolve(null)
  return new Promise((resolve) => {
    wait(pictures, (n) => ({ n, ask: 'picture', stored }), MODEL_LIMITS.secondsToPaint, (outcome) => resolve(pictureOf(outcome)), signal)
  })
}
