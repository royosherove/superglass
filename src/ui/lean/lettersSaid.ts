import { FIND_A_COMMAND } from '../../commands/defs/help'
import { shortcutLabel } from '../../commands/registry'
import { lettersStartNames } from '../../factory/words/leanLines'
import { keepLettersSaid, lettersWereSaid } from '../../store/typedLetters'
import { messageLife, useUI } from '../../store/uiStore'

/*
 * THE SENTENCE OF THE LETTERS, SAID ONCE IN A BROWSER (the simple UI, UI-v2). A person presses one letter on the
 * drawing as for a shortcut, meets the list of shapes with that letter in its field, and closes it with Escape:
 * they are told what a letter starts and which command gives the letters to the shortcuts. It is said as every
 * message is, and by the rule of the three sentences of scrolling (../settings/scrollSaid.ts): it counts as said
 * once it has lived its life on the screen; one that was taken down sooner stays owed and is said at the next
 * such Escape; never two of it are up, and none is said while presenting.
 */

/** How often it is raised in one loading of the page: after that it is owed to the next loading. */
const MOST_TIMES = 3

/** How long before the end of its life it is asked whether it is still up, in milliseconds. */
const BEFORE_ITS_END = 100

/** How often it was raised in this loading of the page, and whether it is up, as far as its own timer knows. */
let raised = 0
let up = false

/** The list of shapes tells here that Escape closed it while its field held the one letter that opened it: the sentence is said, if it is still owed. */
export function oneLetterTakenBack(): void {
  if (up || raised >= MOST_TIMES || useUI.getState().presenting || lettersWereSaid()) return
  const said = lettersStartNames(shortcutLabel(FIND_A_COMMAND))
  raised += 1
  up = true
  useUI.getState().toast(said)
  setTimeout(() => {
    up = false
    if (useUI.getState().toasts.some((toast) => toast.message === said)) keepLettersSaid()
  }, messageLife(said) - BEFORE_ITS_END)
}
