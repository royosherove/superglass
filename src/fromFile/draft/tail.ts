import type { FileType } from '../../files/kinds'
import type { Cut } from '../bounds'
import { NOT_KEPT, noteLines, noteOp, USUAL_FIGURES } from '../note'

/**
 * THE TAIL of a drawing made from a file: the operations the agent's one batch ends with, handed to it to the
 * letter but for the words in braces. They are today's operations: the file itself as a shape where its card is in hand
 * (so the drawing keeps what it was made from), the note a room reads, the arranging, and the mark that keeps a drawing with
 * nobody's figures from running by itself.
 */

/** What the store says of a file: enough for a shape to name it. */
export interface Card {
  hash: string
  bytes: number
  type: FileType
  name: string
}

/** What was handed to the agent: the file's name, its card where the store has it, how its text was cut, and whether it seemed to hold a secret and was sent all the same. */
export interface Handed {
  name: string
  card: Card | null
  cut: Cut | null
  sentAnyway: boolean
}

/** How "Left out" begins for a kind of file the guide has no paragraph for. */
export const NO_GUIDE_YET = 'no guide for this kind of file yet'

/** A card with what a shape needs of it and nothing more. */
export const cardOf = ({ hash, bytes, type, name }: Card): Card => ({ hash, bytes, type, name })

/** Whether the drawing keeps the file as a shape: with its card in hand, and never a file that was sent anyway. */
const isKept = ({ card, sentAnyway }: Handed): boolean => card !== null && !sentAnyway

/** The note's lines: the ones every such note has (`noteLines`), then the app's line on whose figures the shapes carry, and the line that the file is not kept wherever the drawing has no shape of it. */
function linesOf(handed: Handed): string[] {
  return [...noteLines(handed.name, handed.cut), USUAL_FIGURES, ...(isKept(handed) ? [] : [NOT_KEPT])]
}

export function tailOps(handed: Handed): object[] {
  return [
    ...(isKept(handed) ? [{ op: 'addShape', kind: 'image', label: handed.name, file: handed.card }] : []),
    noteOp(linesOf(handed)),
    { op: 'layout' },
    { op: 'setFactory', picture: true },
  ]
}
