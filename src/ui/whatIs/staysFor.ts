/**
 * A person's own choice of how long the card of a shape stays once the pointer is on neither the shape nor the
 * card (the card must not go by itself until the pointer has been away from both for a time that a person
 * can set). Pure: who keeps it in the browser is
 * src/ui/settings/cardStayChoices.ts, and the hand that counts the time is ./hands.ts. It is the person's and
 * not the drawing's.
 */

export type CardStay = 'half' | 'one' | 'two' | 'five' | 'untilMovedOn'

/** A time Settings offers, with how long it is in milliseconds: null where no clock takes the card away. */
interface NamedStay {
  value: CardStay
  label: string
  /** The time on the closed line of Settings, where the label is too long for it. */
  onLine?: string
  ms: number | null
}

/** The usual time: the owner's second. */
export const USUAL_STAY_MS = 1000

/** The times, shortest first. With the last the card goes at a key, a press, or when another item's card comes. */
export const CARD_STAYS: readonly NamedStay[] = [
  { value: 'half', label: 'Half a second', ms: 500 },
  { value: 'one', label: '1 second', ms: USUAL_STAY_MS },
  { value: 'two', label: '2 seconds', ms: 2000 },
  { value: 'five', label: '5 seconds', ms: 5000 },
  { value: 'untilMovedOn', label: 'Until I move on to something else', onLine: 'Until I move on', ms: null },
]

export const USUAL_STAY: CardStay = 'one'

/** The choice from what a browser kept: the usual where nothing is kept, or something no row offers. */
export function readStay(kept: Record<string, unknown> | null): CardStay {
  return CARD_STAYS.find((stay) => stay.value === kept?.staysFor)?.value ?? USUAL_STAY
}

/** How long a choice keeps the card, in milliseconds: null where no clock takes it away. */
export function stayMs(choice: CardStay): number | null {
  return CARD_STAYS.find((stay) => stay.value === choice)!.ms
}
