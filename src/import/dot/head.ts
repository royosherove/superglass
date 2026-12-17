import { bareEnd, nameEnd, pastBlanks } from './signs'

/** How a graph of a DOT text begins, and where its statements begin. */
export interface GraphHead {
  /** A second edge between the same two nodes is the first one again. */
  strict: boolean
  /** A `digraph`: its edges have a direction. */
  directed: boolean
  /** The place where its name begins, or its opening brace where it has none. */
  name: number
  /** The place after the opening brace. */
  body: number
}

/** The longest of the words that a graph begins with. */
const LONGEST = 'digraph'.length

/** The bare word between two places in lower case; nothing where it is longer than any word that a graph begins with. */
const wordOf = (text: string, from: number, to: number): string => (to - from > LONGEST ? '' : text.slice(from, to).toLowerCase())

/**
 * The head of the graph that begins at `from`: after blanks and comments `strict` or not, then `graph` or
 * `digraph` in any letter case, one name or none, then an opening brace. Null where the text does not go so.
 */
export function graphHead(text: string, from = 0): GraphHead | null {
  let at = pastBlanks(text, from)
  if (at < 0) return null
  let to = bareEnd(text, at)
  let word = wordOf(text, at, to)
  const strict = word === 'strict'
  if (strict) {
    at = pastBlanks(text, to)
    if (at < 0) return null
    to = bareEnd(text, at)
    word = wordOf(text, at, to)
  }
  if (word !== 'graph' && word !== 'digraph') return null
  at = pastBlanks(text, to)
  if (at < 0) return null
  const name = at
  const named = nameEnd(text, name)
  if (named < 0) return null
  at = pastBlanks(text, named)
  return text[at] === '{' ? { strict, directed: word === 'digraph', name, body: at + 1 } : null
}

/** Whether the first bytes of a file, as text, begin a DOT graph for sure. */
export const head = (text: string): boolean => graphHead(text) !== null
