import type { CommandDef } from '../../commands/meta'
import { SAVE_HINT, SAVE_KEYWORDS, SAVE_TITLE } from './saveWords'

/**
 * The command that saves the drawing as a definition file, in both interfaces, with no chord. The writer comes
 * with the first press: the page's first download carries the command's words alone.
 */

export const DEFINITION_SAVE = 'definition.save'

export function definitionCommands(): CommandDef[] {
  return [{ id: DEFINITION_SAVE, title: SAVE_TITLE, group: 'File', keywords: SAVE_KEYWORDS, run: () => void import('./save').then(({ saveDefinition }) => saveDefinition()), meta: { hint: SAVE_HINT } }]
}
