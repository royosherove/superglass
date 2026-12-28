import { EXTENSION_LIMITS } from '../../extend/format'
import { CARD_SAYS } from '../../extend/packs/card'
import { PACK_LIMITS } from '../../extend/packs/manifest'

/**
 * What a workspace keeps under the id of a view or a rule of a pack, in a few words: the text of the button of
 * its line in the dialog that installs packs (./InstallDialog.tsx). The server says it in a whole sentence,
 * after the words that say the workspace. The page holds each standing sentence as a key of its own, because
 * the file that makes them is not for a page to read; a row holds the two together through that maker.
 */

/** The words after which a sentence says what the workspace keeps today. */
const IN_WORKSPACE_FIRST = 'In this workspace today:'

/** The note that ends the sentence of a member whose name has letters that can look like others, with the blank before it. */
const CARD_NOTE_LAST = ` ${CARD_SAYS.lookAlike}`

/** Each standing sentence of what a workspace keeps under an id, with its few words. */
const FEW_WORDS: ReadonlyMap<string, string> = new Map([
  ['Nothing is kept under this id.', 'Not in your workspace'],
  ['The same one is added.', 'The same one is added'],
  ['One of this id is added already and differs from this one.', 'A different one is added'],
  ['One of this id is offered and not added.', 'One is offered, not added'],
  ['Its name reads as the name of one that is kept here, written in other letters, and a pack adds nothing under such a name.', 'Reads as one you have'],
  ['One that is kept here has this name under another id, and a pack adds no second one under a name that is kept.', 'You have one of this name'],
  ['One of this id was taken out and can still be put back: adding this one would end that.', 'One was taken out'],
  ['A file that the app does not read is kept under this id.', 'An unread file is kept'],
  ['An extension of another kind is kept under this id, and an extension keeps its kind: take that one out first.', 'Another kind is kept'],
  ['The app ships one under this name, and a pack adds nothing under a name that ships.', 'The app has this name'],
  ['Its name reads as the name of one that the app ships, written in other letters, and a pack adds nothing under such a name.', 'Reads as a name of the app'],
  ['The app ships one under this id, and a pack adds nothing under an id that ships.', 'The app has this id'],
  [`The workspace would hold more than ${EXTENSION_LIMITS.extensions} extensions, the most there can be: take one out first.`, 'Your workspace is full'],
  ['A member before it in this pack has the same id.', 'Twice in this pack'],
  ['A pack before this one in the same install brings one of this id.', 'Also in an earlier pack'],
  ['Its name reads as the name of one before it in this install, written in other letters, and such a name is added once.', 'Reads as one before it'],
  ['One before it in this install has this name under another id, and a name is added once.', 'Named as one before it'],
  [`A pack brings ${PACK_LIMITS.extensionFiles} extensions at the most, and this one comes after them.`, 'Past the most of a pack'],
  ['What the workspace holds could not be read, so nothing is added.', 'Workspace not read'],
  ['This is not a view or a rule as the check of a pack reads one.', 'Not a view or a rule'],
])

/** The few words of a sentence that is none of the standing ones: the sentence says it itself. */
const READ_IT = 'Read what it says'

/** The few words of a standing sentence by itself; undefined for any other. */
export const fewWordsOf = (sentence: string): string | undefined => FEW_WORDS.get(sentence)

/** Whether a sentence ends with the note of the card. */
export const cardNoteEnds = (says: string): boolean => says.endsWith(CARD_NOTE_LAST)

/**
 * The few words of the sentence of a line: those of the standing sentence that follows the last place of the
 * words that say the workspace, the note of the card apart. A sentence that has no such words, or another
 * wording after them, is to be read.
 */
export function keptInFewWords(says: string): string {
  const from = says.lastIndexOf(IN_WORKSPACE_FIRST)
  if (from < 0) return READ_IT
  const kept = says.slice(from + IN_WORKSPACE_FIRST.length, cardNoteEnds(says) ? -CARD_NOTE_LAST.length : undefined)
  return (kept.startsWith(' ') && fewWordsOf(kept.slice(1))) || READ_IT
}
