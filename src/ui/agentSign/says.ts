import { atWork } from './atWork'
import type { Run, RunState } from './atWork'

/** The sign comes this long after the agent began: a run that ends sooner shows no sign and no end. */
export const COMES_AFTER_MS = 400

/** How long the sign says that the agent is done or was stopped. */
export const END_STAYS_MS = 4000

/** The run that the sign stands for: when it ended (null while at work) and when its end leaves (null: it stays until it is let go). */
export interface Stands {
  key: string
  began: number
  endedAt: number | null
  leavesAt: number | null
}

/** What is around the sign at a moment: the time, whether it may come onto the page, whether the chat is on screen. */
export interface Around {
  now: number
  mayCome: boolean
  chatShown: boolean
}

/** What the sign shows: the run's state and its clock. */
export interface Said {
  state: RunState
  clock: string
}

/** The time since the run began: 0:07, 12:40, and from an hour 1:02:15. */
export function clock(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`
}

/**
 * The run that the sign stands for after a look at the chat's newest run. It comes for a run that is at work
 * `COMES_AFTER_MS` after it began. The end of that run stays `END_STAYS_MS`; a failure stays until it is let go
 * (`letGo`), until the chat is on screen or until a next run begins. Gives back what it was given where nothing changes.
 */
export function standsNow(stands: Stands | null, run: Run | null, { now, mayCome, chatShown }: Around): Stands | null {
  if (run === null) return stands
  const same = stands !== null && stands.key === run.key
  if (atWork(run)) {
    if (same) return stands.endedAt === null ? stands : { ...stands, endedAt: null, leavesAt: null }
    return mayCome && now >= run.began + COMES_AFTER_MS ? { key: run.key, began: run.began, endedAt: null, leavesAt: null } : stands
  }
  if (!same) return stands
  if (stands.endedAt === null) {
    // Dated by the run, not by this look: the look may come long after, when the diagram is on the stage again.
    const endedAt = run.ended ?? now
    return { ...stands, endedAt, leavesAt: run.state === 'failed' && !chatShown ? null : endedAt + END_STAYS_MS }
  }
  return stands.leavesAt === null && chatShown ? { ...stands, leavesAt: now } : stands
}

/** The end of a run leaves now: a person pressed the sign of a failure. */
export function letGo(stands: Stands | null, now: number): Stands | null {
  return stands === null || stands.endedAt === null ? stands : { ...stands, leavesAt: now }
}

/** What the sign says at a moment; null where it is not there. */
export function saidNow(stands: Stands | null, run: Run | null, now: number): Said | null {
  if (stands === null || run === null || stands.key !== run.key) return null
  if (stands.endedAt !== null && stands.leavesAt !== null && now >= stands.leavesAt) return null
  return { state: run.state, clock: clock((stands.endedAt ?? now) - stands.began) }
}

/** The next moment at which the sign comes, its clock turns or its end leaves; null while nothing is due. */
export function nextLookAt(stands: Stands | null, run: Run | null, now: number): number | null {
  if (run === null) return null
  if (stands === null || stands.key !== run.key) return atWork(run) && now < run.began + COMES_AFTER_MS ? run.began + COMES_AFTER_MS : null
  if (stands.endedAt === null) return stands.began + (Math.floor(Math.max(0, now - stands.began) / 1000) + 1) * 1000
  return stands.leavesAt !== null && now < stands.leavesAt ? stands.leavesAt : null
}
