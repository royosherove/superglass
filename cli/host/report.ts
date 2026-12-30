import type { Check, Report, Status } from './checks'
import { doctorWords } from './words'

/**
 * `doctor`'s report as the lines a person reads: one line a thing, each beginning `ok`, `no` or `?`, and
 * last, after an empty line, who can reach the app. What only a server tells is one line where none answers.
 * (`--json` prints the `Report` itself, with each of those things by its id.)
 */

const MARK: Record<Status, string> = { ok: 'ok   ', no: 'no   ', '?': '?    ' }

const ONLY_A_SERVER_TELLS: ReadonlySet<string> = new Set(['page', 'workspace', 'writable', 'tools', 'agent'])

function told({ running, checks }: Report): Check[] {
  if (running) return checks
  const first = checks.find((check) => ONLY_A_SERVER_TELLS.has(check.id))
  return checks.filter((check) => check === first || !ONLY_A_SERVER_TELLS.has(check.id)).map((check) => (check === first ? { ...check, says: doctorWords.untilAServer } : check))
}

export function reportText(report: Report): string {
  return [...told(report).map((check) => `${MARK[check.status]}${check.says}`), '', report.reach].join('\n')
}
