import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, liveChord, runCommand } from '../../commands/registry'
import { TURN_INTO } from './commands'

/**
 * A door to "Change shape…" that is no row of a menu: the button of the bar over the selection and the Design
 * panel's field "Kind". Such a door is that command and nothing else, so every one of them reads it here: its
 * words, its key, whether it is greyed and why. Where the command is live the door is; no door has a rule of
 * its own.
 */
export interface ChangeShapeDoor {
  /** What the door is called: the command's title, followed by why it cannot run where it is greyed. */
  label: string
  /** The command's key in the registry's syntax, as the kit's `shortcut` takes it. */
  chord: string | undefined
  greyed: boolean
  open: () => void
}

/** The door as it stands now; null while the command is not registered: then there is no door. */
export function changeShapeDoor(): ChangeShapeDoor | null {
  const command = getCommand(TURN_INTO)
  if (!command) return null
  const greyed = !isEnabled(command)
  const why = greyed ? commandUnavailable(TURN_INTO) : undefined
  return {
    label: why ? `${command.title} ${why}.` : command.title,
    chord: liveChord(TURN_INTO),
    greyed,
    open: () => void runCommand(TURN_INTO),
  }
}
