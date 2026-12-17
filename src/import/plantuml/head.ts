import { closesComment, isComment, opensComment } from './lines'

const LINE_FEED = 10
const CARRIAGE_RETURN = 13

/** Where the line that begins at `at` ends: at a line feed, at a carriage return, or at the end of the text. */
function lineEnd(text: string, at: number): number {
  let end = at
  while (end < text.length && text.charCodeAt(end) !== LINE_FEED && text.charCodeAt(end) !== CARRIAGE_RETURN) end++
  return end
}

/**
 * Whether a text begins as a PlantUML file does: after blank lines and comments, its first line begins a block
 * (`@start…`). One walk from the first line, sign by sign, that asks no pattern and ends at the first line that
 * says something; a comment that never closes tells nothing.
 */
export function head(text: string): boolean {
  let inComment = false
  for (let at = 0; at < text.length; at = lineEnd(text, at) + 1) {
    const line = text.slice(at, lineEnd(text, at)).trim()
    if (inComment) inComment = !closesComment(line)
    else if (opensComment(line)) inComment = true
    else if (line !== '' && !isComment(line) && !line.startsWith("/'")) return line.startsWith('@start')
  }
  return false
}
