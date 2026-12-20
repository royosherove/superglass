import type { ShapeKind } from '../../model/types'
import { afterBlanks, afterColour, termAt, wordAt, type Term } from './link'

/** The word that a line that declares a state begins with. */
export const STATE_WORD = 'state'

/** What a state is by its mark in double angle brackets. A fork and a join are a plain box: the app has no bar. */
type Marked = { kind: ShapeKind; other?: true }

const STATE_MARKS: ReadonlyMap<string, Marked> = new Map<string, Marked>([
  ['choice', { kind: 'diamond' }],
  ['fork', { kind: 'box', other: true }],
  ['join', { kind: 'box', other: true }],
])

/** What a line that declares a state says. */
export interface StateSaid {
  /** The names that a later line may find the state by. */
  keys: string[]
  /** The name that the state shows. */
  name: string
  /** What the state is where its mark is one of the table: it then shows no words. */
  marked?: Marked
  /** Whether a colour stands on the line, or a mark that is none of the table: neither is carried. */
  styled: boolean
  /** The words after the colon: a line of the description of the state. */
  description?: string
  /** Whether the line ends with the brace that opens the state. */
  opens: boolean
  /** Whether something else stands on the line: it is not read. */
  unread: boolean
}

/** A name of a state as it is written: a bare word or words in quotes. Null where something else stands at `at`. */
function nameAt(line: string, at: number): Term | null {
  const term = termAt(line, at)
  return term !== null && !('marker' in term) && (term.form === 'bare' || term.form === 'quoted') ? term : null
}

/**
 * What a line that begins with the word state says, read once from the left: the name, `as` with a second name
 * either way round, marks and colours, and then the words of a description after a colon or the brace that opens
 * the state. Null where no name follows the word.
 */
export function stateSaid(line: string): StateSaid | null {
  const first = nameAt(line, afterBlanks(line, STATE_WORD.length))
  if (first === null) return null
  let at = afterBlanks(line, first.next)
  let second: Term | null = null
  if (wordAt(line, at, 'as')) {
    second = nameAt(line, afterBlanks(line, at + 2))
    if (second === null) return null
    at = afterBlanks(line, second.next)
  }
  const said: StateSaid = {
    keys: second === null ? [first.name] : [first.name, second.name],
    name: second !== null && second.form === 'quoted' && first.form !== 'quoted' ? second.name : first.name,
    styled: false,
    opens: false,
    unread: false,
  }
  for (;;) {
    const close = line.startsWith('<<', at) ? line.indexOf('>>', at + 2) : -1
    if (close >= 0) {
      const marked = STATE_MARKS.get(line.slice(at + 2, close).trim().toLowerCase())
      if (marked === undefined) said.styled = true
      else said.marked = marked
      at = close + 2
    } else if (line[at] === '#') {
      at = afterColour(line, at)
      said.styled = true
    } else break
    at = afterBlanks(line, at)
  }
  if (line[at] === ':') said.description = line.slice(at + 1)
  else {
    said.opens = line.endsWith('{') && at < line.length
    said.unread = line.slice(at, said.opens ? -1 : undefined).trim() !== ''
  }
  return said
}
