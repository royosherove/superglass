import { variableNames, variableValue } from '../../src/api/variables.mjs'
import type { Variable } from '../../src/api/variables.mjs'
import { LEFT_OUT } from '../../src/voice/aloud/withoutSecrets'
import { ANSWER_MS, askOnly } from './aloud/ask'
import type { Address, Ask } from './aloud/ask'
import { cartesia, CARTESIA_SERVER } from './aloud/cartesia'
import { ELEVENLABS_SERVERS, elevenLabs } from './aloud/elevenlabs'
import { isFault } from './aloud/provider'
import type { SpeechProvider } from './aloud/provider'
import { MOST_AFTER } from './aloud/routes'

/**
 * The speech services that a server is handed by its environment: ElevenLabs and Cartesia, each where the person
 * who starts the server set a key of their own for it, and none without. This is the one place that reads a key
 * and the one place that makes an address of a service. A key is read once, when its service is made; it is
 * written to no file and no log, stands in no answer and is sent to the place of its own service alone. A line
 * that holds a key which stands under a name of one of the variables is sent to no service. No service is asked
 * for a voice, or for the page of voices after a word, that holds one: `keyLook` is the one look for a key, and
 * a word for the next page is taken only where its service named it to this server.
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

/** This value without the blanks at both its ends, where that is a key; null where nothing is set and where it is none. */
function keyOf(value: string | undefined): string | null {
  const key = value?.trim() ?? ''
  return KEY.test(key) ? key : null
}

/** The key that stands under this variable; null where none is set and where the value is not a key. */
function keyUnder(env: NodeJS.ProcessEnv, keyName: Variable): string | null {
  return keyOf(variableValue(env, keyName))
}

/** Every key that stands under a name of this variable: the one that is taken, and one under another name that is passed over. */
function keysUnder(env: NodeJS.ProcessEnv, keyName: Variable): string[] {
  return variableNames(keyName).flatMap((name) => keyOf(env[name]) ?? [])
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

/** The letters a to z and the digits of a text, in lower case: its compatibility forms are taken apart first, so a mark that joins a letter stands apart from it and falls away. */
const lettersAndDigits = (text: string): string => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')
const backward = (text: string): string => [...text].reverse().join('')

/** The look for the speech keys of a server in a text. */
export interface KeyLook {
  /** Whether the text holds a key as it was handed: the look for a key in the text of a line. */
  whole(text: string): boolean
  /**
   * Whether the text holds a key as it was handed, or the letters and digits of one in any capitals, forward or
   * backward, whatever other signs stand between them: the look for a key in a voice and in a word for the next
   * page of voices.
   */
  written(text: string): boolean
}

/**
 * The one look for these keys, made once for a server. A key of `FEWEST_KEY_SIGNS` signs or more is looked for
 * as it was handed; where its letters and digits are as many, they are looked for too.
 */
export function keyLook(keys: readonly string[]): KeyLook {
  const handed = [...new Set(keys)].filter((key) => key.length >= FEWEST_KEY_SIGNS)
  const folded = handed.map(lettersAndDigits).filter((key) => key.length >= FEWEST_KEY_SIGNS)
  const eitherWay = [...new Set(folded.flatMap((key) => [key, backward(key)]))]
  const whole = (text: string): boolean => handed.some((key) => text.includes(key))
  return {
    whole,
    written(text) {
      if (whole(text)) return true
      const signs = lettersAndDigits(text)
      return eitherWay.some((key) => signs.includes(key))
    },
  }
}

/** The words for a next page that a service keeps: the newest that it named. */
export const MOST_KEPT_WORDS = 64

/**
 * This service, handed no line, no voice and no word for the next page that holds a key of this look, and no
 * word that it did not name. Where a line holds a key, nothing of the line is sent: the service is handed the
 * sentence that something was left out in its place, as it is for a line that the check of a spoken line leaves
 * out. Where the voice holds one, the service is not asked: the answer is that of a voice which the service does
 * not have. A word for the next page is taken where the service named it as the next of a page: it keeps the
 * newest `MOST_KEPT_WORDS` of them in memory alone, each once, and a next that holds a key is neither kept nor
 * told to the page. For any other word the service is not asked: the answer is that of a list that failed.
 * `refuses` answers both without asking anything. Every other line, voice and word is handed on as it came.
 */
export function withoutHandedKeys(provider: SpeechProvider, look: KeyLook): SpeechProvider {
  /** The words that the service named, the newest last. */
  const named = new Set<string>()
  const keep = (word: string): void => {
    named.delete(word)
    named.add(word)
    const [oldest] = named
    if (named.size > MOST_KEPT_WORDS) named.delete(oldest)
  }
  const refuses: NonNullable<SpeechProvider['refuses']> = (what, word) => {
    if (what === 'voice') return look.written(word) ? 'no-such-voice' : null
    return look.written(word) || !named.has(word) ? 'failed' : null
  }
  return {
    ...provider,
    refuses,
    async voices(after, signal) {
      if (after !== undefined && refuses('after', after) !== null) return 'failed'
      const page = await provider.voices(after, signal)
      if (isFault(page) || typeof page !== 'object' || page === null) return page
      const { next } = page
      // What a route tells a page as its next: text of one sign to the longest word.
      if (typeof next !== 'string' || next === '' || next.length > MOST_AFTER) return page
      if (look.written(next)) return { voices: page.voices }
      keep(next)
      return page
    },
    speak: async (text, voice, signal) => refuses('voice', voice) ?? provider.speak(look.whole(text) ? LEFT_OUT : text, voice, signal),
  }
}

/**
 * The speech services of a server with this environment, ElevenLabs first. Each is judged alone and asks its one
 * place through an asker of its own, so the key of one never reaches the place of the other; each gives up
 * where no answer begins in time, and each hands on no voice whose text holds its own key. None is handed a
 * line, a voice or a word for the next page that holds a key of this environment: its own, the key of the other
 * service, the key of a service that was not made because its address was not taken, or a key that stands under
 * another name of a key variable and is passed over.
 */
export function speechServices(env: NodeJS.ProcessEnv): SpeechProvider[] {
  const look = keyLook(SERVICES.flatMap(({ keyName }) => keysUnder(env, keyName)))
  return SERVICES.flatMap((service) => {
    const told = toldBy(env, service)
    return told === null ? [] : [withoutHandedKeys(withoutOwnKey(service.make(askOnly([told.place], ANSWER_MS), told.key, told.address), told.key), look)]
  })
}
