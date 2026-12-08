import type { Scenario } from '../../model/types'
import type { FactoryGraph } from '../engine'
import type { FromWorker, ToWorker } from './lucks.worker'
import type { LuckSummary, RunAsk, RunKey } from './types'
import { countRuns } from './work'

/**
 * The page's end of the worker that works runs out beside the stage (the owner's feature "lucks"): it makes the
 * one worker at the first ask and not before, numbers the asks, throws away what comes back under an older
 * number, and works on the page's own thread in idle time where there is no worker. Only `live.ts` imports it.
 */

/** For a checker and the walk: asks sent, runs taken in, asks dropped, workers made. */
export const counts = { asks: 0, runs: 0, dropped: 0, workers: 0 }

/** A drop that the worker has not obeyed after this long ends the worker. */
const DROP_WAIT = 2000
/** On the page's own thread: a slice of work is this long at the most, in slices of this many events, and where there is no idle callback the next one comes after this long. */
const HERE_MS = 6
const HERE_EVENTS = 250
const HERE_GAP = 32

export interface Asked {
  /** The ask's number: the next whole number. */
  n: number
  /** Lets the ask go: no answer of it is taken in from here on. */
  drop: () => void
  /** True when every run was answered, false when the ask was dropped. */
  done: Promise<boolean>
}

interface Job {
  n: number
  lane: string
  graph: FactoryGraph
  scenario: Scenario
  asks: RunAsk[]
  each: (key: RunKey, summary: LuckSummary | null) => void
  finish: (whole: boolean) => void
  over: boolean
}

let worker: Worker | null = null
/** True once the worker has answered a run: one that fails before that is replaced by the page's own thread. */
let answered = false
/** No worker can be made here, or one failed before its first answer (or three times in all): the page's own thread from here on. */
let broken = false
let failures = 0
/** A test has turned the page's own thread on, in a realm that has no `Worker` at all. */
let here = false
let next = 0
/** The ask being worked out, and those that wait for it. */
let live: Job | null = null
const queue: Job[] = []
const dropTimers = new Map<number, ReturnType<typeof setTimeout>>()

const hasWorker = (): boolean => typeof Worker !== 'undefined'

/**
 * Turns the page's own thread on or off for a realm that has no `Worker` at all (Node, jsdom). Off, which is
 * how it stands, nothing is ever asked there: no test of a neighbour gains a line, a timer or a second of work
 * by mounting a component that shows a count.
 */
export function countHere(on: boolean): void {
  here = on
}

/** True where a run can be asked at all: a browser, or a test that turned the page's own thread on. */
export function canAsk(): boolean {
  return hasWorker() || here
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/** A turn of idle time: an idle callback where there is one, else a timer. */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve())
    else setTimeout(resolve, HERE_GAP)
  })
}

function end(job: Job, whole: boolean): void {
  if (job.over) return
  job.over = true
  job.finish(whole)
}

/** The next ask that waits goes to work when nothing is being worked out. */
function pump(): void {
  if (live !== null) return
  const job = queue.shift()
  if (!job) return
  live = job
  if (broken || !hasWorker()) workHere(job)
  else send(job)
}

/** The same loop on the page's own thread, in idle time, a few milliseconds a slice. */
function workHere(job: Job): void {
  let since = now()
  const pause = async (): Promise<void> => {
    if (now() - since < HERE_MS - 2) return
    await idle()
    since = now()
  }
  const each = (key: RunKey, summary: LuckSummary | null): void => {
    if (job.over) return
    counts.runs++
    job.each(key, summary)
  }
  void countRuns(job.graph, job.scenario, job.asks, { each, pause, dropped: () => job.over, slice: HERE_EVENTS }).then((whole) => {
    end(job, whole)
    if (live === job) {
      live = null
      pump()
    }
  })
}

function take(message: FromWorker): void {
  if (message.type !== 'run') {
    // The worker has let that ask go, or had ended it before the drop reached it: the drop was obeyed.
    const timer = dropTimers.get(message.n)
    if (timer !== undefined) clearTimeout(timer)
    dropTimers.delete(message.n)
    if (message.type === 'dropped') return
  }
  // An answer under an older number is thrown away.
  if (live === null || live.n !== message.n || live.over) return
  if (message.type === 'run') {
    answered = true
    counts.runs++
    live.each(message.key, message.summary)
    return
  }
  const job = live
  live = null
  end(job, true)
  pump()
}

/**
 * Ends the worker. The drops it had not obeyed go with it: none of them is waited for any more, so the worker
 * made next is never ended for a drop that was sent to this one.
 */
function endWorker(): void {
  worker?.terminate()
  worker = null
  for (const timer of dropTimers.values()) clearTimeout(timer)
  dropTimers.clear()
}

/** The worker failed: before its first answer the page's own thread takes over, for the ask in hand and for good. */
function failed(): void {
  endWorker()
  failures++
  if (!answered || failures > 2) broken = true
  const job = live
  if (job === null || job.over) return
  if (broken) workHere(job)
  else send(job)
}

function send(job: Job): void {
  if (worker === null) {
    try {
      worker = new Worker(new URL('./lucks.worker.ts', import.meta.url), { type: 'module' })
      counts.workers++
      worker.addEventListener('message', (event: MessageEvent<FromWorker>) => take(event.data))
      worker.addEventListener('error', failed)
    } catch {
      worker = null
      broken = true
      workHere(job)
      return
    }
  }
  const message: ToWorker = { type: 'ask', n: job.n, graph: job.graph, scenario: job.scenario, asks: job.asks }
  try {
    worker.postMessage(message)
  } catch {
    // What cannot cross is worked out here.
    workHere(job)
  }
}

function drop(job: Job): void {
  if (job.over) return
  counts.dropped++
  end(job, false)
  const at = queue.indexOf(job)
  if (at >= 0) {
    queue.splice(at, 1)
    return
  }
  if (live !== job) return
  live = null
  if (worker !== null) {
    const message: ToWorker = { type: 'drop', n: job.n }
    worker.postMessage(message)
    // A drop that is not obeyed ends the worker it was sent to, and every other drop that worker had not obeyed
    // goes with it; the ask in hand, or else the next one, makes another.
    dropTimers.set(
      job.n,
      setTimeout(() => {
        endWorker()
        const waits = live
        if (waits !== null && !waits.over) send(waits)
      }, DROP_WAIT),
    )
  }
  pump()
}

/**
 * Asks for these runs: a summary for each through `each`, one run at a time. A newer ask of the same `lane`
 * drops the one before it; asks of other lanes wait their turn. With no way to work a run out here (no
 * `Worker`, and the page's own thread not turned on) nothing is asked and `done` answers false.
 */
export function ask(graph: FactoryGraph, scenario: Scenario, asks: readonly RunAsk[], each: (key: RunKey, summary: LuckSummary | null) => void, lane: string = 'count'): Asked {
  let finish: (whole: boolean) => void = () => {}
  const done = new Promise<boolean>((resolve) => {
    finish = resolve
  })
  if (!canAsk()) {
    finish(false)
    return { n: 0, drop: () => {}, done }
  }
  counts.asks++
  const job: Job = { n: ++next, lane, graph, scenario, asks: [...asks], each, finish, over: false }
  if (live !== null && live.lane === lane) drop(live)
  for (const waits of queue.filter((one) => one.lane === lane)) drop(waits)
  queue.push(job)
  pump()
  return { n: job.n, drop: () => drop(job), done }
}

/** Lets the worker go when nothing is being worked out: the next ask makes another. */
export function letWorkerGo(): void {
  if (live !== null || queue.length > 0) return
  endWorker()
}
