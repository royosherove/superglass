/**
 * How long a piece of code takes, for a test that holds it to a bound of time.
 *
 * THE RULE: a bound of time is held of the QUICKEST of several runs. A machine that is busy with other work
 * makes a run slower and never faster, so the least is what the code can do; the mean and the median still carry
 * what the machine did meanwhile.
 *
 * How many runs, where a test has no reason for a number of its own: five; three where one run takes over a
 * quarter of a second, so that reading a bound adds a second to its test at the most; sixty where the bound is
 * only two or three times what one run takes: code is slower in its first dozen runs after it is loaded than it
 * can be, and with work on every core of the machine the least of a dozen is not yet what the code can do.
 * A first, cold call that a test measures on purpose is not read through here: run again it is warm. Where each
 * run needs something of its own (a record nobody has read yet), make them before and pick by the run's number.
 *
 * Two kinds of work are refused, because the time read of them would hold no bound: work that answers a promise
 * (it answers before it is over), and work on a clock that stands still (vitest's fake timers stop it: read the
 * real one, `vi.useRealTimers()`, around the call).
 */

/** Runs `work` that many times, each told its number from 0: the quickest run in ms, and what the last run answered. */
export function quickestAndLast<T>(runs: number, work: (run: number) => T): { ms: number; last: T } {
  if (!Number.isInteger(runs) || runs < 1) throw new Error(`A time is read of one run or more, not of ${runs}.`)
  let ms = Infinity
  let last: T | undefined
  for (let run = 0; run < runs; run++) {
    const began = performance.now()
    last = work(run)
    ms = Math.min(ms, performance.now() - began)
    if (answersLater(last)) throw new Error('The work answered a promise, so it was not over when its time was read: time what is awaited where it is awaited.')
  }
  if (ms <= 0) throw new Error('The clock stood still while the work ran: under fake timers a time is read on the real clock.')
  return { ms, last: last as T }
}

/** Runs `work` that many times, each told its number from 0: the quickest run in ms. */
export function quickestOf(runs: number, work: (run: number) => unknown): number {
  return quickestAndLast(runs, work).ms
}

/** Whether what a run answered is a promise (anything with a `then` to call). */
function answersLater(answer: unknown): boolean {
  return typeof (answer as { then?: unknown } | null | undefined)?.then === 'function'
}
