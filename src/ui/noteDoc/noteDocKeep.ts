import { isStickyNote } from '../../model/noteDoc'
import { holdsAMark } from '../../model/noteDocMarks'
import type { ID } from '../../model/types'
import { commitLabel } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'

/**
 * Keeps what the dialog of a sticky note holds, as one step of Undo: the text, as the field in place keeps it
 * (`commitLabel`), and the note's word. The note reads as Markdown from then on where the kept text holds a mark
 * and as plain words where it holds none. `pressedDone`: the word is settled also where the text is as it began,
 * since the look showed how that text reads; any other way out with nothing typed writes nothing.
 */
export function keepNote(id: ID, text: string, began: string, pressedDone: boolean): void {
  const typed = text !== began
  if (!typed && !pressedDone) return
  const kept = typed ? commitLabel({ type: 'node', id }, text) : 'unchanged'
  const note = useDoc.getState().doc.nodes[id]
  if (note === undefined || !isStickyNote(note)) return
  const reads = holdsAMark(note.label)
  if (reads === (note.labelAs === 'markdown')) return
  // The word goes into the step that kept the text; where no text was kept it is a step of its own.
  useDoc.getState().apply(
    (draft) => {
      if (reads) draft.nodes[id].labelAs = 'markdown'
      else delete draft.nodes[id].labelAs
    },
    { history: kept !== 'changed' },
  )
}
