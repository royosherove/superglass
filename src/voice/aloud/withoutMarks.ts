/**
 * A line without its marks of Markdown, as a check for secrets reads it once more: NEVER what is spoken. A value
 * may be written with marks inside it, or lie over a line break behind a quote mark, a list mark or a table bar;
 * the reader of the chat takes those marks away and the value is whole again, so a check reads the line without
 * them too. Taken out: a comment that closes on the line, a tag, an entity, a star, a tilde and a backslash
 * wherever they stand; the quote marks, a list mark and a table bar at the head of the line with the blanks
 * around them; a table bar at its end with the blanks around it. Nothing is read in the place of an entity.
 *
 * A line that begins an item of a list or a row of a table is no rest of the line above it. Read as the lower
 * line of a pair (`under`) it stays as it is, so that two items of a list are never read as one line.
 *
 * The line is a stranger's: each sign of it is read a fixed few times.
 */

const TAG = /<\/?[A-Za-z][^<>]*>/g
const ENTITY = /&(?:#[0-9]{1,7}|#[xX][0-9A-Fa-f]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/g
const INSIDE = /[*~\\]/g
/** Quote marks, a list mark of a dash, a plus or a number, and a table bar, each with its blanks: a star is gone before this is asked. */
const HEAD = /^[ \t]*(?:(?:>|\||[-+][ \t]|[0-9]{1,9}[.)][ \t])[ \t]*)+/
/** The head of a line that begins an item of a list or a row of a table, behind its quote marks. */
const BEGINS_ITEM = /^[ \t]*(?:>[ \t]*)*(?:[-+*][ \t]|[0-9]{1,9}[.)][ \t]|\|)/
const OPENS = '<!--'
const CLOSES = '-->'

const isBlank = (sign: string): boolean => sign === ' ' || sign === '\t'

/** The line without each comment that closes on it; one that never closes stays, and ends the walk. */
function withoutComments(line: string): string {
  let read = ''
  let from = 0
  for (let at = line.indexOf(OPENS); at >= 0; at = line.indexOf(OPENS, from)) {
    const end = line.indexOf(CLOSES, at + OPENS.length)
    if (end < 0) break
    read += line.slice(from, at)
    from = end + CLOSES.length
  }
  return from === 0 ? line : read + line.slice(from)
}

/** The line without a table bar at its end and the blanks around it; as it is where no bar ends it. */
function withoutBarAtEnd(line: string): string {
  let end = line.length
  while (end > 0 && isBlank(line[end - 1])) end--
  if (line[end - 1] !== '|') return line
  while (end > 0 && (isBlank(line[end - 1]) || line[end - 1] === '|')) end--
  return line.slice(0, end)
}

export function withoutMarks(line: string, under = false): string {
  if (under && BEGINS_ITEM.test(line)) return line
  return withoutBarAtEnd(withoutComments(line).replace(TAG, '').replace(ENTITY, '').replace(INSIDE, '').replace(HEAD, ''))
}

/** That copy without its underscores: an underscore is a mark of Markdown and a sign of many values, so a check reads both copies. */
export const withoutUnderscores = (unmarked: string): string => unmarked.replace(/_/g, '')
