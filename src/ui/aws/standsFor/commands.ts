import { ROW } from '../../../aws'
import { onlyIn } from '../../../commands/interface'
import type { CommandDef } from '../../../commands/meta'
import type { ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { openStandsFor } from './open'

export const STANDS_FOR_COMMAND = 'aws.standsFor'

/** The one shape that is selected: null where none is, or several are. */
function oneShape(): ID | null {
  const { nodeIds } = useUI.getState().selection
  return nodeIds.length === 1 ? nodeIds[0] : null
}

/**
 * "Say what this shape stands for in AWS…" in the list of commands (docs/live-aws.md, "The binding"): the way to
 * the row "Stands for" by the words a person would type, for a shape that wears no sign yet as for one that does.
 * It does what a press on the sign does. AI factory's, as the row is. No chord, and no keywords: the phrases
 * "bind", "arn", "account" and "resource" lead with other rows, and which row stands under which is the list's own
 * to lay (src/commands/palette).
 */
export function standsForCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: STANDS_FOR_COMMAND,
      title: ROW.command,
      group: 'Factory',
      enabled: () => oneShape() !== null,
      run: () => {
        const shape = oneShape()
        if (shape !== null) openStandsFor(shape)
      },
      meta: { hint: ROW.commandHint, unavailable: () => (oneShape() === null ? ROW.selectOne : undefined) },
    },
  ])
}
