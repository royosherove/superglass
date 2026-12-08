import { partsText, todayText } from './page'
import type { CasePage } from './page'

/**
 * The business case as PLAIN LINES (never Markdown: a person's "#" and "|" are words): what "Copy as text"
 * gives, and what the design document lays as its section of the business case through its own writers. Pure.
 */
export function caseText(page: CasePage): string[] {
  const rows = page.rows.map((row) => {
    const sides = `${row.name}: ${page.today.head.toLowerCase()} ${todayText(row)}; ${page.factory.head.toLowerCase()} ${partsText(row.factory)} (${page.factory.from})`
    return row.change === null ? `${sides}.` : `${sides}: ${row.change}.`
  })
  return [page.title, page.stamp, page.about, '', ...rows, '', page.restsOn, ...page.lines.map((line) => `- ${line}`), '', page.foot]
}
