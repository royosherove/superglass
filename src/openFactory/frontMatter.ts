/**
 * A file that begins with its settings between two lines of three dashes and goes on as a text: worker.md,
 * automation.md and scorer.md of a factory folder (Open Factory Spec). The settings are YAML; the text after
 * them is a prompt or a rubric and is never read as anything.
 */
export interface FrontMatter {
  /** The lines between the two fences, as they stand. Its first line is the file's second. */
  settings: string
  /** Everything after the closing fence's line, as it stands. */
  body: string
}

/** Why a file has no settings: it does not begin with a fence, or no second fence closes them. */
export type NoFrontMatter = 'noOpeningFence' | 'noClosingFence'

const LINE_END = /\r\n|\r|\n/g
/** A fence: three dashes, then YAML's own blanks (spaces and tabs) and nothing else. */
const FENCE = /^---[ \t]*$/

/** The settings and the text of such a file. A byte order mark before the first fence is passed over. */
export function splitFrontMatter(text: string): FrontMatter | NoFrontMatter {
  const ends = new RegExp(LINE_END)
  let from = text.startsWith('\ufeff') ? 1 : 0
  let settingsFrom: number | undefined
  for (;;) {
    ends.lastIndex = from
    const end = ends.exec(text)
    const isFence = FENCE.test(text.slice(from, end === null ? text.length : end.index))
    const next = end === null ? text.length : end.index + end[0].length
    if (settingsFrom === undefined) {
      if (!isFence) return 'noOpeningFence'
      settingsFrom = next
    } else if (isFence) return { settings: text.slice(settingsFrom, from), body: text.slice(next) }
    if (end === null) return 'noClosingFence'
    from = next
  }
}
