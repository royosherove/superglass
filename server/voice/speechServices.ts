import { variableValue } from '../../src/api/variables.mjs'
import type { Variable } from '../../src/api/variables.mjs'
import { LEFT_OUT } from '../../src/voice/aloud/withoutSecrets'
import { ANSWER_MS, askOnly } from './aloud/ask'
import type { Address, Ask } from './aloud/ask'
import { cartesia, CARTESIA_SERVER } from './aloud/cartesia'
import { ELEVENLABS_SERVERS, elevenLabs } from './aloud/elevenlabs'
import { isFault } from './aloud/provider'
import type { SpeechProvider } from './aloud/provider'

/**
 * The speech services that a server is handed by its environment: ElevenLabs and Cartesia, each where the person
 * who starts the server set a key of their own for it, and none without. This is the one place that reads a key
 * and the one place that makes an address of a service. A key is read once, when its service is made; it is
 * written to no file and no log, stands in no answer and is sent to the place of its own service alone. A line
 * that holds a key which stands under one of the variables is sent to no service, and no service is asked for a
 * voice that holds one.
 */

/** The longest key that is taken: a key is printable ASCII with no blank in it. */
export const MOST_KEY = 512
const KEY = new RegExp(`^[\\x21-\\x7e]{1,${MOST_KEY}}$`)
/** A stand-in on this computer: http, 127.0.0.1 and a port, with nothing before and nothing after. */
const ON_THIS_COMPUTER = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/

/** A service of the closed list: the variables that its key and its address stand under, its own servers, and what makes it. */
interface Service {
  keyName: Variable
  addressName: Variable
  servers: readonly string[]
  make: (ask: Ask, key: string, address: string) => SpeechProvider
}

const ELEVENLABS: Service = { keyName: 'ELEVENLABS_API_KEY', addressName: 'ELEVENLABS_URL', servers: ELEVENLABS_SERVERS, make: elevenLabs }
const CARTESIA: Service = { keyName: 'CARTESIA_API_KEY', addressName: 'CARTESIA_URL', servers: [CARTESIA_SERVER], make: cartesia }
/** The services in the order that a server lists them. */
const SERVICES: readonly Service[] = [ELEVENLABS, CARTESIA]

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

/** The key that stands under this variable, without the blanks at both its ends; null where none is set and where the value is not a key. */
function keyUnder(env: NodeJS.ProcessEnv, keyName: Variable): string | null {
  const key = variableValue(env, keyName)?.trim() ?? ''
  return KEY.test(key) ? key : null
}

/**
 * What the environment says of this service. Null where no key is set, where the key is not one, and where the
 * address variable names anything but, to the letter, a server of that service or a port of this computer.
 * Blanks at both ends of a value are cut off first; with no address it is the first server of the service.
 */
function toldBy(env: NodeJS.ProcessEnv, { keyName, addressName, servers }: Service): Told | null {
  const key = keyUnder(env, keyName)
  if (key === null) return null
  const address = variableValue(env, addressName)?.trim() || servers[0]
  const place = placeOf(address, servers)
  return place === null ? null : { key, address, place }
}

/** What the environment says of ElevenLabs. */
export function elevenLabsFrom(env: NodeJS.ProcessEnv): Told | null {
  return toldBy(env, ELEVENLABS)
}

/** What the environment says of Cartesia. */
export function cartesiaFrom(env: NodeJS.ProcessEnv): Told | null {
  return toldBy(env, CARTESIA)
}

/** The fewest signs of a key that are looked for: a shorter one would stand in ordinary names by chance, and no service gives one. */
export const FEWEST_KEY_SIGNS = 8

/**
 * This service, with its pages of voices freed of its own key. A service answers with texts of its own; where
 * one of them holds the key that it was signed in with, the page of the app is not told it. A voice whose id,
 * name or language, as the service said it and before anything is cut, holds the key is left off its page,
 * and so is a word for the next page that holds it. The other voices stand in their order, and nothing says
 * that one was left off.
 */
export function withoutOwnKey(provider: SpeechProvider, key: string): SpeechProvider {
  if (key.length < FEWEST_KEY_SIGNS) return provider
  const holdsKey = (text: unknown): boolean => typeof text === 'string' && text.includes(key)
  /** Each text of a voice is read once here, and the first that holds the key ends the reading. */
  const bearsKey = (voice: unknown): boolean => {
    if (typeof voice !== 'object' || voice === null) return false
    const said = voice as Record<string, unknown>
    return holdsKey(said.id) || holdsKey(said.name) || holdsKey(said.language)
  }
  return {
    ...provider,
    async voices(after, signal) {
      const page = await provider.voices(after, signal)
      if (isFault(page) || typeof page !== 'object' || page === null || !Array.isArray(page.voices)) return page
      const voices = page.voices.filter((voice) => !bearsKey(voice))
      return page.next === undefined || holdsKey(page.next) ? { voices } : { voices, next: page.next }
    },
  }
}

/**
 * This service, handed no line and no voice that holds one of these keys. Where a line holds one, nothing of the
 * line is sent: the service is handed the sentence that something was left out in its place, as it is for a line
 * that the check of a spoken line leaves out. Where the voice holds one, the service is not asked: the answer is
 * that of a voice which the service does not have. A key is looked for whole, as `withoutOwnKey` looks for it,
 * and one of fewer than `FEWEST_KEY_SIGNS` signs is not looked for. Every other line and voice is handed on as
 * it came.
 */
export function withoutHandedKeys(provider: SpeechProvider, keys: readonly string[]): SpeechProvider {
  const looked = keys.filter((key) => key.length >= FEWEST_KEY_SIGNS)
  if (looked.length === 0) return provider
  const holdsKey = (said: string): boolean => looked.some((key) => said.includes(key))
  return {
    ...provider,
    speak: async (text, voice, signal) => (holdsKey(voice) ? 'no-such-voice' : provider.speak(holdsKey(text) ? LEFT_OUT : text, voice, signal)),
  }
}

/**
 * The speech services of a server with this environment, ElevenLabs first. Each is judged alone and asks its one
 * place through an asker of its own, so the key of one never reaches the place of the other; each gives up
 * where no answer begins in time, and each hands on no voice whose text holds its own key. None is handed a
 * line or a voice that holds a key of this environment: its own, the key of the other service, or the key of a
 * service that was not made because its address was not taken.
 */
export function speechServices(env: NodeJS.ProcessEnv): SpeechProvider[] {
  const keys = SERVICES.flatMap(({ keyName }) => keyUnder(env, keyName) ?? [])
  return SERVICES.flatMap((service) => {
    const told = toldBy(env, service)
    return told === null ? [] : [withoutHandedKeys(withoutOwnKey(service.make(askOnly([told.place], ANSWER_MS), told.key, told.address), told.key), keys)]
  })
}
