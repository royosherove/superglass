import { variableNames, variableWritten } from '../../../src/api/variables.mjs'
import type { SpeechProvider } from '../aloud/provider'
import { startStandInCartesia } from './standInCartesia'
import { startStandInElevenLabs } from './standInElevenLabs'
import { OWN_LIST, ownLine, service } from './voiceServer'

/**
 * What the rows of the look for a speech key share: made-up keys, the writings of a key, a stand-in for each
 * service behind a server, and one line or one list asked as the app's own page asks.
 */

/** The two speech services, each by the word that a page names it by. */
export type Id = 'elevenlabs' | 'cartesia'
export const IDS: readonly Id[] = ['elevenlabs', 'cartesia']
/** The variables that the key and the address of each service stand under, as they are written today. */
export const NAMES_OF: Record<Id, [string, string]> = {
  elevenlabs: [variableWritten('ELEVENLABS_API_KEY'), variableWritten('ELEVENLABS_URL')],
  cartesia: [variableWritten('CARTESIA_API_KEY'), variableWritten('CARTESIA_URL')],
}
/** Two keys that no service ever gave, one for each service: each could stand as the id of a voice, and each ends in a letter. */
export const KEYS: Record<Id, string> = { elevenlabs: 'Made-Up-Key-Of-No-Service-3011-El', cartesia: 'Made-Up-Key-Of-No-Service-3012-Ca' }
/** A third made-up key, and the older name of a key variable that a server passes over where today's name is set too. */
export const PASSED_OVER = 'Made-Up-Key-Passed-Over-3013-Po'
export const OLDER_NAME = variableNames('ELEVENLABS_API_KEY')[1]

const half = (text: string): number => Math.floor(text.length / 2)
const backward = (text: string): string => [...text].reverse().join('')
const otherCapitals = (text: string): string => [...text].map((sign) => (sign === sign.toLowerCase() ? sign.toUpperCase() : sign.toLowerCase())).join('')
const between = (text: string, sign: string): string => [...text].join(sign)
const inside = (text: string, sign: string): string => text.slice(0, half(text)) + sign + text.slice(half(text))
const from = (point: number): string => String.fromCodePoint(point)

/** How a key is written, and whether the writing can stand as the id of a voice (letters, digits, - and _). */
export const WRITINGS: [string, (key: string) => string, boolean][] = [
  ['as it was handed', (key) => key, true],
  ['in capitals alone', (key) => key.toUpperCase(), true],
  ['with no capital', (key) => key.toLowerCase(), true],
  ['with its capitals and its small letters swapped', otherCapitals, true],
  ['with a hyphen between every two signs', (key) => between(key, '-'), true],
  ['with an underscore between every two signs', (key) => between(key, '_'), true],
  ['backward', backward, true],
  ['backward with its capitals and its small letters swapped', (key) => otherCapitals(backward(key)), true],
  ['with a blank between every two signs', (key) => between(key, ' '), false],
  ['with a full stop inside', (key) => inside(key, '.'), false],
  ['in full-width signs', (key) => [...key].map((sign) => from(sign.charCodeAt(0) + 0xfee0)).join(''), false],
  ['with a space of no width (U+200B) inside', (key) => inside(key, from(0x200b)), false],
  ['with a joining mark (U+0301) behind its last letter', (key) => key + from(0x301), false],
  ['with its last letter and a joining mark (U+0301) as one sign', (key) => (key + from(0x301)).normalize('NFC'), false],
  ['with three signs that are no letter and no digit between its halves', (key) => inside(key, '~.~'), false],
]
/** The writings that can stand as the id of a voice. */
export const WRITINGS_OF_AN_ID = WRITINGS.filter(([, , asId]) => asId)

/** Texts near a key that hold none. */
export const NEAR_A_KEY: [string, (key: string) => string][] = [
  ['a key but for its last sign', (key) => key.slice(0, -1)],
  ['a key with one other letter inside', (key) => inside(key, 'x')],
  ['the two halves of a key in the other order', (key) => key.slice(half(key)) + key.slice(0, half(key))],
]

/** The key, and its two halves: what no answer may bear. */
export const partsOf = (key: string): string[] => [key, key.slice(0, half(key)), key.slice(half(key))]

/** A stand-in for each service with these voices, and the environment that hands both to a server with the keys of this file. */
export async function keyedStandIns(voices: Partial<Record<Id, unknown[]>> = {}) {
  const at = {
    elevenlabs: await startStandInElevenLabs(KEYS.elevenlabs, voices.elevenlabs === undefined ? {} : { voices: voices.elevenlabs }),
    cartesia: await startStandInCartesia(KEYS.cartesia, voices.cartesia === undefined ? {} : { voices: voices.cartesia }),
  }
  const env: NodeJS.ProcessEnv = Object.fromEntries(IDS.flatMap((id) => [[NAMES_OF[id][0], KEYS[id]], [NAMES_OF[id][1], at[id].url]]))
  /** How many requests each stand-in received. */
  const received = (): Record<Id, number> => ({ elevenlabs: at.elevenlabs.asked.length, cartesia: at.cartesia.asked.length })
  /** What the stand-in of a service received, each request by its method, its address and its body. */
  const requests = (id: Id) => at[id].asked.map(({ method, path, body }) => ({ method, path, body }))
  return { at, env, received, requests }
}

/** A server whose minute never fills: every asking is counted a minute after the last. */
export function unhurried(env: NodeJS.ProcessEnv, providers?: SpeechProvider[]): Promise<string> {
  let clock = 0
  return service(env, true, { providers, now: () => (clock += 61_000) })
}

/** One answer: its status, its body, and its head and body as one text. */
export interface Answered {
  status: number
  body: string
  whole: string
}

async function answered(answer: Response): Promise<Answered> {
  const body = Buffer.from(await answer.arrayBuffer()).toString('utf8')
  return { status: answer.status, body, whole: `${JSON.stringify([...answer.headers])}\n${body}` }
}

/** One line sent as the app's own page sends it. */
export async function say(url: string, provider: Id, voice: string, text = 'Add a gate after the builder.'): Promise<Answered> {
  return answered(await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify({ provider, voice, text }) }))
}

/** One page of the voices of a service, asked as the app's own page asks a list, with the word after where one is given. */
export async function list(url: string, provider: Id, after?: string): Promise<Answered> {
  return answered(await fetch(`${url}/api/voice/voices?provider=${provider}${after === undefined ? '' : `&after=${encodeURIComponent(after)}`}`, { headers: OWN_LIST }))
}

/** The word next of a page that was answered, where it names one. */
export const nextOf = (page: Answered): string | undefined => (JSON.parse(page.body) as { next?: string }).next
