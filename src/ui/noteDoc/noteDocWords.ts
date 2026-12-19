/**
 * What the dialog of a sticky note says (./NoteDocBody.tsx), and its command (./noteDocCommands.ts). A file of
 * words alone, so that a browser test reads them too; the sentence that holds a number is with its number (./noteDocBound.ts).
 */

export const TITLE = 'Sticky note'
/**
 * The command's name and its keywords hold neither "note" nor "Markdown": in the list of commands those words
 * lead to the sticky note's tool, to an explanation's door and to the design document, and a new command takes
 * no leading row from words that led before it. The line under the name is read by the list too: it says
 * "sticky note", which moves no row, and leaves "Markdown" to the dialog.
 */
export const EDIT_TITLE = 'Edit with a preview…'
export const EDIT_KEYWORDS = 'sticky headings lists links formatted'
export const EDIT_HINT = 'The words of the sticky note in a field, and beside it how they read'
export const SELECT_ONE_NOTE = 'Select one sticky note first'

/** The field, as a screen reader says it. */
export const FIELD = 'The note as Markdown'
/** Over the look: the stage shows the text as it is typed, and this is how its marks read. */
export const LOOK = 'How it reads as Markdown'

const SAID_SHOWN = 3
/**
 * Under the field where the look does not show a part of the text as it is written: the reader's own sentences
 * about a note, the first three, and how many more it said.
 */
export function saidOfLook(notes: readonly string[]): string[] {
  const more = notes.length - SAID_SHOWN
  return more > 0 ? [...notes.slice(0, SAID_SHOWN), `And ${more} more.`] : [...notes]
}

const HOSTS_NAMED = 3
/** Under a look that holds links: where they lead, and how to follow one, since nothing in the look can be pressed. */
export function linksGoTo(hosts: readonly string[]): string {
  const more = hosts.length - HOSTS_NAMED
  return `Links go to: ${hosts.slice(0, HOSTS_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}. To follow one, copy its address from the Markdown.`
}
