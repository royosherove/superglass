import type { ArchDocument } from '../model/types'
import type { Cut } from './bounds'
import { cutSays } from './words'

/**
 * THE ONE PLACE OF THE NOTE'S FORM: the note on the stage of a drawing made from a file. The agent fills the
 * words in braces; the other lines are the app's own and are read back to the letter.
 */

export const LEFT_OUT = 'Left out: '
export const COULD_NOT_TELL = 'Could not tell: '

/** The note's line the app writes itself: a concept brings usual figures of its own, and they are nobody's. */
export const USUAL_FIGURES = "Every time and rate on this drawing is the catalogue's usual figure, not this company's."

/** The note's line, and the count's, where the file is not in the drawing: one that seemed to hold a secret is never kept. */
export const NOT_KEPT = 'The file itself is not kept in this drawing.'
export const drawnFrom = (file: string): string => `Drawn from ${file}.`

/** The note's lines as the agent is handed them. */
export function noteLines(file: string, cut: Cut | null): string[] {
  return [
    '{your one sentence}',
    drawnFrom(file),
    ...(cut ? [cutSays(cut)] : []),
    `${LEFT_OUT}{what the file holds that you did not draw, or "nothing"}`,
    `${COULD_NOT_TELL}{what the file does not say and a factory needs: how long a step takes, what it costs, who approves; or "nothing"}`,
  ]
}

/** The note's room and its letters: a room reads it in 3D too, where it lies on the ground at a slant, so its words are twice a sticky note's and it has room for eleven lines of them. */
const NOTE_LOOK = { size: { width: 800, depth: 440 }, style: { fontSize: 32 } } as const

/** The operation that lays the note: a sticky note, its lines one under the other. */
export function noteOp(lines: readonly string[]): { op: 'addShape'; kind: 'note'; label: string } & typeof NOTE_LOOK {
  return { op: 'addShape', kind: 'note', label: lines.join('\n'), ...NOTE_LOOK }
}

/** What a drawing's note says. */
export interface NoteRead {
  /** The agent's one sentence: the first line that is none of the app's. Empty where there is none. */
  sentence: string
  /** What stands after "Left out: " and "Could not tell: ", every such line of the note, joined by "; "; null where the line is not there. */
  leftOut: string | null
  couldNotTell: string | null
  /** Which of the app's own lines stand to the letter. */
  own: { drawnFrom: boolean; cut: string | null }
}

/** A figure as `cutSays` writes one ("59,970", and "412:" before the bytes), read back; no number where it is none. */
const figureOf = (word: string | undefined): number => Number((word ?? '').split(',').join('').split(':').join('') || NaN)

const isCount = (figure: number | null): boolean => figure === null || (Number.isSafeInteger(figure) && figure >= 0)

/**
 * Whether a line is the one sentence of a cut text TO THE LETTER: its figures are read where that sentence has
 * them, and the sentence said again of them must be the line. A note's lines are an agent's or a person's: how
 * one begins does not make it the app's, and no pattern is asked of it.
 */
function saysCut(line: string): boolean {
  const words = line.split(' ')
  const cuts: Cut[] = [
    { line: figureOf(words[4]), read: figureOf(words[5]), of: figureOf(words[7]) },
    { line: null, read: figureOf(words[3]), of: figureOf(words[5]) },
  ]
  return cuts.some((cut) => Object.values(cut).every(isCount) && cutSays(cut) === line)
}

/** A note's lines without the white space around them, the empty ones left out. */
const linesOf = (label: string): string[] => label.split('\n').map((line) => line.trim()).filter((line) => line !== '')

/**
 * The note of the drawing made from `file`, read; null where no note names the file. Of several notes that name
 * it, the one read is the last that holds the app's line `drawnFrom(file)` to the letter (the tail lays its note
 * last), and the last of all where none holds it. A line is the app's own only TO THE LETTER: an agent's
 * sentence that names the file, or that begins as a line of the app's does, stays the agent's.
 */
export function readNote(doc: Pick<ArchDocument, 'nodes'>, file: string): NoteRead | null {
  const named = drawnFrom(file)
  const notes = Object.values(doc.nodes).flatMap((node) => (node.kind === 'note' && node.label.includes(file) ? [linesOf(node.label)] : []))
  const lines = notes.findLast((note) => note.includes(named)) ?? notes.at(-1)
  if (!lines) return null
  const after = (head: string): string | null => {
    const said = lines.flatMap((line) => (line.startsWith(head) ? [line.slice(head.length).trim()] : []))
    return said.length > 0 ? said.join('; ') : null
  }
  const cut = lines.find(saysCut) ?? null
  const isOwn = (line: string): boolean => [named, cut, USUAL_FIGURES, NOT_KEPT].includes(line) || line.startsWith(LEFT_OUT) || line.startsWith(COULD_NOT_TELL)
  return { sentence: lines.find((line) => !isOwn(line)) ?? '', leftOut: after(LEFT_OUT), couldNotTell: after(COULD_NOT_TELL), own: { drawnFrom: lines.includes(named), cut } }
}
