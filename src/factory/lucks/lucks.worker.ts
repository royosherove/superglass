import type { Scenario } from '../../model/types'
import type { FactoryGraph } from '../engine'
import type { LuckSummary, RunAsk, RunKey } from './types'
import { countRuns } from './work'

/**
 * The worker that works runs out beside the stage (the owner's feature "lucks"). It imports the one loop
 * (`work.ts`) and nothing of the page. Written against the page's types (`addEventListener('message', …)`,
 * `postMessage`), so no tsconfig changes.
 *
 * Over, once an ask: a number, the graph (plain data in `Map`s: it crosses as it is), the scenario, the asks.
 * Back, once a run: the number, the run's key and its summary; at the end the number and "done", or "dropped"
 * when the ask was let go. Never a record.
 *
 * Dropped by number: every ask has the next whole number. A newer ask or a "drop" makes the worker let the run
 * in hand go between two slices.
 */

/** What the page sends. */
export type ToWorker = { type: 'ask'; n: number; graph: FactoryGraph; scenario: Scenario; asks: RunAsk[] } | { type: 'drop'; n: number }

/** What the worker answers. */
export type FromWorker = { type: 'run'; n: number; key: RunKey; summary: LuckSummary | null } | { type: 'done'; n: number } | { type: 'dropped'; n: number }

/** The newest ask, and the highest number that was dropped. */
let newest = 0
let droppedTo = 0

// The pause between two slices: a message to itself, never a timer (timers nested five deep wait 4 ms each).
const channel = new MessageChannel()
const waiting: Array<() => void> = []
channel.port1.onmessage = () => waiting.shift()?.()
const pause = (): Promise<void> =>
  new Promise((resolve) => {
    waiting.push(resolve)
    channel.port2.postMessage(0)
  })

const answer = (message: FromWorker): void => postMessage(message)

addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const message = event.data
  if (message.type === 'drop') {
    droppedTo = Math.max(droppedTo, message.n)
    return
  }
  const { n, graph, scenario, asks } = message
  newest = Math.max(newest, n)
  void countRuns(graph, scenario, asks, {
    each: (key, summary) => answer({ type: 'run', n, key, summary }),
    pause,
    dropped: () => n !== newest || n <= droppedTo,
  }).then((whole) => answer({ type: whole ? 'done' : 'dropped', n }))
})
