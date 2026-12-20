import { sequenceDrawn } from '../../sequence/sequenceDrawn'
import { drawnOf } from '../read'
import type { Walked } from '../walk'
import { bytesOf } from './text'

/** The text of a Mermaid sequence diagram of these statements. */
export const sequenceDiagram = (statements: readonly string[], header = 'sequenceDiagram'): string => `${[header, ...statements].join('\n')}\n`

/** A message from one participant to another, by one of the arrows. */
export const message = (from: string, to: string, words = 'go', arrow = '->>'): string => `${from}${arrow}${to}: ${words}`

/** A block of statements under its head, closed by its `end`. */
export const block = (head: string, statements: readonly string[]): string[] => [head, ...statements, 'end']

/** What the Mermaid reader makes of the text of a sequence diagram as far as its drawing: the drawing with the count of each kind that it leaves out, or why it is not opened. */
export function sequenceWalked(text: string): Walked {
  const out = drawnOf(bytesOf(text))
  if ('sankey' in out) throw new Error('read as a Sankey')
  if (!('sequence' in out)) return out
  const made = sequenceDrawn(out.sequence, out.tally)
  return 'refused' in made ? made : { drawn: made.drawn, tally: out.tally }
}
