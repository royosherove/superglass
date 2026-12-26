import { ownWords } from '../../src/api/suggestedWords'
import { withoutAddresses } from '../../src/api/webStands'

/**
 * THE RULE OF "present": true FROM THE AGENT OF A CHAT. Starting a presentation takes the interface off the
 * person's screen, so the agent in the app starts one only while it answers a message that the person typed
 * themselves: the message of its chat's running turn must say something once its addresses are taken out, and
 * still say something without the stretches that the app wrote into the message box. So a turn that began with
 * the app's own words alone (a suggestion that was pressed) starts none, and neither does a call that comes
 * when no turn of that chat runs. A turn about one drawing starts none in another (`NOT_IN_THIS_DRAWING`): the
 * window that shows that one keeps its interface. Two texts are asked, as the style guide's rule asks them (./style.ts): naming
 * words as the app's can close this rule and never open it.
 *
 * It asks for no word of any language: a person who presents types "next", in their own tongue. So it is a rule
 * and not a fence: it cannot tell what the person asked for, and a page that the agent reads in a turn that the
 * person began could talk it into the call. Turning a slide and ending a presentation are never held: one key
 * of the person's undoes them. A program that names no chat is the person's own, and is not held.
 */
const SAYS_SOMETHING = /[\p{L}\p{N}]/u

/** True when words say something, the letters of their addresses apart. */
const saysSomething = (words: string): boolean => SAYS_SOMETHING.test(withoutAddresses(words))

/** True where the message of a running turn says something that the person typed themselves: the one rule of this file. */
const typedByPerson = (message: string | null, suggested: readonly string[]): boolean => message !== null && saysSomething(message) && saysSomething(ownWords(message, suggested))

/** What the agent of a chat is told where it asks for a presentation in another drawing than the one its running turn is about. */
export const NOT_IN_THIS_DRAWING = 'Not started: the agent starts a presentation only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

/**
 * Why the agent of a chat may not start a presentation now, in a sentence for the agent; null when it may.
 * `message`: the message of its chat's running turn, null where no such turn runs. `suggested`: the stretches
 * of it that the app wrote and the person only sent.
 */
export function presentRefused(message: string | null, suggested: readonly string[] = []): string | null {
  if (typedByPerson(message, suggested)) return null
  return 'Not started: the agent starts a presentation only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person that they can ask you for a presentation in a message of their own.'
}

/**
 * A WINDOW OF THE APP FROM THE AGENT OF A CHAT is held to the same rule: a window takes the keyboard of the
 * person, so the agent opens one only while it answers a message that the person typed themselves, in the
 * drawing that its chat is about. Each sentence is under 200 letters: the line of the chat cuts a reason there.
 */
export const WINDOW_NOT_TYPED = 'Not opened: the agent opens a window only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person to ask for it in a message of their own.'

/** What the agent of a chat is told where it asks for a window in another drawing than the one its running turn is about. */
export const WINDOW_NOT_IN_THIS_DRAWING = 'Not opened: the agent opens a window of the app only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

/** Why the agent of a chat may not open a window of the app now, in a sentence for the agent; null when it may. The arguments are those of `presentRefused`. */
export function windowRefused(message: string | null, suggested: readonly string[] = []): string | null {
  return typedByPerson(message, suggested) ? null : WINDOW_NOT_TYPED
}

/**
 * ONE PIECE OF WORK FROM THE AGENT OF A CHAT is held to the same rule: a piece that is sent stays in the run
 * that the person watches, so the agent sends one only while it answers a message that the person typed
 * themselves, in the drawing that its chat is about. A burst of the data flow, the route of a story and the
 * speed are not held: they change what is seen and leave nothing in a run. Each sentence is under 200 letters.
 */
export const WORK_NOT_TYPED = 'Not sent: the agent sends a piece of work only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person to ask for it in a message of their own.'

/** What the agent of a chat is told where it sends a piece of work in another drawing than the one its running turn is about. */
export const WORK_NOT_IN_THIS_DRAWING = 'Not sent: the agent sends a piece of work only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

/** Why the agent of a chat may not send a piece of work now, in a sentence for the agent; null when it may. The arguments are those of `presentRefused`. */
export function workRefused(message: string | null, suggested: readonly string[] = []): string | null {
  return typedByPerson(message, suggested) ? null : WORK_NOT_TYPED
}

/**
 * A SWITCH OF THE PAGE FROM THE AGENT OF A CHAT is held to the same rule: dark or light, the signs for waiting
 * work and the spotlight while presenting are the person's own, and their browser keeps each (what moves on
 * their page is theirs too, and no browser keeps that one), so the agent turns one only while it answers a
 * message that the person typed themselves, in the drawing that its chat is about. Each sentence is under 200
 * letters.
 */
export const SWITCH_NOT_TYPED = 'Not turned: the agent turns a switch of the page only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person to ask in a message of their own.'

/** What the agent of a chat is told where it turns a switch of the page in another drawing than the one its running turn is about. */
export const SWITCH_NOT_IN_THIS_DRAWING = 'Not turned: the agent turns a switch of the page only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

/** Why the agent of a chat may not turn a switch of the page now, in a sentence for the agent; null when it may. The arguments are those of `presentRefused`. */
export function switchRefused(message: string | null, suggested: readonly string[] = []): string | null {
  return typedByPerson(message, suggested) ? null : SWITCH_NOT_TYPED
}
