import type { Report, Status } from './checks'

/**
 * `doctor`'s report as the lines a person reads: one line a thing, each beginning `ok`, `no` or `?`, and
 * last, after an empty line, who can reach the app. (`--json` prints the `Report` itself.)
 */

const MARK: Record<Status, string> = { ok: 'ok   ', no: 'no   ', '?': '?    ' }

export function reportText(report: Report): string {
  return [...report.checks.map((check) => `${MARK[check.status]}${check.says}`), '', report.reach].join('\n')
}
