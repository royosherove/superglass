import { isStickyNote } from '../../model/noteDoc'
import { holdsAMark } from '../../model/noteDocMarks'
import type { ID } from '../../model/types'
import { commitLabel } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import { picturesKept } from './noteDocHand'

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((picture, place) => picture === b[place])

/**
 * Keeps what the dialog of a sticky note holds, as one step of Undo: the text, as the field in place keeps it
 * (`commitLabel`), the note's word and its pictures. The note reads as Markdown from then on where the kept text
 * holds a mark and as plain words where it holds none. Of the pictures in the dialog's `hand` it keeps those
 * that a line of the kept text names (./noteDocHand.ts); a note of plain words keeps none. `pressedDone`: the
 * word and the pictures are settled also where the text is as it began, since the look showed how that text
 * reads; any other way out with nothing typed writes nothing.
 */
export function keepNote(id: ID, text: string, began: string, pressedDone: boolean, hand: readonly string[]): void {
  const typed = text !== began
  if (!typed && !pressedDone) return
  const kept = typed ? commitLabel({ type: 'node', id }, text) : 'unchanged'
  const note = useDoc.getState().doc.nodes[id]
  if (note === undefined || !isStickyNote(note)) return
  const reads = holdsAMark(note.label, hand)
  const pictures = reads ? picturesKept(note.label, hand) : []
  if (reads === (note.labelAs === 'markdown') && sameList(pictures, note.pictures ?? [])) return
  // The word and the pictures go into the step that kept the text; where no text was kept they are a step of their own.
  useDoc.getState().apply(
    (draft) => {
      const kept = draft.nodes[id]
      if (reads) kept.labelAs = 'markdown'
      else delete kept.labelAs
      if (pictures.length > 0) kept.pictures = pictures
      else delete kept.pictures
    },
    { history: kept !== 'changed' },
  )
}
