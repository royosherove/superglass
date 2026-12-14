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

/** What the agent of a chat is told where it asks for a presentation in another drawing than the one its running turn is about. */
export const NOT_IN_THIS_DRAWING = 'Not started: the agent starts a presentation only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

/**
 * Why the agent of a chat may not start a presentation now, in a sentence for the agent; null when it may.
 * `message`: the message of its chat's running turn, null where no such turn runs. `suggested`: the stretches
 * of it that the app wrote and the person only sent.
 */
export function presentRefused(message: string | null, suggested: readonly string[] = []): string | null {
  if (message !== null && saysSomething(message) && saysSomething(ownWords(message, suggested))) return null
  return 'Not started: the agent starts a presentation only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person that they can ask you for a presentation in a message of their own.'
}
