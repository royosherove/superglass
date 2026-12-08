/**
 * What a person is told while a tutorial waits for what they hold open (./engine.ts): in the app's ordinary voice,
 * a message that stands for as long as the waiting lasts; and on the card, in place of "Putting the drawing
 * back". A dialog or the list of commands is closed; a name that is being typed is finished.
 */

/** What the hands are in, as far as the words differ. */
export type Held = 'dialog' | 'name'

const ENDS_WHEN: Readonly<Record<Held, string>> = { dialog: 'when you close this', name: 'when you finish typing this name' }

/** The app's sentence: a tutorial that has not started yet starts then; one that is under way goes on. */
export const waitSaid = (title: string, held: Held, underWay: boolean): string => `The tutorial “${title}” ${underWay ? 'goes on' : 'starts'} ${ENDS_WHEN[held]}.`

/** The card's line. The card is not what is to be closed: it names what is. */
export const CARD_WAITS: Readonly<Record<Held, string>> = { dialog: 'Waiting until you close what you opened', name: 'Waiting until you finish the name' }
