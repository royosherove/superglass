import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { formatToSave, saveDocument } from './save'
import { KEYWORDS, OPEN_HINT, OPEN_TITLE, SAVE_TITLE, saveHint } from './words'

/**
 * The two commands of the design document (src/api/document), in both interfaces, with no chord: ONE PRESS
 * saves the file; the other opens the dialog where its three typed things and its sections are chosen.
 */

export const DOCUMENT_SAVE = 'deliver.document.save'
export const DOCUMENT_OPEN = 'deliver.document'

export function deliverCommands(): CommandDef[] {
  return [
    { id: DOCUMENT_SAVE, title: SAVE_TITLE, group: 'File', keywords: KEYWORDS, run: () => void saveDocument(formatToSave()), meta: { hint: () => saveHint(formatToSave()) } },
    { id: DOCUMENT_OPEN, title: OPEN_TITLE, group: 'File', keywords: KEYWORDS, run: () => useUI.getState().openDialog('document'), meta: { hint: OPEN_HINT } },
  ]
}
