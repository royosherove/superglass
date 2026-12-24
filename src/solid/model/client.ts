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
import { readOf } from './answerHeld'
import type { GaveUp } from './answerHeld'
import type { Beside, ModelPicture, ModelRead } from './index'
import type { Answer, Ask, NotSealed } from './jobs'
import { MODEL_LIMITS } from './limits'
import { trianglesOfStored } from './stored'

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
