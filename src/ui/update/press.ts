import { isVersion } from './newer.ts'
import { isShown } from './releaseNews.ts'

/**
 * How an update by a press stands, as the page reads it from its own server: beside the news in the answer of
 * GET /api/update, and in the event `update` of its stream. A state that is not whole is none.
 */

/** The steps of an update, in their order. */
export const STEPS = ['waiting', 'fetching', 'proving', 'installing', 'checking', 'skill', 'restarting'] as const
export type Step = (typeof STEPS)[number]

export type Press =
  /** A press would begin one. */
  | { state: 'ready' }
  /** None can be done here: why, and the line to type, each where there is one. */
  | { state: 'refused'; says: string | null; line: string | null }
  /** `then`: what is left for the person to do once the new version runs. */
  | { state: 'running'; version: string; step: Step; then: readonly string[] }
  | { state: 'failed'; version: string; says: string; line: string | null; again: boolean }

/** The most letters of a sentence and of a line to type: a line may name two folders, of any length that a system gives. */
export const MOST_SAID = 4000
export const MOST_LINE = 8000

const isSaid = (said: unknown): said is string => isShown(said, MOST_SAID)
const isLine = (line: unknown): line is string => isShown(line, MOST_LINE)
const orNull = <T>(is: (said: unknown) => said is T, said: unknown): said is T | null => said === null || is(said)

export function readPress(said: unknown): Press | null {
  if (typeof said !== 'object' || said === null) return null
  const { state, version, step, says, line, again, then = [] } = said as Record<string, unknown>
  if (state === 'ready') return { state }
  if (state === 'refused') return orNull(isSaid, says) && orNull(isLine, line) ? { state, says, line } : null
  if (typeof version !== 'string' || !isVersion(version)) return null
  if (state === 'failed') return isSaid(says) && orNull(isLine, line) && typeof again === 'boolean' ? { state, version, says, line, again } : null
  if (state !== 'running' || !Array.isArray(then) || then.length > STEPS.length || !then.every(isSaid)) return null
  const at = STEPS.find((one) => one === step)
  return at === undefined ? null : { state, version, step: at, then }
}
