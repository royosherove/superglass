import { isRecord } from '../api/fields'
import { DID } from '../api/view'
import type { HandSaid } from '../api/view'
import { handBusySaid, handNow } from './hand'
import { WINDOW_STANDS_SAID, windowStands } from './windowDoors'

/*
 * The actions of the view that are done at once or not at all: a `playback` that sets the speed or lets go of
 * the piece of work that is followed (./speedAsked.ts), and a `raiseLayer` (./raiseAsked.ts). A list that holds
 * one never waits for the hand of the person. It is judged as it arrives (./sync.ts) and again as the action is
 * obeyed, here, by one rule for all of them.
 */

const doneAtOnce = (action: unknown): boolean => isRecord(action) && (action.type === 'raiseLayer' || (action.type === 'playback' && (action.do === 'speed' || action.do === 'allWork')))

/** True for a list that holds such an action. */
export const asksAtOnce = (actions: readonly unknown[]): boolean => actions.some(doneAtOnce)

/** What each action of such a list says where the list arrived while an earlier list was still in work. */
export const BEHIND_EARLIER_SAID = `${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`

/** Why nothing of such an action is done at this moment, in the words of a busy hand: the hand is not free, or a window stands that the hand does not know. Null where the page is free. */
export function heldNow(hand: HandSaid = handNow()): string | null {
  if (hand !== 'free') return `${DID.busy}. ${handBusySaid(hand)}`
  return windowStands() ? WINDOW_STANDS_SAID : null
}

/** What each action of such a list says where the list is dropped whole as it arrives; null where the list is taken, and for a list that holds no such action. */
export function droppedAtOnceSaid(list: readonly unknown[], hand: HandSaid, earlierInWork: boolean): string | null {
  if (!asksAtOnce(list)) return null
  return heldNow(hand) ?? (earlierInWork ? BEHIND_EARLIER_SAID : null)
}
