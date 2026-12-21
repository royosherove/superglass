import { isStickyNote } from '../../model/noteDoc'
import type { ArchDocument, ID } from '../../model/types'

/**
 * What the dialog of a sticky note asks of the drawing while it is open (./NoteDocBody.tsx). An operation or a
 * second window may write the note under an open dialog: a press that would write asks first whether the note
 * still holds what the dialog last showed of it, so that a person's words are never laid over words they have
 * not seen. Its place, its size and its colour are not what the dialog shows: a change of those is nobody's write.
 */

/** What the dialog shows and writes of a note: its label to the letter, whether it reads as Markdown, and its pictures. */
export interface NoteHeld {
  label: string
  reads: boolean
  pictures: readonly string[]
}

/** A note at a moment: what it holds; `gone` where it is out of the drawing, `turned` where it is no sticky note any more. */
export type NoteThere = NoteHeld | 'gone' | 'turned'

export const samePictures = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((picture, place) => picture === b[place])

/** What this note is in the drawing now. */
export function noteThereNow(doc: ArchDocument, id: ID): NoteThere {
  if (!Object.hasOwn(doc.nodes, id)) return 'gone'
  const note = doc.nodes[id]
  if (!isStickyNote(note)) return 'turned'
  return { label: note.label, reads: note.labelAs === 'markdown', pictures: note.pictures ?? [] }
}

/** True where the note is what it was: gone or turned both times, or the same label, the same word and the same pictures. */
export function holdsTheSame(was: NoteThere, now: NoteThere): boolean {
  if (typeof was === 'string' || typeof now === 'string') return was === now
  return was.label === now.label && was.reads === now.reads && samePictures(was.pictures, now.pictures)
}
