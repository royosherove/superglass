import { currentDoc } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { isStickyNote } from '../../model/noteDoc'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import type { DialogId } from '../../store/uiStore'
import { EDIT_HINT, EDIT_KEYWORDS, EDIT_TITLE, SELECT_ONE_NOTE } from './noteDocWords'

/**
 * The command of a sticky note's dialog (./NoteDocDialog.tsx): the note as Markdown in a field, with how it reads
 * beside it. In both interfaces. A double click on a sticky note runs it, and so does its row of the note's
 * right-click menu; the note's words are typed in place by the rename, as before.
 */

export const NOTE_EDIT = 'note.edit'
export const NOTE_DOC = 'noteDoc' satisfies DialogId

/** The one selected shape where it is a sticky note and nothing else is selected; null otherwise. */
export function noteInHand(): ID | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length !== 1 || edgeIds.length > 0) return null
  const node = currentDoc().nodes[nodeIds[0]]
  return node !== undefined && isStickyNote(node) ? node.id : null
}

export function noteDocCommands(): CommandDef[] {
  return [
    {
      id: NOTE_EDIT,
      title: EDIT_TITLE,
      group: 'Edit',
      keywords: EDIT_KEYWORDS,
      run: () => useUI.getState().openDialog(NOTE_DOC),
      enabled: () => noteInHand() !== null,
      meta: { hint: EDIT_HINT, unavailable: SELECT_ONE_NOTE },
    },
  ]
}
