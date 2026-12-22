import { toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { isArmed } from '../../commands/place'
import { useUI } from '../../store/uiStore'
import { nameLeadsHere } from '../chrome/leanPlace'
import { openShapeOptions, subjectOf } from './store'
import { NEEDS_SELECTION, ONE_CONNECTOR_AT_A_TIME, OPTIONS_TITLE } from './words'

/** The command that opens the options of the selected shapes: what leads to the dialog runs it or names it by this. */
export const EDIT_OPTIONS = 'edit.options'

/** Shapes are selected, or one connector alone, and no shape is in the hand (Enter drops that one). */
export function optionsCanOpen(): boolean {
  return !isArmed() && subjectOf(useUI.getState().selection) !== null
}

/** Several connectors and no shape: the one selection with something in it that the options do not open for. */
function severalConnectorsAlone(): boolean {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length === 0 && edgeIds.length > 1
}

/** Why "Options…" is greyed: the one sentence its row in a menu and its row in the list of commands say. */
function whyNot(): string {
  return severalConnectorsAlone() ? ONE_CONNECTOR_AT_A_TIME : NEEDS_SELECTION
}

/**
 * "Options…" (every option of a shape in one dialog with tabs, opened by a double click on the shape or by
 * Enter): everything the selected shapes have, or the one selected connector has, in one dialog.
 * Enter is its one chord and it takes no other; it is not `allowInDialogs` (Enter inside a dialog opens no second
 * one) and not one of the keys that run before a room (src/commands/presentKeys.ts: there Enter is the next step).
 * Where names lead (the simple UI, in Build and on a plain diagram) Enter opens the name of the one selected thing
 * first (`edit.name`), so there this command's key rests: it opens the options of several things still, and no
 * row, list or sheet prints it.
 */
export function shapeOptionsCommands(): CommandDef[] {
  return [
    {
      id: EDIT_OPTIONS,
      title: OPTIONS_TITLE,
      group: 'Edit',
      keys: ['Enter'],
      keywords: 'properties settings details fields shape',
      run: () => openShapeOptions(),
      enabled: optionsCanOpen,
      meta: { hint: 'Everything the selection has, in one dialog', unavailable: whyNot, keyRests: nameLeadsHere },
    },
    {
      // With several connectors alone Enter ends here and says why, as the rename's chords do for several things:
      // a key that opens nothing is never silent.
      id: `${EDIT_OPTIONS}.several`,
      title: ONE_CONNECTOR_AT_A_TIME,
      group: 'Edit',
      keys: ['Enter'],
      hidden: true,
      run: () => toast(ONE_CONNECTOR_AT_A_TIME),
      enabled: severalConnectorsAlone,
    },
  ]
}
