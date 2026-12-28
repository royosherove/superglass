import type { MemberCame } from '../../extend/packs/install'
import { fewWordsOf } from './keptInFewWords'

/**
 * What became of a view or a rule of a pack after an install, in a few words: the text of the button of its line
 * (./InstallDialog.tsx). As in ./keptInFewWords.ts the page holds each standing sentence of the server as a key of
 * its own, because the files that make them are not for a page to read; a row holds the two together.
 */

/** Of one of which it is not known whether it was added. */
const NOT_KNOWN = 'No answer came back that can be read, so it is not known whether it was added: File, Extensions shows what is added.'

/** Why one was not added, by the sentence that says it: the end of a few words. */
const WHY: ReadonlyMap<string, string> = new Map([
  ['What was shown before the yes did not say that this one is added, so it is not added.', 'it was not in the list'],
  ['It was shown as one that is not added. Nothing is in its way now: install again to be asked for it.', 'install again to add it'],
  ['The same one is added already: nothing changes.', 'the same one is added'],
  ['Its file did not read the same a second time, so it is not added.', 'it changed since it was shown'],
  ['What is kept under this id is not what it was when this was shown, so it is not added.', 'your workspace changed'],
  ['The app did not say whether one before it was added, so it was not tried. Install again to be asked for it.', 'it was not tried'],
  ['Its pack was not installed, so this was not tried.', 'its pack was not installed'],
])

/** The few words of a line of the list, as the end of a sentence. */
const asAnEnd = (words: string): string => `${words.charAt(0).toLowerCase()}${words.slice(1)}`

export function becameInFewWords({ added, says }: Pick<MemberCame, 'added' | 'says'>): string {
  if (added) return 'Added'
  if (says === NOT_KNOWN) return 'Not known if it was added'
  return `Not added: ${WHY.get(says) ?? asAnEnd(fewWordsOf(says) ?? 'read why')}`
}
