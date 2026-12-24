import { getCommand, isEnabled, registerCommands, runCommand, unregisterCommands } from '../commands/registry'
import { MARK_ALL_ID, MARK_ALL_TITLE } from '../factory/words/allIntended'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'

/**
 * The command of the message that counted the findings listed again last, with the drawing that the message was
 * said of. The id of a drawing comes out of a file: it is compared here and is part of no name.
 */
let laid: { id: string; drawing: ID } | null = null
/** How many such commands were ever laid: each has an id of its own. */
let everLaid = 0

/** Mark all findings as intended is among the commands and can run on the drawing in front. */
function markAllCanRun(): boolean {
  const markAll = getCommand(MARK_ALL_ID)
  return markAll !== undefined && isEnabled(markAll)
}

/**
 * THE COMMAND OF ONE MESSAGE: Mark all findings as intended marks the drawing in front, so the button beside the
 * message of an opening runs it only while the drawing that the message was said of is in front. The command is in
 * no list and has no key. The one of the message before is taken away when the next is laid, and its button goes
 * with it; the same drawing said again keeps the command that it has.
 *
 * The store keeps a sentence that is up with what it offered first, so the same words still up of another drawing
 * are let go: said anew, they offer this command.
 *
 * @param message the words that will offer the command
 * @returns the id for the message to offer; none where the command could not be laid: an opening never fails for it
 */
export function offersMarkAll(drawing: ID, message: string): string | undefined {
  try {
    if (laid !== null && laid.drawing === drawing && getCommand(laid.id)) return laid.id
    if (laid !== null) unregisterCommands([laid.id])
    const id = `file.listedAgain${++everLaid}`
    laid = { id, drawing }
    registerCommands([
      {
        id,
        title: MARK_ALL_TITLE,
        group: 'Factory',
        hidden: true,
        run: () => void runCommand(MARK_ALL_ID),
        enabled: () => useDoc.getState().doc.id === drawing && markAllCanRun(),
      },
    ])
    const { toasts, dismissToast } = useUI.getState()
    for (const up of toasts) if (up.message === message && up.action !== id) dismissToast(up.id)
    return id
  } catch {
    return undefined
  }
}
