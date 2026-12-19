import type { CommandDef } from '../../commands/meta'
import { NAME } from '../../name.mjs'
import { useUI } from '../../store/uiStore'

/**
 * The command that says how the app is extended: the last row of Help, and a row of the list of commands.
 *
 * It opens a small dialog (`./ExtendGuideDialog`) that names what a person can add of their own. Small: this
 * file is in the first download, the dialog's body is not.
 */

/** The command, by its id: what leads to the dialog runs it or names it by this. */
export const EXTEND_GUIDE = 'help.extend'

/** Its title, which is the dialog's too: the app's name is read, never typed. */
export const EXTEND_GUIDE_TITLE = `Extend ${NAME.display}`

/** Opens the dialog, in place of whichever dialog is open. */
function open(): void {
  useUI.getState().openDialog('extendGuide')
}

/** The command for the app's list, registered with the commands of Help. */
export function extendGuideCommands(): CommandDef[] {
  return [
    {
      id: EXTEND_GUIDE,
      title: EXTEND_GUIDE_TITLE,
      group: 'Help',
      // What a person might call it. Each of these words led with another row before this command came, and
      // still does: the command stands behind them until "extend" is typed whole (../../commands/palette/stepsAside.ts).
      keywords: 'plugin plug-in add-on',
      run: open,
      meta: { hint: 'What you can add of your own: shapes, icon sets, views and rules' },
    },
  ]
}
