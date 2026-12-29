import type { MemberCame } from '../../extend/packs/install'
import { ADD_SAYS, WITHOUT_ITS_PACK } from '../../extend/packs/planSays'
import { bySentence, fewWordsOf } from './keptInFewWords'

/**
 * What became of a view or a rule of a pack after an install, in a few words: the text of the button of its line
 * (./InstallDialog.tsx). As in ./keptInFewWords.ts the page looks them up by the sentence of the server, which both
 * read in ../../extend/packs/planSays.ts, and a new sentence without its few words is an error of the type check.
 */

/** Why one was not added, as the end of a few words. Of `noAnswer` it is not known whether it was: that is a whole answer. */
const NOT_ADDED_FEW: Readonly<Record<Exclude<keyof typeof ADD_SAYS, 'noAnswer'>, string>> = {
  notShown: 'it was not in the list',
  freeNow: 'install again to add it',
  same: 'the same one is added',
  readAgain: 'it changed since it was shown',
  keptMoved: 'your workspace changed',
  notTried: 'it was not tried',
}

/** Why one was not added, by the sentence that says it. */
const WHY: ReadonlyMap<string, string> = new Map([...bySentence(ADD_SAYS, NOT_ADDED_FEW), [WITHOUT_ITS_PACK, 'its pack was not installed']])

/** The few words of a line of the list, as the end of a sentence. */
const asAnEnd = (words: string): string => `${words.charAt(0).toLowerCase()}${words.slice(1)}`

export function becameInFewWords({ added, says }: Pick<MemberCame, 'added' | 'says'>): string {
  if (added) return 'Added'
  if (says === ADD_SAYS.noAnswer) return 'Not known if it was added'
  return `Not added: ${WHY.get(says) ?? asAnEnd(fewWordsOf(says) ?? 'read why')}`
}
