import { variableValue } from '../../src/api/variables.mjs'
import type { Variable } from '../../src/api/variables.mjs'
import { ANSWER_MS, askOnly } from './aloud/ask'
import type { Address, Ask } from './aloud/ask'
import { cartesia, CARTESIA_SERVER } from './aloud/cartesia'
import { ELEVENLABS_SERVERS, elevenLabs } from './aloud/elevenlabs'
import type { SpeechProvider } from './aloud/provider'

/**
 * The speech services that a server is handed by its environment: ElevenLabs and Cartesia, each where the person
 * who starts the server set a key of their own for it, and none without. This is the one place that reads a key
 * and the one place that makes an address of a service. A key is read once, when its service is made; it is
 * written to no file and no log, stands in no answer and is sent to the place of its own service alone.
 */

/** The longest key that is taken: a key is printable ASCII with no blank in it. */
export const MOST_KEY = 512
const KEY = new RegExp(`^[\\x21-\\x7e]{1,${MOST_KEY}}$`)
/** A stand-in on this computer: http, 127.0.0.1 and a port, with nothing before and nothing after. */
const ON_THIS_COMPUTER = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/

/** What the environment says of one service: its key, and the one address that is asked. */
interface Told {
  key: string
  address: string
  place: Address
}

/** The place of an address that was taken, as `askOnly` is told it: to the letter a server of the service, or a stand-in on this computer. */
function placeOf(address: string, servers: readonly string[]): Address | null {
  if (servers.includes(address)) return { host: address.slice('https://'.length), port: 443 }
  const port = Number(ON_THIS_COMPUTER.exec(address)?.[1])
  return port >= 1 && port <= 65535 ? { host: '127.0.0.1', port } : null
}

/**
 * What the environment says of the service whose key and address stand under these two variables. Null where no
 * key is set, where the key is not one, and where the address variable names anything but, to the letter, a
 * server of that service or a port of this computer. Blanks at both ends of a value are cut off first; with no
 * address it is the first server of the service.
 */
function toldBy(env: NodeJS.ProcessEnv, keyName: Variable, addressName: Variable, servers: readonly string[]): Told | null {
  const key = variableValue(env, keyName)?.trim() ?? ''
  if (!KEY.test(key)) return null
  const address = variableValue(env, addressName)?.trim() || servers[0]
  const place = placeOf(address, servers)
  return place === null ? null : { key, address, place }
}

/** What the environment says of ElevenLabs. */
export function elevenLabsFrom(env: NodeJS.ProcessEnv): Told | null {
  return toldBy(env, 'ELEVENLABS_API_KEY', 'ELEVENLABS_URL', ELEVENLABS_SERVERS)
}

/** What the environment says of Cartesia. */
export function cartesiaFrom(env: NodeJS.ProcessEnv): Told | null {
  return toldBy(env, 'CARTESIA_API_KEY', 'CARTESIA_URL', [CARTESIA_SERVER])
}

/** The services in the order that a server lists them: what the environment says of each, and what makes it. */
const SERVICES: readonly { from: (env: NodeJS.ProcessEnv) => Told | null; make: (ask: Ask, key: string, address: string) => SpeechProvider }[] = [
  { from: elevenLabsFrom, make: elevenLabs },
  { from: cartesiaFrom, make: cartesia },
]

/**
 * The speech services of a server with this environment, ElevenLabs first. Each is judged alone and asks its one
 * place through an asker of its own, so the key of one never reaches the place of the other; each gives up
 * where no answer begins in time.
 */
export function speechServices(env: NodeJS.ProcessEnv): SpeechProvider[] {
  return SERVICES.flatMap(({ from, make }) => {
    const told = from(env)
    return told === null ? [] : [make(askOnly([told.place], ANSWER_MS), told.key, told.address)]
  })
}
