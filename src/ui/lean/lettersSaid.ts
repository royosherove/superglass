import { FIND_A_COMMAND } from '../../commands/defs/help'
import { shortcutLabel } from '../../commands/registry'
import { lettersStartNames } from '../../factory/words/leanLines'
import { saidOnceRule } from '../../store/saidOnce'
import { keepLettersSaid, lettersWereSaid } from '../../store/typedLetters'

/*
 * THE SENTENCE OF THE LETTERS, SAID ONCE IN A BROWSER (the simple UI, UI-v2). A person presses one letter on the
 * drawing as for a shortcut, meets the list of shapes with that letter in its field, and closes it with Escape:
 * they are told what a letter starts and which command gives the letters to the shortcuts. It is said as every
 * message is, and by the rule of a sentence that is said once in a browser (../../store/saidOnce.ts): it counts
 * as said once it has lived its life on the screen; one that was taken down sooner stays owed and is said at the
 * next such Escape; never two of it are up, and none is said while presenting.
 */

/** The one sentence of this file, as its rule names it. */
const LETTERS = 'letters'
const rule = saidOnceRule<typeof LETTERS>()

/** The list of shapes tells here that Escape closed it while its field held the one letter that opened it: the sentence is said, if it is still owed. */
export function oneLetterTakenBack(): void {
  if (!rule.owed(LETTERS) || lettersWereSaid()) return
  rule.raise(LETTERS, lettersStartNames(shortcutLabel(FIND_A_COMMAND)), keepLettersSaid)
}
