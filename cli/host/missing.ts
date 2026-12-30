import type { Check, Report } from './checks'
import { reportText } from './report'

/**
 * What `start` prints of `doctor`'s report: only the lines a person must act on or cannot know, then who can
 * reach the app. A line `ok` says the usual state: `doctor` prints those. The line about pictures is printed
 * where they cannot be taken, with what adds them, so that it is known before the first one is asked for; where
 * that is not known, `doctor` says so. One agent is enough, so an agent's line is printed only while none is
 * installed and signed in, and then the first agent's alone.
 */

const isAgent = (check: Check): boolean => check.id.startsWith('agent:')

function said(checks: readonly Check[]): Check[] {
  const agents = checks.filter(isAgent)
  const oneIsReady = agents.some((agent) => agent.status === 'ok')
  return checks.filter((check) => check.status !== 'ok' && (check.id !== 'pictures' || check.status === 'no') && (!isAgent(check) || (!oneIsReady && check === agents[0])))
}

/** With nothing to say it is the last line alone, so that one empty line stands above it and not two. */
export function missingText(report: Report): string {
  const lines = said(report.checks)
  return lines.length === 0 ? report.reach : reportText({ ...report, checks: lines })
}
