import type { ServerPlace } from '../../src/api/agentSetup'
import { OBEYED } from '../../src/api/fields'
import { variableValue } from '../../src/api/variables.mjs'

/**
 * Where this server runs, and the sentences that depend on it.
 *
 * On a person's own machine the server says what it always said: "is not installed on this machine", "run …
 * in a terminal". A server somebody set up for others (started with `SUPERGLASS_HOSTED=<a short name>`) has no
 * terminal a person could go to and is not "this machine" to them, so there the same two things are said
 * without either, and one sentence says what does put an agent on such a server.
 */

export type Where =
  | { place: Extract<ServerPlace, 'this-computer'> }
  | {
      place: Extract<ServerPlace, 'hosted'>
      /** The short name the server was started with. */
      placeName: string
      /** The one sentence of what puts an agent on this server. */
      add: string
    }

/** What an agent can lack before it can be asked anything. */
export type Lack = 'not-installed' | 'signed-out'

const NAME_CHARS = 40
const ADD_CHARS = 200
const ADD = 'Whoever set this server up chooses which agents it has.'

/**
 * A variable's value as one line of text: a control is a blank, a mark that a terminal obeys or that no
 * person sees is left out (`OBEYED`), and it is cut to `most` characters, whole ones: never half of a pair.
 */
function oneLine(written: string | undefined, most: number): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what is being removed
  const clean = (written ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(OBEYED, '').trim()
  return Array.from(clean).slice(0, most).join('').trim()
}

/** Where the server runs, by the variables it was started with. */
export function whereFrom(env: NodeJS.ProcessEnv): Where {
  const placeName = oneLine(variableValue(env, 'HOSTED'), NAME_CHARS)
  if (placeName === '') return { place: 'this-computer' }
  return { place: 'hosted', placeName, add: oneLine(variableValue(env, 'HOSTED_ADD'), ADD_CHARS) || ADD }
}

/**
 * The one sentence for an agent that is not there, or that nobody is signed in to. On a person's own machine
 * it is the server's sentence of always (`own`), to the letter; on a hosted server it names no terminal and
 * no machine.
 */
export function lackSaid(where: Where, lack: Lack, name: string, own: string): string {
  if (where.place !== 'hosted') return own
  return lack === 'not-installed' ? `${name} is not on this server.` : `Nobody is signed in to ${name} on this server.`
}
