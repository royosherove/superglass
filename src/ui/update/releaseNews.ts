import { isAfter, isNewer, isVersion } from './newer.ts'

/**
 * What is new in the releases that this copy does not have yet, as the page reads it from the answer of its own
 * server. The server read it strictly, and the page holds it to the same form again: a list of up to
 * `MOST_RELEASES`, the newest first and none twice, each with a version and 1 to `MOST_LINES` lines of plain
 * text. Where one thing has another form there is no list. The bounds are those of `cli/update/whatsNew.ts`,
 * since the page imports nothing of the command line; `cli/update/pageReads.test.ts` holds the two together.
 */

export const MOST_RELEASES = 5
export const MOST_LINES = 6
export const MOST_LETTERS = 160

/** One release and what is new in it. */
export interface ReleaseNews {
  version: string
  lines: readonly string[]
}

/** Control letters, marks that are not seen (the marks of direction among them), halves of letters, letters of private use, numbers that no letter has yet, the blank of braille, separators of lines, and every blank but the plain one. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/u

/** A text that can be shown as it is: something is written in it, every letter of it is seen, and it has no more than the most. */
export function isShown(said: unknown, most: number): said is string {
  return typeof said === 'string' && said.length > 0 && said.length <= most && said === said.trim() && !UNSEEN.test(said)
}
const isLine = (said: unknown): said is string => isShown(said, MOST_LETTERS)

function isRelease(said: unknown): said is ReleaseNews {
  if (typeof said !== 'object' || said === null) return false
  const { version, lines } = said as Record<string, unknown>
  return typeof version === 'string' && Array.isArray(lines) && lines.length > 0 && lines.length <= MOST_LINES && lines.every(isLine)
}

/** The releases of an answer that are newer than the version that runs and not newer than the latest. */
export function readReleaseNews(said: unknown, { runs, latest }: { runs: string; latest: string }): ReleaseNews[] {
  if (!Array.isArray(said) || said.length > MOST_RELEASES || !said.every(isRelease)) return []
  if (!said.every(({ version }, at) => isVersion(version) && (at === 0 || isAfter(said[at - 1].version, version)))) return []
  return said.filter(({ version }) => isNewer(version, runs) && !isAfter(version, latest)).map(({ version, lines }) => ({ version, lines: [...lines] }))
}

/** The most lines that stand in the card before a press. */
export const AT_FIRST = 3

/** What stands in the card before a press: the first lines of the newest release; and how many lines more there are. */
export function atFirst(news: readonly ReleaseNews[]): { shown: ReleaseNews[]; more: number } {
  const shown = news.slice(0, 1).map(({ version, lines }) => ({ version, lines: lines.slice(0, AT_FIRST) }))
  const count = (releases: readonly ReleaseNews[]): number => releases.reduce((sum, { lines }) => sum + lines.length, 0)
  return { shown, more: count(news) - count(shown) }
}
