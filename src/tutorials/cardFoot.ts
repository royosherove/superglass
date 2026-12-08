import type { Phase } from './store'

/**
 * The foot of a tutorial's card: the words on its buttons, and which of them the card has as the tutorial stands.
 * One place for both, with two readers: the card draws its foot from it (src/ui/tutorials/Card.tsx), and what an
 * agent is told of the tutorial ends by naming the buttons the card has at that moment, in the card's own words
 * (./told.ts). So what is told of the card is true of the card, also once the tutorial was left or is finished.
 */

/**
 * The words on the card's buttons, each under the name the card gives it on the page (`data-tutorial-button`).
 * Two are not here: the one that asks an agent has the chat's words (src/ui/agent/asking.ts), and the one that
 * starts the next tutorial names it (`nextWords`).
 */
export const FOOT_WORDS = {
  putBack: 'Put it back',
  taskBack: 'Back',
  doIt: 'Do it for me',
  leave: 'Leave',
  continue: 'Continue',
  all: 'All tutorials',
  back: 'Back to where I was',
  close: 'Close this tab',
} as const

/**
 * How the card's buttons are reached by the keyboard once the tutorial has ended, as the card says it under its
 * last words: the key of "Tutorials" moves the keyboard to the first of them (./cardOnPage.ts), as it does while
 * a task is in hand, and back to the drawing.
 */
export const ENDED_KEYS = 'Press {help.tutorials}, then {key:Tab} and {key:Enter}, to choose one of these buttons; {help.tutorials} again goes back to the drawing.'

/** The words on the button that starts the next tutorial. */
export const nextWords = (title: string): string => `Next: ${title}`

/** A button of the card's foot. */
export type FootButton = keyof typeof FOOT_WORDS | 'ask' | 'next'

/** What decides which buttons the foot has. */
export interface FootFacts {
  phase: Phase
  /** The task in hand cannot be done as the app stands. */
  amiss: boolean
  /** Another tutorial of the list is not finished yet. */
  next: boolean
  /** The tab showed something before the tutorial took it, and can go back there. */
  wayBack: boolean
}

/**
 * The buttons the card's foot has, in the order the card draws them. `close` is the place of "Close this tab":
 * once the browser has refused to close the tab the card says there that the tab can be closed, and it is a
 * button no more.
 */
export function footButtons({ phase, amiss, next, wayBack }: FootFacts): FootButton[] {
  if (phase === 'opening' || phase === 'task') return [...(phase === 'task' && amiss ? (['putBack'] as const) : []), 'taskBack', 'doIt', 'ask', 'leave']
  if (phase === 'left') return ['continue', 'close']
  if (phase === 'ended') return [...(next ? (['next'] as const) : []), 'all', wayBack ? 'back' : 'close']
  return []
}
