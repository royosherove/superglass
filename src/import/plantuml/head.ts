import { closesComment, isComment, linesOf, opensComment } from './lines'

/**
 * Whether a text begins as a PlantUML file does: after blank lines and comments, its first line begins a block
 * (`@start…`). One walk from the first line; a comment that never closes tells nothing.
 */
export function head(text: string): boolean {
  let inComment = false
  for (const written of linesOf(text)) {
    const line = written.trim()
    if (inComment) inComment = !closesComment(line)
    else if (opensComment(line)) inComment = true
    else if (line !== '' && !isComment(line) && !line.startsWith("/'")) return line.startsWith('@start')
  }
  return false
}
