import { useTutorial } from './store'

/**
 * The tutorial's card as the engine finds it on the page (src/ui/tutorials/Card.tsx draws it): whether it is
 * there, whether something of the page is inside it, and the keyboard's ways into it and out. The card never
 * takes the keyboard by itself: the key of "Tutorials" and Escape with nothing else to do move it there
 * (./running.ts hands them these answers), and the same keys give it back to the stage. The key of "Tutorials"
 * does so at the card of a tutorial that has ended too, and that card names it (`ENDED_KEYS` of ./cardFoot.ts).
 */

/** The card's own mark on the page, the card while it waits for its place (`data-placed`, as it wears it), and its "Leave". */
const CARD = '[data-tutorial-card]'
const NO_PLACE = `${CARD}:not([data-placed])`
const LEAVE = `${CARD} [data-tutorial-button="leave"]:not([disabled])`

/** What gives a card that waits for its place that place at once; null while no placing has said how. */
let placesNow: (() => void) | null = null

/**
 * The card's placing says how a card that waits for its place is given one at once (src/ui/tutorials/usePlace.ts,
 * for as long as such a card is on the page). What it answers takes that back.
 */
export function cardIsPlacedBy(place: () => void): () => void {
  placesNow = place
  return () => {
    if (placesNow === place) placesNow = null
  }
}

/**
 * Puts the keyboard on a button of the card, and answers whether it is there. A card that still waits for its
 * place is given it first: its sheet does not draw a card without one, and what is not drawn takes no keyboard.
 * The keys that move the keyboard into the card are the app's, not a press on the card: none is lost to a card
 * that has not been drawn yet. Where the keyboard cannot come (a dialog holds it), the answer says so.
 */
function keyboardTo(button: HTMLElement): boolean {
  if (button.closest(NO_PLACE) !== null) placesNow?.()
  button.focus({ preventScroll: true })
  return document.activeElement === button
}

/** Whether the card is on the page. */
export function cardOnPage(): boolean {
  return document.querySelector(CARD) !== null
}

/** Whether something of the page is inside the tutorial's own card: a press there does nothing to the drawing. */
export function inCard(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && target.closest(CARD) !== null
}

/** The keys a control of the card answers by itself: Tab moves the keyboard on, Enter and Space press a button. */
const OWN_KEYS: ReadonlySet<string> = new Set(['Tab', 'Enter', ' '])

/**
 * Whether a key is the card's own: it came to a live control of the card, which answers it by itself, and it does
 * nothing to the drawing. Every other key that comes with the keyboard in the card goes on to the app as from
 * anywhere else, and is the person's there: a chord, a letter, an arrow, Escape; and any key on a button that
 * waits, where a browser keeps the keyboard on it.
 */
export function cardsOwnKey(event: KeyboardEvent): boolean {
  const control = event.target
  if (!inCard(control) || !OWN_KEYS.has(event.key) || event.metaKey || event.ctrlKey || event.altKey) return false
  return !(control instanceof Element && control.matches(':disabled'))
}

/**
 * Moves the keyboard into the card, or from the card back to the stage: while a task is in hand, and once the
 * tutorial has ended, where the card's buttons are all that is left to press. False for a tutorial that was
 * left: it is no longer in the way of the list, whose row takes it up again. False, too, where the keyboard did
 * not come to the card: the list of commands is open and holds it, and the list of tutorials opens in its place.
 */
export function toCard(): boolean {
  const { phase } = useTutorial.getState()
  if (phase === 'none' || phase === 'left' || typeof document === 'undefined') return false
  const card = document.querySelector<HTMLElement>(CARD)
  if (!card) return false
  const holder = document.activeElement
  if (holder instanceof HTMLElement && card.contains(holder)) {
    holder.blur()
    return true
  }
  const first = card.querySelector<HTMLElement>('button:not([disabled]), a[href]')
  return first !== null && keyboardTo(first)
}

/** The card's "Leave", while a task is in hand and the card is on the page. */
function leaveButton(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const { phase } = useTutorial.getState()
  if (phase !== 'task' && phase !== 'opening') return null
  return document.querySelector<HTMLElement>(LEAVE)
}

/** Whether the keyboard is on the card's "Leave". */
export function keyboardOnLeave(): boolean {
  const button = leaveButton()
  return button !== null && document.activeElement === button
}

/**
 * Escape with nothing else to do: the keyboard moves to the card's "Leave", and the card says what Enter and
 * Escape do there. Pressed again there, the keyboard goes back to the drawing. False when no task is in hand.
 */
export function toLeave(): boolean {
  const button = leaveButton()
  if (!button) return false
  if (document.activeElement === button) {
    button.blur()
    return true
  }
  if (!keyboardTo(button)) return false
  useTutorial.setState({ asking: true })
  return true
}

/** The keyboard left "Leave": the card stops saying what Enter and Escape do there. */
export function leftLeave(): void {
  if (useTutorial.getState().asking) useTutorial.setState({ asking: false })
}
