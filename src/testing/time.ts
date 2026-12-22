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
 *
 * TWO TIMES THAT ARE HELD AGAINST EACH OTHER (how much longer a long text takes than a short one) are read on
 * `steadyMs`: the processor's clock, or the wall's on Windows, where the processor's moves in steps of about
 * 16 ms, too large for a quick run. On the wall's clock the least of several runs is what the code can do only
 * where one run met no other program. Short runs fall between another program's turns on the same processor; a
 * run four times as long seldom does, and then seems dearer than it is. The processor's clock counts the whole
 * process, so it is right where a test file runs in a process of its own. They are taken by turns in one loop,
 * never one after the other: a slow spell of the machine then falls on both.
 *
 * A BOUND THAT ONLY A CLOCK CAN HOLD (so many ms, with no second time to hold it against) is a row of
 * `itByTheClock`: what the code does more is held by counts, in rows that run everywhere.
 */

import { it } from 'vitest'

/** Whether a run is the check of the host, by the variable CI: the host's runner sets it for every run of a check. */
export function inTheHostsCheck(ci = process.env.CI): boolean {
  return Boolean(ci)
}

/**
 * `it` for a row whose bound only a clock can hold: it runs on a person's machine and is skipped in the check of
 * the host. A time by the clock of a shared machine is no finding.
 */
export const itByTheClock = it.skipIf(inTheHostsCheck())

/**
 * The bound in ms of a row that is heavy by what it works out: four times the slowest run of it that was
 * measured, in seconds, on any machine. Such a bound is there for a row that hangs; a runner that is slow is no
 * finding. The row says its measure where it sets its bound, so the next measure has a figure to hold against.
 */
export function roomFor(slowestSeconds: number): number {
  if (!(slowestSeconds > 0) || !Number.isFinite(slowestSeconds)) throw new Error(`A bound is four times a measure of some seconds, not of ${slowestSeconds}.`)
  return Math.ceil(slowestSeconds) * 4000
}

/** The time on the wall in ms: it goes on while the work waits for a processor. */
const wallMs = (): number => performance.now()

/** The time in ms that this process has had on a processor: it stands still while the process waits for its turn. */
export function processorMs(): number {
  const { user, system } = process.cpuUsage()
  return (user + system) / 1000
}

/** The clock for two times that are held against each other, on this system or on one of that name. */
export function steadyMs(system = process.platform): number {
  return system === 'win32' ? wallMs() : processorMs()
}

/** Runs `work` that many times, each told its number from 0: the quickest run in ms on `clock`, and what the last run answered. */
export function quickestAndLast<T>(runs: number, work: (run: number) => T, clock = wallMs): { ms: number; last: T } {
  if (!Number.isInteger(runs) || runs < 1) throw new Error(`A time is read of one run or more, not of ${runs}.`)
  let ms = Infinity
  let last: T | undefined
  for (let run = 0; run < runs; run++) {
    const began = clock()
    last = work(run)
    ms = Math.min(ms, clock() - began)
    if (answersLater(last)) throw new Error('The work answered a promise, so it was not over when its time was read: time what is awaited where it is awaited.')
  }
  if (ms <= 0) throw new Error('The clock stood still while the work ran: under fake timers a time is read on the real clock.')
  return { ms, last: last as T }
}

/** Runs `work` that many times, each told its number from 0: the quickest run in ms on `clock`. */
export function quickestOf(runs: number, work: (run: number) => unknown, clock = wallMs): number {
  return quickestAndLast(runs, work, clock).ms
}

/** Whether what a run answered is a promise (anything with a `then` to call). */
function answersLater(answer: unknown): boolean {
  return typeof (answer as { then?: unknown } | null | undefined)?.then === 'function'
}
