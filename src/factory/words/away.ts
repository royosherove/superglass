/**
 * Where something is when it is not on the stage (ai-factory-toc.md, T2.4): the one
 * writer of these words. A tie of what work waits for whose other end cannot be seen says them on its stub and
 * in its card, in the words Observe's dock has for a row that is not on the stage.
 */

/** A layer that is hidden, by its name; a shape left out by "show only"; inside a shape, by that shape's name; the main diagram, seen from inside a shape. */
export type Away = { layer: string } | { leftOut: true } | { inside: string } | { main: true }

/** "On the hidden layer Computers", "Left out by show only", "Inside Coding agent", "In the main diagram". */
export function awayWords(where: Away): string {
  if ('layer' in where) return `On the hidden layer ${where.layer}`
  if ('leftOut' in where) return 'Left out by show only'
  if ('inside' in where) return `Inside ${where.inside}`
  return 'In the main diagram'
}
