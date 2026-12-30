import type { Ended } from './programRun'

/**
 * Why npm did not do what it was asked, in one sentence of the app's own. Of what npm wrote, only its error
 * code is read: a word of capitals. No other text of npm or of a registry is said.
 */

/** The line in which npm names its error, in today's form and in the one before it: one word of capitals, most often with an E before it. */
const CODE = /^npm (?:error|ERR!) code ([A-Z][A-Z0-9_]{2,40})\s*$/m

const NO_WAY = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ERR_SOCKET_TIMEOUT', 'ENOTCACHED']
const NOT_THERE = ['E404', 'ETARGET', 'ENOVERSIONS']
const NOT_ALLOWED = ['EACCES', 'EPERM', 'EROFS']
/** What came differs from what was described, or cannot be unpacked. */
const DAMAGED = /^(EINTEGRITY$|Z_|TAR_)/

const codeOf = (tail: string): string | undefined => CODE.exec(tail)?.[1]

/** Whether npm says that it did not reach the registry. */
export const notReached = ({ by, tail }: Ended): boolean => by === 'itself' && NO_WAY.includes(codeOf(tail) ?? '')

export function npmSaid({ by, code, tail }: Ended, host: string, minutes: number): string {
  if (by === 'called-off') return 'It was stopped.'
  if (by === 'time') return `npm was not done after ${minutes} minutes and was ended.`
  if (by === 'not-started') return 'npm could not be started.'
  const named = codeOf(tail)
  if (named === undefined) return code === null ? 'npm was ended by the system.' : `npm ended with the exit code ${code} and named no error.`
  const why = named === 'ENOSPC' ? 'the disk is full' : NO_WAY.includes(named) ? `${host} was not reached` : NOT_THERE.includes(named) ? `${host} does not have it` : NOT_ALLOWED.includes(named) ? 'it may not write where it had to' : DAMAGED.test(named) ? `what came is not what ${host} describes` : undefined
  return why === undefined ? `npm ended with the error ${named}.` : `npm did not finish: ${why} (${named}).`
}
