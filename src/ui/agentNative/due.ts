import { browserKey, savedSwitch, saveSwitch } from '../../store/browserMemory'

/**
 * The card of a first load that says what the app is for an agent: whether it is due in a page load, and the one
 * key of the browser that remembers it was shown. The card itself is ./Card.tsx, a chunk of its own that
 * is loaded only where the card is due; the mount decides once for each page load (../tutorials/mount.tsx).
 */

const AGENT_CARD_KEY = browserKey('agent.nativeCard')

/** The word of the address that shows the card whatever was remembered (`?agent=native`), as `?tutorial=offer` shows the offer. */
export const AGENT_CARD_WORD = { name: 'agent', value: 'native' } as const

export const agentCardShown = (): boolean => savedSwitch(AGENT_CARD_KEY, false)

export const noteAgentCardShown = (): void => saveSwitch(AGENT_CARD_KEY, true)

export interface AgentCardFacts {
  /** The address says `?agent=native`: the card whatever was remembered, also in a scripted browser. */
  asked: boolean
  /** The address asks for the offer of tutorials (`?tutorial=offer`): that offer is this load's card. */
  offerAsked: boolean
  /** How the page started: on the first-run example, on the person's own drawing, or otherwise (an example from a link, a practice session). */
  start: 'firstRun' | 'own' | 'other'
  /** This browser remembers that the card was shown. */
  shown: boolean
  /** The address asks for something else: `?sample=`, `?doc=`, `?ui=0` or `?present=1`. */
  quiet: boolean
  /** A script drives the browser (`navigator.webdriver`). */
  scripted: boolean
  /** Whether the welcome card of AI factory is due in this page load. Asked only where the page started on a person's own drawing. */
  welcome: () => boolean
  /** Whether the offer of tutorials is due in this page load where this card stands back. Asked only on a person's own drawing. */
  offer: () => boolean
}

/**
 * Whether the card is due in this page load. Pure. Once in a browser; never to a script; never where the address
 * asks for something else; one card a page load: at a first run it is this card, and on a person's own drawing
 * the welcome card and the offer of tutorials go first, each in its own load. `?agent=native` shows it whatever
 * was remembered, to a script too, but never beside the welcome card or an offer that the address asks for.
 */
export function agentCardDue(facts: AgentCardFacts): boolean {
  if (facts.quiet || facts.offerAsked || facts.start === 'other') return false
  if (!facts.asked && (facts.shown || facts.scripted)) return false
  if (facts.start === 'firstRun') return true
  return !facts.welcome() && (facts.asked || !facts.offer())
}
