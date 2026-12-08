import { whyNoShapeChanges } from '../../commands/defs/style'
import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { HINT, KEYWORDS, TITLE } from './words'

/**
 * "Change shape…" (changing an item's shape opens the dialog of all shapes, with the item's own shape
 * chosen already): with shapes selected, the list of every shape in a dialog
 * (./TurnIntoDialog.tsx), open on what they are. In both interfaces. What choosing does is the dialog's
 * (./change.ts): it comes with the dialog's body, not with the app's first download. A script, the command line
 * and an agent had this already: the operation `updateShape` with "concept" or "kind".
 *
 * It is greyed where "Change shape to …" is, and says so in that command's words: nothing is selected, or
 * nothing that may be changed.
 */

export const TURN_INTO = 'shape.turnInto'

export function turnIntoCommands(): CommandDef[] {
  return [
    {
      id: TURN_INTO,
      title: TITLE,
      group: 'Style',
      keys: ['Alt+T'],
      keywords: KEYWORDS,
      enabled: () => whyNoShapeChanges() === undefined,
      run: () => useUI.getState().openDialog('turnInto'),
      meta: { hint: HINT, unavailable: whyNoShapeChanges },
    },
  ]
}
