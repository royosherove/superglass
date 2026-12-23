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

/** The switch of two at the head of the dialog: the field with the look beside it, or the look alone, typed into. */
export type Mode = 'looks' | 'markdown'
export const MODE = 'How the note is typed'
export const MODES: Array<{ value: Mode; label: string }> = [
  { value: 'looks', label: 'As it looks' },
  { value: 'markdown', label: 'Markdown' },
]
/** What the look says after a paste or a drop of more than a note holds, after the count of what it holds (./noteDocBound.ts). */
export const TEXT_WAS_LONGER = 'the text was longer, and what came after them was left out.'
/** The look that is typed into, as a screen reader says it. */
export const LOOKS_FIELD = 'The note as it looks'
/** Over a look that cannot be typed into: a key there would write the note anew without what the look does not show. */
export const NOT_AS_IT_LOOKS = 'Some of this note does not show as it is written, so it is typed as Markdown.'
/** Under the look, where a key would change a letter of a block of code or take the block: said by the steps and by the look. */
export const CODE_AS_MARKDOWN = 'A block of code is typed as Markdown: nothing was changed.'

/** Where a file is none of the kinds of picture that a note keeps: the door is not handed it. */
export const NOT_OF_FOUR_KINDS = 'A sticky note takes a PNG, a JPEG, a GIF or a WebP picture, so nothing was added.'
/** Where the pictures of the whole drawing leave no room for one more of this size. */
export const DRAWING_IS_FULL = 'The pictures of this drawing leave no room for that one, so nothing was added. Take a picture out of a note or an explanation first.'

/**
 * Among what is there now, where another wrote the note while the dialog was open (the sentences of that are an
 * explanation's, ../explain/words.ts): the note was turned into another shape, or holds no words.
 */
export const NOT_A_NOTE_NOW = 'It is no longer a sticky note.'
export const NO_WORDS_NOW = 'No words.'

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

/** The row of an address under the buttons of the look, as a screen reader says it. */
export const LINK_ROW = 'Address of the link'
/** The button that lays the address of the row on the words in hand, and the one that takes their link off. */
export const SET_LINK = 'Set link'
export const REMOVE_LINK = 'Remove link'
/** Where the field of the row holds no address that a link takes. It names the three kinds. */
export const ADDRESS_NOT_TAKEN = 'That is not an address a link can go to. Type a web address (https:// or http://) or a mail address (mailto:).'
/** Where the address is one and the selected words cannot wear it. */
export const WORDS_NOT_A_LINK = 'These words cannot be a link. Select fewer words, with no square bracket among them.'

const WORDS_NAMED = 40
/**
 * Before the field of the row: the words in hand, line by line, since the page cannot show them selected while
 * the field has the keyboard. The first of them, and three dots where there are more.
 */
export function linkTo(lines: readonly string[]): string {
  const signs = Array.from(lines[0] ?? '')
  const more = signs.length > WORDS_NAMED || lines.length > 1
  return `Link \u201c${signs.slice(0, WORDS_NAMED).join('')}${more ? '\u2026' : ''}\u201d to`
}
