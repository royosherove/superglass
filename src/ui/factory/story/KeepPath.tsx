import { commandUnavailable } from '../../../commands/meta'
import { useUI } from '../../../store/uiStore'
import { Button } from '../../kit'
import { KEEP_PATH_TITLE } from '../shellWords'
import { useShellCommand } from '../useShellCommand'
import { keepPath } from './actions'

/** The command that keeps a path as a story: the shared one, on Shift+7 in every view (2.4, 2.6). */
const KEEP = 'scenario.fromHere'

/**
 * The button that keeps the path the work takes by itself as a story, in the Story tab and on the stage card:
 * the shared command, asked for the path alone, whatever is selected (`keepPath`). It is off while the command
 * is, with the command's own reason. Its key is shown only while nothing is selected: with a selection that
 * key makes a new scenario from what is selected, which is not what this button does.
 */
export function KeepPath({ className }: { className?: string }) {
  const command = useShellCommand(KEEP)
  const nothingSelected = useUI((state) => state.selection.nodeIds.length + state.selection.edgeIds.length === 0)
  return (
    <Button
      className={className}
      size="sm"
      shortcut={nothingSelected ? command.chord : undefined}
      disabled={!command.enabled}
      title={command.enabled ? undefined : commandUnavailable(KEEP)}
      data-command={KEEP}
      onClick={() => keepPath()}
    >
      {KEEP_PATH_TITLE}
    </Button>
  )
}
