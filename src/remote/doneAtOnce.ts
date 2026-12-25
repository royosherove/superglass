import { isRecord } from '../api/fields'
import { asksSwitch, DID, refusedBecause, SWITCH_STANDS_ALONE } from '../api/view'
import type { HandSaid } from '../api/view'
import { useTake } from '../record/takeSession'
import { useUI } from '../store/uiStore'
import { handBusySaid, handNow } from './hand'
import { WINDOW_STANDS_SAID, windowStands } from './windowDoors'

/*
 * The actions of the view that are done at once or not at all: a `playback` that sets the speed or lets go of
 * the piece of work that is followed (./speedAsked.ts), a `raiseLayer` (./raiseAsked.ts), and a `flow` that
 * sends a burst or a `playback` that sends one piece of work or lights the route of a story (./sendAsked.ts),
 * and a `playback` that shows one of the forty runs of the load (./luckAsked.ts).
 * A list that holds one never waits for the hand of the person. It is judged as it arrives (./sync.ts) and
 * again as the action is obeyed, here, by one rule for all of them. The verbs that send work or light a route
 * put something on the stage: they are held as well while the person presents or records a take. So is a
 * `view` that turns a switch of the page of the person (./switchAsked.ts), which stands alone in its list.
 */

/** The verbs of a `playback` that play nothing: each is done at once or not at all. */
const AT_ONCE_PLAYBACK = ['speed', 'allWork', 'sendOne', 'route', 'stepOnly', 'luck']

/** Of them, the verbs that send one piece of work, light the route of a story or show another run: each puts something on the stage. */
const SENDS_PLAYBACK = ['sendOne', 'route', 'stepOnly', 'luck']

/** True for an action that sends a burst or a piece of work, or lights the route of a story. */
const sends = (action: unknown): boolean => isRecord(action) && ((action.type === 'playback' && SENDS_PLAYBACK.some((verb) => verb === action.do)) || (action.type === 'flow' && action.do === 'burst'))

const doneAtOnce = (action: unknown): boolean => asksSwitch(action) || (isRecord(action) && (action.type === 'raiseLayer' || (action.type === 'playback' && AT_ONCE_PLAYBACK.some((verb) => verb === action.do)) || sends(action)))

/** True for a list that holds such an action. */
export const asksAtOnce = (actions: readonly unknown[]): boolean => actions.some(doneAtOnce)

/** What each action of such a list says where the list arrived while an earlier list was still in work. */
export const BEHIND_EARLIER_SAID = `${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`

/** Why nothing of such an action is done at this moment, in the words of a busy hand: the hand is not free, or a window stands that the hand does not know. Null where the page is free. */
export function heldNow(hand: HandSaid = handNow()): string | null {
  if (hand !== 'free') return `${DID.busy}. ${handBusySaid(hand)}`
  return windowStands() ? WINDOW_STANDS_SAID : null
}

/** Why nothing is sent and no route is lit while the person presents or records a take: what an audience sees and what a take keeps is the person's own. */
export const SHOWN_SAID = {
  presenting: `${DID.held}: The person is presenting, and this would show in their talk: nothing was changed. Ask again after the talk.`,
  recording: `${DID.held}: The person is recording a take, and this would be in it: nothing was changed. Ask again after the take.`,
  /** Of the spotlight, which shows nowhere but in a talk. */
  spotlightInTalk: `${DID.held}: The person is presenting, and the spotlight is part of their talk: nothing was changed. Ask before a talk begins.`,
} as const

/** The sentence of `SHOWN_SAID` that holds at this moment; null where the person neither presents nor records. */
function shownNow(): string | null {
  if (useUI.getState().presenting) return SHOWN_SAID.presenting
  return useTake.getState().phase === 'recording' ? SHOWN_SAID.recording : null
}

/** `heldNow` for a verb that sends work or lights a route: a talk and a take hold it as well. */
export function sendHeldNow(hand: HandSaid = handNow()): string | null {
  return heldNow(hand) ?? shownNow()
}

/** `sendHeldNow` for a switch of the page: a talk and a take hold it as well, and the spotlight is told to ask before the talk. */
export function switchHeldNow(action: unknown, hand: HandSaid = handNow()): string | null {
  const held = sendHeldNow(hand)
  return held === SHOWN_SAID.presenting && isRecord(action) && action.spotlight !== undefined ? SHOWN_SAID.spotlightInTalk : held
}

/** What each action of such a list says where the list is dropped whole as it arrives; null where the list is taken, and for a list that holds no such action. */
export function droppedAtOnceSaid(list: readonly unknown[], hand: HandSaid, earlierInWork: boolean): string | null {
  if (!asksAtOnce(list)) return null
  const turns = list.find(asksSwitch)
  if (turns !== undefined && list.length > 1) return refusedBecause(SWITCH_STANDS_ALONE)
  const held = turns !== undefined ? switchHeldNow(turns, hand) : list.some(sends) ? sendHeldNow(hand) : heldNow(hand)
  return held ?? (earlierInWork ? BEHIND_EARLIER_SAID : null)
}
