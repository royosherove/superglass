import { NPM_PACKAGE } from '../../name.mjs'
import { isNewer } from './newer.ts'
import { readPress } from './press.ts'
import type { Press } from './press.ts'
import { readReleaseNews } from './releaseNews.ts'
import type { ReleaseNews } from './releaseNews.ts'

/**
 * What the page keeps of the answer of GET /api/update. A server says that a newer version is out, and the page
 * holds it to that: the version that the answer names must be newer than the version that the answer says runs,
 * as the page reckons it itself (`newer.ts`). The command is the page's own: it writes the three commands that
 * bring a copy to a version itself, from the name of the package and that version, and takes the command of an
 * answer only where it is one of them, letter for letter. Every other answer is no news. What is new in the
 * releases up to that version is read apart (`releaseNews.ts`): without it the newer version is news all the same.
 */

/** How npm laid a copy: for every folder of the computer, into one project, or fetched for one run. */
export type Way = 'global' | 'local' | 'npx'

/** A newer version is out: that version, the version that runs, the one command for this copy, which of the three commands it is, what is new, the newest release first, and how an update by a press stands, where the server says it. */
export interface News {
  latest: string
  version: string
  line: string
  way: Way
  whatsNew: readonly ReleaseNews[]
  press?: Press
}

/**
 * The commands that bring a copy to a version, by how npm laid the copy. The command line writes the same three
 * (`updateWay` of `cli/update/line.ts`); `cli/update/pageReads.test.ts` holds the two together.
 */
export const linesFor = (version: string): Record<Way, string> => ({
  global: `npm install -g ${NPM_PACKAGE}@${version}`,
  local: `npm install ${NPM_PACKAGE}@${version}`,
  npx: `npx ${NPM_PACKAGE}@${version} start`,
})

/** The news of an answer, or null: no answer, a state that is not `newer`, a version that is missing, not written as a version or not newer than the one that runs, or a command that is not one of the page's own for the newer version. */
export function readNews(answer: unknown): News | null {
  if (typeof answer !== 'object' || answer === null) return null
  const { state, latest, version, line, whatsNew, press: said } = answer as Record<string, unknown>
  if (state !== 'newer' || typeof latest !== 'string' || typeof version !== 'string' || !isNewer(latest, version)) return null
  const own = linesFor(latest)
  // Which of the three it is, is read from the command alone.
  const way = (Object.keys(own) as Way[]).find((one) => own[one] === line)
  if (way === undefined) return null
  const press = readPress(said)
  return { latest, version, line: own[way], way, whatsNew: readReleaseNews(whatsNew, { runs: version, latest }), ...(press && { press }) }
}

/** Whether an answer says that its server looks for a newer version and has not heard yet, as in the first minute after it started. */
export function notHeardYet(answer: unknown): boolean {
  if (typeof answer !== 'object' || answer === null) return false
  const { check, state } = answer as Record<string, unknown>
  return check === 'on' && state === 'unknown'
}
