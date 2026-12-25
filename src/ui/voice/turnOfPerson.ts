import { ownWords } from '../../api/suggestedWords'
import { withoutAddresses } from '../../api/webStands'

const SAYS_SOMETHING = /[\p{L}\p{N}]/u

/** True when words say something, the letters of their addresses apart. */
const saysSomething = (words: string): boolean => SAYS_SOMETHING.test(withoutAddresses(words))

/**
 * Whether the person asked for the answer of a turn on this page: its message says something that they typed
 * themselves, beside the stretches that the app wrote into the message box. The server holds an agent by the
 * same rule (server/agent/presentHold.ts). A turn that is only followed has no message, and of a turn that came
 * back from the server its stretches are known no more: neither is said to be asked for.
 */
export function askedByPerson({ message, suggested }: { message: string; suggested?: readonly string[] }): boolean {
  return suggested !== undefined && saysSomething(message) && saysSomething(ownWords(message, suggested))
}
