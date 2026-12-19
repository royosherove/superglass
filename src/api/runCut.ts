import { ENGINE_LIMITS } from '../factory/engine'
import type { FactoryRun, RunOutgrew } from '../model/types'
import { OUT_OF_TIME, REQUEST_SECONDS } from './inTurn'

/**
 * A run that ended too big says how far the working out got, not what the run comes to. Whatever it outgrew (the
 * working time of its request, a count of the engine, the length a run may have), no figure of it is set beside
 * another run's and it is no trial: the answer says in one sentence why, and here is that sentence.
 */

/** True of a run that ended too big, whatever it outgrew. */
export function cutShort(run: Pick<FactoryRun, 'stopped'>): boolean {
  return run.stopped === 'tooBig'
}

/**
 * True of a run that ended too big at a bound of its size: worked out again in less detail it may come further.
 * Not of a run that the working time of its request cut: nothing comes further in a time that is spent.
 */
export function outgrewItsSize(run: Pick<FactoryRun, 'stopped' | 'outgrew'>): boolean {
  return cutShort(run) && run.outgrew !== 'workingTime'
}

/** True of a run that the working time of its request cut before anything arrived in it: it does not tell whether anything arrives. */
export function cutBeforeAnyArrived(run: Pick<FactoryRun, 'outgrew' | 'totals'>): boolean {
  return run.outgrew === 'workingTime' && run.totals.started === 0
}

const counted = (count: number): string => count.toLocaleString('en-US')

/** What a run did where it ended too big, by what it outgrew: the bound as the run's own sentence names it. */
const ENDED: Record<RunOutgrew, string> = {
  items: `stopped at its limit of ${counted(ENGINE_LIMITS.items)} pieces of work and calls`,
  spans: `stopped at its limit of ${counted(ENGINE_LIMITS.spans)} spans`,
  events: `stopped at its limit of ${counted(ENGINE_LIMITS.events)} moments`,
  alive: `stopped at its limit of ${counted(ENGINE_LIMITS.alive)} pieces of work and calls under way at once`,
  held: `stopped at its limit of ${counted(ENGINE_LIMITS.held)} pieces of work held`,
  depth: 'stopped in a circle that takes no time',
  seconds: `stopped at its limit of ${counted(ENGINE_LIMITS.seconds / 86_400)} days`,
  workingTime: `took more than ${REQUEST_SECONDS} seconds to work out`,
  size: 'stopped at a limit',
}

/** The words of the stop of a run that ended too big, for whoever says them after the run's name: "stopped at its limit of ...". */
export function howItStopped(outgrew: RunOutgrew): string {
  return ENDED[outgrew]
}

/** A run by its name in a list to choose from: how it stopped stands after the name where it ended too big. */
export function namedWithStop(name: string, outgrew: RunOutgrew | undefined): string {
  return outgrew === undefined ? name : `${name}: ${howItStopped(outgrew)}`
}

/** The run that ended too big, as the sentence names it: the run of the request, the one beside it, one of what is tried, or a kept run. */
const NAMED = { this: 'This run', beside: 'The run it would be set beside', tried: 'A run of what would be tried', kept: 'The kept run' }

/**
 * Why a run that ended too big is no figure, as a whole sentence. Of a run that the working time of this very
 * request cut, `OUT_OF_TIME`; of any other, which run it is and the bound it stopped at.
 */
export function whyCut(outgrew: RunOutgrew | undefined, which: keyof typeof NAMED): string {
  if (outgrew === 'workingTime' && which !== 'kept') return `${OUT_OF_TIME}.`
  return `${NAMED[which]} ${ENDED[outgrew ?? 'size']}.`
}

/** How a run ended: of its record, or of what is kept of a record that was let go. */
type Ended = Pick<FactoryRun, 'stopped' | 'outgrew'>

/** Why `run` and the run `beside` it are not compared: the first of the two that ended too big says so. Null where both are whole. */
export function whyApart(run: Ended, beside: Ended | null): string | null {
  return cutShort(run) ? whyCut(run.outgrew, 'this') : beside !== null && cutShort(beside) ? whyCut(beside.outgrew, 'beside') : null
}

const said = (why: string): string => why.charAt(0).toLowerCase() + why.slice(1)

/** What an answer says in place of a comparison with a run that ended too big. */
export const notCompared = (why: string): string => `Not compared: ${said(why)}`

/** Why the checks of a scenario are not judged on `run`: it ended too big. Null of a whole run, and where the scenario has no check. */
export function whyUnchecked(run: Pick<FactoryRun, 'stopped' | 'outgrew' | 'checks'>): string | null {
  return cutShort(run) && run.checks.length > 0 ? whyCut(run.outgrew, 'this') : null
}

/** What an answer says once where the checks of its scenario were not judged. */
export const notChecked = (why: string): string => `Not checked: ${said(why)}`

/** What an answer says in place of the trials and what-ifs whose runs ended too big, or were not reached. */
export const notTried = (why: string): string => `Not tried: ${said(why)}`
