import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { saveCase } from './save'
import { KEYWORDS, OPEN_HINT, OPEN_TITLE, SAVE_HINT, SAVE_TITLE } from './words'

/**
 * The two commands of the business case (src/factory/case), AI factory's alone (Basic has no run), with no
 * chord: one opens the dialog where today's numbers are typed beside the live page; the other saves the page by
 * ONE PRESS once today is given, and says what is missing where it is not.
 */

export const CASE_OPEN = 'deliver.case'
export const CASE_SAVE = 'deliver.case.save'

export function caseCommands(): CommandDef[] {
  return onlyIn('factory', [
    { id: CASE_OPEN, title: OPEN_TITLE, group: 'File', keywords: KEYWORDS, run: () => useUI.getState().openDialog('case'), meta: { hint: OPEN_HINT } },
    { id: CASE_SAVE, title: SAVE_TITLE, group: 'File', keywords: KEYWORDS, run: () => void saveCase(), meta: { hint: SAVE_HINT } },
  ])
}
