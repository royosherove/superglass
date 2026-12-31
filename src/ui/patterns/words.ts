import { nameInMarksWhole } from '../../api/labelSaid'

/**
 * The words of the tab "Patterns" that are the page's own: its names, its buttons, its legend. What is said OF a
 * pattern, a made drawing or a reference is the model's (src/patterns/words.ts) and is never written here.
 */

/** The tab at the right end of the dialog's strip; the examples name their own tabs (src/samples/browser/catalog.ts). */
export const PATTERNS_TAB = 'Patterns'
export const TABS_LABEL = 'Examples and patterns'

/** The dialog's sentence under its title while Patterns is in front. */
export const PATTERNS_DESCRIPTION = 'Answer a few questions and get a factory that runs.'

/** The title of the command that opens the dialog on Patterns. */
export const START_FROM_PATTERN = 'Start from a pattern…'

export const USUAL_ANSWERS = 'Usual answers'
export const BACK = 'Back'
export const MAKE_THE_DRAWING = 'Make the drawing'

/** Said after the figures a verdict stands on: where they are changed. */
export const CHANGE_FIGURES = 'Change such figures on the drawing once it is made.'

/** Said in place of the references' cards while there is none. */
export const NO_REFERENCE = 'No reference factory yet. Answer a pattern’s questions and keep them as one.'

/** The heading over the patterns' cards, once references stand under headings of their own. */
export const PATTERNS_HEADING = 'Patterns'
export const INDUSTRY = 'Industry'
export const SIZE = 'Size'
export const SIGNERS_WORDS = 'In the signer’s words'

/** The picture's place while the drawing cannot be drawn. */
export const NO_PICTURE = 'The picture could not be drawn. The drawing can still be made.'

/** What each key does, as the foot says it. */
export const KEYS = {
  move: 'Move',
  choose: 'Choose',
  tabs: 'The tabs',
  chipsThenTabs: 'Industry, Size, then the tabs',
  close: 'Close',
  onChoice: 'On a choice: make the drawing',
} as const

/** Said at the head of the tab when what this browser keeps is no list of references. */
export const KEEPING_UNREAD = 'The reference factories this browser keeps could not be read, so none of them is shown.'

/** A kept reference that is refused, named when it has a name: so a person with several can tell which one. */
export const refusedSays = (name: string | null, sentence: string): string => (name === null ? sentence : `${nameInMarksWhole(name)}: ${sentence}`)

/** "4 questions" on a pattern's card. */
export const questionCount = (count: number): string => (count === 1 ? '1 question' : `${count} questions`)

/** "5 to 400" beside a number's field. */
export const rangeSays = (least: number, most: number): string => `${least} to ${most}`

/** Who signed a reference, by where it comes from: one the app ships, one this browser keeps. */
export const signedSays = {
  shipped: (name: string): string => `Signed by ${name}`,
  browser: (name: string): string => `Yours, signed by ${name}`,
} as const
