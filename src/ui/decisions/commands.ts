import { currentDoc, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { decisionsOf } from '../../model/decisions'
import { decisionsText } from '../../model/decisionsText'
import { copyText } from '../agent/copy'
import { addDecisionAboutSelection, openDecisions } from './store'
import { ADD_HINT, ADD_TITLE, copied, COPY_HINT, COPY_TITLE, KEYWORDS, NO_DECISIONS, OPEN_HINT, OPEN_TITLE } from './words'

/**
 * The three commands of decisions (model/decisions.ts), in both interfaces, with no chord: one records a
 * decision about whatever is selected, one opens the list of every decision of the drawing, one copies them all
 * as plain text for a mail.
 */

export const DECISIONS_ADD = 'decisions.add'
export const DECISIONS_OPEN = 'decisions.open'
export const DECISIONS_COPY = 'decisions.copy'

/** Puts the register and every record in full on the clipboard, and says how many. */
export async function copyDecisions(): Promise<void> {
  const doc = currentDoc()
  if (await copyText(decisionsText(doc, { whole: true }).join('\n'))) toast(copied(decisionsOf(doc).length), 'success')
}

export function decisionCommands(): CommandDef[] {
  return [
    { id: DECISIONS_ADD, title: ADD_TITLE, group: 'Edit', keywords: KEYWORDS, run: addDecisionAboutSelection, meta: { hint: ADD_HINT } },
    { id: DECISIONS_OPEN, title: OPEN_TITLE, group: 'Edit', keywords: KEYWORDS, run: () => openDecisions(), meta: { hint: OPEN_HINT } },
    {
      id: DECISIONS_COPY,
      title: COPY_TITLE,
      group: 'Edit',
      keywords: KEYWORDS,
      run: copyDecisions,
      enabled: () => decisionsOf(currentDoc()).length > 0,
      meta: { hint: COPY_HINT, unavailable: NO_DECISIONS },
    },
  ]
}
