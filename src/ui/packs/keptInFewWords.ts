import { CARD_SAYS } from '../../extend/packs/card'
import { IN_WORKSPACE_FIRST, KEPT_SAYS, PLAN_SAYS } from '../../extend/packs/planSays'
import { NAME_SHOWS_NOTHING } from '../../extend/packs/whatDraws'

/**
 * What a workspace keeps under the id of a view or a rule of a pack, in a few words: the text of the button of
 * its line in the dialog that installs packs (./InstallDialog.tsx). The server says it in a whole sentence,
 * after the words that say the workspace. The page looks the few words up by that sentence, which it reads
 * where the server does (../../extend/packs/planSays.ts); the files that make the plan are not for a page to
 * read. A new sentence without its few words here is an error of the type check.
 */

/** The notes that end the sentence of a member: its name has letters that can look like others, or shows nothing. */
const CARD_NOTES: readonly string[] = [CARD_SAYS.lookAlike, NAME_SHOWS_NOTHING]

/** The few words of what is kept under the id of a member that an install adds, and of one that it finds the same. */
const KEPT_FEW: Readonly<Record<keyof typeof KEPT_SAYS, string>> = {
  add: 'Not in your workspace',
  same: 'The same one is added',
}

/** The few words of each reason why a member is left. */
const LEFT_FEW: Readonly<Record<keyof typeof PLAN_SAYS, string>> = {
  shipsName: 'The app has this name',
  shipsNameDrawn: 'Reads as a name of the app',
  shipsId: 'The app has this id',
  unread: 'An unread file is kept',
  otherKind: 'Another kind is kept',
  takenOut: 'One was taken out',
  added: 'A different one is added',
  offered: 'One is offered, not added',
  keptNameDrawn: 'Reads as one you have',
  keptName: 'You have one of this name',
  full: 'Your workspace is full',
  linked: 'The folder is a link',
  second: 'Twice in this pack',
  earlierPack: 'Also in an earlier pack',
  earlierNameDrawn: 'Reads as one before it',
  earlierName: 'Named as one before it',
  pastTheMost: 'Past the most of a pack',
  unknown: 'Workspace not read',
  notAMember: 'Not a view or a rule',
}

/** Each standing sentence with the few words that a table has under its key. */
export const bySentence = <Key extends string>(says: Readonly<Record<NoInfer<Key>, string>>, few: Readonly<Record<Key, string>>): Array<[string, string]> =>
  (Object.keys(few) as Key[]).map((key) => [says[key], few[key]])

/** Each standing sentence of what a workspace keeps under an id, with its few words. */
const FEW_WORDS: ReadonlyMap<string, string> = new Map([...bySentence(KEPT_SAYS, KEPT_FEW), ...bySentence(PLAN_SAYS, LEFT_FEW)])

/** The few words of a sentence that is none of the standing ones: the sentence says it itself. */
const READ_IT = 'Read what it says'

/** The few words of a standing sentence by itself; undefined for any other. */
export const fewWordsOf = (sentence: string): string | undefined => FEW_WORDS.get(sentence)

/** The note of the card that a sentence ends with, a blank before it; undefined where it ends with none. */
export const cardNoteLast = (says: string): string | undefined => CARD_NOTES.find((note) => says.endsWith(` ${note}`))

/**
 * The few words of the sentence of a line: those of the standing sentence that follows the last place of the
 * words that say the workspace, the note of the card apart. A sentence that has no such words, or another
 * wording after them, is to be read.
 */
export function keptInFewWords(says: string): string {
  const from = says.lastIndexOf(IN_WORKSPACE_FIRST)
  if (from < 0) return READ_IT
  const note = cardNoteLast(says)
  const kept = says.slice(from + IN_WORKSPACE_FIRST.length, note === undefined ? undefined : -note.length - 1)
  return (kept.startsWith(' ') && fewWordsOf(kept.slice(1))) || READ_IT
}
