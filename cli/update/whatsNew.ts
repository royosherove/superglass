import { newerThan, order, readVersion, writeVersion } from './version.ts'
import type { Version } from './version.ts'

/**
 * What is new in a release, in a few lines of plain text: how the lines are written in `docs/whats-new.md`, and
 * how they are read again from the answer of the registry.
 *
 * - The workflow that publishes a release lays the lines of the last releases into the field `whatsNew` of the
 *   package.json that it packs (`whatsNewField`), and the registry hands that field out with the latest version.
 * - The field is read strictly (`readWhatsNew`): where one thing of it has another form, all of it is as if it
 *   were not there.
 * - A line is plain text. Nothing here reads markup, and no line is an address to open.
 *
 * It reads no file and asks nobody. Node runs it as it is, so its imports name the files with their endings.
 */

/** The most releases that the field holds. */
export const MOST_RELEASES = 5
/** The most lines that one release has. */
export const MOST_LINES = 6
/** The most letters that one line has, as JavaScript counts them. */
export const MOST_LETTERS = 160

/** One release and what is new in it. */
export interface ReleaseNews {
  version: string
  lines: string[]
}

/**
 * What no line holds: control letters, marks that are not seen (the marks of direction among them), halves of
 * letters, letters of private use, numbers that no letter has yet, the blank of braille, the two separators of
 * lines, and every blank but the plain one.
 */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/u

/** Whether a line is one: a text of 1 to `MOST_LETTERS` letters that are all seen, with no blank at its ends. */
function isLine(said: unknown): said is string {
  return typeof said === 'string' && said.length > 0 && said.length <= MOST_LETTERS && said === said.trim() && !UNSEEN.test(said)
}

/**
 * The releases of a field `whatsNew`, or none: a list of 1 to `MOST_RELEASES`, the newest first and none twice,
 * each with a version and 1 to `MOST_LINES` lines of its own. No other key of it is handed on.
 */
export function readWhatsNew(said: unknown): ReleaseNews[] {
  if (!Array.isArray(said) || said.length > MOST_RELEASES) return []
  const releases: ReleaseNews[] = []
  let above: Version | null = null
  for (const one of said as unknown[]) {
    if (typeof one !== 'object' || one === null || !Object.hasOwn(one, 'version') || !Object.hasOwn(one, 'lines')) return []
    const { version: named, lines } = one as { version: unknown; lines: unknown }
    const version = readVersion(named)
    if (version === null || (above !== null && order(version, above) >= 0)) return []
    if (!Array.isArray(lines) || lines.length === 0 || lines.length > MOST_LINES || !lines.every(isLine)) return []
    releases.push({ version: writeVersion(version), lines: [...lines] })
    above = version
  }
  return releases
}

/** Those of the releases that a copy does not have yet: newer than the version that is installed, and not newer than the latest. */
export function newsBetween(releases: readonly ReleaseNews[], { installed, latest }: { installed: string; latest: string }): ReleaseNews[] {
  const last = readVersion(latest)
  if (last === null) return []
  return releases.filter(({ version }) => newerThan({ installed, latest: version }) === 'newer' && order(readVersion(version)!, last) <= 0)
}

/** The first line of the page. */
const TITLE = "# What's new"
/** Signs of markup: a line is shown as it is written, so it holds none. */
const MARKUP = /[`*<>[\]|\\]/

/**
 * The releases of the page `docs/whats-new.md`, the newest first, and a sentence for each thing of it that has
 * another form: the title, then for each release a heading `## <version>` and 1 to `MOST_LINES` lines that
 * begin with `- `. A line stands on one line of the page.
 */
export function readNewsPage(page: string): { releases: ReleaseNews[]; wrong: string[] } {
  const releases: ReleaseNews[] = []
  const wrong: string[] = []
  const [title, ...rest] = page.split('\n')
  if (title !== TITLE) wrong.push(`Line 1: the page begins with "${TITLE}".`)
  for (const [at, text] of rest.entries()) {
    const where = `Line ${at + 2}`
    const release = releases.at(-1)
    if (text === '') continue
    if (text.startsWith('## ')) {
      const version = readVersion(text.slice(3))
      if (version === null) wrong.push(`${where}: a heading is "## " and a version.`)
      else if (release !== undefined && order(version, readVersion(release.version)!) >= 0) wrong.push(`${where}: the newest release stands first, and each stands once.`)
      if (version !== null) releases.push({ version: writeVersion(version), lines: [] })
    } else if (!text.startsWith('- ')) wrong.push(`${where}: under a heading stand lines that begin with "- ", each on one line of the page.`)
    else if (release === undefined) wrong.push(`${where}: a line stands under the heading of its release.`)
    else {
      const line = text.slice(2)
      if (line.length > MOST_LETTERS) wrong.push(`${where}: ${line.length} letters, and a line has ${MOST_LETTERS} at the most.`)
      else if (!isLine(line)) wrong.push(`${where}: a letter that is not seen, or a blank at an end.`)
      else if (MARKUP.test(line)) wrong.push(`${where}: a sign of markup. A line is shown as it is written.`)
      release.lines.push(line)
    }
  }
  for (const { version, lines } of releases) if (lines.length === 0 || lines.length > MOST_LINES) wrong.push(`${version} has ${lines.length} lines: a release has 1 to ${MOST_LINES}.`)
  return { releases, wrong }
}

/**
 * The field for the package.json of a release: the last releases of the page, that one and those before it. With
 * a sentence where the page has another form or is not there (null), which leaves the field empty, or has no line
 * for the release.
 */
export function whatsNewField(page: string | null, version: string): { whatsNew: ReleaseNews[]; says: string[] } {
  if (page === null) return { whatsNew: [], says: ['The page is not there: nobody is told what is new in this release.'] }
  const { releases, wrong } = readNewsPage(page)
  if (wrong.length > 0) return { whatsNew: [], says: wrong }
  const own = readVersion(version)
  const whatsNew = releases.filter((release) => own !== null && order(readVersion(release.version)!, own) <= 0).slice(0, MOST_RELEASES)
  return { whatsNew, says: own !== null && whatsNew[0]?.version === writeVersion(own) ? [] : [`There is no heading for ${own === null ? JSON.stringify(version) : version}: nobody is told what is new in it.`] }
}
